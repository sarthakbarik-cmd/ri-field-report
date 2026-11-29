import { bhulekhRoRSource, cacheRoR, fetchBrowserRoR, isFresh, normalizeNumber, parseRoR, readCachedRoR, rorCacheKey } from '../src/utils/bhulekhRor.js';

// Codes checked against the dropdown values on Bhulekh RoRView.aspx.
const pilotTahasil = [
  ['1', 'ଆନନ୍ଦପୁର', [['102', 'ଆନନ୍ଦପୁର'], ['22', 'ପଣସଗଡ଼ିଆ'], ['1', 'ପଣସଡ଼ିହା']]],
  ['3', 'ଚମ୍ପୁଆ', [['1', 'ଅଢଙ୍ଗାପାଟ'], ['18', 'ଚିମିଳା']]],
];

export function setupKhataLookup(getMapCodes, getUid) {
  const section = document.querySelector('#khataLookup');
  const form = section.querySelector('form');
  const input = form.querySelector('input');
  const submit = form.querySelector('button');
  const refresh = section.querySelector('#refreshKhata');
  const status = section.querySelector('#khataStatus');
  const link = section.querySelector('#khataSource');
  const table = section.querySelector('table');
  const body = table.querySelector('tbody');
  const importFile = section.querySelector('#importKhataHtml');
  const district = section.querySelector('#bhulekhDistrict');
  const tahasil = section.querySelector('#bhulekhTahasil');
  const village = section.querySelector('#bhulekhVillage');
  const useMap = section.querySelector('#useMapLocation');
  const selectors = section.querySelector('#bhulekhLocations');
  let request;

  function reset() {
    request?.abort();
    submit.disabled = false;
    refresh.hidden = link.hidden = table.hidden = true;
    status.textContent = '';
    body.replaceChildren();
  }

  async function search(force) {
    reset();
    const codes = useMap.checked ? getMapCodes() : [district.value, tahasil.value, '', village.value];
    const uid = getUid();
    const khata = normalizeNumber(input.value);
    if (!uid || codes.length !== 4 || !codes[0] || !codes[1] || !codes[3] || (useMap.checked && !codes[2])) {
      status.textContent = useMap.checked ? 'Choose the BhuNaksha location above.' : 'Choose the Bhulekh district, tahasil, and village.';
      return;
    }
    if (!/^\d+(?:\/\d+)*$/.test(khata) || khata.length > 24) {
      status.textContent = 'Enter a valid khata number.';
      return;
    }
    const controller = new AbortController();
    request = controller;
    submit.disabled = true;
    const source = bhulekhRoRSource(codes, khata);
    link.href = source;
    link.hidden = false;
    status.textContent = 'Reading Bhulekh RoR…';
    try {
      const key = rorCacheKey(codes, khata, uid);
      let record = readCachedRoR(key);
      const cached = !force && isFresh(record) && !record.manual && record.khata === khata;
      if (!cached) record = await fetchBrowserRoR(source, controller.signal);
      if (controller.signal.aborted) return;
      if (record.khata !== khata) throw new Error(`Bhulekh returned khata ${record.khata} for the requested khata ${khata}.`);
      if (!cached) cacheRoR(key, record);
      display(record, cached ? 'Saved in this browser' : 'Retrieved', record.fetchedAt);
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = `Could not read the requested khata. ${error.message} Open the official RoR to check it.`;
    } finally {
      if (!controller.signal.aborted) {
        submit.disabled = false;
        refresh.hidden = false;
      }
    }
  }

  function display(record, label, timestamp) {
    for (const { plot, kisam, area } of record.rows) {
      const row = body.insertRow();
      for (const value of [plot, kisam || '—', area]) row.insertCell().textContent = value;
    }
    table.hidden = false;
    const date = timestamp ? ` · ${new Date(timestamp).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : '';
    status.textContent = `From Bhulekh RoR · Khata ${record.khata} · ${record.rows.length} plot rows · ${label}${date}.`;
    if (!record.complete) status.textContent += ' Some rows could not be read. Check the official RoR.';
  }

  importFile.addEventListener('change', async () => {
    const file = importFile.files?.[0];
    importFile.value = '';
    if (!file || !getUid()) return;
    reset();
    const controller = new AbortController();
    request = controller;
    status.textContent = 'Reading the saved RoR…';
    try {
      if (file.size > 15 * 1024 * 1024) throw new Error('The file exceeds 15 MB.');
      const html = await file.text();
      if (controller.signal.aborted) return;
      display(parseRoR(html), 'Imported from saved HTML');
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = `Could not read the saved RoR. ${error.message}`;
    }
  });

  function fillOptions(select, placeholder, entries) {
    select.replaceChildren(new Option(placeholder, ''), ...entries.map(([code, label]) => new Option(label, code)));
    select.disabled = entries.length === 0;
  }

  district.addEventListener('change', () => {
    fillOptions(tahasil, 'Select tahasil', district.value ? pilotTahasil : []);
    fillOptions(village, 'Select village', []);
    reset();
  });
  tahasil.addEventListener('change', () => {
    const match = pilotTahasil.find(([code]) => code === tahasil.value);
    fillOptions(village, 'Select village', match?.[2] ?? []);
    reset();
  });
  village.addEventListener('change', reset);
  useMap.addEventListener('change', () => {
    selectors.hidden = useMap.checked;
    reset();
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    void search(false);
  });
  input.addEventListener('input', reset);
  refresh.addEventListener('click', () => void search(true));
  return { mapLocationChanged() { if (useMap.checked) reset(); }, show(visible) { reset(); input.value = ''; section.hidden = !visible; } };
}
