import { normalizeNumber, parseRoRDocument } from '../../functions/ror-fields.js';
export { normalizeNumber };

const ttl = 30 * 24 * 60 * 60 * 1000;

export function parseRoR(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const record = parseRoRDocument(template.content);
  const recordedTenantsText = template.content.querySelector('#gvfront [id$="_lblName"]')?.textContent.trim() ?? '';
  return { ...record, recordedTenantsText };
}

export function parsePastedRoR(khataInput, text) {
  const khata = normalizeNumber(khataInput);
  const rows = text.trim().split(/\r?\n/).filter(line => line.trim()).map(line => {
    const [plotText, kisam, areaText, ...extra] = line.split(/\t|\|/).map(value => value.trim());
    const plot = normalizeNumber(plotText);
    const area = normalizeNumber(areaText);
    if (extra.length || !/^\d+(?:\/\d+)*$/.test(plot) || !kisam || !/^\d+(?:\.\d+)?$/.test(area)) {
      throw new Error('Use one row per plot with Plot | Kisam | Area in acres.');
    }
    return { plot, kisam, area };
  });
  if (!/^\d+(?:\/\d+)*$/.test(khata) || !rows.length) throw new Error('Enter the khata shown in the RoR and at least one plot row.');
  return { khata, rows, complete: false, fetchedAt: Date.now() };
}

export function readCachedRoR(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && Array.isArray(value.rows) && Number.isFinite(value.fetchedAt)) return value;
  } catch {
    // Storage can be disabled in private browsing.
  }
  return null;
}

export function cacheRoR(key, record) {
  try {
    const { recordedTenantsText: _privateText, ...plotRecord } = record;
    localStorage.setItem(key, JSON.stringify(plotRecord));
  } catch {
    // Still show the verification result if storage is full or unavailable.
  }
}

export function isFresh(record) {
  return record && Date.now() - record.fetchedAt < ttl;
}

export function bhulekhRoRSource(codes, khata) {
  const [DistCode, TehCode, , VillCode] = codes;
  return 'https://bhulekh.ori.nic.in/ViewRoR.aspx?' +
    new URLSearchParams({ DistCode, TehCode, VillCode, KhataNo: khata, type: 'front' });
}

export function rorCacheKey(codes, khata, uid) {
  const [district, tahasil, , village] = codes;
  return `ri-test-ror:v1:${JSON.stringify([uid, district, tahasil, village, khata])}`;
}

export async function fetchBrowserRoR(source, abortSignal) {
  const signal = AbortSignal.any([abortSignal, AbortSignal.timeout(15000)]);
  const read = async url => {
    const response = await fetch(url, { credentials: 'omit', signal });
    if (!response.ok) throw new Error('Bhulekh did not return the RoR.');
    return response.text();
  };
  const html = await read(source);
  try {
    return { ...parseRoR(html), source };
  } catch {
    const back = new URL(source);
    back.searchParams.set('type', 'back');
    return { ...parseRoR(await read(back)), source: back.href };
  }
}
