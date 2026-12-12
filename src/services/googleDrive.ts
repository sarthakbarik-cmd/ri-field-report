import { GoogleAuthProvider, reauthenticateWithPopup } from 'firebase/auth';
import { auth } from '../lib/firebase';

const api = 'https://www.googleapis.com/drive/v3';
const uploads = 'https://www.googleapis.com/upload/drive/v3';
const folderMime = 'application/vnd.google-apps.folder';

type DriveGrant = { token: string; accountId: string; account: string; expiresAt: number };

const driveSessionKey = (uid: string) => `ri-google-drive-session:${uid}`;

export function clearGoogleDriveSession(uid: string) {
  try { sessionStorage.removeItem(driveSessionKey(uid)); } catch { /* Storage may be blocked. */ }
}

function readDriveGrant(uid: string): DriveGrant | undefined {
  try {
    const stored = sessionStorage.getItem(driveSessionKey(uid));
    if (!stored) return undefined;
    const grant = JSON.parse(stored) as Partial<DriveGrant> | null;
    if (grant?.token && grant.account && grant.accountId && typeof grant.expiresAt === 'number' && grant.expiresAt > Date.now()) {
      return grant as DriveGrant;
    }
    clearGoogleDriveSession(uid);
  } catch { clearGoogleDriveSession(uid); }
}

