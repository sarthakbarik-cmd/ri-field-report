import { bhulekhRoRSource, cacheRoR, fetchBrowserRoR, isFresh, normalizeNumber, readCachedRoR, rorCacheKey } from '../src/utils/bhulekhRor.js';

// District codes and labels from the public RoRView.aspx dropdown.
const districts = [
  ['14', 'ଅନୁଗୋଳ'], ['3', 'କଟକ'], ['10', 'କନ୍ଧମାଳ'], ['6', 'କଳାହାଣ୍ଡି'],
  ['7', 'କେନ୍ଦୁଝର'], ['19', 'କେନ୍ଦ୍ରାପଡ଼ା'], ['8', 'କୋରାପୁଟ'], ['20', 'ଖୋର୍ଦ୍ଧା'],
  ['5', 'ଗଂଜାମ'], ['24', 'ଗଜପତି'], ['17', 'ଜଗତସିଂହପୁର'], ['30', 'ଝାରସୁଗୁଡ଼ା'],
  ['4', 'ଢ଼େଙ୍କାନାଳ'], ['29', 'ଦେବଗଡ଼'], ['21', 'ନୂଆପଡ଼ା'], ['26', 'ନବରଂଗପୁର'],
  ['22', 'ନୟାଗଡ଼'], ['11', 'ପୁରୀ'], ['15', 'ବରଗଡ଼'], ['2', 'ବଲାଙ୍ଗିର'],
  ['1', 'ବାଲେଶ୍ଵର'], ['28', 'ବୌଦ୍ଧ'], ['16', 'ଭଦ୍ରକ'], ['9', 'ମୟୂରଭଞ୍ଜ'],
  ['25', 'ମାଲକାନଗିରି'], ['18', 'ଯାଜପୁର'], ['27', 'ରାୟଗଡ଼ା'], ['13', 'ସୁନ୍ଦରଗଡ଼'],
  ['23', 'ସୁବର୍ଣ୍ଣପୁର'], ['12', 'ସମ୍ବଲପୁର'],
];

export async function fetchBhulekhLocations(dCode, tCode, signal) {
  const operation = tCode ? 'VillagesUnicode' : 'TahasilsUnicode';
  const query = new URLSearchParams(tCode ? { dCode, tCode } : { dCode });
  const response = await fetch(`https://bhulekh.ori.nic.in/bhulekhservice.asmx/${operation}?${query}`, {
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (!response.ok) throw new Error(`Bhulekh returned HTTP ${response.status}.`);
  const xml = new DOMParser().parseFromString(await response.text(), 'application/xml');
  const options = Array.from(xml.querySelectorAll('NewDataSet > Table'), row => [
    row.querySelector('code')?.textContent.trim(),
    row.querySelector('oname')?.textContent.trim(),
  ]).filter(([code, label]) => /^\d+$/.test(code ?? '') && label);
  if (!options.length) throw new Error('Bhulekh returned no location options.');
  return options;
}

export function setupKhataLookup(getUid) {
  const section = document.querySelector('#khataLookup');
  const form = section.querySelector('form');
  const input = form.querySelector('input');
  const submit = form.querySelector('button');
  const refresh = section.querySelector('#refreshKhata');
  const status = section.querySelector('#khataStatus');
  const link = section.querySelector('#khataSource');
  const table = section.querySelector('table');
  const body = table.querySelector('tbody');
  const district = section.querySelector('#bhulekhDistrict');
  const tahasil = section.querySelector('#bhulekhTahasil');
  const village = section.querySelector('#bhulekhVillage');
  const locationStatus = section.querySelector('#bhulekhLocationStatus');
  const retryLocations = section.querySelector('#retryBhulekhLocations');
  let request;
  let locationRequest;
  fillOptions(district, 'Select district', districts);

  function reset() {
    request?.abort();
    submit.disabled = false;
    refresh.hidden = link.hidden = table.hidden = true;
    status.textContent = '';
    body.replaceChildren();
  }

  async function search(force) {
    reset();
    const codes = [district.value, tahasil.value, '', village.value];
    const uid = getUid();
    const khata = normalizeNumber(input.value);
    if (!uid || !district.value || !tahasil.value || !village.value) {
      status.textContent = 'Choose the Bhulekh district, tahasil, and village.';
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

  function fillOptions(select, placeholder, entries) {
    select.replaceChildren(new Option(placeholder, ''), ...entries.map(([code, label]) => new Option(label, code)));
    select.disabled = entries.length === 0;
  }

  async function loadLocations(loadVillages) {
    locationRequest?.abort();
    const controller = new AbortController();
    locationRequest = controller;
    reset();
    fillOptions(village, 'Select village', []);
    if (!loadVillages) fillOptions(tahasil, 'Select tahasil', []);
    retryLocations.hidden = true;
    locationStatus.textContent = '';
    if (!getUid() || !district.value || (loadVillages && !tahasil.value)) return;
    const label = loadVillages ? 'villages' : 'tahasils';
    locationStatus.textContent = `Loading ${label} from Bhulekh…`;
    try {
      const options = await fetchBhulekhLocations(district.value, loadVillages ? tahasil.value : '', controller.signal);
      if (controller.signal.aborted) return;
      if (loadVillages) fillOptions(village, 'Select village', options);
      else fillOptions(tahasil, 'Select tahasil', options);
      locationStatus.textContent = '';
    } catch (error) {
      if (controller.signal.aborted) return;
      locationStatus.textContent = `Could not load ${label}. ${error.message}`;
      retryLocations.hidden = false;
    }
  }

  district.addEventListener('change', () => void loadLocations(false));
  tahasil.addEventListener('change', () => void loadLocations(true));
  village.addEventListener('change', reset);
  retryLocations.addEventListener('click', () => void loadLocations(Boolean(tahasil.value)));

  form.addEventListener('submit', event => {
    event.preventDefault();
    void search(false);
  });
  input.addEventListener('input', reset);
  refresh.addEventListener('click', () => void search(true));
  return {
    show(visible) {
      locationRequest?.abort();
      reset();
      district.value = '';
      fillOptions(tahasil, 'Select tahasil', []);
      fillOptions(village, 'Select village', []);
      locationStatus.textContent = '';
      retryLocations.hidden = true;
      input.value = '';
      section.hidden = !visible;
    },
  };
}
