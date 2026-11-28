const form = document.querySelector('form');
const locations = Array.from(form.querySelectorAll('select'));
const button = form.querySelector('button');
const status = document.querySelector('#status');
const particulars = document.querySelector('#particulars');
const defaults = ['7', '3']; // Kendujhar, Champua
let operation = 0;

async function read(action, parameters, signal) {
  const response = await fetch(`/api/test/bhunaksha/${action}?${new URLSearchParams(parameters)}`, { signal });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Live lookup requires the RI Field Report backend on this host. The verified sample is below.');
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Lookup failed.');
  return data;
}

let activeRequest;
async function loadLocations(start, useDefaults = false) {
  activeRequest?.abort();
  activeRequest = new AbortController();
  const { signal } = activeRequest;
  const current = ++operation;
  particulars.hidden = true;
  button.disabled = true;
  locations.slice(start).forEach(select => {
    select.replaceChildren(new Option('Select…', ''));
    select.disabled = true;
  });
  status.textContent = 'Loading official locations…';
  try {
    for (let index = start; index < locations.length; index++) {
      const codes = locations.slice(0, index).map(select => select.value);
      if (codes.some(code => !code)) break;
      const options = await read('locations', { levels: codes.join(',') }, signal);
      if (current !== operation) return;
      const select = locations[index];
      for (const { name, code } of options) select.add(new Option(name, code));
      select.disabled = false;
      if (useDefaults && options.some(option => option.code === defaults[index])) select.value = defaults[index];
      else if (options.length === 1) select.value = options[0].code;
      if (!select.value) break;
    }
    button.disabled = locations.some(select => !select.value);
    status.textContent = button.disabled ? 'Choose a location and map sheet.' : 'Enter a plot number to look up its particulars.';
  } catch (error) {
    if (current === operation) status.textContent = error.message;
  }
}

locations.forEach((select, index) => select.addEventListener('change', () => loadLocations(index + 1)));
document.querySelector('#plot').addEventListener('input', () => {
  particulars.hidden = true;
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  activeRequest?.abort();
  activeRequest = new AbortController();
  const current = ++operation;
  const plot = document.querySelector('#plot').value.trim();
  particulars.hidden = true;
  button.disabled = true;
  status.textContent = 'Looking up the plot…';
  try {
    const record = await read('plot', { levels: locations.map(select => select.value).join(','), plot }, activeRequest.signal);
    if (current !== operation || plot !== document.querySelector('#plot').value.trim()) return;
    document.querySelector('#occupiedArea').value = '';
    for (const key of ['khata', 'kisam', 'fullArea']) document.getElementById(key).value = record[key];
    particulars.hidden = false;
    status.textContent = 'Review the returned particulars. Enter the occupied area from your field inspection.';
  } catch (error) {
    if (current === operation) status.textContent = error.message;
  } finally {
    if (current === operation) button.disabled = false;
  }
});

loadLocations(0, true);
