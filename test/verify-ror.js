import { cacheRoR, isFresh, normalizeNumber, parsePastedRoR, parseRoR, readCachedRoR } from './ror.js';

const field = id => document.getElementById(id);
const status = field('rorStatus');
const verify = field('verifyRor');
const apply = field('applyKisam');
let selected;
let request;
let applicableKisam = '';

export function resetRoR() {
  request?.abort();
  selected = undefined;
  applicableKisam = '';
  status.textContent = '';
  field('rorComparison').hidden = true;
  field('rorImport').open = false;
  field('importKhata').value = '';
  field('importRows').value = '';
  apply.disabled = true;
}

export function selectRoR(record, codes, uid) {
  resetRoR();
  const khata = normalizeNumber(record.khata);
  const link = field('rorFront');
  link.hidden = verify.hidden = !khata;
  field('rorUnavailable').hidden = Boolean(khata);
  link.removeAttribute('href');
  verify.textContent = 'Verify with Bhulekh RoR';
  verify.disabled = false;
  if (!khata) return;
  const [DistCode, TehCode, , VillCode] = codes;
  const source = 'https://bhulekh.ori.nic.in/ViewRoR.aspx?' +
    new URLSearchParams({ DistCode, TehCode, VillCode, KhataNo: khata, type: 'front' });
  link.href = source;
  const key = `ri-test-ror:v1:${JSON.stringify([uid, DistCode, TehCode, VillCode, khata])}`;
  selected = { khata, plot: normalizeNumber(record.plot), area: normalizeNumber(record.fullArea), source, key };
  const cached = readCachedRoR(key);
  if (cached) {
    display(cached, 'Saved RoR on this browser');
    verify.textContent = 'Refresh RoR';
  }
}

function display(record, label) {
  const matches = record.rows.filter(row => row.plot === selected.plot);
  const row = matches.length === 1 ? matches[0] : null;
  const sameArea = row && selected.area !== '' && Number(row.area) === Number(selected.area);
  const fresh = isFresh(record);
  const issues = [];
  if (!fresh) issues.push('Saved record is older than 30 days. Refresh to verify.');
  if (record.khata !== selected.khata) issues.push('Khata differs.');
  if (!row) issues.push(matches.length ? 'More than one RoR row matches this plot.' : 'The exact plot is missing from these RoR rows.');
  else if (!sameArea) issues.push('Recorded area differs or is missing.');
  if (row && !row.kisam) issues.push('Kisam is blank in the RoR.');
  applicableKisam = issues.length ? '' : row.kisam;
  apply.disabled = !applicableKisam;
  for (const [id, value] of Object.entries({
    mapKhata: selected.khata, verifiedKhata: record.khata, mapArea: selected.area,
    verifiedArea: row?.area, verifiedKisam: row?.kisam,
  })) field(id).textContent = value || '—';
  field('rorComparison').hidden = false;
  status.textContent = `${label} · ${new Date(record.fetchedAt).toLocaleString('en-IN')}. ${issues.join(' ') || 'Khata and plot area match.'}`;
}

verify.addEventListener('click', async () => {
  const current = selected;
  if (!current) return;
  request?.abort();
  const controller = new AbortController();
  request = controller;
  verify.disabled = true;
  apply.disabled = true;
  status.textContent = 'Reading Bhulekh RoR…';
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    const response = await fetch(current.source, { credentials: 'omit', signal });
    if (!response.ok) throw new Error('Bhulekh did not return the RoR.');
    let record;
    let source = current.source;
    const html = await response.text();
    try {
      record = parseRoR(html);
    } catch {
      const back = new URL(source);
      back.searchParams.set('type', 'back');
      const backResponse = await fetch(back, { credentials: 'omit', signal });
      if (!backResponse.ok) throw new Error('Bhulekh did not return the plot table.');
      record = parseRoR(await backResponse.text());
      source = back.href;
    }
    if (selected !== current || request !== controller) return;
    if (record.khata === current.khata) cacheRoR(current.key, { ...record, source });
    display(record, 'Bhulekh RoR');
    verify.textContent = 'Refresh RoR';
  } catch {
    if (selected !== current || request !== controller) return;
    status.textContent = 'Could not read Bhulekh directly. Open the RoR and paste or enter the plot rows below.';
    field('rorImport').open = true;
  } finally {
    if (selected === current && request === controller) verify.disabled = false;
  }
});

field('importRor').addEventListener('click', () => {
  if (!selected) return;
  request?.abort();
  request = undefined;
  verify.disabled = false;
  apply.disabled = true;
  try {
    const record = parsePastedRoR(field('importKhata').value, field('importRows').value);
    const existing = readCachedRoR(selected.key);
    if (record.khata === selected.khata && !(existing?.complete && isFresh(existing))) {
      cacheRoR(selected.key, { ...record, source: selected.source });
    }
    display(record, 'Manually entered RoR');
  } catch (error) {
    status.textContent = error.message;
  }
});

apply.addEventListener('click', () => {
  if (selected && applicableKisam) field('kisam').value = applicableKisam;
});
