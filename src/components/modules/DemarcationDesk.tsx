import { useEffect, useState } from 'react';
import type { IncomingLetter } from '../../services/incomingLetters';
import { inwardLabel, readIncomingText } from '../../services/incomingLetters';
import {
  deleteDemarcation, fixDemarcationDate, markDemarcationDone, markDemarcationUploaded, markStepSentOutside, nextStep,
  reopenDemarcationStep, startDemarcation, updateDemarcationDetails,
} from '../../services/demarcations';
import type { Demarcation, DemarcationDetails, StepLetter } from '../../services/demarcations';
import { readDemarcationDetails } from '../../utils/demarcationDetails';
import { displayDate } from '../../utils/reportSnapshot';
import { dispatchDate } from '../../services/dispatchRegister';
import { IncomingLetterLink } from '../common/IncomingLetterLink';

const panel = 'rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-4 shadow-sm';
const field = 'mt-1 block w-full rounded-lg border border-emerald-900/25 bg-white px-3 py-2 text-sm';
const strong = 'rounded-lg bg-emerald-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50';
const outline = 'rounded-lg border border-emerald-900/20 px-3 py-1.5 text-sm disabled:opacity-50';
const link = 'text-sm text-emerald-900 underline disabled:opacity-50';

type Start = DemarcationDetails & { id: string; loading?: boolean };

/**
 * Office Desk's Demarcations tab: one row per case from the Tahasildar's letter to the report on the portal,
 * with the six steps and a button for the next one.
 */
