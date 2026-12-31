import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { dispatchDate, parseDispatchStart } from '../../../services/dispatchRegister';
import { needsPaperInward, readIncomingWithGemini, saveIncoming } from '../../../services/incomingLetters';
import type { IncomingDetails, IncomingLetter } from '../../../services/incomingLetters';
import { useLeaveGuard } from '../../../lib/navigation';
import { addWorkingDays, HOLIDAYS_UNTIL, REPLY_WORKING_DAYS } from '../../../utils/workingDays';
import { LetterPreview } from '../../common/LetterPreview';
import { field, LETTER_FILES, link, panel, plain, strong } from './styles';
import type { T } from './styles';

type Fields = Pick<IncomingDetails, 'sender' | 'reference' | 'subject' | 'letterDate'> & { category: string };
const blank: Fields = { sender: '', reference: '', subject: '', letterDate: '', category: '' };
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** Dates that look misread (e.g. ୨୦୨୬ read as ୨୦୨୨): worth checking against the letter. */
function dateWarnings(letterDate: string, received: string, due: string, t: T) {
  const warnings: string[] = [];
  if (isDate(letterDate) && isDate(received)) {
    const age = daysBetween(letterDate, received);
    if (age < 0) warnings.push(t('The letter date is after the received date.', 'ପତ୍ର ତାରିଖ ପ୍ରାପ୍ତି ତାରିଖ ପରେ ଅଛି।'));
    else if (age > 180) warnings.push(t('The letter date is more than six months before it was received.', 'ପତ୍ର ତାରିଖ ପ୍ରାପ୍ତିର ଛଅ ମାସରୁ ଅଧିକ ପୂର୍ବର।'));
  }
  if (isDate(due) && isDate(received) && due < received) warnings.push(t('The due date is before the received date.', 'ଶେଷ ତାରିଖ ପ୍ରାପ୍ତି ତାରିଖ ପୂର୍ବରୁ ଅଛି।'));
  return warnings;
}

