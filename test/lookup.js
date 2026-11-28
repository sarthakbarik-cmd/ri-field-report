import { onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth, googleProvider } from '../src/lib/firebase';

const signIn = document.querySelector('#signIn');
const lookup = httpsCallable(getFunctions(app, 'asia-south1'), 'bhunakshaLookup', { timeout: 42000 });
const form = document.querySelector('form');
const locations = Array.from(form.querySelectorAll('select'));
const button = form.querySelector('button');
const status = document.querySelector('#status');
const particulars = document.querySelector('#particulars');
const defaults = ['7', '3']; // Kendujhar, Champua
let operation = 0;

async function read(action, parameters, signal) {
  if (import.meta.env.DEV) {
    const response = await fetch(`/api/test/bhunaksha/${action}?${new URLSearchParams(parameters)}`, { signal });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Lookup failed.');
    return data;
  }
  const result = await lookup({ action, ...parameters });
  signal.throwIfAborted();
  return result.data;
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
    status.textContent = button.disabled ? 'Choose a village.' : 'Enter a plot number to look up its particulars.';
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
    const codes = locations.map(select => select.value);
    const record = await read('plot', { levels: codes.join(','), plot }, activeRequest.signal);
    if (current !== operation || plot !== document.querySelector('#plot').value.trim()) return;
    document.querySelector('#occupiedArea').value = '';
    document.querySelector('#kisam').value = '';
    document.querySelector('#khata').value = record.khata ?? '';
    document.querySelector('#fullArea').value = record.fullArea ?? '';
    // The existing callable returns the BhuNaksha details under the legacy key.
    document.querySelector('#tenantDetails').value = record.kisam || 'No details returned.';
    const [DistCode, TehCode, , VillCode] = codes;
    for (const [id, type] of [['rorFront', 'front'], ['rorBack', 'back']]) {
      const link = document.getElementById(id);
      link.hidden = !record.khata;
      link.removeAttribute('href');
      if (record.khata) {
        const query = new URLSearchParams({ DistCode, TehCode, VillCode, KhataNo: record.khata, type });
        link.href = `https://bhulekh.ori.nic.in/ViewRoR.aspx?${query}`;
      }
    }
    document.querySelector('#rorUnavailable').hidden = Boolean(record.khata);
    particulars.hidden = false;
    status.textContent = 'Review the fetched particulars, then use Bhulekh RoR to verify the kisam.';
  } catch (error) {
    if (current === operation) status.textContent = error.message;
  } finally {
    if (current === operation) button.disabled = false;
  }
});

if (import.meta.env.DEV) {
  loadLocations(0, true);
} else {
  onAuthStateChanged(auth, user => {
    signIn.hidden = Boolean(user);
    form.hidden = !user;
    activeRequest?.abort();
    if (user) loadLocations(0, true);
  });
  signIn.addEventListener('click', async () => {
    signIn.disabled = true;
    try {
      await signInWithPopup(auth, googleProvider);
    } catch {
      form.hidden = false;
      status.textContent = 'Google sign-in could not complete. Try signing in again.';
    } finally {
      signIn.disabled = false;
    }
  });
}
