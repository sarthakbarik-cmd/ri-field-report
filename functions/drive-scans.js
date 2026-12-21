import { createHash } from 'node:crypto';

/**
 * Scans of incoming letters in the RI's own Google Drive. The RI connects once (permission: only files this app
 * creates); the server keeps the connection, so there is no reconnecting. Each scan is saved under
 * "RI Office / Incoming letters / <year>" and opens with its link, without sign-in, until the RI stops the link.
 */

export const MAX_SCAN_BYTES = 7 * 1024 * 1024;
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder';
const MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

export class DriveError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Where the connection is kept: a collection the app itself cannot read or write. */
const connectionRef = (db, uid) => db.collection('driveConnections').doc(createHash('sha256').update(uid).digest('hex').slice(0, 40));
/** What the app may see: connected or not, and the Drive account's address. */
const statusRef = (appDb, uid) => appDb.doc(`users/${uid}/preferences/drive`);
const letterRef = (appDb, uid, id) => appDb.doc(`users/${uid}/incomingLetters/${id}`);

async function googleJson(response, what) {
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body;
  // Google's short error name only (e.g. invalid_client, invalid_grant); never tokens or secrets.
  const reason = typeof body?.error === 'string' ? body.error : String(body?.error?.status ?? body?.error?.code ?? '');
  console.warn('Google refused a Drive request', { what, status: response.status, reason: reason.slice(0, 60),
    detail: String(body?.error_description ?? body?.error?.message ?? '').slice(0, 160) });
  if (reason === 'invalid_client' || reason === 'unauthorized_client') {
    throw new DriveError('failed-precondition', `The app's Google Drive key on the server is not accepted by Google (${reason}). The key needs to be set again.`);
  }
  if (reason === 'redirect_uri_mismatch') throw new DriveError('failed-precondition', 'Google refused this website for Drive (redirect_uri_mismatch).');
  if (response.status === 400 && reason === 'invalid_grant') throw new DriveError('failed-precondition', 'reconnect');
  if (response.status === 401) throw new DriveError('failed-precondition', 'reconnect');
  if (response.status === 403 && /storageQuota|quotaExceeded/i.test(JSON.stringify(body))) throw new DriveError('resource-exhausted', 'Your Google Drive is full. Free some space, then retry.');
  if (response.status === 404) throw new DriveError('not-found', `${what}: not found in Drive.`);
  throw new DriveError('unavailable', `Google Drive could not ${what} (${response.status}). The scan will be retried.`);
}

/** Exchanges the one-time code from "Connect Google Drive" for a lasting connection. */
export async function connect({ uid, code, clientId, clientSecret: rawSecret, db, appDb, fetchImpl = fetch }) {
  const clientSecret = String(rawSecret ?? '').trim();
  if (typeof code !== 'string' || !code || code.length > 2048) throw new DriveError('invalid-argument', 'The Drive permission was not received. Try Connect again.');
  const tokens = await googleJson(await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: clientId, client_secret: clientSecret, redirect_uri: 'postmessage', grant_type: 'authorization_code' }),
  }), 'connect').catch(error => {
    throw error instanceof DriveError && error.message === 'reconnect' ? new DriveError('invalid-argument', 'Google did not accept the Drive permission (invalid_grant). Try Connect again.') : error;
  });
  if (!String(tokens.scope ?? '').split(' ').includes(SCOPE)) throw new DriveError('permission-denied', 'Drive permission was not given. Tick the Google Drive box when connecting.');
  if (!tokens.refresh_token) {
    // Google gives a lasting connection only the first time; an old permission is removed so the next try gets one.
    await revoke(tokens.access_token, fetchImpl);
    throw new DriveError('failed-precondition', 'Google did not give a lasting connection. Press Connect Google Drive once more.');
  }
  const about = await googleJson(await fetchImpl('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  }), 'read the account');
  const email = String(about?.user?.emailAddress ?? '').slice(0, 200);
  const old = await connectionRef(db, uid).get();
  if (old.exists && old.get('refreshToken')) await revoke(old.get('refreshToken'), fetchImpl);
  await connectionRef(db, uid).set({ refreshToken: tokens.refresh_token, email, folders: {}, connectedAt: new Date().toISOString() });
  await statusRef(appDb, uid).set({ connected: true, email, connectedAt: new Date().toISOString(), problem: '' });
  return { email };
}

async function revoke(token, fetchImpl) {
  if (!token) return;
  await fetchImpl('https://oauth2.googleapis.com/revoke', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token }),
  }).catch(() => undefined);
}