/** Add a received letter: its details beside a preview of the PDF or photo, typed or read with Gemini. */
export function AddLetter({ uid, t, categories, driveConnected, onSaved, onClose }: {
  uid: string; t: T; categories: string[]; driveConnected: boolean;
  onSaved: (letter: IncomingLetter, file?: File) => void;
  onClose: () => void;
}) {
  const [id] = useState(() => crypto.randomUUID());
  const [file, setFile] = useState<File>();
  const [showPreview, setShowPreview] = useState(true);
  const [details, setDetails] = useState(blank);
  const [received, setReceived] = useState(dispatchDate);
  // The due date in the letter or typed; without one, 7 working days from receipt.
  const [ownDue, setOwnDue] = useState<{ value: string; from: 'letter' | 'typed' }>();
  const [infoOnly, setInfoOnly] = useState(false);
  const [reading, setReading] = useState<{ summary: string; unclear: boolean }>();
  const [readState, setReadState] = useState<{ busy?: boolean; failed?: boolean; message?: string }>({});
  const [paper, setPaper] = useState('');
  const [needsPaper, setNeedsPaper] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const readToken = useRef(0);
  /** What Gemini last put in each field: a field the RI changed is left alone. */
  const filled = useRef<Partial<Fields>>({});
  const saved = useRef(false);

  const auto = addWorkingDays(received, REPLY_WORKING_DAYS);
  const due = infoOnly ? '' : ownDue?.value ?? auto;
  const year = received.slice(0, 4);
  useEffect(() => {
    if (!isDate(received)) return;
    let current = true;
    void needsPaperInward(uid, year).then(value => { if (current) setNeedsPaper(value); }).catch(() => undefined);
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, year]);
  useEffect(() => () => { readToken.current++; }, []);
  const dirty = Boolean(file) || (Object.values(details) as string[]).some(value => value.trim());
  useLeaveGuard(dirty && !saved.current, undefined, 'letters.add');

  function choose(selected?: File) {
    if (!selected) return;
    readToken.current++;
    setReadState({});
    setReading(undefined);
    // What was read from the previous file goes with it; typed details stay.
    const before = filled.current;
    filled.current = {};
    setDetails(previous => Object.fromEntries(Object.entries(previous).map(([key, value]) =>
      [key, value && value === before[key as keyof Fields] ? '' : value])) as Fields);
    if (ownDue?.from === 'letter') setOwnDue(undefined);
    setFile(selected);
    setShowPreview(true);
  }

  async function read() {
    if (!file || readState.busy) return;
    const token = ++readToken.current;
    const live = () => token === readToken.current;
    const working = t('Reading the letter with Gemini… You can go on typing.', 'Gemini ଦ୍ୱାରା ପତ୍ର ପଢ଼ାଯାଉଛି… ଆପଣ ଟାଇପ୍ କରିପାରିବେ।');
    setReadState({ busy: true, message: working });
    try {
      const { prepareLetterForReading } = await import('../../../utils/letterCopy');
      const ready = await prepareLetterForReading(file, message => live() && setReadState({ busy: true, message }));
      if (!live()) return;
      setReadState({ busy: true, message: working });
      const result = await readIncomingWithGemini(ready.blob, ready.mimeType, categories);
      if (!live()) return;
      const found: Fields = { sender: result.sender, reference: result.reference, subject: result.subject, letterDate: result.letterDate, category: result.category ?? '' };
      const before = filled.current;
      setDetails(previous => Object.fromEntries((Object.keys(blank) as (keyof Fields)[]).map(key =>
        [key, !previous[key].trim() || previous[key] === before[key] ? found[key] : previous[key]])) as Fields);
      filled.current = found;
      setOwnDue(previous => previous?.from === 'typed' ? previous : result.due ? { value: result.due, from: 'letter' } : undefined);
      setReading({ summary: result.summary, unclear: result.unclear });
      setReadState({ message: result.unclear
        ? t('Read. Some details are marked [unclear]: check them against the letter.', 'ପଢ଼ାଗଲା। କିଛି ବିବରଣୀ [unclear] ଚିହ୍ନିତ: ପତ୍ର ସହ ମିଳାନ୍ତୁ।')
        : t('Read. Check every detail against the letter before saving.', 'ପଢ଼ାଗଲା। ସଂରକ୍ଷଣ ପୂର୍ବରୁ ପତ୍ର ସହ ସମସ୍ତ ବିବରଣୀ ମିଳାନ୍ତୁ।') });
    } catch (error) {
      if (live()) setReadState({ failed: true, message: `${error instanceof Error ? error.message : String(error)} ${t('The letter is kept here: type the details while looking at it.', 'ପତ୍ର ଏଠାରେ ଅଛି: ଦେଖି ବିବରଣୀ ଟାଇପ୍ କରନ୍ତୁ।')}` });
    }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      const record = await saveIncoming(uid, id, { ...details, received, due },
        { summary: reading?.summary, unclear: reading?.unclear && (Object.values(details) as string[]).some(value => value.includes('[unclear]')), dueAuto: !ownDue, infoOnly, today: dispatchDate() },
        needsPaper ? parseDispatchStart(paper) : null);
      saved.current = true;
      readToken.current++;
      onSaved(record, file);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  }

  const set = (key: keyof Fields) => ({ value: details[key], disabled: busy,
    onChange: (event: { target: { value: string } }) => setDetails(previous => ({ ...previous, [key]: event.target.value })) });
  const warnings = dateWarnings(details.letterDate, received, due, t);

  return <section className={panel + ' space-y-4'} aria-labelledby="add-letter">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="add-letter" className="text-xl font-bold">{t('Add received letter', 'ପ୍ରାପ୍ତ ପତ୍ର ଯୋଡ଼ନ୍ତୁ')}</h2>
      <button type="button" className={plain} disabled={busy} onClick={onClose}>{t('Close', 'ବନ୍ଦ')}</button>
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="min-w-0 space-y-3 lg:sticky lg:top-20 lg:self-start">
        <div className="flex flex-wrap items-center gap-2">
          <label className={(file ? plain : strong) + ' cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2'}>
            {file ? t('Choose another file', 'ଅନ୍ୟ ଫାଇଲ ବାଛନ୍ତୁ') : t('Choose PDF or photo', 'PDF ବା ଫଟୋ ବାଛନ୍ତୁ')}
            <input type="file" accept={LETTER_FILES} className="sr-only" disabled={busy} onChange={event => { choose(event.target.files?.[0]); event.target.value = ''; }} />
          </label>
          {file && <button type="button" className={strong} disabled={busy || readState.busy} data-read-gemini onClick={() => void read()}>
            {reading || readState.failed ? t('Read again with Gemini', 'Gemini ଦ୍ୱାରା ପୁଣି ପଢ଼ନ୍ତୁ') : t('Read with Gemini', 'Gemini ଦ୍ୱାରା ପଢ଼ନ୍ତୁ')}</button>}
          {file && <button type="button" className={link + ' lg:hidden'} aria-expanded={showPreview} onClick={() => setShowPreview(!showPreview)}>
            {showPreview ? t('Hide letter', 'ପତ୍ର ଲୁଚାନ୍ତୁ') : t('Show letter', 'ପତ୍ର ଦେଖାନ୍ତୁ')}</button>}
        </div>
        {readState.message && <p role={readState.failed ? 'alert' : 'status'} data-read-state className={`rounded-lg p-2 text-sm ${readState.failed ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-950'}`}>{readState.message}</p>}
        {file ? <div className={showPreview ? '' : 'hidden lg:block'}><LetterPreview file={file} t={t} /></div>
          : <p className="rounded-xl border border-dashed border-emerald-900/30 p-4 text-sm text-slate-600 lg:py-16 lg:text-center">
            {t('The letter shows here while you fill in its details. A file is optional.', 'ବିବରଣୀ ଲେଖିବା ସମୟରେ ପତ୍ର ଏଠାରେ ଦେଖାଯିବ। ଫାଇଲ ଇଚ୍ଛାଧୀନ।')}</p>}
      </div>
      <form className="grid min-w-0 content-start gap-3 sm:grid-cols-2" onSubmit={save}>
        <label className="sm:col-span-2">{t('Sender / office', 'ପ୍ରେରକ / କାର୍ଯ୍ୟାଳୟ')}<input className={field} required {...set('sender')} /></label>
        <label className="sm:col-span-2">{t('Subject', 'ବିଷୟ')}<textarea className={field} rows={2} required {...set('subject')} /></label>
        <label>{t('Letter no. (optional)', 'ପତ୍ର ସଂଖ୍ୟା (ଇଚ୍ଛାଧୀନ)')}<input className={field} {...set('reference')} /></label>
        <label>{t('Category (optional)', 'ବର୍ଗ (ଇଚ୍ଛାଧୀନ)')}<input className={field} list="inward-categories" maxLength={40} placeholder={t('e.g. Demarcation', 'ଯଥା ସୀମା ନିର୍ଦ୍ଧାରଣ')} {...set('category')} />
          <datalist id="inward-categories">{categories.map(option => <option key={option} value={option} />)}</datalist></label>
        <label>{t('Letter date (optional)', 'ପତ୍ର ତାରିଖ (ଇଚ୍ଛାଧୀନ)')}<input type="date" className={field} {...set('letterDate')} /></label>
        <label>{t('Received date', 'ପ୍ରାପ୍ତି ତାରିଖ')}<input type="date" className={field} required max={dispatchDate()} value={received} disabled={busy} onChange={event => setReceived(event.target.value)} /></label>
        <div className="space-y-2 rounded-xl border border-emerald-900/15 bg-white p-3 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={infoOnly} disabled={busy} onChange={event => setInfoOnly(event.target.checked)} />
            {t('For information only (no reply or work needed)', 'କେବଳ ସୂଚନା ପାଇଁ (ଉତ୍ତର ବା କାର୍ଯ୍ୟ ଆବଶ୍ୟକ ନାହିଁ)')}</label>
          {infoOnly ? <p className="text-sm text-slate-600">{t('No due date. The letter goes straight to Done.', 'ଶେଷ ତାରିଖ ନାହିଁ। ପତ୍ର ସିଧା ସମ୍ପୂର୍ଣ୍ଣରେ ଯିବ।')}</p> : <>
            <label className="block">{t('Due date', 'ଶେଷ ତାରିଖ')}<input type="date" className={field + ' sm:max-w-60'} required value={due} disabled={busy}
              onChange={event => setOwnDue({ value: event.target.value, from: 'typed' })} /></label>
            <p className="text-sm text-slate-600" data-due-note>{!ownDue ? t(`Set automatically: ${REPLY_WORKING_DAYS} working days from receipt. Change it if the letter gives a date.`, `ସ୍ୱୟଂଚାଳିତ: ପ୍ରାପ୍ତିରୁ ${REPLY_WORKING_DAYS} କାର୍ଯ୍ୟ ଦିବସ। ପତ୍ରରେ ତାରିଖ ଥିଲେ ବଦଳାନ୍ତୁ।`)
              : ownDue.from === 'letter' ? t('Read from the letter: check it.', 'ପତ୍ରରୁ ପଢ଼ାଗଲା: ଯାଞ୍ଚ କରନ୍ତୁ।') : t('Set by you.', 'ଆପଣ ଦେଇଛନ୍ତି।')}
              {ownDue && <> <button type="button" className="text-emerald-900 underline" onClick={() => setOwnDue(undefined)}>{t(`Use ${REPLY_WORKING_DAYS} working days`, `${REPLY_WORKING_DAYS} କାର୍ଯ୍ୟ ଦିବସ ରଖନ୍ତୁ`)}</button></>}
              {!ownDue && auto.slice(0, 4) > HOLIDAYS_UNTIL && ` ${t(`The holiday list for ${auto.slice(0, 4)} is not in the app yet: only Sundays and 2nd and 4th Saturdays were skipped.`, `${auto.slice(0, 4)} ଛୁଟି ତାଲିକା ଏପର୍ଯ୍ୟନ୍ତ ନାହିଁ: କେବଳ ରବିବାର ଓ ୨ୟ, ୪ର୍ଥ ଶନିବାର ବାଦ ଦିଆଯାଇଛି।`)}`}</p>
          </>}
        </div>
        {warnings.length > 0 && <p role="alert" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-950 sm:col-span-2">
          {t('Check the dates against the letter:', 'ପତ୍ର ସହ ତାରିଖ ମିଳାନ୍ତୁ:')} {warnings.join(' ')}</p>}
        {reading?.summary && <p className="rounded-lg bg-slate-50 p-3 text-sm sm:col-span-2"><strong>{t('Summary', 'ସାରାଂଶ')}:</strong> {reading.summary}</p>}
        {needsPaper && <label className="sm:col-span-2">{t(`First letter of ${year}: last number in the paper inward register, or 0 for a new series`, `${year}ର ପ୍ରଥମ ପତ୍ର: କାଗଜ ଆଗମ ପଞ୍ଜିର ଶେଷ ସଂଖ୍ୟା, ବା ନୂଆ କ୍ରମ ପାଇଁ ୦`)}
          <input className={field + ' sm:max-w-60'} inputMode="numeric" required value={paper} disabled={busy} onChange={event => setPaper(event.target.value)} /></label>}
        {notice && <p role="alert" className="text-sm text-rose-800 sm:col-span-2">{notice}</p>}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" className={strong} disabled={busy}>{busy ? t('Saving…', 'ସଂରକ୍ଷଣ ହେଉଛି…') : t('Save with inward number', 'ଆଗମ ସଂଖ୍ୟା ସହ ସଂରକ୍ଷଣ')}</button>
          {file && <span className="text-xs text-slate-600">{driveConnected ? t('The scan is kept in your Google Drive.', 'ସ୍କାନ ଆପଣଙ୍କ Google Driveରେ ରହିବ।')
            : t('The scan waits on this device until Google Drive is connected.', 'Google Drive ସଂଯୋଗ ହେବା ପର୍ଯ୍ୟନ୍ତ ସ୍କାନ ଏହି ଡିଭାଇସରେ ରହିବ।')}</span>}
        </div>
      </form>
    </div>
  </section>;
}
