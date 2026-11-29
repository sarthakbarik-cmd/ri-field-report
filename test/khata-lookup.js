import { bhulekhRoRSource, cacheRoR, fetchBrowserRoR, isFresh, normalizeNumber, readCachedRoR, rorCacheKey } from '../src/utils/bhulekhRor.js';

import { districts, fetchBhulekhLocations } from '../src/utils/bhulekhLocations.js';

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