export function createGoogleDriveConnection(uid: string, onExpired: () => void) {
  let grant = readDriveGrant(uid);
  const folders = new Map<string, string>();

  function signedInUser() {
    const user = auth.currentUser;
    if (!user || user.uid !== uid) throw new Error('Sign in again to use Google Drive.');
    return user;
  }

  async function driveFetch(url: string, options: RequestInit = {}) {
    signedInUser();
    const headers = new Headers(options.headers);
    const active = grant;
    if (!active || active.expiresAt <= Date.now()) expire(active);
    headers.set('Authorization', `Bearer ${active.token}`);
    return fetch(url, { ...options, headers });
  }

  function expire(active = grant): never {
    if (active && readDriveGrant(uid)?.token === active.token) clearGoogleDriveSession(uid);
    grant = undefined;
    onExpired();
    throw new Error('Google Drive access expired. Reconnect in Profile Settings and retry.');
  }

  async function read<T>(response: Response): Promise<T> {
    if (response.status === 401) expire();
    if (!response.ok) {
      const body = await response.json().catch(() => undefined);
      throw new Error(body?.error?.message || `Google Drive request failed (${response.status}).`);
    }
    return response.json() as Promise<T>;
  }

  async function getFolder(folder: 'incoming' | 'dispatch') {
    const cached = folders.get(folder);
    if (cached) return cached;
    const query = new URLSearchParams({
      q: `trashed = false and 'root' in parents and mimeType = '${folderMime}' and appProperties has { key='riFieldReport' and value='${folder}' }`,
      fields: 'files(id)', pageSize: '1',
    });
    const list = await read<{ files: { id: string }[] }>(await driveFetch(`${api}/files?${query}`));
    const folderId = list.files[0]?.id || (await read<{ id: string }>(await driveFetch(`${api}/files?fields=id`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: folder === 'dispatch' ? 'RI Field Report - Dispatch Letters' : 'RI Field Report - Incoming Letters', mimeType: folderMime, appProperties: { riFieldReport: folder } }),
    }))).id;
    folders.set(folder, folderId);
    return folderId;
  }

  return {
    get accountId() { return grant?.accountId ?? ''; },
    get account() { return grant?.account; },
    async connect() {
      const user = signedInUser();
      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      provider.setCustomParameters({ login_hint: user.email ?? '' });
      const result = await reauthenticateWithPopup(user, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) throw new Error('Google did not provide a Drive access token.');
      const googleId = result.user.providerData.find(identity => identity.providerId === 'google.com')?.uid;
      if (!googleId) throw new Error('Could not identify the signed-in Google account.');
      signedInUser();
      grant = {
        token: credential.accessToken, accountId: `google:${googleId}`,
        account: result.user.email ?? 'Google Drive connected',
        // Firebase exposes Google's short-lived token without its expiry timestamp.
        expiresAt: Date.now() + 55 * 60_000,
      };
      try { sessionStorage.setItem(driveSessionKey(uid), JSON.stringify(grant)); } catch { /* Keep the in-memory grant. */ }
      return grant.account;
    },
    async allocateFileId() {
      const result = await read<{ ids: string[] }>(await driveFetch(`${api}/files/generateIds?count=1&space=drive&type=files`));
      if (!result.ids[0]) throw new Error('Google Drive did not reserve a file ID.');
      return result.ids[0];
    },
    async downloadPdf(id: string) {
      const response = await driveFetch(`${api}/files/${encodeURIComponent(id)}?alt=media`);
      if (!response.ok) await read(response);
      return response.blob();
    },
    /**
     * Uploads a new version of a filed PDF. Drive normally deletes old versions
     * after 30 days, so the version being replaced and the new one are both kept
     * forever. Returns the revision IDs so the register can record the change.
     */
    async replacePdf(id: string, file: File): Promise<{ previousRevisionId: string; revisionId: string }> {
      const fileUrl = `${api}/files/${encodeURIComponent(id)}`;
      const before = await read<{ headRevisionId?: string; trashed?: boolean }>(await driveFetch(`${fileUrl}?fields=headRevisionId,trashed`));
      if (before.trashed || !before.headRevisionId) throw new Error('The filed Drive copy is unavailable.');
      await read(await driveFetch(`${fileUrl}/revisions/${encodeURIComponent(before.headRevisionId)}?fields=id,keepForever`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keepForever: true }),
      }));
      const stored = await read<{ id: string; trashed?: boolean; headRevisionId?: string }>(await driveFetch(
        `${uploads}/files/${encodeURIComponent(id)}?uploadType=media&keepRevisionForever=true&fields=id,trashed,headRevisionId`,
        { method: 'PATCH', headers: { 'Content-Type': 'application/pdf' }, body: file },
      ));
      if (stored.id !== id || stored.trashed || !stored.headRevisionId) throw new Error('The updated Drive file is unavailable.');
      return { previousRevisionId: before.headRevisionId, revisionId: stored.headRevisionId };
    },
    async upload(folder: 'incoming' | 'dispatch', id: string, name: string, file: File) {
      const metadata = { id, name, mimeType: 'application/pdf', parents: [await getFolder(folder)] };
      const fields = 'id,name,webViewLink,trashed';
      let response: Response;
      if (file.size > 5 * 1024 * 1024) {
        response = await driveFetch(`${uploads}/files?uploadType=resumable&fields=${fields}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Upload-Content-Type': 'application/pdf', 'X-Upload-Content-Length': String(file.size) },
          body: JSON.stringify(metadata),
        });
        if (response.ok) {
          const location = response.headers.get('Location');
          if (!location || new URL(location).origin !== new URL(uploads).origin) throw new Error('Google Drive did not provide a secure upload location.');
          response = await driveFetch(location, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file });
        }
      } else {
        const boundary = `ri-${crypto.randomUUID()}`;
        const body = new Blob([
          `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
          `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`, file, `\r\n--${boundary}--\r\n`,
        ]);
        response = await driveFetch(`${uploads}/files?uploadType=multipart&fields=${fields}`, {
          method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body,
        });
      }
      const stored = await read<{ id: string; name: string; webViewLink?: string; trashed?: boolean }>(
        response.status === 409 ? await driveFetch(`${api}/files/${encodeURIComponent(id)}?fields=${fields}`) : response,
      );
      if (stored.id !== id || stored.trashed) throw new Error('The saved Drive file is unavailable.');
      return {
        id, name: stored.name, url: stored.webViewLink || `https://drive.google.com/open?id=${encodeURIComponent(id)}`,
        driveId: '', account: grant?.accountId ?? '', provider: 'google-drive' as const,
      };
    },
  };
}
