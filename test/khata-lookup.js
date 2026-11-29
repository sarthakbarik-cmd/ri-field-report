import { bhulekhRoRSource, cacheRoR, fetchBrowserRoR, isFresh, normalizeNumber, readCachedRoR, rorCacheKey } from '../src/utils/bhulekhRor.js';

export function setupKhataLookup(getCodes, getUid) {
  const section = document.querySelector('#khataLookup');
  const form = section.querySelector('form');
  const input = form.querySelector('input');
  const submit = form.querySelector('button');
  const refresh = section.querySelector('#refreshKhata');
  const status = section.querySelector('#khataStatus');
  const link = section.querySelector('#khataSource');
  const table = section.querySelector('table');
  const body = table.querySelector('tbody');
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
    const codes = getCodes();
    const uid = getUid();
    const khata = normalizeNumber(input.value);
    if (!uid || codes.length !== 4 || codes.some(code => !code)) {
      status.textContent = 'Choose the district, tahasil, RI circle and village above.';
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
      for (const { plot, kisam, area } of record.rows) {
        const row = body.insertRow();
        for (const value of [plot, kisam || '—', area]) row.insertCell().textContent = value;
      }
      table.hidden = false;
      const date = new Date(record.fetchedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
      status.textContent = `From Bhulekh RoR · Khata ${khata} · ${record.rows.length} plot rows · ${cached ? 'Saved in this browser · ' : ''}Retrieved ${date} IST.`;
      if (!record.complete) status.textContent += ' Some rows could not be read. Check the official RoR.';
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = `Could not read the requested khata. ${error.message} Open the official RoR to check it.`;
    } finally {
      if (!controller.signal.aborted) {
        submit.disabled = false;
        refresh.hidden = false;
      }
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    void search(false);
  });
  input.addEventListener('input', reset);
  refresh.addEventListener('click', () => void search(true));
  return { reset, show(visible) { reset(); input.value = ''; section.hidden = !visible; } };
}
