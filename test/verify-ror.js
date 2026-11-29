import { compareRoR } from '../functions/ror-fields.js';
import { bhulekhRoRSource, cacheRoR, fetchBrowserRoR, isFresh, normalizeNumber, parsePastedRoR, readCachedRoR, rorCacheKey } from '../src/utils/bhulekhRor.js';

const field = id => document.getElementById(id);
const status = field('rorStatus');
const verify = field('verifyRor');
let selected;
let request;

export function resetRoR() {
  request?.abort();
  selected = undefined;
  status.textContent = '';
  field('rorComparison').hidden = true;
  field('rorImport').open = false;
  field('importKhata').value = '';
  field('importRows').value = '';
}

export function selectRoR(record, codes, uid, refresh) {
  resetRoR();
  const khata = normalizeNumber(record.khata);
  const link = field('rorFront');
  link.hidden = verify.hidden = !khata;
  field('rorUnavailable').hidden = Boolean(khata);
  link.removeAttribute('href');
  verify.disabled = false;
  if (!khata) {
    status.textContent = 'RoR verification needs a khata number from BhuNaksha.';
    return;
  }
  const source = bhulekhRoRSource(codes, khata);
  link.href = source;
  const key = rorCacheKey(codes, khata, uid);
  selected = { khata, plot: normalizeNumber(record.plot), area: normalizeNumber(record.fullArea), source, key, refresh };
  const cached = readCachedRoR(key);
  if (record.rorVerification) {
    display(record.rorVerification, 'Bhulekh RoR');
  } else if (isFresh(cached) && cached.rows.some(row => row.plot === selected.plot)) {
    display(compareRoR(cached, selected), cached.manual ? 'Saved manually entered RoR' : 'Saved RoR on this browser', !cached.manual);
  } else {
    readBrowserRoR();
  }
}

function display({ row, issues, khata, fetchedAt }, label, official = true) {
  field('kisam').value = issues.length ? '' : row.kisam;
  for (const [id, value] of Object.entries({
    mapKhata: selected.khata, verifiedKhata: khata, mapArea: selected.area,
    verifiedArea: row?.area, verifiedKisam: row?.kisam,
  })) field(id).textContent = value || '—';
  field('rorComparison').hidden = !issues.length;
  status.textContent = `${label} · ${new Date(fetchedAt).toLocaleString('en-IN')}. ${issues.join(' ') || (official ? 'Verified against Bhulekh RoR.' : 'Entered khata and area match.')}`;
}

async function readBrowserRoR(refresh = false) {
  const current = selected;
  if (!current) return;
  request?.abort();
  const controller = new AbortController();
  request = controller;
  verify.disabled = true;
  if (refresh) field('kisam').value = '';
  status.textContent = 'Reading Bhulekh RoR…';
  try {
    if (refresh) {
      try {
        const refreshed = await current.refresh(controller.signal);
        if (selected !== current || request !== controller) return;
        if (normalizeNumber(refreshed.khata) !== current.khata || normalizeNumber(refreshed.fullArea) !== current.area) {
          field('kisam').value = '';
          field('rorComparison').hidden = true;
          status.textContent = 'BhuNaksha particulars changed. Fetch the plot again before using the RoR.';
          return;
        }
        if (refreshed.rorVerification) {
          display(refreshed.rorVerification, 'Bhulekh RoR');
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
      }
    }
    const record = await fetchBrowserRoR(current.source, controller.signal);
    if (selected !== current || request !== controller) return;
    if (record.khata === current.khata) cacheRoR(current.key, record);
    display(compareRoR(record, current), 'Bhulekh RoR');
  } catch {
    if (selected !== current || request !== controller) return;
    status.textContent = 'Verification pending. Could not read Bhulekh directly. Open the RoR and paste or enter the plot rows below.';
    field('rorImport').open = true;
  } finally {
    if (selected === current && request === controller) verify.disabled = false;
  }
}

verify.addEventListener('click', () => readBrowserRoR(true));

field('importRor').addEventListener('click', () => {
  if (!selected) return;
  request?.abort();
  request = undefined;
  verify.disabled = false;
  try {
    const record = parsePastedRoR(field('importKhata').value, field('importRows').value);
    const existing = readCachedRoR(selected.key);
    if (record.khata === selected.khata && !(existing?.complete && isFresh(existing))) {
      cacheRoR(selected.key, { ...record, source: selected.source, manual: true });
    }
    display(compareRoR(record, selected), 'Manually entered RoR', false);
  } catch (error) {
    status.textContent = error.message;
  }
});

