import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { dispatchDate, parseDispatchStart } from '../../services/dispatchRegister';
import {
  closePendingDriveLetter, inwardLabel, isFiled, MAX_INCOMING_TEXT, needsPaperInward, readIncomingText, readIncomingWithGemini,
  saveIncoming, updateIncomingText, watchIncoming,
} from '../../services/incomingLetters';
import { knownCategories, watchLetterFormats } from '../../services/letterFormats';
import { changeScanLink, connectDrive, disconnectDrive, keepScan, onScansChanged, sendWaitingScans, waitingScans, watchDriveStatus } from '../../services/driveScans';
import type { DriveStatus, WaitingScan } from '../../services/driveScans';
import type { IncomingDetails, IncomingLetter, IncomingReading } from '../../services/incomingLetters';
import { printIncomingText } from '../../utils/incomingPrint';
import { displayDate } from '../../utils/reportSnapshot';
import { suggestLetterDates } from '../../utils/letterDates';
import type { LetterDate } from '../../services/dispatchRegister';
import { LetterDatesEditor } from '../common/LetterDatesEditor';

const blank = (): IncomingDetails => ({
  sender: '', reference: '', subject: '', letterDate: '', received: dispatchDate(), due: '', nextStep: '', category: '',
});
const panel = 'space-y-4 rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-4 shadow-sm';
const field = 'mt-1 block w-full rounded-lg border border-emerald-900/25 bg-white px-3 py-2 text-sm';
const button = 'rounded-lg bg-emerald-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const plain = 'rounded-lg border border-emerald-900/30 px-3 py-2 text-sm disabled:opacity-50';
const unclearCount = (text: string) => text.split('[unclear]').length - 1;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** Dates that look misread (e.g. ୨୦୨୬ read as ୨୦୨୨): worth checking against the paper. */
function dateWarnings(details: IncomingDetails) {
  const warnings: string[] = [];
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
  if (valid(details.letterDate) && valid(details.received)) {
    const age = daysBetween(details.letterDate, details.received);
    if (age < 0) warnings.push('The letter date is after the received date.');
    else if (age > 180) warnings.push('The letter date is more than six months before it was received.');
  }
  if (valid(details.due) && valid(details.received) && daysBetween(details.received, details.due) < 0) {
    warnings.push('The deadline is before the received date.');
  }
  return warnings;
}

/** Shows [unclear] marks highlighted, so they are easy to check against the paper. */
function MarkedText({ text }: { text: string }) {
  return <div className="max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-white p-3 text-sm">
    {text.split(/(\[unclear\])/).map((part, index) => part === '[unclear]'
      ? <mark key={index} className="bg-amber-200">[unclear]</mark> : part)}
  </div>;
}

