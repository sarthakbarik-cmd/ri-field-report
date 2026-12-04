import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { dispatchDate } from '../../services/dispatchRegister';
import { finishIncoming, incomingFilename, incomingFileHash, queueIncoming, watchIncoming } from '../../services/incomingLetters';
import type { IncomingDetails, IncomingLetter } from '../../services/incomingLetters';
import { createGoogleDriveConnection } from '../../services/googleDrive';

const blank = (): IncomingDetails => ({
  sender: '', reference: '', subject: '', letterDate: '', received: dispatchDate(), due: '', nextStep: '', filename: '',
});
const panel = 'space-y-4 rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-4 shadow-sm';
const field = 'mt-1 block w-full rounded-lg border border-emerald-900/25 bg-white px-3 py-2 text-sm';
const button = 'rounded-lg bg-emerald-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';

export function IncomingLetters({ uid, language }: { uid: string; language: 'or' | 'en' }) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [rows, setRows] = useState<IncomingLetter[]>([]);
  const [details, setDetails] = useState(blank);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<{ file: File; image?: string; error?: string }>();
  const [id, setId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState<IncomingLetter>();
  const [account, setAccount] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const connection = useRef<ReturnType<typeof createGoogleDriveConnection> | null>(null);

  useEffect(() => watchIncoming(uid, setRows, error => setNotice(error.message)), [uid]);
  useEffect(() => {
    if (!file) return;
    let current = true;
    if (file.size === 0 || file.size > 20 * 1024 * 1024) {
      setPreview({ file, error: 'Choose a non-empty PDF up to 20 MB.' });
    } else {
      void import('../../utils/rorPdf').then(module => module.previewPdfFirstPage(file))
        .then(image => { if (current) setPreview({ file, image }); })
        .catch(error => { if (current) setPreview({ file, error: String(error) }); });
    }
    return () => { current = false; };
  }, [file]);

  async function connect() {
    setBusy(true);
    setNotice('');
    try {
      connection.current ??= createGoogleDriveConnection(uid);
      setAccount(await connection.current.connect());
    } catch (error) {
      setNotice(String(error));
    } finally { setBusy(false); }
  }

  function reset(record?: IncomingLetter) {
    setId(record?.id ?? crypto.randomUUID());
    setPending(record);
    setDetails(record ? Object.fromEntries(Object.keys(blank()).map(key => [key, record[key as keyof IncomingDetails]])) as IncomingDetails : blank());
    setFile(undefined);
    setPreview(undefined);
  }

  async function fileLetter(event: FormEvent) {
    event.preventDefault();
    const linked = connection.current;
    if (busy || !linked?.accountId || !file || preview?.file !== file || !preview.image) return;
    if (!details.sender.trim() || !details.subject.trim() || !details.received || !details.filename.trim()) return;
    setBusy(true);
    setNotice('');
    try {
      const clean = Object.fromEntries(Object.entries(details).map(([key, value]) => [key, String(value).trim()])) as IncomingDetails;
      const driveFileId = pending?.driveFileId ?? await linked.allocateFileId();
      const record = await queueIncoming(uid, { ...clean, id, fileHash: await incomingFileHash(file), account: linked.accountId, driveFileId });
      if (!record.file) {
        setPending(record);
        if (!record.driveFileId) throw new Error('This pending letter was started with OneDrive.');
        const item = await linked.upload(record.driveFileId, incomingFilename(record.filename), file);
        await finishIncoming(uid, record, item);
      }
      reset();
      setNotice(t('Letter filed in Google Drive.', 'ପତ୍ର Google Drive ରେ ସଂରକ୍ଷିତ ହେଲା।'));
    } catch (error) {
      setNotice(String(error));
    } finally { setBusy(false); }
  }

  const fields = [
    ['sender', t('Sender / office', 'ପ୍ରେରକ / କାର୍ଯ୍ୟାଳୟ'), 'text', true],
    ['reference', t('Incoming reference', 'ପ୍ରାପ୍ତ ପତ୍ର ସଂଖ୍ୟା'), 'text', false],
    ['subject', t('Subject', 'ବିଷୟ'), 'text', true],
    ['filename', t('File name', 'ଫାଇଲ୍ ନାମ'), 'text', true],
    ['letterDate', t('Letter date', 'ପତ୍ର ତାରିଖ'), 'date', false],
    ['received', t('Received date', 'ପ୍ରାପ୍ତି ତାରିଖ'), 'date', true],
    ['due', t('Follow-up deadline', 'ପରବର୍ତ୍ତୀ କାର୍ଯ୍ୟର ଶେଷ ତାରିଖ'), 'date', false],
    ['nextStep', t('Next action', 'ପରବର୍ତ୍ତୀ ପଦକ୍ଷେପ'), 'text', false],
  ] as const;

  return <div className="space-y-4">
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">{t('File an incoming letter', 'ପ୍ରାପ୍ତ ପତ୍ର ସଂରକ୍ଷଣ')}</h2>
        <button type="button" className={button} disabled={busy} onClick={() => void connect()}>
          {account ? t('Reconnect Google Drive', 'Google Drive ପୁଣି ଯୋଡ଼ନ୍ତୁ') : t('Connect Google Drive', 'Google Drive ଯୋଡ଼ନ୍ତୁ')}
        </button>
      </div>
      {account && <p className="text-sm">{account}</p>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={fileLetter}>
        {pending && <p className="sm:col-span-2 text-sm">{t('Retry with the original PDF and the same Google Drive account.', 'ମୂଳ PDF ଓ ସେହି Google Drive ଆକାଉଣ୍ଟ ବାଛନ୍ତୁ।')}</p>}
        <label className="sm:col-span-2">PDF
          <input key={id} type="file" accept=".pdf,application/pdf" className={field} disabled={busy} onChange={event => {
            const selected = event.target.files?.[0];
            setFile(selected);
            if (selected && !pending && !details.filename) setDetails(previous => ({ ...previous, filename: selected.name }));
          }} />
        </label>
        {file && (preview?.file !== file ? <p role="status">{t('Loading preview…', 'ପୂର୍ବଦୃଶ୍ୟ ଲୋଡ୍ ହେଉଛି…')}</p> :
          preview.image ? <img src={preview.image} alt={t('First page of the PDF', 'PDFର ପ୍ରଥମ ପୃଷ୍ଠା')} className="mx-auto max-h-96 max-w-full rounded border sm:col-span-2" /> :
            <p role="alert" className="text-rose-800">{preview.error}</p>)}
        {fields.map(([key, label, type, required]) => <label key={key}>{label}
          <input type={type} required={required} disabled={busy || Boolean(pending)} className={field}
            value={details[key]} onChange={event => setDetails(previous => ({ ...previous, [key]: event.target.value }))} />
        </label>)}
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" className={button} disabled={busy || !account || !file || preview?.file !== file || !preview.image}>
            {t('Save PDF to Google Drive', 'PDF Google Drive ରେ ସଂରକ୍ଷଣ କରନ୍ତୁ')}
          </button>
          {pending && <button type="button" disabled={busy} className="rounded-lg border px-3 py-2 text-sm" onClick={() => reset()}>
            {t('New letter', 'ନୂଆ ପତ୍ର')}
          </button>}
        </div>
      </form>
    </section>
    <section className={panel}>
      <h2 className="text-lg font-bold">{t('Incoming register', 'ପ୍ରାପ୍ତ ପତ୍ର ପଞ୍ଜି')}</h2>
      {!rows.length && <p>{t('No incoming letters yet.', 'ଏପର୍ଯ୍ୟନ୍ତ ପ୍ରାପ୍ତ ପତ୍ର ନାହିଁ।')}</p>}
      <ul className="divide-y divide-emerald-900/10">
        {rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div className="min-w-0 break-words"><strong>{row.subject}</strong>
            <p className="text-sm text-slate-600">{[row.sender, row.reference, row.received].filter(Boolean).join(' · ')}</p>
          </div>
          {row.file ? <a href={row.file.url} target="_blank" rel="noreferrer" className="text-emerald-900 underline">{row.file.provider === 'google-drive' ? t('Open in Google Drive', 'Google Drive ରେ ଖୋଲନ୍ତୁ') : t('Open in OneDrive', 'OneDrive ରେ ଖୋଲନ୍ତୁ')}</a> :
            row.driveFileId ? <button type="button" disabled={busy} className="rounded-lg border px-3 py-2 text-sm" onClick={() => reset(row)}>
              {t('Resume pending upload', 'ବାକି ଅପଲୋଡ୍ ଚାଲୁ କରନ୍ତୁ')}
            </button> : <span className="text-sm text-slate-600">{t('Pending OneDrive upload', 'OneDrive ଅପଲୋଡ୍ ବାକି')}</span>}
        </li>)}
      </ul>
    </section>
  </div>;
}
