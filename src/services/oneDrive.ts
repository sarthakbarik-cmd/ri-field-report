import { PublicClientApplication } from '@azure/msal-browser';

const clientId = import.meta.env.VITE_ONEDRIVE_CLIENT_ID?.trim();
const scopes = ['Files.ReadWrite.AppFolder'];
const graph = 'https://graph.microsoft.com/v1.0';

export const oneDriveConfigured = Boolean(clientId);

export function createOneDriveConnection() {
  if (!clientId) throw new Error('OneDrive needs a Microsoft application ID before it can be connected.');
  const client = new PublicClientApplication({
    auth: {
      clientId,
      authority: 'https://login.microsoftonline.com/common',
      redirectUri: new URL('./onedrive-auth.html', window.location.href).href,
    },
    cache: { cacheLocation: 'memoryStorage' },
  });
  const ready = client.initialize();
  let account: Awaited<ReturnType<typeof client.acquireTokenPopup>>['account'];
  return {
    async connect() {
      await ready;
      const result = await client.acquireTokenPopup({ scopes, prompt: 'select_account' });
      account = result.account;
      return account.username;
    },
    async upload(name: string, file: File) {
      if (!account) throw new Error('Connect your OneDrive account first.');
      const { accessToken } = await client.acquireTokenSilent({ scopes, account });
      const headers = { Authorization: `Bearer ${accessToken}` };
      const folderResponse = await fetch(`${graph}/me/drive/special/approot`, { headers });
      if (!folderResponse.ok) throw new Error(`OneDrive app folder is unavailable (${folderResponse.status}).`);
      const folder = await folderResponse.json() as { id: string };
      const response = await fetch(`${graph}/me/drive/items/${encodeURIComponent(folder.id)}:/${encodeURIComponent(name)}:/content`, {
        method: 'PUT', headers: { ...headers, 'Content-Type': 'application/pdf' }, body: file,
      });
      if (!response.ok) throw new Error(`OneDrive did not save the PDF (${response.status}).`);
      const item = await response.json() as { id: string; name: string; webUrl: string; parentReference?: { driveId?: string } };
      if (!item.id || !item.webUrl?.startsWith('https://')) throw new Error('OneDrive did not return a file link.');
      return { id: item.id, name: item.name, url: item.webUrl, driveId: item.parentReference?.driveId ?? '', account: account.homeAccountId };
    },
    get accountId() { return account?.homeAccountId; },
  };
}
