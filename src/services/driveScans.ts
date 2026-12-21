import { doc, onSnapshot } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, db } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';

/**
 * Incoming-letter scans in the RI's own Google Drive (3e). The RI connects once; the server keeps the connection.
 * A scan is saved on the device first and sent to Drive from there, so nothing is lost when Drive or the network
 * is down: it waits ("Scan waiting for Drive") and is sent again later.
 */

export type DriveStatus = { connected: boolean; email?: string; problem?: string };
export type LetterScan = { fileId: string; url: string; name: string; mimeType: string; size: number; shared: boolean; savedAt: string };
export type WaitingScan = { letterId: string; uid: string; blob: Blob; mimeType: string; label: string; addedAt: string; lastError?: string };

const call = httpsCallable<Record<string, unknown>, unknown>(getFunctions(app, 'asia-south1'), 'driveScans', { timeout: 130_000 });

function driveError(error: unknown) {
  const code = String((error as { code?: string }).code ?? '');
  const message = error instanceof Error ? error.message : String(error);
  if (code === 'functions/not-found' && /^not[- ]found$/i.test(message)) return Object.assign(new Error('Google Drive saving is not set up yet.'), { code });
  return Object.assign(new Error(message || 'Google Drive could not be reached.'), { code });
}

export function watchDriveStatus(uid: string, receive: (status: DriveStatus) => void, fail: (error: Error) => void) {
  return onSnapshot(doc(db, 'users', uid, 'preferences', 'drive'), snapshot => receive({ connected: false, ...(snapshot.data() ?? {}) } as DriveStatus), fail);
}

type CodeClient = { requestCode: () => void };
type GoogleAccounts = { accounts: { oauth2: { initCodeClient: (config: Record<string, unknown>) => CodeClient } } };
let gis: Promise<GoogleAccounts> | undefined;
function loadGoogle() {
  const w = window as unknown as { google?: GoogleAccounts };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  gis ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => w.google?.accounts?.oauth2 ? resolve(w.google) : reject(new Error('Google sign-in did not load.'));
    script.onerror = () => { gis = undefined; reject(new Error('Google sign-in could not be loaded. Check the connection and try again.')); };
    document.head.append(script);
  });
  return gis;
}

/** "Connect Google Drive": Google asks once for permission to the files this app makes; the server keeps it. */
export async function connectDrive(loginHint?: string) {
  const google = await loadGoogle();
  const code = await new Promise<string>((resolve, reject) => {
    google.accounts.oauth2.initCodeClient({
      client_id: (firebaseConfig as { oAuthClientId?: string }).oAuthClientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      ux_mode: 'popup',
      ...(loginHint ? { login_hint: loginHint } : {}),
      callback: (response: { code?: string; error?: string }) => response.code ? resolve(response.code)
        : reject(new Error(response.error === 'access_denied' ? 'Drive permission was not given.' : 'Google Drive was not connected.')),
      error_callback: (error: { type?: string }) => reject(new Error(error?.type === 'popup_closed' ? 'The Google window was closed before connecting.'
        : 'The Google window could not open. Allow pop-ups for this site and try again.')),
    }).requestCode();
  });
  try {
    return (await call({ action: 'connect', code })).data as { email: string };
  } catch (error) {
    throw driveError(error);
  }
}

export async function disconnectDrive() {
  try { await call({ action: 'disconnect' }); } catch (error) { throw driveError(error); }
}

export async function changeScanLink(letterId: string, action: 'stop' | 'new') {
  try { return (await call({ action: 'link', letterId, change: action })).data as LetterScan; } catch (error) { throw driveError(error); }
}

// --- Scans waiting on this device ---

const DB = 'ri-drive-scans';
function openStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('waiting', { keyPath: 'letterId' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('This device cannot keep the scan.'));
  });
}
async function inStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const database = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(database.transaction('waiting', mode).objectStore('waiting'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('This device cannot keep the scan.'));
    });
  } finally {
    database.close();
  }
}
const changed = () => window.dispatchEvent(new Event('ri-scans-changed'));

export async function waitingScans(uid: string) {
  return (await inStore<WaitingScan[]>('readonly', store => store.getAll() as IDBRequest<WaitingScan[]>)).filter(item => item.uid === uid)
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt));
}
export function onScansChanged(listener: () => void) {
  window.addEventListener('ri-scans-changed', listener);
  return () => window.removeEventListener('ri-scans-changed', listener);
}

/** The scan kept in Drive: small files as they are, larger ones redrawn to a light grayscale PDF (about 300 KB a page). */
export async function prepareScan(file: File) {
  const ok = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.type);
  if (ok && file.size <= 600 * 1024) return { blob: file as Blob, mimeType: file.type };
  const { shrinkLetterCopy } = await import('../utils/letterCopy');
  return { blob: new Blob([await shrinkLetterCopy(file)], { type: 'application/pdf' }), mimeType: 'application/pdf' };
}

/** Keeps a letter's scan on this device and tries to send it to Drive at once. */
export async function keepScan(uid: string, letterId: string, file: File, label: string) {
  const { blob, mimeType } = await prepareScan(file);
  await inStore('readwrite', store => store.put({ letterId, uid, blob, mimeType, label, addedAt: new Date().toISOString() } satisfies WaitingScan));
  changed();
  return sendWaitingScans(uid);
}

export async function forgetScan(letterId: string) {
  await inStore('readwrite', store => store.delete(letterId));
  changed();
}

let sending: Promise<{ sent: number; waiting: number; error?: string }> | undefined;
/** Sends the scans waiting on this device; each one stays until Drive has it. */
export function sendWaitingScans(uid: string) {
  sending ??= (async () => {
    let sent = 0;
    let error: string | undefined;
    for (const item of await waitingScans(uid)) {
      try {
        const bytes = new Uint8Array(await item.blob.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        await call({ action: 'save', letterId: item.letterId, mimeType: item.mimeType, base64: btoa(binary) });
        await inStore('readwrite', store => store.delete(item.letterId));
        sent++;
      } catch (failure) {
        const problem = driveError(failure);
        error = problem.message;
        if ((problem as { code?: string }).code === 'functions/not-found' && /no longer in the register/i.test(problem.message)) {
          await inStore('readwrite', store => store.delete(item.letterId));
          continue;
        }
        await inStore('readwrite', store => store.put({ ...item, lastError: problem.message }));
        // Not connected, or Drive is down: the rest would fail the same way.
        if (/failed-precondition|unavailable|resource-exhausted|internal|deadline/.test(String((problem as { code?: string }).code))) break;
      }
    }
    changed();
    return { sent, waiting: (await waitingScans(uid)).length, ...(error ? { error } : {}) };
  })().finally(() => { sending = undefined; });
  return sending;
}