export function DemarcationDesk({ uid, language, villages, cases, incoming, startFrom, onStartHandled, onWriteLetter, onOpenLetter }: {
  uid: string;
  language: 'en' | 'or';
  villages: string[];
  cases: Demarcation[];
  incoming: IncomingLetter[];
  /** An inward letter whose "Start demarcation" was pressed. */
  startFrom?: IncomingLetter;
  onStartHandled: () => void;
  /** Opens Dispatch Compose for the police letter or the notice, filled from the case. */
  onWriteLetter: (item: Demarcation, step: 'police' | 'notice') => void;
  onOpenLetter: (year: string, number: number) => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const today = dispatchDate();
  const [start, setStart] = useState<Start>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pick, setPick] = useState('');
  // Per case: the open form (change date, edit details, done, upload, delete) and its values.
  const [form, setForm] = useState<{ id: string; kind: 'date' | 'details' | 'delete'; date?: string; time?: string; reason?: string;
    applicant?: string; village?: string; khata?: string; plot?: string }>();
  const [stepDate, setStepDate] = useState<Record<string, string>>({});
  const [portalRef, setPortalRef] = useState<Record<string, string>>({});

  const linked = new Set(cases.map(item => item.incomingLetterId).filter(Boolean));
  const startable = incoming.filter(row => row.inward && !linked.has(row.id)).slice(0, 60);

  async function begin(letter: IncomingLetter) {
    setError('');
    setNotice('');
    const base: Start = { id: crypto.randomUUID(), incomingLetterId: letter.id, reference: letter.reference, received: letter.received,
      applicant: '', village: '', khata: '', plot: '', tahasildarDate: '', time: '', loading: true };
    setStart(base);
    try {
      const text = letter.textSource === 'none' ? '' : await readIncomingText(uid, letter.id);
      const found = readDemarcationDetails(`${letter.subject}\n${text}`, { villages, received: letter.received });
      setStart(current => current?.id === base.id ? { ...base, ...found, tahasildarDate: found.date || letter.due || '', loading: false } : current);
    } catch {
      setStart(current => current?.id === base.id ? { ...base, loading: false } : current);
    }
  }

  useEffect(() => {
    if (!startFrom) return;
    void begin(startFrom);
    onStartHandled();
    window.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startFrom]);

  async function run(task: () => Promise<unknown>, done?: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await task();
      if (done) setNotice(done);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  const weekday = (date: string) => new Intl.DateTimeFormat(language === 'or' ? 'or-IN' : 'en-IN', { weekday: 'short', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'));
  const steps = [t('Letter received', 'ପତ୍ର ପ୍ରାପ୍ତ'), t('Date fixed', 'ତାରିଖ ସ୍ଥିର'), t('Police intimated', 'ପୋଲିସକୁ ସୂଚନା'),
    t('Notice to party', 'ପକ୍ଷଙ୍କୁ ନୋଟିସ'), t('Demarcation done', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ହେଲା'), t('Uploaded', 'ପୋର୍ଟାଲରେ ଅପଲୋଡ')];
  const letterText = (letter?: StepLetter | null) => !letter ? '' : letter.number
    ? `${t('Dispatch No.', 'ପ୍ରେରଣ ସଂଖ୍ୟା')} ${letter.number}/${letter.year}` : t(`Sent outside the app · ${displayDate(letter.date)}`, `ଆପ ବାହାରେ ପଠାଗଲା · ${displayDate(letter.date)}`);
  const open = cases.filter(item => nextStep(item) < 7);
  const closed = cases.filter(item => nextStep(item) === 7).sort((a, b) => (b.uploadedOn ?? '').localeCompare(a.uploadedOn ?? ''));

  function stepInfo(item: Demarcation, index: number) {
    if (index === 0) return item.reference ? `${t('Ref.', 'ସୂତ୍ର')} ${item.reference}` : displayDate(item.received);
    if (index === 1) return item.dateFixed ? `${displayDate(item.date)}${item.date !== item.tahasildarDate ? ` · ${t('changed', 'ବଦଳିଲା')}` : ''}` : '';
    if (index === 2) return letterText(item.policeLetter);
    if (index === 3) return letterText(item.noticeLetter);
    if (index === 4) return item.doneOn ? displayDate(item.doneOn) : '';
    return item.uploadedOn ? `${displayDate(item.uploadedOn)}${item.portalRef ? ` · ${item.portalRef}` : ''}` : '';
  }

  function card(item: Demarcation) {
    const next = nextStep(item);
    const letter = incoming.find(row => row.id === item.incomingLetterId);
    const daysLeft = Math.round((Date.parse(item.date) - Date.parse(today)) / 86_400_000);
    const when = item.doneOn ? '' : daysLeft < 0 ? t(`${-daysLeft} day(s) ago — not marked done`, `${-daysLeft} ଦିନ ପୂର୍ବେ — ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ ହୋଇନାହିଁ`)
      : daysLeft === 0 ? t('Today', 'ଆଜି') : t(`in ${daysLeft} day(s)`, `${daysLeft} ଦିନ ପରେ`);
    const editing = form?.id === item.id ? form : undefined;
    const doneDate = stepDate[item.id] ?? (item.date <= today ? item.date : today);
    return <li key={item.id} data-demarcation={item.id} className={`space-y-3 rounded-xl border bg-white p-3 ${!item.doneOn && daysLeft < 0 ? 'border-rose-300' : 'border-emerald-900/15'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 break-words">
          <strong>{t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')} · {item.village}{item.khata ? ` · ${t('Khata', 'ଖାତା')} ${item.khata}` : ''}{item.plot ? ` · ${t('Plot', 'ପ୍ଲଟ')} ${item.plot}` : ''}</strong>
          {item.applicant && <p className="text-sm text-slate-700">{t('Applicant', 'ଆବେଦକ')}: {item.applicant}</p>}
          <p className={`text-sm ${!item.doneOn && daysLeft < 0 ? 'font-semibold text-rose-800' : 'text-slate-700'}`}>
            {weekday(item.date)} {displayDate(item.date)}{item.time ? ` · ${item.time}` : ''}{when ? ` · ${when}` : ''}
            {item.date !== item.tahasildarDate && <span className="text-slate-600"> · {t(`Tahasildar fixed ${displayDate(item.tahasildarDate)}`, `ତହସିଲଦାର ${displayDate(item.tahasildarDate)} ସ୍ଥିର କରିଥିଲେ`)}{item.changeReason ? ` (${item.changeReason})` : ''}</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {item.incomingLetterId && <IncomingLetterLink uid={uid} id={item.incomingLetterId} className={outline}>{t("Tahasildar's letter", 'ତହସିଲଦାରଙ୍କ ପତ୍ର')}{letter?.inward ? ` · ${t('Inward', 'ଆଗମ')} ${inwardLabel(letter)}` : ''}</IncomingLetterLink>}
        </div>
      </div>
      <ol className="grid gap-1 text-xs sm:grid-cols-6" aria-label={t('Steps', 'ପଦକ୍ଷେପ')}>
        {steps.map((label, index) => {
          const state = index + 1 < next ? 'done' : index + 1 === next ? 'current' : 'pending';
          const info = stepInfo(item, index);
          const stepLetter = index === 2 ? item.policeLetter : index === 3 ? item.noticeLetter : undefined;
          return <li key={label} aria-current={state === 'current' ? 'step' : undefined} className={`rounded-lg border px-2 py-1 ${state === 'done' ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
            : state === 'current' ? 'border-amber-400 bg-amber-50 font-semibold text-amber-950' : 'border-slate-200 text-slate-500'}`}>
            <span>{state === 'done' ? '✓' : index + 1} {label}</span>
            {info && (stepLetter?.number ? <button type="button" className="block text-left underline" onClick={() => onOpenLetter(stepLetter.year, stepLetter.number)}>{info}</button>
              : <span className="block font-normal">{info}</span>)}
          </li>;
        })}
      </ol>
      {item.earlierLetters?.length ? <p className="text-xs text-slate-600">{t('Sent with an earlier date:', 'ପୂର୍ବ ତାରିଖ ସହ ପଠାଯାଇଥିଲା:')} {item.earlierLetters.map(old =>
        `${old.step === 'police' ? t('police letter', 'ପୋଲିସ ପତ୍ର') : t('notice', 'ନୋଟିସ')} ${letterText(old)} (${displayDate(old.forDate)})`).join('; ')}</p> : null}
      <div className="flex flex-wrap items-end gap-2 border-t border-emerald-900/10 pt-3">
        {next === 2 && <>
          <button type="button" className={strong} disabled={busy} onClick={() => void run(() => fixDemarcationDate(uid, item, item.date, item.time),
            t(`Date kept: ${displayDate(item.date)}.`, `ତାରିଖ ରହିଲା: ${displayDate(item.date)}।`))}>{t(`Keep ${displayDate(item.date)}`, `${displayDate(item.date)} ରଖନ୍ତୁ`)}</button>
          <button type="button" className={outline} disabled={busy} onClick={() => setForm({ id: item.id, kind: 'date', date: item.date, time: item.time, reason: '' })}>{t('Change the date', 'ତାରିଖ ବଦଳାନ୍ତୁ')}</button>
        </>}
        {(next === 3 || next === 4) && <>
          <button type="button" className={strong} disabled={busy} onClick={() => onWriteLetter(item, next === 3 ? 'police' : 'notice')}>
            {next === 3 ? t('Write police letter', 'ପୋଲିସ ପତ୍ର ଲେଖନ୍ତୁ') : t('Write notice to party', 'ପକ୍ଷଙ୍କୁ ନୋଟିସ ଲେଖନ୍ତୁ')}</button>
          <button type="button" className={link} disabled={busy} onClick={() => void run(() => markStepSentOutside(uid, item, next === 3 ? 'police' : 'notice', today),
            t('Marked as sent.', 'ପଠାଗଲା ବୋଲି ଚିହ୍ନିତ।'))}>{t('Sent another way', 'ଅନ୍ୟ ଉପାୟରେ ପଠାଗଲା')}</button>
        </>}
        {next === 5 && <>
          <label className="text-sm">{t('Done on', 'ସମ୍ପୂର୍ଣ୍ଣ ତାରିଖ')}<input className={field} type="date" max={today} value={doneDate}
            onChange={event => setStepDate({ ...stepDate, [item.id]: event.target.value })} /></label>
          <button type="button" className={strong} disabled={busy} onClick={() => void run(() => markDemarcationDone(uid, item, doneDate),
            t('Marked done. Upload the signed report on the portal, then mark it uploaded.', 'ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ। ସ୍ୱାକ୍ଷରିତ ପ୍ରତିବେଦନ ପୋର୍ଟାଲରେ ଅପଲୋଡ କରନ୍ତୁ।'))}>{t('Mark done', 'ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ')}</button>
        </>}
        {next === 6 && <>
          <label className="text-sm">{t('Uploaded on', 'ଅପଲୋଡ ତାରିଖ')}<input className={field} type="date" max={today} value={stepDate[item.id] ?? today}
            onChange={event => setStepDate({ ...stepDate, [item.id]: event.target.value })} /></label>
          <label className="text-sm">{t('Portal reference (optional)', 'ପୋର୍ଟାଲ ସଂଖ୍ୟା (ଇଚ୍ଛାଧୀନ)')}<input className={field} maxLength={60} value={portalRef[item.id] ?? ''}
            onChange={event => setPortalRef({ ...portalRef, [item.id]: event.target.value })} /></label>
          <button type="button" className={strong} disabled={busy} onClick={() => void run(() => markDemarcationUploaded(uid, item, stepDate[item.id] ?? today, portalRef[item.id] ?? ''),
            t("Case closed. The Tahasildar's letter is marked done.", 'ମାମଲା ବନ୍ଦ। ତହସିଲଦାରଙ୍କ ପତ୍ର ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ।'))}>{t('Uploaded to portal', 'ପୋର୍ଟାଲରେ ଅପଲୋଡ ହେଲା')}</button>
          <button type="button" className={link} disabled={busy} onClick={() => void run(() => reopenDemarcationStep(uid, item, 5))}>{t('Undo done', 'ସମ୍ପୂର୍ଣ୍ଣ ବାତିଲ')}</button>
        </>}
        <span className="flex-1" />
        {next > 2 && next < 6 && <button type="button" className={link} disabled={busy} onClick={() => setForm({ id: item.id, kind: 'date', date: item.date, time: item.time, reason: item.changeReason ?? '' })}>{t('Change date', 'ତାରିଖ ବଦଳାନ୍ତୁ')}</button>}
        <button type="button" className={link} disabled={busy} onClick={() => setForm({ id: item.id, kind: 'details', applicant: item.applicant, village: item.village, khata: item.khata, plot: item.plot })}>{t('Edit details', 'ବିବରଣୀ ସମ୍ପାଦନ')}</button>
        <button type="button" className={link + ' text-rose-800'} disabled={busy} onClick={() => setForm({ id: item.id, kind: 'delete' })}>{t('Delete case', 'ମାମଲା ବିଲୋପ')}</button>
      </div>
      {editing?.kind === 'date' && <form className="grid gap-2 rounded-lg bg-amber-50 p-3 sm:grid-cols-4" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          const result = await fixDemarcationDate(uid, item, editing.date ?? '', editing.time ?? '', editing.reason ?? '');
          setForm(undefined);
          return result;
        }, (item.policeLetter || item.noticeLetter) && (editing.date !== item.date || (editing.time ?? '') !== item.time)
          ? t('Date changed. The police letter and notice gave the old date: send them again.', 'ତାରିଖ ବଦଳିଲା। ପୋଲିସ ପତ୍ର ଓ ନୋଟିସ ପୁରୁଣା ତାରିଖ ଦେଇଥିଲା: ପୁଣି ପଠାନ୍ତୁ।')
          : t('Date saved. The calendar is updated.', 'ତାରିଖ ସଂରକ୍ଷିତ। କ୍ୟାଲେଣ୍ଡର ଅଦ୍ୟତନ ହେଲା।'));
      }}>
        <label className="text-sm">{t('Demarcation date', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ')}<input className={field} type="date" required value={editing.date ?? ''} onChange={event => setForm({ ...editing, date: event.target.value })} /></label>
        <label className="text-sm">{t('Time', 'ସମୟ')}<input className={field} type="time" value={editing.time ?? ''} onChange={event => setForm({ ...editing, time: event.target.value })} /></label>
        <label className="text-sm sm:col-span-2">{t('Reason (optional)', 'କାରଣ (ଇଚ୍ଛାଧୀନ)')}<input className={field} maxLength={120} value={editing.reason ?? ''}
          placeholder={t('e.g. police not available on that day', 'ଯଥା: ସେଦିନ ପୋଲିସ ଉପଲବ୍ଧ ନାହିଁ')} onChange={event => setForm({ ...editing, reason: event.target.value })} /></label>
        {(item.policeLetter || item.noticeLetter) && <p className="text-xs text-amber-900 sm:col-span-4">{t('The police letter and notice already sent give the old date. Changing it opens those steps again.', 'ପଠାଯାଇଥିବା ପୋଲିସ ପତ୍ର ଓ ନୋଟିସରେ ପୁରୁଣା ତାରିଖ ଅଛି। ବଦଳାଇଲେ ସେହି ପଦକ୍ଷେପ ପୁଣି ଖୋଲିବ।')}</p>}
        <div className="flex gap-2 sm:col-span-4"><button type="submit" className={strong} disabled={busy}>{t('Save date', 'ତାରିଖ ସଂରକ୍ଷଣ')}</button>
          <button type="button" className={outline} onClick={() => setForm(undefined)}>{t('Cancel', 'ବାତିଲ')}</button></div>
      </form>}
      {editing?.kind === 'details' && <form className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-4" onSubmit={event => {
        event.preventDefault();
        void run(async () => { await updateDemarcationDetails(uid, item, { applicant: editing.applicant ?? '', village: editing.village ?? '', khata: editing.khata ?? '', plot: editing.plot ?? '' }); setForm(undefined); },
          t('Details saved.', 'ବିବରଣୀ ସଂରକ୍ଷିତ।'));
      }}>
        {detailFields(editing, value => setForm({ ...editing, ...value }))}
        <div className="flex gap-2 sm:col-span-4"><button type="submit" className={strong} disabled={busy}>{t('Save', 'ସଂରକ୍ଷଣ')}</button>
          <button type="button" className={outline} onClick={() => setForm(undefined)}>{t('Cancel', 'ବାତିଲ')}</button></div>
      </form>}
      {editing?.kind === 'delete' && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 p-3 text-sm">
        <span>{t('Delete this case and its calendar day? Letters already issued stay in the Dispatch register.', 'ଏହି ମାମଲା ଓ କ୍ୟାଲେଣ୍ଡର ତାରିଖ ବିଲୋପ କରିବେ? ଜାରି ପତ୍ର ପ୍ରେରଣ ପଞ୍ଜିରେ ରହିବ।')}</span>
        <button type="button" className={strong + ' bg-rose-800'} disabled={busy} onClick={() => void run(async () => { await deleteDemarcation(uid, item); setForm(undefined); }, t('Case deleted.', 'ମାମଲା ବିଲୋପ ହେଲା।'))}>{t('Yes, delete', 'ହଁ, ବିଲୋପ')}</button>
        <button type="button" className={outline} onClick={() => setForm(undefined)}>{t('No', 'ନା')}</button>
      </div>}
    </li>;
  }

  function detailFields(values: { applicant?: string; village?: string; khata?: string; plot?: string }, change: (value: Record<string, string>) => void) {
    return <>
      <label className="text-sm">{t('Applicant', 'ଆବେଦକ')}<input className={field} maxLength={80} value={values.applicant ?? ''} onChange={event => change({ applicant: event.target.value })} /></label>
      <label className="text-sm">{t('Village', 'ଗ୍ରାମ')}<input className={field} required list="demarcation-villages" maxLength={60} value={values.village ?? ''} onChange={event => change({ village: event.target.value })} /></label>
      <label className="text-sm">{t('Khata no.', 'ଖାତା ନଂ')}<input className={field} maxLength={40} value={values.khata ?? ''} onChange={event => change({ khata: event.target.value })} /></label>
      <label className="text-sm">{t('Plot no.', 'ପ୍ଲଟ ନଂ')}<input className={field} maxLength={80} value={values.plot ?? ''} onChange={event => change({ plot: event.target.value })} /></label>
    </>;
  }

  return <section className="space-y-4" aria-label={t('Demarcations', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')}>
    <datalist id="demarcation-villages">{villages.map(name => <option key={name} value={name} />)}</datalist>
    <div className={panel + ' space-y-3'}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{t('Demarcations', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')} · {t(`${open.length} open`, `${open.length}ଟି ଚାଲୁ`)}</h2>
        <p className="text-sm text-slate-600">{t("Letter received → date fixed → police intimated → notice to party → done → uploaded", 'ପତ୍ର ପ୍ରାପ୍ତ → ତାରିଖ ସ୍ଥିର → ପୋଲିସ ସୂଚନା → ନୋଟିସ → ସମ୍ପୂର୍ଣ୍ଣ → ଅପଲୋଡ')}</p>
      </div>
      {!start && <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm">{t("Start from the Tahasildar's letter (inward register)", 'ତହସିଲଦାରଙ୍କ ପତ୍ରରୁ ଆରମ୍ଭ କରନ୍ତୁ (ପ୍ରାପ୍ତ ପଞ୍ଜି)')}
          <select className={field} value={pick} onChange={event => setPick(event.target.value)}>
            <option value="">{t('Choose an inward letter', 'ପ୍ରାପ୍ତ ପତ୍ର ବାଛନ୍ତୁ')}</option>
            {startable.map(row => <option key={row.id} value={row.id}>{[`${t('Inward', 'ଆଗମ')} ${inwardLabel(row)}`, displayDate(row.received), row.reference, row.subject].filter(Boolean).join(' · ')}</option>)}
          </select>
        </label>
        <button type="button" className={strong} disabled={!pick || busy} onClick={() => { const letter = incoming.find(row => row.id === pick); if (letter) void begin(letter); setPick(''); }}>
          {t('Start demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଆରମ୍ଭ')}</button>
      </div>}
      {start && <form className="grid gap-3 rounded-xl border-2 border-amber-300 bg-amber-50/40 p-3 sm:grid-cols-4" onSubmit={event => {
        event.preventDefault();
        void run(async () => { await startDemarcation(uid, start.id, start); setStart(undefined); },
          t('Case started. The date is in the calendar. Next: keep or change the date.', 'ମାମଲା ଆରମ୍ଭ ହେଲା। ତାରିଖ କ୍ୟାଲେଣ୍ଡରରେ ଅଛି। ପରେ: ତାରିଖ ରଖନ୍ତୁ ବା ବଦଳାନ୍ତୁ।'));
      }}>
        <h3 className="font-semibold sm:col-span-4">{t('New demarcation case', 'ନୂଆ ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା')}
          <span className="block text-sm font-normal text-slate-700">{start.loading ? t('Reading the letter…', 'ପତ୍ର ପଢ଼ାଯାଉଛି…')
            : t(`From the letter${start.reference ? ` ${start.reference}` : ''}, received ${displayDate(start.received)}. Check each detail against the letter.`, `ପତ୍ର${start.reference ? ` ${start.reference}` : ''}ରୁ, ପ୍ରାପ୍ତି ${displayDate(start.received)}। ପ୍ରତ୍ୟେକ ବିବରଣୀ ପତ୍ର ସହ ମିଳାନ୍ତୁ।`)}</span></h3>
        {detailFields(start, value => setStart({ ...start, ...value }))}
        <label className="text-sm">{t('Date fixed by the Tahasildar', 'ତହସିଲଦାରଙ୍କ ସ୍ଥିର ତାରିଖ')}<input className={field} type="date" required value={start.tahasildarDate}
          onChange={event => setStart({ ...start, tahasildarDate: event.target.value })} /></label>
        <label className="text-sm">{t('Time (optional)', 'ସମୟ (ଇଚ୍ଛାଧୀନ)')}<input className={field} type="time" value={start.time} onChange={event => setStart({ ...start, time: event.target.value })} /></label>
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
          <button type="submit" className={strong} disabled={busy || start.loading}>{t('Start case', 'ମାମଲା ଆରମ୍ଭ')}</button>
          <button type="button" className={outline} disabled={busy} onClick={() => setStart(undefined)}>{t('Cancel', 'ବାତିଲ')}</button>
        </div>
      </form>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-950">{notice}</p>}
      {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    </div>
    {!open.length && !start && <p className="text-sm text-slate-600">{t('No open demarcation cases. Start one from a Tahasildar letter above, or press "Start demarcation" on the letter in Inward.', 'କୌଣସି ଚାଲୁ ମାମଲା ନାହିଁ। ଉପରୁ ବା ପ୍ରାପ୍ତ ପତ୍ରରେ "ସୀମା ନିର୍ଦ୍ଧାରଣ ଆରମ୍ଭ" ଦବାନ୍ତୁ।')}</p>}
    <ul className="space-y-3">{open.map(card)}</ul>
    {closed.length > 0 && <details className={panel}>
      <summary className="cursor-pointer font-semibold">{t(`Closed cases (${closed.length})`, `ବନ୍ଦ ମାମଲା (${closed.length})`)}</summary>
      <ul className="mt-2 divide-y divide-emerald-900/10 text-sm">{closed.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span>{item.village}{item.khata ? ` · ${t('Khata', 'ଖାତା')} ${item.khata}` : ''} · {t('done', 'ସମ୍ପୂର୍ଣ୍ଣ')} {displayDate(item.doneOn ?? '')} · {t('uploaded', 'ଅପଲୋଡ')} {displayDate(item.uploadedOn ?? '')}{item.portalRef ? ` · ${item.portalRef}` : ''}</span>
        <button type="button" className={link} disabled={busy} onClick={() => void run(() => reopenDemarcationStep(uid, item, 6))}>{t('Reopen', 'ପୁଣି ଖୋଲନ୍ତୁ')}</button>
      </li>)}</ul>
    </details>}
  </section>;
}
