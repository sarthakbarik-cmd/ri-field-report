import { useEffect, useState } from 'react';
import { connectDrive, disconnectDrive, keepScan, onScansChanged, sendWaitingScans, waitingScans, watchDriveStatus } from '../../../services/driveScans';
import type { DriveStatus, WaitingScan } from '../../../services/driveScans';
import { panel, plain, strong } from './styles';
import type { T } from './styles';

/** Scans in Google Drive: the connection, and scans still waiting on this device. */
export function useDriveScans(uid: string, t: T) {
  const [status, setStatus] = useState<DriveStatus>();
  const [waiting, setWaiting] = useState<WaitingScan[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => watchDriveStatus(uid, setStatus, () => setStatus({ connected: false })), [uid]);
  useEffect(() => {
    const refresh = () => void waitingScans(uid).then(setWaiting, () => setWaiting([]));
    refresh();
    const stop = onScansChanged(refresh);
    const retry = () => void sendWaitingScans(uid).catch(() => undefined);
    window.addEventListener('online', retry);
    return () => { stop(); window.removeEventListener('online', retry); };
  }, [uid]);
  // Once connected (and whenever the screen opens), waiting scans are sent.
  useEffect(() => {
    if (status?.connected) void sendWaitingScans(uid).then(result => result.sent && setNote(t(`${result.sent} scan(s) saved to Google Drive.`, `${result.sent}ଟି ସ୍କାନ Google Driveରେ ସଂରକ୍ଷିତ।`)), () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, status?.connected]);

  async function run(task: () => Promise<unknown>, done?: string) {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      await task();
      if (done) setNote(done);
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  /** Keeps a letter's scan on this device and sends it to Drive. */
  async function attach(letterId: string, label: string, file: File) {
    const result = await keepScan(uid, letterId, file, label);
    setNote(result.sent ? t('Scan saved to Google Drive.', 'ସ୍କାନ Google Driveରେ ସଂରକ୍ଷିତ।')
      : `${t('Scan kept on this device; it is sent to Drive when it can be.', 'ସ୍କାନ ଏହି ଡିଭାଇସରେ ରଖାଗଲା; ସମ୍ଭବ ହେଲେ Driveକୁ ଯିବ।')}${result.error ? ` (${result.error})` : ''}`);
  }
  return { status, waiting, note, setNote, busy, run, attach };
}
export type DriveScans = ReturnType<typeof useDriveScans>;

/** Letters settings: the Google Drive connection. */
export function DriveSettings({ uid, drive, t }: { uid: string; drive: DriveScans; t: T }) {
  const { status, waiting, busy, run } = drive;
  return <section aria-label={t('Google Drive', 'Google Drive')} className={panel + ' flex flex-wrap items-center gap-x-4 gap-y-2 text-sm'} data-drive-card>
    {!status ? <span>{t('Checking Google Drive…', 'Google Drive ଯାଞ୍ଚ ହେଉଛି…')}</span>
      : status.connected ? <span>✓ {t('Scans are saved to Google Drive', 'ସ୍କାନ Google Driveରେ ସଂରକ୍ଷିତ ହୁଏ')}{status.email ? ` · ${status.email}` : ''}
        <span className="block text-xs text-slate-600">{t('Folder: RI Office / Incoming letters / year', 'ଫୋଲ୍ଡର: RI Office / Incoming letters / ବର୍ଷ')}</span></span>
      : <span>{t('Keep each letter’s scan in your Google Drive: connect once.', 'ପ୍ରତି ପତ୍ରର ସ୍କାନ ଆପଣଙ୍କ Google Driveରେ ରଖନ୍ତୁ: ଥରେ ସଂଯୋଗ କରନ୍ତୁ।')}
        <span className="block text-xs text-slate-600">{t('The app can see only the files it makes there.', 'ଆପ୍ କେବଳ ନିଜେ ତିଆରି କରିଥିବା ଫାଇଲ ଦେଖିପାରେ।')}</span></span>}
    {status && !status.connected && <button type="button" className={strong} disabled={busy} data-connect-drive
      onClick={() => void run(() => connectDrive(), t('Google Drive connected.', 'Google Drive ସଂଯୋଗ ହେଲା।'))}>{t('Connect Google Drive', 'Google Drive ସଂଯୋଗ କରନ୍ତୁ')}</button>}
    {waiting.length > 0 && status?.connected && <button type="button" className={plain} disabled={busy}
      onClick={() => void run(async () => { const result = await sendWaitingScans(uid); if (result.error) throw new Error(result.error); })}>{t('Send waiting scans now', 'ଅପେକ୍ଷାରତ ସ୍କାନ ପଠାନ୍ତୁ')}</button>}
    {status?.connected && <button type="button" className="ml-auto text-xs text-slate-700 underline" disabled={busy}
      onClick={() => window.confirm(t('Disconnect Google Drive? Scans already saved stay in your Drive.', 'Google Drive ବିଚ୍ଛିନ୍ନ କରିବେ? ସଂରକ୍ଷିତ ସ୍କାନ Driveରେ ରହିବ।'))
        && void run(disconnectDrive, t('Google Drive disconnected.', 'Google Drive ବିଚ୍ଛିନ୍ନ ହେଲା।'))}>{t('Disconnect', 'ବିଚ୍ଛିନ୍ନ')}</button>}
  </section>;
}

/** Shown on Letters only when scans cannot be saved, or some are still waiting. */
export function DriveWarning({ drive, t, onSettings }: { drive: DriveScans; t: T; onSettings: () => void }) {
  const { status, waiting } = drive;
  if (!status || (status.connected && !waiting.length)) return null;
  const last = waiting.at(-1)?.lastError;
  return <p role="status" data-drive-warning className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
    <span>{status.connected ? '' : status.problem === 'reconnect' ? t('Google Drive needs to be connected again: scans are not being saved there.', 'Google Drive ପୁଣି ସଂଯୋଗ କରନ୍ତୁ: ସ୍କାନ ସେଠାରେ ସଂରକ୍ଷିତ ହେଉନାହିଁ।')
      : t('Google Drive is not connected: scans are not being saved there.', 'Google Drive ସଂଯୋଗ ନାହିଁ: ସ୍କାନ ସେଠାରେ ସଂରକ୍ଷିତ ହେଉନାହିଁ।')}
      {waiting.length > 0 && ` ${t(`${waiting.length} scan(s) waiting on this device.`, `${waiting.length}ଟି ସ୍କାନ ଏହି ଡିଭାଇସରେ ଅପେକ୍ଷାରେ।`)}`}{last ? ` ${last}` : ''}</span>
    <button type="button" className="font-semibold underline" onClick={onSettings}>{t('Open settings', 'ସେଟିଂ ଖୋଲନ୍ତୁ')}</button>
  </p>;
}
