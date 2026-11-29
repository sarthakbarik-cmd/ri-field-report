import { setupKhataLookup } from './khata-lookup.js';
import { resetRoR, selectRoR } from './verify-ror.js';
import { onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth, googleProvider } from '../src/lib/firebase';

const signIn = document.querySelector('#signIn');
const lookup = httpsCallable(getFunctions(app, 'asia-south1'), 'bhunakshaLookup', { timeout: 57000 });
const form = document.querySelector('#plotLookup');
const locations = Array.from(form.querySelectorAll('select'));
const button = form.querySelector('button');
const status = document.querySelector('#status');
const particulars = document.querySelector('#particulars');
const defaults = ['7', '3']; // Kendujhar, Champua
let operation = 0;
const khataLookup = setupKhataLookup(
  () => locations.map(select => select.value),
  () => auth.currentUser?.uid ?? (import.meta.env.DEV ? 'local-dev' : null),
);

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
  resetRoR();
  button.disabled = true;
  khataLookup.mapLocationChanged();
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
  resetRoR();
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  activeRequest?.abort();
  activeRequest = new AbortController();
  const current = ++operation;
  const plot = document.querySelector('#plot').value.trim();
  particulars.hidden = true;
  resetRoR();
  button.disabled = true;
  status.textContent = 'Looking up the plot…';
  try {
    const codes = locations.map(select => select.value);
    const record = await read('plot', { levels: codes.join(','), plot, verifyRoR: true }, activeRequest.signal);
    if (current !== operation || plot !== document.querySelector('#plot').value.trim()) return;
    document.querySelector('#occupiedArea').value = '';
    document.querySelector('#kisam').value = '';
    document.querySelector('#khata').value = record.khata ?? '';
    document.querySelector('#fullArea').value = record.fullArea ?? '';
    // The existing callable returns the BhuNaksha details under the legacy key.
    selectRoR(record, codes, auth.currentUser?.uid ?? 'local-dev', signal =>
      read('plot', { levels: codes.join(','), plot, verifyRoR: true, refreshRoR: true }, signal));
    particulars.hidden = false;
    status.textContent = 'Enter the occupied area measured in the field.';
  } catch (error) {
    if (current === operation) status.textContent = error.message;
  } finally {
    if (current === operation) button.disabled = false;
  }
});

if (import.meta.env.DEV) {
  khataLookup.show(true);
  loadLocations(0, true);
} else {
  onAuthStateChanged(auth, user => {
    signIn.hidden = Boolean(user);
    form.hidden = !user;
    khataLookup.show(Boolean(user));
    activeRequest?.abort();
    operation++;
    resetRoR();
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