export async function disconnect({ uid, db, appDb, fetchImpl = fetch }) {
  const stored = await connectionRef(db, uid).get();
  if (stored.exists) await revoke(stored.get('refreshToken'), fetchImpl);
  await connectionRef(db, uid).delete();
  await statusRef(appDb, uid).set({ connected: false, email: '', problem: '', disconnectedAt: new Date().toISOString() });
  return { ok: true };
}

/** A short-lived Drive key from the kept connection; a connection Google no longer accepts asks the RI to reconnect. */
async function session({ uid, clientId, clientSecret: rawSecret, db, appDb, fetchImpl }) {
  const clientSecret = String(rawSecret ?? '').trim();
  const stored = await connectionRef(db, uid).get();
  if (!stored.exists || !stored.get('refreshToken')) throw new DriveError('failed-precondition', 'Connect Google Drive first. The scan is kept on this device until then.');
  try {
    const tokens = await googleJson(await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ refresh_token: stored.get('refreshToken'), client_id: clientId, client_secret: clientSecret, grant_type: 'refresh_token' }),
    }), 'connect');
    const call = async (url, init = {}, what = 'save the scan') => googleJson(await fetchImpl(url, {
      ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${tokens.access_token}` },
    }), what);
    return { call, stored };
  } catch (error) {
    if (error instanceof DriveError && error.message === 'reconnect') {
      await statusRef(appDb, uid).set({ connected: false, problem: 'reconnect' }, { merge: true });
      throw new DriveError('failed-precondition', 'Google Drive needs to be connected again. The scan is kept on this device until then.');
    }
    throw error;
  }
}

const quoted = text => `'${String(text).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** "RI Office / Incoming letters / <year>", made once and remembered. */
async function yearFolder(call, stored, year) {
  const folders = { ...(stored.get('folders') ?? {}) };
  const ensure = async (key, name, parent) => {
    if (folders[key]) {
      const found = await call(`https://www.googleapis.com/drive/v3/files/${folders[key]}?fields=id,trashed`, {}, 'find the folder').catch(() => null);
      if (found && !found.trashed) return folders[key];
    }
    const query = `name = ${quoted(name)} and mimeType = '${FOLDER}' and trashed = false and ${quoted(parent)} in parents`;
    const list = await call(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id)&pageSize=1`, {}, 'find the folder');
    folders[key] = list.files?.[0]?.id ?? (await call('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
    }, 'make the folder')).id;
    return folders[key];
  };
  const root = await ensure('root', 'RI Office', 'root');
  const incoming = await ensure('incoming', 'Incoming letters', root);
  const id = await ensure(`year${year}`, String(year), incoming);
  await stored.ref.set({ folders }, { merge: true });
  return id;
}

async function share(call, fileId) {
  await call(`https://www.googleapis.com/drive/v3/files/${fileId}/permissions?fields=id`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'anyone', role: 'reader', allowFileDiscovery: false }),
  }, 'share the scan');
}

/** Checks a scan sent from the app: a PDF or photo of an inward letter, within the size limit. */
export function checkScan(data) {
  const { letterId, mimeType, base64 } = data ?? {};
  if (typeof letterId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(letterId)) throw new DriveError('invalid-argument', 'Unknown letter.');
  if (!MIME_TYPES.has(mimeType) || typeof base64 !== 'string' || !base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new DriveError('invalid-argument', 'The scan must be a PDF or a photo.');
  }
  if (Math.floor(base64.length * 3 / 4) > MAX_SCAN_BYTES) throw new DriveError('invalid-argument', 'The scan is too large.');
  return { letterId, mimeType, base64 };
}

const fileName = (letter, mimeType) => {
  const inward = letter.inward ? `Inward ${letter.inward.number}-${letter.inward.year}` : 'Inward letter';
  const from = [letter.sender, letter.reference].map(value => String(value ?? '').replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim()).filter(Boolean).join(' ').slice(0, 80);
  const extension = mimeType === 'application/pdf' ? 'pdf' : mimeType.split('/')[1].replace('jpeg', 'jpg');
  return `${inward}${from ? ` · ${from}` : ''}.${extension}`;
};

/** Saves a letter's scan to Drive, makes its view link, and records both on the letter. */
export async function saveScan({ uid, data, clientId, clientSecret, db, appDb, fetchImpl = fetch }) {
  const { letterId, mimeType, base64 } = checkScan(data);
  const letter = await letterRef(appDb, uid, letterId).get();
  if (!letter.exists) throw new DriveError('not-found', 'This letter is no longer in the register.');
  if (letter.get('scan')?.fileId) return letter.get('scan');
  const { call, stored } = await session({ uid, clientId, clientSecret, db, appDb, fetchImpl });
  const year = letter.get('inward')?.year ?? new Date().getFullYear();
  const parent = await yearFolder(call, stored, year);
  const name = fileName(letter.data(), mimeType);
  const boundary = `ri${createHash('sha256').update(letterId + Date.now()).digest('hex').slice(0, 24)}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parent] })}\r\n--${boundary}\r\ncontent-type: ${mimeType}\r\n\r\n`),
    Buffer.from(base64, 'base64'),
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const file = await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink,size', {
    method: 'POST', headers: { 'content-type': `multipart/related; boundary=${boundary}` }, body,
  });
  await share(call, file.id);
  const scan = { fileId: file.id, url: file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`, name, mimeType,
    size: Number(file.size) || body.length, shared: true, savedAt: new Date().toISOString() };
  await letterRef(appDb, uid, letterId).set({ scan }, { merge: true });
  return scan;
}

/** "Stop link" turns the view link off; "New link" makes a fresh copy with a new link and removes the old file. */
export async function changeLink({ uid, data, clientId, clientSecret, db, appDb, fetchImpl = fetch }) {
  const letterId = String(data?.letterId ?? '');
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(letterId) || !['stop', 'new'].includes(data?.change)) throw new DriveError('invalid-argument', 'Unknown request.');
  const letter = await letterRef(appDb, uid, letterId).get();
  const scan = letter.exists ? letter.get('scan') : undefined;
  if (!scan?.fileId) throw new DriveError('not-found', 'This letter has no scan in Drive.');
  const { call } = await session({ uid, clientId, clientSecret, db, appDb, fetchImpl });
  if (data.change === 'stop') {
    const list = await call(`https://www.googleapis.com/drive/v3/files/${scan.fileId}/permissions?fields=permissions(id,type)`, {}, 'read the link');
    for (const permission of list.permissions ?? []) {
      if (permission.type === 'anyone') await call(`https://www.googleapis.com/drive/v3/files/${scan.fileId}/permissions/${permission.id}`, { method: 'DELETE' }, 'stop the link')
        .catch(error => { if (!(error instanceof SyntaxError)) throw error; });
    }
    const next = { ...scan, shared: false };
    await letter.ref.set({ scan: next }, { merge: true });
    return next;
  }
  const copy = await call(`https://www.googleapis.com/drive/v3/files/${scan.fileId}/copy?fields=id,webViewLink`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: scan.name }),
  }, 'make a new link');
  await share(call, copy.id);
  await call(`https://www.googleapis.com/drive/v3/files/${scan.fileId}`, { method: 'DELETE' }, 'remove the old link').catch(() => undefined);
  const next = { ...scan, fileId: copy.id, url: copy.webViewLink ?? `https://drive.google.com/file/d/${copy.id}/view`, shared: true, linkedAt: new Date().toISOString() };
  await letter.ref.set({ scan: next }, { merge: true });
  return next;
}