export function IncomingLetters({ uid, language, onReply, replies, villages = [], demarcations, onStartDemarcation, onMakeFormat, extraCategories = [] }: {
  uid: string; language: 'or' | 'en';
  /** The circle's villages, to guess where a meeting or hearing is. */
  villages?: string[];
  /** Inward letters that already have a demarcation case. */
  demarcations?: Set<string>;
  onStartDemarcation?: (row: IncomingLetter) => void;
  /** Opens Compose with this letter's reference and subject. */
  onReply?: (row: IncomingLetter) => void;
  /** Categories of outgoing letters, offered with the inward ones. */
  extraCategories?: string[];
  /** Opens the format maker with this letter's text copy. */
  onMakeFormat?: (row: IncomingLetter) => void;
  /** Dispatch letters already issued in reply, by incoming letter id. */
  replies?: Map<string, { year: string; number: number }>;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [rows, setRows] = useState<IncomingLetter[]>([]);
  const [details, setDetails] = useState(blank);
  const [id, setId] = useState(() => crypto.randomUUID());
  const [file, setFile] = useState<File>();
  const [reading, setReading] = useState<IncomingReading>();
  const [text, setText] = useState('');
  const [dates, setDates] = useState<LetterDate[]>([]);
  const [readState, setReadState] = useState<{ busy?: boolean; message?: string }>({});
  const [paper, setPaper] = useState('');
  const [needsPaper, setNeedsPaper] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState<IncomingLetter>();
  const [open, setOpen] = useState<{ id: string; text: string; editing?: string }>();
  const readToken = useRef(0);

  useEffect(() => watchIncoming(uid, setRows, error => setNotice(error.message)), [uid]);
  // Categories shared by inward letters, outgoing letters and formats; Gemini reuses them.
  const [formatCategories, setFormatCategories] = useState<string[]>([]);
  useEffect(() => watchLetterFormats(uid, formats => setFormatCategories(formats.flatMap(format => format.category ?? [])), () => undefined), [uid]);
  const categories = knownCategories(rows.map(row => row.category), formatCategories, extraCategories);
  // Scans in Google Drive: the connection, and scans still waiting on this device.
  const [drive, setDrive] = useState<DriveStatus>();
  const [waiting, setWaiting] = useState<WaitingScan[]>([]);
  const [driveNote, setDriveNote] = useState('');
  const [driveBusy, setDriveBusy] = useState(false);
  const [attachFor, setAttachFor] = useState('');
  useEffect(() => watchDriveStatus(uid, setDrive, () => setDrive({ connected: false })), [uid]);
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
    if (drive?.connected) void sendWaitingScans(uid).then(result => result.sent && setDriveNote(t(`${result.sent} scan(s) saved to Google Drive.`, `${result.sent}ଟି ସ୍କାନ Google Driveରେ ସଂରକ୍ଷିତ।`)), () => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, drive?.connected]);
  async function driveAction(task: () => Promise<unknown>, done?: string) {
    if (driveBusy) return;
    setDriveBusy(true);
    setDriveNote('');
    try {
      await task();
      if (done) setDriveNote(done);
    } catch (error) {
      setDriveNote(error instanceof Error ? error.message : String(error));
    } finally {
      setDriveBusy(false);
    }
  }
  /** Keeps a letter's scan on this device and sends it to Drive. */
  async function attachScan(letterId: string, label: string, selected: File) {
    const result = await keepScan(uid, letterId, selected, label);
    setDriveNote(result.sent ? t('Scan saved to Google Drive.', 'ସ୍କାନ Google Driveରେ ସଂରକ୍ଷିତ।')
      : `${t('Scan kept on this device; it is sent to Drive when it can be.', 'ସ୍କାନ ଏହି ଡିଭାଇସରେ ରଖାଗଲା; ସମ୍ଭବ ହେଲେ Driveକୁ ଯିବ।')}${result.error ? ` (${result.error})` : ''}`);
  }
  const waitingFor = (letterId: string) => waiting.find(item => item.letterId === letterId);
  const year = details.received.slice(0, 4);
  useEffect(() => {
    if (!/^\d{4}$/.test(year)) return;
    let current = true;
    void needsPaperInward(uid, year).then(value => { if (current) setNeedsPaper(value); }).catch(() => {});
    return () => { current = false; };
  }, [uid, year, saved]);

  function reset() {
    readToken.current++;
    setId(crypto.randomUUID());
    setDetails(blank());
    setFile(undefined);
    setReading(undefined);
    setText('');
    setDates([]);
    setReadState({});
  }

  async function read(selected: File) {
    const token = ++readToken.current;
    setReadState({ busy: true, message: t('Reading the letter with Gemini…', 'Gemini ଦ୍ୱାରା ପତ୍ର ପଢ଼ାଯାଉଛି…') });
    try {
      const { prepareLetterForReading } = await import('../../utils/letterCopy');
      const ready = await prepareLetterForReading(selected, message => token === readToken.current && setReadState({ busy: true, message }));
      if (token !== readToken.current) return;
      setReadState({ busy: true, message: t('Reading the letter with Gemini…', 'Gemini ଦ୍ୱାରା ପତ୍ର ପଢ଼ାଯାଉଛି…') });
      const result = await readIncomingWithGemini(ready.blob, ready.mimeType, categories);
      if (token !== readToken.current) return;
      setReading(result);
      setText(result.text);
      setDetails(previous => ({
        ...previous, sender: result.sender, reference: result.reference, subject: result.subject,
        letterDate: result.letterDate, due: result.due, nextStep: result.nextStep, category: previous.category?.trim() || result.category || '',
      }));
      setReadState({ message: result.unclear
        ? t('Read. Some words are marked [unclear]: check them against the paper.', 'ପଢ଼ାଗଲା। କିଛି ଶବ୍ଦ [unclear] ଚିହ୍ନିତ: କାଗଜ ସହ ମିଳାନ୍ତୁ।')
        : t('Read. Check every detail against the paper letter before saving.', 'ପଢ଼ାଗଲା। ସଂରକ୍ଷଣ ପୂର୍ବରୁ କାଗଜ ପତ୍ର ସହ ସମସ୍ତ ବିବରଣୀ ମିଳାନ୍ତୁ।') });
    } catch (error) {
      if (token === readToken.current) setReadState({ message: error instanceof Error ? error.message : String(error) });
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || readState.busy) return;
    setBusy(true);
    setNotice('');
    try {
      const source = reading ? 'gemini' : text.trim() ? 'typed' : 'none';
      const record = await saveIncoming(uid, id, details, { text, source, summary: reading?.summary, unclear: reading?.unclear },
        needsPaper ? parseDispatchStart(paper) : null, dates);
      setSaved(record);
      setPaper('');
      const scanFile = file;
      reset();
      // The scan goes to Google Drive (or waits on this device); the letter is already saved either way.
      if (scanFile) void attachScan(record.id, `${t('Inward', 'ଆଗମ')} ${inwardLabel(record)}`, scanFile)
        .catch(error => setDriveNote(`${t('The scan could not be kept:', 'ସ୍କାନ ରଖାଗଲା ନାହିଁ:')} ${error instanceof Error ? error.message : String(error)}`));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally { setBusy(false); }
  }

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try { await task(); } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally { setBusy(false); }
  }

  const fields = [
    ['sender', t('Sender / office', 'ପ୍ରେରକ / କାର୍ଯ୍ୟାଳୟ'), 'text', true],
    ['reference', t('Incoming reference', 'ପ୍ରାପ୍ତ ପତ୍ର ସଂଖ୍ୟା'), 'text', false],
    ['subject', t('Subject', 'ବିଷୟ'), 'text', true],
    ['letterDate', t('Letter date', 'ପତ୍ର ତାରିଖ'), 'date', false],
    ['received', t('Received date', 'ପ୍ରାପ୍ତି ତାରିଖ'), 'date', true],
    ['due', t('Follow-up deadline', 'ପରବର୍ତ୍ତୀ କାର୍ଯ୍ୟର ଶେଷ ତାରିଖ'), 'date', false],
    ['nextStep', t('Next action', 'ପରବର୍ତ୍ତୀ ପଦକ୍ଷେପ'), 'text', false],
  ] as const;

  const driveCard = drive && <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-emerald-900/15 bg-white p-3 text-sm" data-drive-card>
    {drive.connected ? <span>✓ {t('Scans are saved to Google Drive', 'ସ୍କାନ Google Driveରେ ସଂରକ୍ଷିତ ହୁଏ')}{drive.email ? ` · ${drive.email}` : ''}
      <span className="block text-xs text-slate-600">{t('Folder: RI Office / Incoming letters / year', 'ଫୋଲ୍ଡର: RI Office / Incoming letters / ବର୍ଷ')}</span></span>
      : <span>{drive.problem === 'reconnect' ? t('Google Drive needs to be connected again.', 'Google Drive ପୁଣି ସଂଯୋଗ କରିବା ଆବଶ୍ୟକ।')
        : t('Keep each letter’s scan in your Google Drive: connect once.', 'ପ୍ରତି ପତ୍ରର ସ୍କାନ ଆପଣଙ୍କ Google Driveରେ ରଖନ୍ତୁ: ଥରେ ସଂଯୋଗ କରନ୍ତୁ।')}
        <span className="block text-xs text-slate-600">{t('The app can see only the files it makes there.', 'ଆପ୍ କେବଳ ନିଜେ ତିଆରି କରିଥିବା ଫାଇଲ ଦେଖିପାରେ।')}</span></span>}
    {!drive.connected && <button type="button" className={button} disabled={driveBusy} data-connect-drive
      onClick={() => void driveAction(() => connectDrive(), t('Google Drive connected.', 'Google Drive ସଂଯୋଗ ହେଲା।'))}>{t('Connect Google Drive', 'Google Drive ସଂଯୋଗ କରନ୍ତୁ')}</button>}
    {waiting.length > 0 && <span className="text-amber-900" data-scans-waiting>{t(`${waiting.length} scan(s) waiting for Drive`, `${waiting.length}ଟି ସ୍କାନ Drive ପାଇଁ ଅପେକ୍ଷାରେ`)}
      {waiting.at(-1)?.lastError ? <span className="block text-xs">{waiting.at(-1)!.lastError}</span> : null}</span>}
    {waiting.length > 0 && drive.connected && <button type="button" className={plain} disabled={driveBusy}
      onClick={() => void driveAction(async () => { const result = await sendWaitingScans(uid); if (result.error) throw new Error(result.error); })}>{t('Retry now', 'ପୁଣି ଚେଷ୍ଟା')}</button>}
    {drive.connected && <button type="button" className="ml-auto text-xs text-slate-700 underline" disabled={driveBusy}
      onClick={() => window.confirm(t('Disconnect Google Drive? Scans already saved stay in your Drive.', 'Google Drive ବିଚ୍ଛିନ୍ନ କରିବେ? ସଂରକ୍ଷିତ ସ୍କାନ Driveରେ ରହିବ।'))
        && void driveAction(disconnectDrive, t('Google Drive disconnected.', 'Google Drive ବିଚ୍ଛିନ୍ନ ହେଲା।'))}>{t('Disconnect', 'ବିଚ୍ଛିନ୍ନ')}</button>}
    {driveNote && <p role="status" className="w-full text-xs text-slate-700">{driveNote}</p>}
  </section>;

  return <div className="space-y-4">
    {driveCard}
    <section className={panel}>
      <h2 className="text-xl font-bold">{t('File an incoming letter', 'ପ୍ରାପ୍ତ ପତ୍ର ସଂରକ୍ଷଣ')}</h2>
      <p className="text-sm text-slate-700">{t('Choose a PDF or photo. Gemini reads the details and a text copy; the scan goes to your Google Drive when it is connected. Each letter gets an inward number to write on the paper letter.',
        'PDF ବା ଫଟୋ ବାଛନ୍ତୁ। Gemini ବିବରଣୀ ଓ ପାଠ୍ୟ ପଢ଼ିବ; Google Drive ସଂଯୋଗ ଥିଲେ ସ୍କାନ ଆପଣଙ୍କ Driveକୁ ଯିବ। ପ୍ରତି ପତ୍ରକୁ ଏକ ଆଗମ ସଂଖ୍ୟା ମିଳିବ, ତାହା କାଗଜ ପତ୍ରରେ ଲେଖନ୍ତୁ।')}</p>
      {saved?.inward && <p role="status" className="rounded-lg bg-emerald-50 p-3 font-semibold text-emerald-950">
        {t(`Saved as Inward No. ${inwardLabel(saved)}. Write this number on the paper letter and file it.`,
          `ଆଗମ ସଂଖ୍ୟା ${inwardLabel(saved)} ରେ ସଂରକ୍ଷିତ। ଏହି ସଂଖ୍ୟା କାଗଜ ପତ୍ରରେ ଲେଖି ଫାଇଲ କରନ୍ତୁ।`)}
        {saved.dates?.length ? ` ${t(`${saved.dates.length} date(s) added to the calendar.`, `${saved.dates.length}ଟି ତାରିଖ କ୍ୟାଲେଣ୍ଡରରେ ଯୋଡ଼ାଗଲା।`)}` : ''}
      </p>}
      {notice && <p role="alert" className="text-sm text-rose-800">{notice}</p>}
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
        <label className="sm:col-span-2">{t('Letter (PDF or photo, up to 10 pages)', 'ପତ୍ର (PDF ବା ଫଟୋ, ୧୦ ପୃଷ୍ଠା ପର୍ଯ୍ୟନ୍ତ)')}
          <input key={id} type="file" accept=".pdf,application/pdf,image/jpeg,image/png,image/webp" className={field} disabled={busy}
            onChange={event => {
              const selected = event.target.files?.[0];
              setFile(selected);
              setSaved(undefined);
              // A new letter: drop what was read from the previous one.
              setReading(undefined);
              setText('');
              setDates([]);
              setDetails(previous => ({ ...blank(), received: previous.received }));
              if (selected) void read(selected);
            }} />
        </label>
        {readState.message && <p role="status" className="text-sm sm:col-span-2">{readState.message}</p>}
        {file && !readState.busy && <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="button" className={plain} disabled={busy} onClick={() => void read(file)}>{t('Read again', 'ପୁଣି ପଢ଼ନ୍ତୁ')}</button>
        </div>}
        {reading?.summary && <p className="rounded-lg bg-slate-50 p-3 text-sm sm:col-span-2"><strong>{t('Summary', 'ସାରାଂଶ')}:</strong> {reading.summary}</p>}
        {fields.map(([key, label, type, required]) => <label key={key}>{label}
          <input type={type} required={required} disabled={busy || readState.busy} className={field}
            value={details[key]} onChange={event => setDetails(previous => ({ ...previous, [key]: event.target.value }))} />
        </label>)}
        <label>{t('Category', 'ବର୍ଗ')}
          <input className={field} list="inward-categories" maxLength={40} disabled={busy || readState.busy} value={details.category ?? ''}
            placeholder={t('e.g. Demarcation', 'ଯଥା ସୀମା ନିର୍ଦ୍ଧାରଣ')} onChange={event => setDetails(previous => ({ ...previous, category: event.target.value }))} />
          <datalist id="inward-categories">{categories.map(option => <option key={option} value={option} />)}</datalist>
        </label>
        {dateWarnings(details).length > 0 && <p role="alert" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-950 sm:col-span-2">
          {t('Check the dates against the paper letter:', 'କାଗଜ ପତ୍ର ସହ ତାରିଖ ମିଳାନ୍ତୁ:')} {dateWarnings(details).join(' ')}
        </p>}
        <label className="sm:col-span-2">{reading
          ? t('Text copy (machine transcription: correct anything misread)', 'ପାଠ୍ୟ ପ୍ରତି (ଯନ୍ତ୍ର ଲିପ୍ୟନ୍ତର: ଭୁଲ ପଢ଼ାଯାଇଥିଲେ ସଂଶୋଧନ କରନ୍ତୁ)')
          : t('Text copy (optional: type or paste the letter)', 'ପାଠ୍ୟ ପ୍ରତି (ଇଚ୍ଛାଧୀନ: ପତ୍ର ଟାଇପ୍ ବା ପେଷ୍ଟ କରନ୍ତୁ)')}
          <textarea className={field} rows={reading ? 12 : 4} maxLength={MAX_INCOMING_TEXT} value={text} disabled={busy || readState.busy}
            onChange={event => setText(event.target.value)} />
        </label>
        {unclearCount(text) > 0 && <div className="sm:col-span-2">
          <p className="text-sm text-amber-900">{t(`${unclearCount(text)} part(s) marked [unclear]:`, `${unclearCount(text)}ଟି ଅଂଶ [unclear] ଚିହ୍ନିତ:`)}</p>
          <MarkedText text={text} />
        </div>}
        <div className="sm:col-span-2"><LetterDatesEditor id="incoming-dates" dates={dates} onChange={setDates} t={t}
          suggestions={suggestLetterDates(text, dispatchDate(), { subject: details.subject, villages, odia: /[\u0B00-\u0B7F]/u.test(text) })
            .filter(item => item.date !== details.due)}
          intro={t('A meeting, hearing or visit this letter fixes. Saved in the calendar with the letter; the follow-up deadline above is separate.',
            'ଏହି ପତ୍ରରେ ସ୍ଥିର ବୈଠକ, ଶୁଣାଣି ବା ପରିଦର୍ଶନ। ପତ୍ର ସହ କ୍ୟାଲେଣ୍ଡରରେ ରହିବ; ଉପରର ଶେଷ ତାରିଖ ଅଲଗା।')} /></div>
        {needsPaper && <label>{t(`Last paper inward number for ${year}, or 0 for a new series`, `${year} ପାଇଁ କାଗଜ ଆଗମ ପଞ୍ଜିର ଶେଷ ସଂଖ୍ୟା, ବା ନୂଆ କ୍ରମ ପାଇଁ ୦`)}
          <input className={field} inputMode="numeric" required value={paper} disabled={busy} onChange={event => setPaper(event.target.value)} />
        </label>}
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" className={button} disabled={busy || readState.busy}>{t('Save with inward number', 'ଆଗମ ସଂଖ୍ୟା ସହ ସଂରକ୍ଷଣ')}</button>
          {(file || text || details.subject) && <button type="button" className={plain} disabled={busy} onClick={reset}>{t('Clear', 'ସଫା କରନ୍ତୁ')}</button>}
        </div>
      </form>
    </section>
    <section className={panel}>
      <h2 className="text-lg font-bold">{t('Incoming register', 'ପ୍ରାପ୍ତ ପତ୍ର ପଞ୍ଜି')}</h2>
      {!rows.length && <p>{t('No incoming letters yet.', 'ଏପର୍ଯ୍ୟନ୍ତ ପ୍ରାପ୍ତ ପତ୍ର ନାହିଁ।')}</p>}
      <ul className="divide-y divide-emerald-900/10">
        {rows.map(row => <li key={row.id} className="space-y-2 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 break-words">
              <strong>{row.inward ? `${t('Inward', 'ଆଗମ')} ${inwardLabel(row)} · ` : ''}{row.subject}</strong>
              <p className="text-sm text-slate-600">{row.category && <span className="mr-1 rounded border border-emerald-900/20 px-1 text-xs text-emerald-950">{row.category}</span>}{[row.sender, row.reference, displayDate(row.received)].filter(Boolean).join(' · ')}
                {row.unclear ? ` · ${t('has [unclear] parts', '[unclear] ଅଂଶ ଅଛି')}` : ''}
                {replies?.get(row.id) ? ` · ${t('Replied', 'ଉତ୍ତର ଦିଆଗଲା')}: ${t('Dispatch No.', 'ପ୍ରେରଣ ସଂଖ୍ୟା')} ${replies.get(row.id)!.number}` : ''}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {onReply && isFiled(row) && row.reference.trim() && <button type="button" className={plain} disabled={busy} onClick={() => onReply(row)}>
                {t('Reply', 'ଉତ୍ତର ଲେଖନ୍ତୁ')}</button>}
              {onStartDemarcation && row.inward && !demarcations?.has(row.id) && /demarc|ସୀମା|ମାପ/iu.test(`${row.subject} ${row.summary ?? ''}`) &&
                <button type="button" className={plain} disabled={busy} onClick={() => onStartDemarcation(row)}>{t('Start demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଆରମ୍ଭ')}</button>}
              {demarcations?.has(row.id) && <span className="self-center text-xs text-emerald-800">{t('Has a demarcation case', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା ଅଛି')}</span>}
              {row.inward && row.textSource !== 'none' && <button type="button" className={plain} disabled={busy}
                onClick={() => open?.id === row.id ? setOpen(undefined) : void run(async () => setOpen({ id: row.id, text: await readIncomingText(uid, row.id) }))}>
                {open?.id === row.id ? t('Hide text', 'ପାଠ୍ୟ ଲୁଚାନ୍ତୁ') : t('View text', 'ପାଠ୍ୟ ଦେଖନ୍ତୁ')}
              </button>}
              {onMakeFormat && row.inward && row.textSource !== 'none' && <button type="button" className={plain} disabled={busy} onClick={() => onMakeFormat(row)}>
                {t('Use as format', 'ନମୁନା ଭାବେ ବ୍ୟବହାର')}</button>}
              {row.inward && <button type="button" className={plain} disabled={busy}
                onClick={() => void run(() => printIncomingText(uid, row, open?.id === row.id ? open.text : undefined))}>
                {t('Print text copy', 'ପାଠ୍ୟ ପ୍ରତି ପ୍ରିଣ୍ଟ')}
              </button>}
              {row.scan?.shared && <a href={row.scan.url} target="_blank" rel="noreferrer" className={plain} data-view-scan>{t('View scan', 'ସ୍କାନ ଦେଖନ୍ତୁ')}</a>}
              {row.scan && <button type="button" className="text-xs text-slate-700 underline" disabled={driveBusy}
                onClick={() => void driveAction(() => changeScanLink(row.id, row.scan!.shared ? 'stop' : 'new'),
                  row.scan!.shared ? t('Link stopped: the old link no longer opens the scan.', 'ଲିଙ୍କ ବନ୍ଦ: ପୁରୁଣା ଲିଙ୍କ ଆଉ ଖୋଲିବ ନାହିଁ।') : t('New link made.', 'ନୂଆ ଲିଙ୍କ ତିଆରି ହେଲା।'))}>
                {row.scan.shared ? t('Stop link', 'ଲିଙ୍କ ବନ୍ଦ') : t('Make a new link', 'ନୂଆ ଲିଙ୍କ')}</button>}
              {row.scan?.shared && <button type="button" className="text-xs text-slate-700 underline" disabled={driveBusy}
                onClick={() => window.confirm(t('Make a new link? The old link will stop opening the scan.', 'ନୂଆ ଲିଙ୍କ କରିବେ? ପୁରୁଣା ଲିଙ୍କ ଆଉ ଖୋଲିବ ନାହିଁ।'))
                  && void driveAction(() => changeScanLink(row.id, 'new'), t('New link made.', 'ନୂଆ ଲିଙ୍କ ତିଆରି ହେଲା।'))}>{t('New link', 'ନୂଆ ଲିଙ୍କ')}</button>}
              {!row.scan && waitingFor(row.id) && <span className="self-center text-xs text-amber-900">{t('Scan waiting for Drive', 'ସ୍କାନ Drive ପାଇଁ ଅପେକ୍ଷାରେ')}</span>}
              {row.inward && !row.scan && !waitingFor(row.id) && <label className={plain + ' cursor-pointer'}>{t('Attach scan', 'ସ୍କାନ ଯୋଡ଼ନ୍ତୁ')}
                <input key={attachFor} type="file" className="sr-only" accept=".pdf,application/pdf,image/jpeg,image/png,image/webp" disabled={driveBusy}
                  onChange={event => {
                    const selected = event.target.files?.[0];
                    setAttachFor(String(Date.now()));
                    if (selected) void driveAction(() => attachScan(row.id, `${t('Inward', 'ଆଗମ')} ${inwardLabel(row)}`, selected));
                  }} /></label>}
              {!row.inward && row.file && <a href={row.file.url} target="_blank" rel="noreferrer" className="text-emerald-900 underline">
                {t('Open in Google Drive', 'Google Drive ରେ ଖୋଲନ୍ତୁ')}
              </a>}
              {!isFiled(row) && <button type="button" className={plain} disabled={busy}
                title={t('This Drive upload never finished. It is given an inward number with no copy.', 'ଏହି Drive ଅପଲୋଡ୍ ଶେଷ ହୋଇନଥିଲା। କପି ବିନା ଆଗମ ସଂଖ୍ୟା ଦିଆଯିବ।')}
                onClick={() => void run(() => closePendingDriveLetter(uid, row, paper.trim() ? parseDispatchStart(paper) : null))}>
                {t('Mark as filed without copy', 'କପି ବିନା ସଂରକ୍ଷିତ ଚିହ୍ନିତ')}
              </button>}
            </div>
          </div>
          {open?.id === row.id && <div className="space-y-2">
            <p className="text-xs text-slate-600">{row.textSource === 'gemini'
              ? t('Machine transcription — check against the paper letter.', 'ଯନ୍ତ୍ର ଲିପ୍ୟନ୍ତର — କାଗଜ ପତ୍ର ସହ ମିଳାନ୍ତୁ।')
              : t('Typed text copy.', 'ଟାଇପ୍ କରାଯାଇଥିବା ପାଠ୍ୟ।')}</p>
            {open.editing === undefined ? <>
              <MarkedText text={open.text || t('(empty)', '(ଖାଲି)')} />
              <button type="button" className={plain} disabled={busy} onClick={() => setOpen({ ...open, editing: open.text })}>{t('Correct text', 'ପାଠ୍ୟ ସଂଶୋଧନ')}</button>
            </> : <>
              <textarea className={field} rows={12} maxLength={MAX_INCOMING_TEXT} value={open.editing} disabled={busy}
                onChange={event => setOpen({ ...open, editing: event.target.value })} />
              <div className="flex gap-2">
                <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
                  await updateIncomingText(uid, row, open.editing ?? '');
                  setOpen({ id: row.id, text: (open.editing ?? '').trim() });
                })}>{t('Save text', 'ପାଠ୍ୟ ସଂରକ୍ଷଣ')}</button>
                <button type="button" className={plain} disabled={busy} onClick={() => setOpen({ id: open.id, text: open.text })}>{t('Cancel', 'ବାତିଲ')}</button>
              </div>
            </>}
          </div>}
        </li>)}
      </ul>
    </section>
  </div>;
}
