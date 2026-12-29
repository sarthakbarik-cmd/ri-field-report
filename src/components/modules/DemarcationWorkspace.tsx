import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../lib/AuthContext';
import { guardedLeave, useNavKey } from '../../lib/navigation';
import { BackButton, Breadcrumbs } from '../common/Navigation';
import { IncomingLetterLink } from '../common/IncomingLetterLink';
import type { RIProfile } from '../../types';
import type { IncomingLetter } from '../../services/incomingLetters';
import { inwardLabel, readIncomingText, watchIncoming } from '../../services/incomingLetters';
import {
  assignMissingSerials, cleanContacts, clearStepLetter, deleteDemarcation, demarcationStopped, directedTenants, directionEnglish, directionOdia, directions,
  fixDemarcationDate, groundEnglish, groundOdia, grounds, letterField, letterSteps, markDemarcationDone,
  markDemarcationUploaded, markStepSentOutside, missingLetters, reopenDemarcationStep, saveBhulekhCheck, setLandChecked, setStopCheck, slLabel, stage,
  startDemarcation, stopChecks, tenantList, updateDemarcationDetails, watchDemarcations,
} from '../../services/demarcations';
import type { Demarcation, DemarcationDetails, Direction, EditableDetails, Ground, HistoryEntry, LetterStep, Stage, StepLetter } from '../../services/demarcations';
import { DemarcationPrints } from './DemarcationPrints';
import { DemarcationFieldVisit } from './DemarcationFieldVisit';
import { fieldVisitStarted } from '../../services/fieldVisit';
import { odiaProfileLabels } from '../../utils/profileOdia';
import { applicationPlots, compareLand } from '../../utils/demarcationLandCheck';
import type { LandCheckItem } from '../../utils/demarcationLandCheck';
import { fetchRoR } from '../../lib/landSearch/bhulekhIndex';
import { landMapHref } from '../../lib/landSearch/links';
import { ScalePrintButton } from '../land/ScalePrintButton';
import { chooseDemarcationFormat, watchDemarcationFormats, watchLetterFormats } from '../../services/letterFormats';
import type { DemarcationFormats, LetterFormat } from '../../services/letterFormats';
import type { DemarcationPrint } from './DemarcationPrints';
import { dispatchDate } from '../../services/dispatchRegister';
import type { DeskTask } from '../../utils/officeToday';
import { addDays, isDemarcationDay, taskLabel } from '../../utils/officeToday';
import { readDemarcationDetails } from '../../utils/demarcationDetails';
import { displayDate } from '../../utils/reportSnapshot';
import { DispatchModule } from './DispatchModule';
import type { DispatchDemarcation } from './DispatchModule';
import type { DemarcationTarget } from './OfficeDesk';

const panel = 'rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-4 shadow-sm';
const field = 'mt-1 block w-full rounded-lg border border-emerald-900/25 bg-white px-3 py-2 text-sm';
const strong = 'rounded-lg bg-emerald-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50';
const outline = 'rounded-lg border border-emerald-900/20 bg-white px-3 py-1.5 text-sm disabled:opacity-50';
const link = 'text-sm text-emerald-900 underline disabled:opacity-50';

/** register · start · case:{id} · letter:{id}:{step} · entry:{year}:{number} */
type View = string;
type StartForm = DemarcationDetails & { id: string; sl: string; loading?: boolean };
type DetailsForm = Required<EditableDetails>;
type StageFilter = 'active' | Stage | 'all';

const emptyStart = (): StartForm => ({ id: crypto.randomUUID(), sl: '', reference: '', received: dispatchDate(), applicant: '', village: '', khata: '', plot: '',
  tahasildarDate: '', time: '', liCaseNo: '', applicantAddress: '', area: '', kisam: '', boundaryTenants: '', tenantsByDirection: {},
  applicantFather: '', applicantCaste: '', ground: 'application', groundNote: '', policeStation: '',
  applicantMobile: '', applicantPermanentAddress: '', slotDate: '', slotNo: '', tenantContacts: {} });

/** The Edit details form, filled from the case. */
const detailsOf = (item: Demarcation): DetailsForm => ({
  liCaseNo: item.liCaseNo ?? '', reference: item.reference, applicant: item.applicant, applicantAddress: item.applicantAddress ?? '', village: item.village,
  khata: item.khata, plot: item.plot, area: item.area ?? '', kisam: item.kisam ?? '', boundaryTenants: item.boundaryTenants ?? '',
  tenantsByDirection: { ...item.tenantsByDirection }, applicantFather: item.applicantFather ?? '', applicantCaste: item.applicantCaste ?? '',
  ground: item.ground ?? 'application', groundNote: item.groundNote ?? '', policeStation: item.policeStation ?? '',
  applicantMobile: item.applicantMobile ?? '', applicantPermanentAddress: item.applicantPermanentAddress ?? '', slotDate: item.slotDate ?? '',
  slotNo: item.slotNo ?? '', tenantContacts: cleanContacts(item.tenantContacts),
});

/** When each step is due (the same rules as its Office Desk task). */
function dueDates(item: Demarcation) {
  const received = /^\d{4}-\d{2}-\d{2}$/.test(item.received) ? item.received : item.createdAt.slice(0, 10);
  const fixBy = addDays(received, 2) < item.date ? addDays(received, 2) : item.date;
  return { date: fixBy, police: addDays(item.date, -1), notices: addDays(item.date, -2), suggestedNotices: addDays(item.date, -7),
    upload: item.doneOn ? addDays(item.doneOn, 3) : '' };
}

/**
 * The Demarcation workspace: every case from the Tahasildar's letter to the report on the portal, known by the RI's SL number
 * and the Tahasil's LI case number. Each step is an Office Desk task with a due date; letters go through Dispatch.
 */
export function DemarcationWorkspace({ language, profile, target, onTargetHandled, onHome }: {
  language: 'en' | 'or';
  profile: RIProfile;
  /** Opened from the Office Desk: a case, or a new case from an inward letter. */
  target?: DemarcationTarget;
  onTargetHandled?: () => void;
  onHome?: () => void;
}) {
  const { user, login } = useAuth();
  const uid = user?.uid;
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const today = dispatchDate();
  const villages = profile.jurisdiction?.villages.map(village => village.name) ?? [];
  const [cases, setCases] = useState<Demarcation[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [incoming, setIncoming] = useState<IncomingLetter[]>([]);
  const [incomingLoaded, setIncomingLoaded] = useState(false);
  const [tasks, setTasks] = useState<DeskTask[]>([]);
  const [view, setView] = useState<View>('register');
  const [start, setStart] = useState<StartForm>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  // Register filters.
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<StageFilter>('active');
  const [villageFilter, setVillageFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [pick, setPick] = useState('');
  // Case page forms.
  const [details, setDetails] = useState<DetailsForm>();
  const [dateForm, setDateForm] = useState<{ date: string; time: string; reason: string; adjourned: boolean }>();
  const [resultForm, setResultForm] = useState<{ date: string; result: 'done' | 'not-possible'; note: string }>();
  const [upload, setUpload] = useState({ date: today, ref: '' });
  const [outside, setOutside] = useState<{ step: LetterStep; date: string }>();
  const [confirmWrite, setConfirmWrite] = useState<LetterStep>();
  const [deleting, setDeleting] = useState(false);
  const [printing, setPrinting] = useState<DemarcationPrint>();
  const [visiting, setVisiting] = useState(false);
  const [formats, setFormats] = useState<LetterFormat[]>([]);
  const [formatChoice, setFormatChoice] = useState<DemarcationFormats>({});
  const [bhulekh, setBhulekh] = useState<{ caseId: string; busy: boolean; message: string }>();

  useNavKey('demarcation.view', view, next => { setView(next); resetForms(); });
  const go = (next: View) => guardedLeave(() => { setView(next); resetForms(); setNotice(''); setError(''); window.scrollTo({ top: 0 }); });
  function resetForms() {
    setDetails(undefined); setDateForm(undefined); setResultForm(undefined); setOutside(undefined); setConfirmWrite(undefined); setDeleting(false); setPrinting(undefined); setVisiting(false); setBhulekh(undefined);
    setUpload({ date: dispatchDate(), ref: '' });
  }

  useEffect(() => {
    if (!uid) return;
    const fail = (failure: Error) => setError(failure.message);
    const stops = [
      watchDemarcations(uid, rows => { setCases(rows); setLoaded(true); }, fail),
      watchIncoming(uid, rows => { setIncoming(rows); setIncomingLoaded(true); }, fail),
      watchLetterFormats(uid, setFormats, fail),
      watchDemarcationFormats(uid, setFormatChoice, fail),
      onSnapshot(collection(db, 'users', uid, 'workDesk'), snapshot => setTasks(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as DeskTask)), fail),
    ];
    return () => stops.forEach(stop => stop());
  }, [uid]);

  // Cases started before SL numbers get theirs (and their step tasks) once.
  const numbering = useRef(false);
  useEffect(() => {
    if (!uid || numbering.current || !cases.some(item => !item.sl)) return;
    numbering.current = true;
    void assignMissingSerials(uid, cases).catch(() => { numbering.current = false; });
  }, [uid, cases]);

  // Opened from the Office Desk.
  useEffect(() => {
    if (!target || !loaded) return;
    if (target.caseId) {
      setView(cases.some(item => item.id === target.caseId) ? `case:${target.caseId}` : 'register');
      onTargetHandled?.();
    } else if (target.startLetterId) {
      if (!incomingLoaded) return;
      const letter = incoming.find(row => row.id === target.startLetterId);
      const existing = cases.find(item => item.incomingLetterId === target.startLetterId);
      if (existing) setView(`case:${existing.id}`);
      else if (letter) void begin(letter);
      onTargetHandled?.();
    } else onTargetHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, loaded, incomingLoaded]);

  async function run(task: () => Promise<unknown>, done?: string) {
    if (busy || !uid) return;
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

  async function begin(letter?: IncomingLetter) {
    setError('');
    setNotice('');
    const lastStation = [...cases].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).find(item => item.policeStation)?.policeStation ?? '';
    const base: StartForm = { ...emptyStart(), policeStation: lastStation, ...(letter ? { incomingLetterId: letter.id, reference: letter.reference, received: letter.received, loading: true } : {}) };
    setStart(base);
    setView('start');
    window.scrollTo({ top: 0 });
    if (!letter || !uid) return;
    try {
      const text = letter.textSource === 'none' ? '' : await readIncomingText(uid, letter.id);
      const found = readDemarcationDetails(`${letter.subject}\n${text}`, { villages, received: letter.received });
      setStart(current => current?.id === base.id ? { ...base, ...found, tahasildarDate: found.date || letter.due || '', loading: false } : current);
    } catch {
      setStart(current => current?.id === base.id ? { ...base, loading: false } : current);
    }
  }

  const weekday = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Intl.DateTimeFormat(language === 'or' ? 'or-IN' : 'en-IN', { weekday: 'short', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z')) : '';
  const stepName = (step: LetterStep) => step === 'police' ? t('Police intimation', 'ପୋଲିସକୁ ସୂଚନା')
    : step === 'notice' ? t('Notice to party', 'ପକ୍ଷଙ୍କୁ ନୋଟିସ') : t('Notice to boundary tenants', 'ଚୌହଦୀ ପ୍ରଜାଙ୍କୁ ନୋଟିସ');
  const stageName: Record<Stage, string> = { date: t('Date to fix', 'ତାରିଖ ସ୍ଥିର ବାକି'), letters: t('Letters to send', 'ପତ୍ର ପଠାଇବା ବାକି'),
    field: t('Field day', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଦିନ'), upload: t('Upload pending', 'ଅପଲୋଡ ବାକି'), closed: t('Closed', 'ବନ୍ଦ') };
  const stageColour: Record<Stage, string> = { date: 'bg-amber-100 text-amber-950', letters: 'bg-amber-100 text-amber-950', field: 'bg-sky-100 text-sky-950',
    upload: 'bg-violet-100 text-violet-950', closed: 'bg-emerald-100 text-emerald-950' };
  const caseName = (item: Demarcation) => [slLabel(item) || t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ'), item.liCaseNo ? `LI ${item.liCaseNo}` : ''].filter(Boolean).join(' · ');
  const letterText = (letter?: StepLetter | null) => !letter ? '' : letter.number
    ? `${t('Dispatch No.', 'ପ୍ରେରଣ ସଂଖ୍ୟା')} ${letter.number}/${letter.year} · ${displayDate(letter.date)}` : `${t('Sent another way', 'ଅନ୍ୟ ଉପାୟରେ ପଠାଗଲା')} · ${displayDate(letter.date)}`;

  /** The case's next step in a few words, with its due date, and whether it is overdue. */
  function nextTask(item: Demarcation): { text: string; overdue: boolean } {
    const due = dueDates(item);
    const s = stage(item);
    if (s === 'date') return { text: t(`Fix the date by ${displayDate(due.date)}`, `${displayDate(due.date)} ସୁଦ୍ଧା ତାରିଖ ସ୍ଥିର କରନ୍ତୁ`), overdue: due.date < today };
    if (s === 'letters') {
      const missing = missingLetters(item);
      const by = missing.includes('police') && !missing.some(step => step !== 'police') ? due.police : due.notices;
      return { text: `${t('Send', 'ପଠାନ୍ତୁ')}: ${missing.map(stepName).join(', ')}`, overdue: by < today };
    }
    if (s === 'field') return { text: item.date < today ? t('Enter the field day result', 'ଫଳାଫଳ ଲେଖନ୍ତୁ') : `${t('Field day', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')} ${weekday(item.date)} ${displayDate(item.date)}`, overdue: item.date < today };
    if (s === 'upload') return { text: t(`Upload by ${displayDate(due.upload)}`, `${displayDate(due.upload)} ସୁଦ୍ଧା ଅପଲୋଡ`), overdue: due.upload < today };
    return { text: `${t('Uploaded', 'ଅପଲୋଡ')} ${displayDate(item.uploadedOn ?? '')}${item.portalRef ? ` · ${item.portalRef}` : ''}`, overdue: false };
  }

  const active = cases.filter(item => stage(item) !== 'closed');
  const weekEnd = addDays(today, 7);
  const counts = {
    active: active.length,
    week: active.filter(item => !item.doneOn && item.date >= today && item.date <= weekEnd).length,
    letters: active.filter(item => stage(item) === 'letters').length,
    upload: active.filter(item => stage(item) === 'upload').length,
    overdue: active.filter(item => nextTask(item).overdue).length,
    closedMonth: cases.filter(item => item.uploadedOn?.slice(0, 7) === today.slice(0, 7)).length,
  };
  const linked = new Set(cases.map(item => item.incomingLetterId).filter(Boolean));
  const demarcationLike = (row: IncomingLetter) => /demarc|ସୀମା|ମାପ/iu.test(`${row.subject} ${row.summary ?? ''}`);
  const startable = incoming.filter(row => row.inward && !linked.has(row.id))
    .sort((a, b) => Number(demarcationLike(b)) - Number(demarcationLike(a)) || b.received.localeCompare(a.received)).slice(0, 80);
  const caseVillages = [...new Set(cases.map(item => item.village).filter(Boolean))].sort();

  const filtered = useMemo(() => {
    const words = search.trim().toLowerCase();
    return cases.filter(item => {
      const s = stage(item);
      if (stageFilter === 'active' ? s === 'closed' : stageFilter !== 'all' && s !== stageFilter) return false;
      if (villageFilter && item.village !== villageFilter) return false;
      if (monthFilter && item.date.slice(0, 7) !== monthFilter) return false;
      if (!words) return true;
      return [slLabel(item), item.sl ? String(item.sl) : '', item.liCaseNo, item.applicant, item.village, item.khata, item.plot, item.reference]
        .some(value => (value ?? '').toLowerCase().includes(words));
    }).sort((a, b) => stageFilter === 'closed' || stageFilter === 'all'
      ? (b.slYear ?? '').localeCompare(a.slYear ?? '') || (b.sl ?? 0) - (a.sl ?? 0)
      : Number(nextTask(b).overdue) - Number(nextTask(a).overdue) || a.date.localeCompare(b.date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cases, search, stageFilter, villageFilter, monthFilter, today, language]);

  if (!uid) return <section className="mx-auto max-w-6xl p-4">
    <button type="button" className={strong} onClick={() => void login().catch(failure => setError(String(failure)))}>{t('Sign in to open Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ')}</button>
  </section>;

  const [kind, caseId, extra] = view.split(':');
  const current = (kind === 'case' || kind === 'letter') ? cases.find(item => item.id === caseId) : undefined;
  const screen = kind === 'start' && start ? 'start' : (kind === 'case' || kind === 'letter') && current ? kind : kind === 'entry' ? 'entry' : 'register';
  const crumbs = [{ label: t('Home', 'ମୂଳ ପୃଷ୍ଠା'), onClick: onHome }, { label: t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ'), onClick: screen === 'register' ? undefined : () => go('register') },
    ...(screen === 'start' ? [{ label: t('New case', 'ନୂଆ ମାମଲା') }] : current ? [{ label: caseName(current), onClick: screen === 'case' ? undefined : () => go(`case:${current.id}`) }] : []),
    ...(screen === 'letter' && extra ? [{ label: stepName(extra as LetterStep) }] : screen === 'entry' ? [{ label: t('Dispatch letter', 'ପ୍ରେରିତ ପତ୍ର') }] : [])];

  const messages = <>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-2 text-sm text-emerald-950">{notice}</p>}
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
  </>;

  return <section className="mx-auto max-w-[1200px] space-y-4 p-4 sm:p-6" data-demarcation-screen={screen}>
    <datalist id="demarcation-villages">{villages.map(name => <option key={name} value={name} />)}</datalist>
    <header className={panel + ' flex flex-wrap items-center justify-between gap-3 bg-amber-50/60'}>
      <div className="flex min-w-0 items-center gap-3">
        <BackButton fallback={screen === 'register' ? onHome : () => go(screen === 'letter' && current ? `case:${current.id}` : 'register')} language={language}
          label={screen === 'register' ? t('Home', 'ମୂଳ ପୃଷ୍ଠା') : (screen === 'letter' || screen === 'entry') && current ? caseName(current) : t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')} />
        <div className="min-w-0">
          <Breadcrumbs crumbs={crumbs} />
          <h1 className="text-2xl font-bold text-emerald-950">{screen === 'register' || screen === 'start' ? t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ') : current ? caseName(current) : t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')}</h1>
        </div>
      </div>
      {screen === 'register' && <button type="button" className={outline} onClick={() => void begin()}>{t('Start without an inward letter', 'ପ୍ରାପ୍ତ ପତ୍ର ବିନା ଆରମ୍ଭ')}</button>}
    </header>

    {screen === 'register' && <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label={t('Summary', 'ସାରାଂଶ')}>
        {([['active', counts.active, t('Active cases', 'ଚାଲୁ ମାମଲା'), 'active'], ['week', counts.week, t('Field days this week', 'ଏହି ସପ୍ତାହ ସୀମା ନିର୍ଦ୍ଧାରଣ'), 'field'],
          ['letters', counts.letters, t('Letters to send', 'ପତ୍ର ପଠାଇବା ବାକି'), 'letters'], ['upload', counts.upload, t('Uploads pending', 'ଅପଲୋଡ ବାକି'), 'upload'],
          ['overdue', counts.overdue, t('Overdue', 'ବିଳମ୍ବ'), 'active'], ['closed', counts.closedMonth, t('Closed this month', 'ଏହି ମାସ ବନ୍ଦ'), 'closed']] as const).map(([key, value, label, filter]) =>
          <button key={key} type="button" data-count={key} onClick={() => setStageFilter(filter as StageFilter)}
            className={`rounded-xl border bg-white p-3 text-left ${key === 'overdue' && value ? 'border-rose-300' : 'border-emerald-900/15'}`}>
            <span className={`block text-2xl font-bold ${key === 'overdue' && value ? 'text-rose-800' : 'text-emerald-950'}`}>{value}</span>
            <span className="text-xs text-slate-700">{label}</span>
          </button>)}
      </div>
      <div className={panel + ' space-y-3'}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm">{t("Start a case from the Tahasildar's letter (inward register)", 'ତହସିଲଦାରଙ୍କ ପତ୍ରରୁ ମାମଲା ଆରମ୍ଭ (ପ୍ରାପ୍ତ ପଞ୍ଜି)')}
            <select className={field} value={pick} onChange={event => setPick(event.target.value)}>
              <option value="">{t('Choose an inward letter', 'ପ୍ରାପ୍ତ ପତ୍ର ବାଛନ୍ତୁ')}</option>
              {startable.map(row => <option key={row.id} value={row.id}>{[`${t('Inward', 'ଆଗମ')} ${inwardLabel(row)}`, displayDate(row.received), row.reference, row.subject].filter(Boolean).join(' · ')}</option>)}
            </select>
          </label>
          <button type="button" className={strong} disabled={!pick || busy} onClick={() => { const letter = incoming.find(row => row.id === pick); if (letter) void begin(letter); setPick(''); }}>
            {t('Start case', 'ମାମଲା ଆରମ୍ଭ')}</button>
        </div>
        {messages}
      </div>
      <div className={panel + ' space-y-3'}>
        <div className="grid gap-2 sm:grid-cols-4">
          <label className="text-sm sm:col-span-1">{t('Search', 'ଖୋଜନ୍ତୁ')}<input className={field} type="search" value={search} onChange={event => setSearch(event.target.value)}
            placeholder={t('SL, LI no., name, khata, plot', 'SL, LI ନଂ, ନାମ, ଖାତା, ପ୍ଲଟ')} /></label>
          <label className="text-sm">{t('Stage', 'ପର୍ଯ୍ୟାୟ')}<select className={field} value={stageFilter} onChange={event => setStageFilter(event.target.value as StageFilter)}>
            <option value="active">{t('All active', 'ସମସ୍ତ ଚାଲୁ')}</option>
            {(['date', 'letters', 'field', 'upload', 'closed'] as Stage[]).map(value => <option key={value} value={value}>{stageName[value]}</option>)}
            <option value="all">{t('All cases', 'ସମସ୍ତ ମାମଲା')}</option>
          </select></label>
          <label className="text-sm">{t('Village', 'ଗ୍ରାମ')}<select className={field} value={villageFilter} onChange={event => setVillageFilter(event.target.value)}>
            <option value="">{t('All villages', 'ସମସ୍ତ ଗ୍ରାମ')}</option>
            {caseVillages.map(name => <option key={name} value={name}>{name}</option>)}
          </select></label>
          <label className="text-sm">{t('Field day in month', 'ମାସ')}<input className={field} type="month" value={monthFilter} onChange={event => setMonthFilter(event.target.value)} /></label>
        </div>
        {!loaded ? <p className="text-sm text-slate-600">{t('Loading…', 'ଲୋଡ ହେଉଛି…')}</p>
          : !filtered.length ? <p className="text-sm text-slate-600">{cases.length ? t('No case matches these filters.', 'ଏହି ବାଛିବା ସହ କୌଣସି ମାମଲା ମେଳ ଖାଉନାହିଁ।')
            : t('No demarcation cases yet. Start one from a Tahasildar letter above.', 'ଏପର୍ଯ୍ୟନ୍ତ କୌଣସି ମାମଲା ନାହିଁ। ଉପରୁ ତହସିଲଦାରଙ୍କ ପତ୍ରରୁ ଆରମ୍ଭ କରନ୍ତୁ।')}</p>
          : <ul className="divide-y divide-emerald-900/10 rounded-xl border border-emerald-900/15 bg-white">{filtered.map(item => {
            const next = nextTask(item);
            const s = stage(item);
            return <li key={item.id} data-case-row={item.id}>
              <button type="button" className="grid w-full gap-1 px-3 py-2 text-left hover:bg-emerald-50/60 sm:grid-cols-[9rem_1fr_9rem_12rem] sm:items-center sm:gap-3" onClick={() => go(`case:${item.id}`)}>
                <span className="text-sm"><strong>{slLabel(item) || '—'}</strong>{item.liCaseNo && <span className="block text-xs text-slate-600">LI {item.liCaseNo}</span>}</span>
                <span className="min-w-0 break-words text-sm">{item.village}{item.khata ? ` · ${t('Khata', 'ଖାତା')} ${item.khata}` : ''}{item.plot ? ` · ${t('Plot', 'ପ୍ଲଟ')} ${item.plot}` : ''}
                  {item.applicant && <span className="block text-xs text-slate-600">{item.applicant}</span>}</span>
                <span className="text-sm">{weekday(item.date)} {displayDate(item.date)}{item.time ? ` · ${item.time}` : ''}</span>
                <span className="text-xs"><span className={`rounded px-2 py-0.5 font-semibold ${stageColour[s]}`}>{stageName[s]}</span>
                  <span className={`mt-1 block ${next.overdue ? 'font-semibold text-rose-800' : 'text-slate-700'}`}>{next.overdue ? `${t('Overdue', 'ବିଳମ୍ବ')}: ` : ''}{next.text}</span></span>
              </button>
            </li>;
          })}</ul>}
      </div>
    </>}

    {screen === 'start' && start && <form className={panel + ' grid gap-3 sm:grid-cols-4'} onSubmit={event => {
      event.preventDefault();
      const typed = start.sl.trim() ? Number(start.sl) : undefined;
      if (typed !== undefined && cases.some(item => item.slYear === today.slice(0, 4) && item.sl === typed)) { setError(t(`SL ${typed} is already used this year.`, `SL ${typed} ଏହି ବର୍ଷ ବ୍ୟବହୃତ।`)); return; }
      void run(async () => {
        const { sl: _sl, loading: _loading, id, ...fields } = start;
        void _sl; void _loading;
        const item = await startDemarcation(uid, id, fields, typed);
        setStart(undefined);
        setView(`case:${item.id}`);
      }, t('Case started. Its date and step tasks are in the Office Desk. Next: keep or change the date.', 'ମାମଲା ଆରମ୍ଭ ହେଲା। ତାରିଖ ଓ କାର୍ଯ୍ୟ କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜିରେ ଅଛି। ପରେ: ତାରିଖ ରଖନ୍ତୁ ବା ବଦଳାନ୍ତୁ।'));
    }}>
      <h2 className="text-lg font-bold sm:col-span-4">{t('New demarcation case', 'ନୂଆ ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା')}
        <span className="block text-sm font-normal text-slate-700">{start.loading ? t('Reading the letter…', 'ପତ୍ର ପଢ଼ାଯାଉଛି…')
          : start.incomingLetterId ? t(`From the letter${start.reference ? ` ${start.reference}` : ''}, received ${displayDate(start.received)}. Check each detail against the letter.`, `ପତ୍ର${start.reference ? ` ${start.reference}` : ''}ରୁ, ପ୍ରାପ୍ତି ${displayDate(start.received)}। ପ୍ରତ୍ୟେକ ବିବରଣୀ ପତ୍ର ସହ ମିଳାନ୍ତୁ।`)
          : t('Not linked to an inward letter. Enter the details from the letter.', 'ପ୍ରାପ୍ତ ପତ୍ର ସହ ଯୋଡ଼ା ନାହିଁ। ପତ୍ରରୁ ବିବରଣୀ ଲେଖନ୍ତୁ।')}</span></h2>
      <label className="text-sm">{t('Our SL no.', 'ଆମ SL ନଂ')}<input className={field} inputMode="numeric" pattern="[0-9]*" value={start.sl} onChange={event => setStart({ ...start, sl: event.target.value })}
        placeholder={t('next number (automatic)', 'ପରବର୍ତ୍ତୀ ସଂଖ୍ୟା (ସ୍ୱତଃ)')} /></label>
      <label className="text-sm">{t('LI case no. (Tahasil)', 'LI ମାମଲା ନଂ (ତହସିଲ)')}<input className={field} maxLength={40} value={start.liCaseNo ?? ''} onChange={event => setStart({ ...start, liCaseNo: event.target.value })} /></label>
      <label className="text-sm">{t("Tahasildar's letter no.", 'ତହସିଲଦାରଙ୍କ ପତ୍ର ନଂ')}<input className={field} maxLength={80} value={start.reference} onChange={event => setStart({ ...start, reference: event.target.value })} /></label>
      <label className="text-sm">{t('Received on', 'ପ୍ରାପ୍ତି ତାରିଖ')}<input className={field} type="date" value={start.received} onChange={event => setStart({ ...start, received: event.target.value })} /></label>
      <label className="text-sm">{t('Applicant (party)', 'ଆବେଦକ (ପକ୍ଷ)')}<input className={field} maxLength={80} value={start.applicant} onChange={event => setStart({ ...start, applicant: event.target.value })} /></label>
      <label className="text-sm">{t("Father's / husband's name", 'ପିତା / ସ୍ୱାମୀଙ୍କ ନାମ')}<input className={field} maxLength={80} value={start.applicantFather ?? ''} onChange={event => setStart({ ...start, applicantFather: event.target.value })} /></label>
      <label className="text-sm">{t('Caste', 'ଜାତି')}<input className={field} maxLength={40} value={start.applicantCaste ?? ''} onChange={event => setStart({ ...start, applicantCaste: event.target.value })} /></label>
      <label className="text-sm">{t('Address (At/Po)', 'ଠିକଣା')}<input className={field} maxLength={120} value={start.applicantAddress ?? ''} onChange={event => setStart({ ...start, applicantAddress: event.target.value })} /></label>
      <label className="text-sm">{t('Village', 'ଗ୍ରାମ')}<input className={field} required list="demarcation-villages" maxLength={60} value={start.village} onChange={event => setStart({ ...start, village: event.target.value })} /></label>
      <label className="text-sm">{t('Khata no.', 'ଖାତା ନଂ')}<input className={field} maxLength={40} value={start.khata} onChange={event => setStart({ ...start, khata: event.target.value })} /></label>
      <label className="text-sm">{t('Plot no.', 'ପ୍ଲଟ ନଂ')}<input className={field} maxLength={80} value={start.plot} onChange={event => setStart({ ...start, plot: event.target.value })} /></label>
      <label className="text-sm">{t('Area (acres)', 'ରକବା (ଏକର)')}<input className={field} maxLength={30} value={start.area ?? ''} onChange={event => setStart({ ...start, area: event.target.value })} /></label>
      <label className="text-sm">{t('Date fixed by the Tahasildar', 'ତହସିଲଦାରଙ୍କ ସ୍ଥିର ତାରିଖ')}<input className={field} type="date" required value={start.tahasildarDate} onChange={event => setStart({ ...start, tahasildarDate: event.target.value })} /></label>
      <label className="text-sm">{t('Time (optional)', 'ସମୟ (ଇଚ୍ଛାଧୀନ)')}<input className={field} type="time" value={start.time} onChange={event => setStart({ ...start, time: event.target.value })} /></label>
      {groundFields(start, next => setStart({ ...start, ...next }))}
      <label className="text-sm">{t('Police station', 'ଥାନା')}<input className={field} maxLength={60} value={start.policeStation ?? ''} onChange={event => setStart({ ...start, policeStation: event.target.value })} /></label>
      {tenantBoxes(start.tenantsByDirection ?? {}, start.boundaryTenants ?? '', (byDirection, unsorted) => setStart({ ...start, tenantsByDirection: byDirection, boundaryTenants: unsorted }))}
      <div className="flex flex-wrap items-end gap-2 sm:col-span-4">
        <button type="submit" className={strong} disabled={busy || start.loading}>{t('Start case', 'ମାମଲା ଆରମ୍ଭ')}</button>
        <button type="button" className={outline} disabled={busy} onClick={() => { setStart(undefined); go('register'); }}>{t('Cancel', 'ବାତିଲ')}</button>
      </div>
      <div className="sm:col-span-4">{messages}</div>
    </form>}

    {screen === 'case' && current && casePage(current)}

    {screen === 'letter' && current && extra && <div key={view} className="space-y-2">
      <button type="button" className={outline} onClick={() => go(`case:${current.id}`)}>← {t(`Back to ${caseName(current)}`, `${caseName(current)}କୁ ଫେରନ୍ତୁ`)}</button>
      <DispatchModule embedded profile={profile} interfaceLanguage={language} initialDemarcation={letterFor(current, extra as LetterStep)} />
    </div>}

    {screen === 'entry' && <div key={view} className="space-y-2">
      <button type="button" className={outline} onClick={() => go(caseId ? `case:${caseId}` : 'register')}>← {t('Back to the case', 'ମାମଲାକୁ ଫେରନ୍ତୁ')}</button>
      <DispatchModule embedded profile={profile} interfaceLanguage={language} initialEntry={{ year: extra?.split('/')[0] ?? '', number: Number(extra?.split('/')[1]) }} />
    </div>}
  </section>;

  /** What Dispatch Compose is filled with for one of the case's letters. */
  function letterFor(item: Demarcation, step: LetterStep): DispatchDemarcation {
    const letter = incoming.find(row => row.id === item.incomingLetterId);
    return { id: item.id, step, incomingId: item.incomingLetterId, label: `Demarcation ${caseName(item)}`, formatId: formatChoice[step] ?? 'standard',
      values: { applicant: item.applicant, address: item.applicantAddress, village: item.village, khata: item.khata, plot: item.plot,
        date: item.date, time: item.time, reference: item.reference, referenceDate: letter?.letterDate, liCaseNo: item.liCaseNo,
        sl: item.sl ? `${item.sl}/${item.slYear ?? ''}` : '', tahasil: (language === 'or' ? odiaProfileLabels(profile).tahasil : '') || profile.tahasil || '', applicantFather: item.applicantFather,
        area: item.area, kisam: item.kisam, policeStation: item.policeStation, tenants: directedTenants(item) } };
  }

  function historyText(entry: HistoryEntry) {
    const step = entry.step ? stepName(entry.step) : '';
    const labels: Record<HistoryEntry['event'], string> = {
      started: t('Case started', 'ମାମଲା ଆରମ୍ଭ'), 'date-kept': t('Date kept', 'ତାରିଖ ରହିଲା'), 'date-changed': t('Date changed', 'ତାରିଖ ବଦଳିଲା'),
      adjourned: t('Field day adjourned', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ସ୍ଥଗିତ'), letter: `${step} ${t('issued', 'ଜାରି')}`, 'letter-cancelled': `${step} ${t('cancelled', 'ବାତିଲ')}`,
      'sent-outside': `${step} ${t('sent another way', 'ଅନ୍ୟ ଉପାୟରେ ପଠାଗଲା')}`, done: t('Demarcation done', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ହେଲା'),
      'not-possible': t('Could not be done', 'କରାଯାଇପାରିଲା ନାହିଁ'), uploaded: t('Report uploaded on portal', 'ପୋର୍ଟାଲରେ ପ୍ରତିବେଦନ ଅପଲୋଡ'),
      reopened: t('Reopened', 'ପୁଣି ଖୋଲାଗଲା'), edited: t('Details edited', 'ବିବରଣୀ ସମ୍ପାଦିତ'), 'land-checked': t('Land schedule checked', 'ଜମି ବିବରଣୀ ଯାଞ୍ଚ ହେଲା'),
      'stop-check': t('SOP rule 4 check', 'SOP ନିୟମ ୪ ଯାଞ୍ଚ'),
      'bhulekh-check': t('Checked with Bhulekh', 'ଭୂଲେଖ ସହ ଯାଞ୍ଚ'),
    };
    const detail = (entry.detail ?? '').replace(/\d{4}-\d{2}-\d{2}/g, value => displayDate(value));
    return `${labels[entry.event] ?? entry.event}${detail ? ` · ${detail}` : ''}`;
  }

  function casePage(item: Demarcation) {
    const s = stage(item);
    const due = dueDates(item);
    const letter = incoming.find(row => row.id === item.incomingLetterId);
    const tenants = tenantList(item);
    const daysLeft = Math.round((Date.parse(item.date) - Date.parse(today)) / 86_400_000);
    const sameDay = tasks.filter(task => !task.completed && !task.dispatchCancelled && (task.scheduled || task.visit) === item.date
      && task.demarcationId !== item.id && (isDemarcationDay(task) || !task.demarcationStep));
    const steps: [string, boolean, string][] = [
      [t('Letter received', 'ପତ୍ର ପ୍ରାପ୍ତ'), true, displayDate(item.received)],
      [t('Date fixed', 'ତାରିଖ ସ୍ଥିର'), item.dateFixed, item.dateFixed ? displayDate(item.date) : ''],
      [t('Police intimated', 'ପୋଲିସକୁ ସୂଚନା'), Boolean(item.policeLetter), item.policeLetter ? displayDate(item.policeLetter.date) : ''],
      [t('Notices sent', 'ନୋଟିସ ପଠାଗଲା'), Boolean(item.noticeLetter && item.tenantsLetter), item.noticeLetter && item.tenantsLetter ? t('party + boundary tenants', 'ପକ୍ଷ + ଚୌହଦୀ ପ୍ରଜା')
        : item.noticeLetter || item.tenantsLetter ? t('1 of 2', '୨ରୁ ୧') : ''],
      [item.result === 'not-possible' ? t('Could not be done', 'କରାଯାଇପାରିଲା ନାହିଁ') : t('Demarcation done', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ହେଲା'), Boolean(item.doneOn), item.doneOn ? displayDate(item.doneOn) : ''],
      [t('Uploaded on portal', 'ପୋର୍ଟାଲରେ ଅପଲୋଡ'), Boolean(item.uploadedOn), item.uploadedOn ? displayDate(item.uploadedOn) : ''],
    ];
    const firstOpen = steps.findIndex(([, done]) => !done);
    const checks: [boolean, string][] = [
      [Boolean(item.landChecked), item.landChecked ? t(`Land schedule checked with the record (${displayDate(item.landChecked)})`, `ଜମି ବିବରଣୀ ରେକର୍ଡ ସହ ଯାଞ୍ଚ ହେଲା (${displayDate(item.landChecked)})`)
        : t('Land schedule in the application not yet checked with the record', 'ଆବେଦନର ଜମି ବିବରଣୀ ରେକର୍ଡ ସହ ଯାଞ୍ଚ ହୋଇନାହିଁ')],
      [tenants.length > 0, tenants.length ? t(`${tenants.length} boundary tenant(s) listed`, `${tenants.length} ଜଣ ଚୌହଦୀ ପ୍ରଜା ତାଲିକାରେ`) : t('No boundary tenants listed', 'କୌଣସି ଚୌହଦୀ ପ୍ରଜା ତାଲିକାରେ ନାହିଁ')],
      [Boolean(item.applicant && (item.applicantAddress || item.village)), item.applicant ? t(`Party: ${item.applicant}${item.applicantAddress ? `, ${item.applicantAddress}` : ''}`, `ପକ୍ଷ: ${item.applicant}${item.applicantAddress ? `, ${item.applicantAddress}` : ''}`)
        : t("Party's name missing", 'ପକ୍ଷଙ୍କ ନାମ ନାହିଁ')],
    ];
    const mismatches = item.bhulekhCheck?.items.filter(entry => entry.ok === false) ?? [];
    if (mismatches.length) checks.unshift([false, `${t('Bhulekh', 'ଭୂଲେଖ')}: ${mismatches.map(entry => checkLine(entry)).join('; ')}`]);
    const missingChecks = checks.filter(([ok]) => !ok).map(([, text]) => text);
    const write = (step: LetterStep) => {
      if (step !== 'police' && missingChecks.length && confirmWrite !== step) { setConfirmWrite(step); return; }
      go(`letter:${item.id}:${step}`);
    };
    const section = (title: string, body: ReactNode, attr?: string) => <section className={panel + ' space-y-2'} data-section={attr}>
      <h2 className="font-bold text-emerald-950">{title}</h2>{body}
    </section>;
    const row = (label: string, value?: string) => value ? <div className="text-sm"><span className="text-slate-600">{label}: </span>{value}</div> : null;

    return <div className="space-y-4">
      <div className={panel + ' space-y-3'}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-slate-700">{item.village}{item.khata ? ` · ${t('Khata', 'ଖାତା')} ${item.khata}` : ''}{item.plot ? ` · ${t('Plot', 'ପ୍ଲଟ')} ${item.plot}` : ''}{item.applicant ? ` · ${item.applicant}` : ''}</p>
          <span className={`rounded px-2 py-0.5 text-xs font-semibold ${stageColour[s]}`}>{stageName[s]}</span>
        </div>
        <ol className="grid gap-1 text-xs sm:grid-cols-6" aria-label={t('Steps', 'ପଦକ୍ଷେପ')}>
          {steps.map(([label, done, info], index) => <li key={label} aria-current={index === firstOpen ? 'step' : undefined}
            className={`rounded-lg border px-2 py-1 ${done ? 'border-emerald-300 bg-emerald-50 text-emerald-950' : index === firstOpen ? 'border-amber-400 bg-amber-50 font-semibold text-amber-950' : 'border-slate-200 text-slate-500'}`}>
            <span>{done ? '✓' : index + 1} {label}</span>{info && <span className="block font-normal">{info}</span>}
          </li>)}
        </ol>
        {messages}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {section(t('Date of demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ'), <>
          <p className={`text-lg font-semibold ${!item.doneOn && daysLeft < 0 ? 'text-rose-800' : 'text-emerald-950'}`}>{weekday(item.date)} {displayDate(item.date)}{item.time ? ` · ${item.time}` : ''}
            {!item.doneOn && <span className="ml-2 text-sm font-normal">{daysLeft < 0 ? t(`${-daysLeft} day(s) ago`, `${-daysLeft} ଦିନ ପୂର୍ବେ`) : daysLeft === 0 ? t('Today', 'ଆଜି') : t(`in ${daysLeft} day(s)`, `${daysLeft} ଦିନ ପରେ`)}</span>}</p>
          {item.date !== item.tahasildarDate && <p className="text-sm text-slate-600">{t(`Tahasildar fixed ${displayDate(item.tahasildarDate)}`, `ତହସିଲଦାର ${displayDate(item.tahasildarDate)} ସ୍ଥିର କରିଥିଲେ`)}{item.changeReason ? ` · ${item.changeReason}` : ''}</p>}
          {sameDay.length > 0 && !item.doneOn && <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-950" data-clash>{t('Also on this day:', 'ଏହି ଦିନ ଆହୁରି:')} {sameDay.map(task => task.calendarTitle || taskLabel(task)).join('; ')}</p>}
          {!item.dateFixed && <div className="flex flex-wrap gap-2">
            <button type="button" className={strong} disabled={busy} onClick={() => void run(() => fixDemarcationDate(uid!, item, item.date, item.time),
              t(`Date kept: ${displayDate(item.date)}. Next: police letter and notices.`, `ତାରିଖ ରହିଲା: ${displayDate(item.date)}।`))}>{t(`Keep ${displayDate(item.date)}`, `${displayDate(item.date)} ରଖନ୍ତୁ`)}</button>
            <button type="button" className={outline} disabled={busy} onClick={() => setDateForm({ date: item.date, time: item.time, reason: '', adjourned: false })}>{t('Change the date', 'ତାରିଖ ବଦଳାନ୍ତୁ')}</button>
            <span className={`self-center text-xs ${due.date < today ? 'font-semibold text-rose-800' : 'text-slate-600'}`}>{t(`Fix by ${displayDate(due.date)}`, `${displayDate(due.date)} ସୁଦ୍ଧା`)}</span>
          </div>}
          {item.dateFixed && !item.doneOn && !dateForm && <button type="button" className={link} disabled={busy} onClick={() => setDateForm({ date: item.date, time: item.time, reason: item.changeReason ?? '', adjourned: false })}>{t('Change date', 'ତାରିଖ ବଦଳାନ୍ତୁ')}</button>}
          {dateForm && dateFormBox(item)}
        </>, 'date')}

        {section(t("Tahasildar's letter", 'ତହସିଲଦାରଙ୍କ ପତ୍ର'), <>
          {row(t('LI case no.', 'LI ମାମଲା ନଂ'), item.liCaseNo)}
          {row(t('Letter no.', 'ପତ୍ର ନଂ'), item.reference)}
          {row(t('Received', 'ପ୍ରାପ୍ତି'), displayDate(item.received))}
          {row(t('Our SL no.', 'ଆମ SL ନଂ'), slLabel(item))}
          {item.incomingLetterId && <IncomingLetterLink uid={uid} id={item.incomingLetterId} className={outline}>{t('Open the letter', 'ପତ୍ର ଖୋଲନ୍ତୁ')}{letter?.inward ? ` · ${t('Inward', 'ଆଗମ')} ${inwardLabel(letter)}` : ''}</IncomingLetterLink>}
        </>, 'letter')}
      </div>

      {details ? detailsBox(item) : <div className="grid gap-4 lg:grid-cols-3">
        {section(t('Land schedule', 'ଜମି ବିବରଣୀ'), <>
          {row(t('Village', 'ଗ୍ରାମ'), item.village)}{row(t('Khata no.', 'ଖାତା ନଂ'), item.khata)}{row(t('Plot no.', 'ପ୍ଲଟ ନଂ'), item.plot)}
          {row(t('Area', 'ରକବା'), item.area)}{row(t('Kisam', 'କିସମ'), item.kisam)}
          {bhulekhBox(item)}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={Boolean(item.landChecked)} disabled={busy}
            onChange={event => void run(() => setLandChecked(uid!, item, event.target.checked ? today : null))} />
            <span>{t('Checked with the record (RoR)', 'ରେକର୍ଡ (ଖତିୟାନ) ସହ ଯାଞ୍ଚ ହେଲା')}
              {!item.landChecked && mismatches.length > 0 && <span className="block text-xs text-slate-600">{t("Not ticked by itself: something doesn't match. Tick it once you've looked.", 'ନିଜେ ଟିକ୍ ହୋଇନାହିଁ: କିଛି ମେଳ ଖାଉନାହିଁ। ଦେଖିସାରିବା ପରେ ଟିକ୍ କରନ୍ତୁ।')}</span>}</span></label>
        </>, 'land')}
        {section(t('Party', 'ପକ୍ଷ'), <>{row(t('Applicant', 'ଆବେଦକ'), item.applicant)}{row(t('Father / husband', 'ପିତା / ସ୍ୱାମୀ'), item.applicantFather)}
          {row(t('Caste', 'ଜାତି'), item.applicantCaste)}{row(t('Address', 'ଠିକଣା'), item.applicantAddress)}
          {row(t('Permanent address', 'ସ୍ଥାୟୀ ଠିକଣା'), item.applicantPermanentAddress)}{row(t('Contact number', 'ମୋବାଇଲ ନଂ'), item.applicantMobile)}
          {row(t('Portal slot', 'ପୋର୍ଟାଲ ସ୍ଲଟ'), [item.slotDate && displayDate(item.slotDate), item.slotNo && `${t('Slot', 'ସ୍ଲଟ')} ${item.slotNo}`].filter(Boolean).join(' · '))}
          {row(t('Why the case came', 'ମାମଲାର କାରଣ'), item.ground ? `${t(groundEnglish[item.ground], groundOdia[item.ground])}${item.groundNote ? ` · ${item.groundNote}` : ''}` : '')}
          {row(t('Police station', 'ଥାନା'), item.policeStation)}
          {!item.applicant && <p className="text-sm text-slate-600">{t('Not entered.', 'ଲେଖାଯାଇନାହିଁ।')}</p>}</>, 'party')}
        {section(`${t('Boundary tenants', 'ଚୌହଦୀ ପ୍ରଜା')} · ${tenants.length}`, <>{mapButton(item)}{tenants.length
          ? <ol className="list-decimal pl-5 text-sm">{directedTenants(item).map((tenant, index) => <li key={index}>{tenant.name}
            <span className={`ml-1 text-xs ${tenant.direction ? 'text-slate-600' : 'text-amber-900'}`}>({tenant.direction ? t(directionEnglish[tenant.direction], directionOdia[tenant.direction]) : t('direction not set', 'ଦିଗ ଦିଆଯାଇନାହିଁ')})</span></li>)}</ol>
          : <p className="text-sm text-slate-600">{t('None listed yet. They all get one notice with one Dispatch number.', 'ଏପର୍ଯ୍ୟନ୍ତ ନାହିଁ। ସମସ୍ତଙ୍କୁ ଗୋଟିଏ ପ୍ରେରଣ ସଂଖ୍ୟାରେ ଗୋଟିଏ ନୋଟିସ।')}</p>}</>, 'tenants')}
        <div className="lg:col-span-3"><button type="button" className={outline} disabled={busy} onClick={() => setDetails(detailsOf(item))}>{t('Edit details', 'ବିବରଣୀ ସମ୍ପାଦନ')}</button></div>
      </div>}

      {section(t('Can the demarcation go ahead? (SOP rule 4)', 'ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯାଇପାରିବ କି? (SOP ନିୟମ ୪)'), <>
        {stopChecks.map(check => {
          const answer = item[check];
          const question = check === 'injunction'
            ? t('Is a court prohibitory or injunction order in force over this land?', 'ଏହି ଜମି ଉପରେ ଅଦାଲତର ନିଷେଧାଜ୍ଞା ବା ଇଞ୍ଜଙ୍କସନ ଆଦେଶ ବଳବତ୍ତର ଅଛି କି?')
            : t('Has the police reported a likely breach of peace?', 'ପୋଲିସ ଶାନ୍ତିଭଙ୍ଗର ଆଶଙ୍କା ଜଣାଇଛି କି?');
          return <div key={check} className="flex flex-wrap items-center justify-between gap-2 text-sm" data-stop-check={check}>
            <span>{question}</span>
            <span className="flex gap-1">{(['no', 'yes'] as const).map(value => <button key={value} type="button" disabled={busy || Boolean(item.uploadedOn)} aria-pressed={answer === value}
              className={`rounded-lg border px-3 py-1 text-sm ${answer === value ? (value === 'yes' ? 'border-rose-700 bg-rose-700 text-white' : 'border-emerald-900 bg-emerald-900 text-white') : 'border-emerald-900/20 bg-white'}`}
              onClick={() => answer !== value && void run(() => setStopCheck(uid!, item, check, value))}>{value === 'yes' ? t('Yes', 'ହଁ') : t('No', 'ନା')}</button>)}</span>
          </div>;
        })}
        {demarcationStopped(item) ? <p className="rounded-lg bg-rose-50 p-2 text-sm text-rose-900" role="alert" data-stopped>{t('Demarcation cannot be done while this stands. Inform the Tahasildar; if the field day comes, mark it "Could not be done" with the reason.',
          'ଏହା ଥିବା ପର୍ଯ୍ୟନ୍ତ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯାଇପାରିବ ନାହିଁ। ତହସିଲଦାରଙ୍କୁ ଜଣାନ୍ତୁ; ସୀମା ନିର୍ଦ୍ଧାରଣ ଦିନ "କରାଯାଇପାରିଲା ନାହିଁ" କାରଣ ସହ ଲେଖନ୍ତୁ।')}</p>
          : !item.injunction || !item.breachOfPeace ? <p className="text-xs text-slate-600">{t('Answer both before the field day.', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ପୂର୍ବରୁ ଦୁଇଟିର ଉତ୍ତର ଦିଅନ୍ତୁ।')}</p> : null}
      </>, 'stop')}

      {section(t('Letters', 'ପତ୍ର'), <>
        {!item.doneOn && <div className="rounded-lg border border-emerald-900/10 bg-white p-2 text-sm" data-notice-check>
          <p className="font-semibold">{t('Before issuing the notices', 'ନୋଟିସ ଜାରି ପୂର୍ବରୁ')}</p>
          <ul>{checks.map(([ok, text]) => <li key={text} className={ok ? 'text-emerald-900' : 'text-amber-900'}>{ok ? '✓' : '⚠'} {text}</li>)}</ul>
        </div>}
        <ul className="divide-y divide-emerald-900/10">{letterSteps.map(step => {
          const sent = item[letterField(step)];
          const by = step === 'police' ? due.police : due.notices;
          const late = !sent && !item.doneOn && by < today;
          const hint = step === 'police' ? t('Any day before the field day', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ପୂର୍ବରୁ ଯେକୌଣସି ଦିନ')
            : t(`Ideally by ${displayDate(due.suggestedNotices)} (7 days before); at least 2 days before`, `${displayDate(due.suggestedNotices)} ସୁଦ୍ଧା (୭ ଦିନ ପୂର୍ବରୁ); ଅତିକମରେ ୨ ଦିନ ପୂର୍ବରୁ`);
          return <li key={step} className="space-y-2 py-2" data-letter-step={step}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 text-sm">
                <strong>{sent ? '✓ ' : ''}{stepName(step)}</strong>
                <span className={`block text-xs ${late ? 'font-semibold text-rose-800' : 'text-slate-600'}`}>{sent ? '' : `${late ? `${t('Overdue', 'ବିଳମ୍ବ')} · ` : ''}${hint}`}</span>
                {sent && (sent.number ? <button type="button" className="block text-left text-sm underline" onClick={() => go(`entry:${item.id}:${sent.year}/${sent.number}`)}>{letterText(sent)}</button>
                  : <span className="block text-sm">{letterText(sent)}</span>)}
              </div>
              {!item.doneOn && item.dateFixed && <div className="flex flex-wrap items-center gap-2">
                {!sent && <button type="button" className={strong} disabled={busy} onClick={() => write(step)}>{step === 'police' ? t('Write police letter', 'ପୋଲିସ ପତ୍ର ଲେଖନ୍ତୁ')
                  : step === 'notice' ? t('Write notice to party', 'ପକ୍ଷଙ୍କୁ ନୋଟିସ ଲେଖନ୍ତୁ') : t('Write notice to boundary tenants', 'ଚୌହଦୀ ପ୍ରଜାଙ୍କୁ ନୋଟିସ ଲେଖନ୍ତୁ')}</button>}
                {!sent && <label className="text-xs text-slate-700">{t('Write from', 'ନମୁନା')}
                  <select className="ml-1 rounded-lg border border-emerald-900/25 bg-white px-2 py-1 text-xs" data-format-choice={step} value={formats.some(format => format.id === formatChoice[step]) ? formatChoice[step] : 'standard'}
                    onChange={event => void chooseDemarcationFormat(uid!, step, event.target.value).catch(failure => setError(String(failure)))}>
                    <option value="standard">{t('Standard letter (SOP)', 'ମାନକ ପତ୍ର (SOP)')}</option>
                    {formats.map(format => <option key={format.id} value={format.id}>{format.name} ({format.language === 'or' ? 'ଓଡ଼ିଆ' : 'English'})</option>)}
                  </select></label>}
                {!sent && <button type="button" className={link} disabled={busy} onClick={() => setOutside({ step, date: today })}>{t('Sent another way', 'ଅନ୍ୟ ଉପାୟରେ ପଠାଗଲା')}</button>}
                {sent && !sent.number && <button type="button" className={link} disabled={busy} onClick={() => void run(() => clearStepLetter(uid!, item, step))}>{t('Undo', 'ପୂର୍ବାବସ୍ଥା')}</button>}
              </div>}
            </div>
            {confirmWrite === step && <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2 text-sm" role="alert">
              <span>{t('Not complete yet:', 'ଏପର୍ଯ୍ୟନ୍ତ ସମ୍ପୂର୍ଣ୍ଣ ନୁହେଁ:')} {missingChecks.join('; ')}.</span>
              <button type="button" className={strong} onClick={() => go(`letter:${item.id}:${step}`)}>{t('Write anyway', 'ତଥାପି ଲେଖନ୍ତୁ')}</button>
              <button type="button" className={outline} onClick={() => { setConfirmWrite(undefined); setDetails(detailsOf(item)); }}>
                {t('Fill details first', 'ପ୍ରଥମେ ବିବରଣୀ ପୂରଣ')}</button>
            </div>}
            {outside?.step === step && <div className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-2">
              <label className="text-sm">{t('Sent on', 'ପଠାଇବା ତାରିଖ')}<input className={field} type="date" max={today} value={outside.date} onChange={event => setOutside({ step, date: event.target.value })} /></label>
              <button type="button" className={strong} disabled={busy} onClick={() => void run(async () => { await markStepSentOutside(uid!, item, step, outside.date); setOutside(undefined); }, t('Marked as sent.', 'ପଠାଗଲା ବୋଲି ଚିହ୍ନିତ।'))}>{t('Save', 'ସଂରକ୍ଷଣ')}</button>
              <button type="button" className={outline} onClick={() => setOutside(undefined)}>{t('Cancel', 'ବାତିଲ')}</button>
            </div>}
          </li>;
        })}</ul>
        {!item.dateFixed && <p className="text-sm text-slate-600">{t('Keep or change the date first: the letters give it.', 'ପ୍ରଥମେ ତାରିଖ ରଖନ୍ତୁ ବା ବଦଳାନ୍ତୁ: ପତ୍ରରେ ତାହା ଦିଆଯାଏ।')}</p>}
        {item.earlierLetters?.length ? <p className="text-xs text-slate-600">{t('Sent with an earlier date:', 'ପୂର୍ବ ତାରିଖ ସହ ପଠାଯାଇଥିଲା:')} {item.earlierLetters.map(old =>
          `${stepName(old.step)} ${letterText(old)} (${t('for', 'ପାଇଁ')} ${displayDate(old.forDate)})`).join('; ')}</p> : null}
      </>, 'letters')}

      <div className="grid gap-4 lg:grid-cols-2">
        {section(t('Field day', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଦିନ'), item.doneOn ? <>
          <p className="text-sm"><strong>{item.result === 'not-possible' ? t('Could not be done', 'କରାଯାଇପାରିଲା ନାହିଁ') : t('Done', 'ସମ୍ପୂର୍ଣ୍ଣ')}</strong> · {displayDate(item.doneOn)}{item.resultNote ? ` · ${item.resultNote}` : ''}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={outline} onClick={() => setVisiting(!visiting)} aria-pressed={visiting}>{t('Field visit', 'ଫିଲ୍ଡ ଭିଜିଟ')}{fieldVisitStarted(item.fieldVisit) ? ' ✓' : ''}</button>
            {!item.uploadedOn && <button type="button" className={link} disabled={busy} onClick={() => void run(() => reopenDemarcationStep(uid!, item, 5))}>{t('Undo', 'ପୂର୍ବାବସ୍ଥା')}</button>}
          </div>
        </> : !item.dateFixed ? <p className="text-sm text-slate-600">{t('After the date is fixed.', 'ତାରିଖ ସ୍ଥିର ପରେ।')}</p> : <>
          <div className="flex flex-wrap items-center gap-2" data-prints>
            <button type="button" className={outline} onClick={() => setPrinting(printing === 'report' ? undefined : 'report')} aria-pressed={printing === 'report'}>{t('Field-day report (Annexure-2)', 'ତଦନ୍ତ ବିବରଣୀ (Annexure-2)')}</button>
            <button type="button" className={outline} onClick={() => setVisiting(!visiting)} aria-pressed={visiting} data-open-field-visit>{t('Field visit', 'ଫିଲ୍ଡ ଭିଜିଟ')}{fieldVisitStarted(item.fieldVisit) ? ' ✓' : ''}</button>
          </div>
          <p className="text-sm text-slate-700">{t('Annexure-2 is signed on the spot. Then enter what happened:', 'Annexure-2 ଘଟଣାସ୍ଥଳରେ ସ୍ୱାକ୍ଷରିତ ହୁଏ। ତା’ପରେ କ’ଣ ହେଲା ଲେଖନ୍ତୁ:')}</p>
          {missingLetters(item).length > 0 && <p className="text-xs text-amber-900">⚠ {t('Not sent yet:', 'ଏପର୍ଯ୍ୟନ୍ତ ପଠାଯାଇନାହିଁ:')} {missingLetters(item).map(stepName).join(', ')}</p>}
          {!resultForm ? <div className="flex flex-wrap gap-2">
            <button type="button" className={strong} disabled={busy || demarcationStopped(item)} title={demarcationStopped(item) ? t('Stopped by SOP rule 4', 'SOP ନିୟମ ୪ ଅନୁଯାୟୀ ବନ୍ଦ') : undefined}
              onClick={() => setResultForm({ date: item.date <= today ? item.date : today, result: 'done', note: '' })}>{t('Demarcation done', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ହେଲା')}</button>
            <button type="button" className={outline} disabled={busy} onClick={() => setDateForm({ date: '', time: item.time, reason: '', adjourned: true })}>{t('Adjourned to another date', 'ଅନ୍ୟ ତାରିଖକୁ ସ୍ଥଗିତ')}</button>
            <button type="button" className={outline} disabled={busy} onClick={() => setResultForm({ date: item.date <= today ? item.date : today, result: 'not-possible', note: '' })}>{t('Could not be done', 'କରାଯାଇପାରିଲା ନାହିଁ')}</button>
          </div> : <form className="grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-3" onSubmit={event => {
            event.preventDefault();
            void run(async () => { await markDemarcationDone(uid!, item, resultForm.date, resultForm.result, resultForm.note); setResultForm(undefined); },
              t('Saved. Next: upload the signed report on the portal.', 'ସଂରକ୍ଷିତ। ପରେ: ସ୍ୱାକ୍ଷରିତ ପ୍ରତିବେଦନ ପୋର୍ଟାଲରେ ଅପଲୋଡ କରନ୍ତୁ।'));
          }}>
            <label className="text-sm">{t('Date', 'ତାରିଖ')}<input className={field} type="date" required max={today} value={resultForm.date} onChange={event => setResultForm({ ...resultForm, date: event.target.value })} /></label>
            <label className="text-sm sm:col-span-2">{resultForm.result === 'done' ? t('Note (optional)', 'ଟିପ୍ପଣୀ (ଇଚ୍ଛାଧୀନ)') : t('Why it could not be done', 'କାହିଁକି କରାଯାଇପାରିଲା ନାହିଁ')}
              <input className={field} maxLength={160} required={resultForm.result === 'not-possible'} value={resultForm.note} onChange={event => setResultForm({ ...resultForm, note: event.target.value })}
                placeholder={resultForm.result === 'done' ? '' : t('e.g. party absent, dispute on the spot', 'ଯଥା: ପକ୍ଷ ଅନୁପସ୍ଥିତ, ଘଟଣାସ୍ଥଳରେ ବିବାଦ')} /></label>
            <div className="flex gap-2 sm:col-span-3"><button type="submit" className={strong} disabled={busy}>{t('Save', 'ସଂରକ୍ଷଣ')}</button>
              <button type="button" className={outline} onClick={() => setResultForm(undefined)}>{t('Cancel', 'ବାତିଲ')}</button></div>
          </form>}
        </>, 'field')}

        {section(t('Upload on the official portal', 'ସରକାରୀ ପୋର୍ଟାଲରେ ଅପଲୋଡ'), item.uploadedOn ? <>
          <p className="text-sm"><strong>{t('Uploaded', 'ଅପଲୋଡ ହେଲା')}</strong> · {displayDate(item.uploadedOn)}{item.portalRef ? ` · ${item.portalRef}` : ''}</p>
          <p className="text-xs text-slate-600">{t("Case closed. The Tahasildar's letter is marked done.", 'ମାମଲା ବନ୍ଦ। ତହସିଲଦାରଙ୍କ ପତ୍ର ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ।')}</p>
          <button type="button" className={link} disabled={busy} onClick={() => void run(() => reopenDemarcationStep(uid!, item, 6))}>{t('Reopen', 'ପୁଣି ଖୋଲନ୍ତୁ')}</button>
        </> : !item.doneOn ? <p className="text-sm text-slate-600">{t('After the field day.', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ପରେ।')}</p> : <div className="flex flex-wrap items-end gap-2">
          <label className="text-sm">{t('Uploaded on', 'ଅପଲୋଡ ତାରିଖ')}<input className={field} type="date" max={today} value={upload.date} onChange={event => setUpload({ ...upload, date: event.target.value })} /></label>
          <label className="text-sm">{t('Portal reference (optional)', 'ପୋର୍ଟାଲ ସଂଖ୍ୟା (ଇଚ୍ଛାଧୀନ)')}<input className={field} maxLength={60} value={upload.ref} onChange={event => setUpload({ ...upload, ref: event.target.value })} /></label>
          <button type="button" className={strong} disabled={busy} onClick={() => void run(() => markDemarcationUploaded(uid!, item, upload.date, upload.ref),
            t("Case closed. The Tahasildar's letter is marked done.", 'ମାମଲା ବନ୍ଦ। ତହସିଲଦାରଙ୍କ ପତ୍ର ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ।'))}>{t('Uploaded to portal', 'ପୋର୍ଟାଲରେ ଅପଲୋଡ ହେଲା')}</button>
          <span className={`text-xs ${due.upload < today ? 'font-semibold text-rose-800' : 'text-slate-600'}`}>{t(`Due ${displayDate(due.upload)}`, `${displayDate(due.upload)} ସୁଦ୍ଧା`)}</span>
        </div>, 'upload')}
      </div>

      {visiting && uid && <DemarcationFieldVisit uid={uid} item={item} language={language} onClose={() => setVisiting(false)} />}

      {printing && <DemarcationPrints kind={printing} item={item} language={language} onClose={() => setPrinting(undefined)}
        office={{ district: odiaProfileLabels(profile).district || profile.district || '', tahasil: odiaProfileLabels(profile).tahasil || profile.tahasil || '', circle: profile.riCircle || '' }} />}

      {section(t('History', 'ଇତିହାସ'), item.history?.length ? <ol className="space-y-1 text-sm">{[...item.history].reverse().map((entry, index) =>
        <li key={index}><span className="text-slate-600">{displayDate(entry.at.slice(0, 10))}</span> · {historyText(entry)}</li>)}</ol>
        : <p className="text-sm text-slate-600">{t('No history recorded for this case yet.', 'ଏହି ମାମଲାର ଇତିହାସ ନାହିଁ।')}</p>, 'history')}

      <div className="flex flex-wrap items-center gap-2">
        {!deleting ? <button type="button" className={link + ' text-rose-800'} disabled={busy} onClick={() => setDeleting(true)}>{t('Delete case', 'ମାମଲା ବିଲୋପ')}</button>
          : <div className="flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 p-3 text-sm">
            <span>{t('Delete this case and its Office Desk tasks? Letters already issued stay in the Dispatch register.', 'ଏହି ମାମଲା ଓ କାର୍ଯ୍ୟ ବିଲୋପ କରିବେ? ଜାରି ପତ୍ର ପ୍ରେରଣ ପଞ୍ଜିରେ ରହିବ।')}</span>
            <button type="button" className={strong + ' bg-rose-800'} disabled={busy} onClick={() => void run(async () => { await deleteDemarcation(uid!, item); setView('register'); }, t('Case deleted.', 'ମାମଲା ବିଲୋପ ହେଲା।'))}>{t('Yes, delete', 'ହଁ, ବିଲୋପ')}</button>
            <button type="button" className={outline} onClick={() => setDeleting(false)}>{t('No', 'ନା')}</button>
          </div>}
      </div>
    </div>;
  }

  function dateFormBox(item: Demarcation) {
    const form = dateForm!;
    const sent = letterSteps.some(step => item[letterField(step)]);
    return <form className="grid gap-2 rounded-lg bg-amber-50 p-3 sm:grid-cols-4" onSubmit={event => {
      event.preventDefault();
      const changed = form.date !== item.date || form.time !== item.time;
      void run(async () => { await fixDemarcationDate(uid!, item, form.date, form.time, form.reason, form.adjourned); setDateForm(undefined); },
        sent && changed ? t('Date changed. The letters gave the old date: send the police letter and both notices again.', 'ତାରିଖ ବଦଳିଲା। ପୋଲିସ ପତ୍ର ଓ ଦୁଇଟି ନୋଟିସ ପୁଣି ପଠାନ୍ତୁ।')
          : t('Date saved. The Office Desk tasks moved with it.', 'ତାରିଖ ସଂରକ୍ଷିତ। କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜି କାର୍ଯ୍ୟ ବଦଳିଲା।'));
    }}>
      {form.adjourned && <p className="text-sm font-semibold sm:col-span-4">{t('Adjourned: the new date', 'ସ୍ଥଗିତ: ନୂଆ ତାରିଖ')}</p>}
      <label className="text-sm">{t('Demarcation date', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ')}<input className={field} type="date" required value={form.date} onChange={event => setDateForm({ ...form, date: event.target.value })} /></label>
      <label className="text-sm">{t('Time', 'ସମୟ')}<input className={field} type="time" value={form.time} onChange={event => setDateForm({ ...form, time: event.target.value })} /></label>
      <label className="text-sm sm:col-span-2">{form.adjourned ? t('Reason', 'କାରଣ') : t('Reason (optional)', 'କାରଣ (ଇଚ୍ଛାଧୀନ)')}<input className={field} maxLength={120} required={form.adjourned} value={form.reason}
        placeholder={t('e.g. police not available on that day', 'ଯଥା: ସେଦିନ ପୋଲିସ ଉପଲବ୍ଧ ନାହିଁ')} onChange={event => setDateForm({ ...form, reason: event.target.value })} /></label>
      {sent && <p className="text-xs text-amber-900 sm:col-span-4">{t('Letters already sent give the old date. A new date opens the police letter and both notices again; the old ones stay in the history.', 'ପଠାଯାଇଥିବା ପତ୍ରରେ ପୁରୁଣା ତାରିଖ ଅଛି। ନୂଆ ତାରିଖ ଦେଲେ ପୋଲିସ ପତ୍ର ଓ ଦୁଇଟି ନୋଟିସ ପୁଣି ଖୋଲିବ।')}</p>}
      <div className="flex gap-2 sm:col-span-4"><button type="submit" className={strong} disabled={busy}>{t('Save date', 'ତାରିଖ ସଂରକ୍ଷଣ')}</button>
        <button type="button" className={outline} onClick={() => setDateForm(undefined)}>{t('Cancel', 'ବାତିଲ')}</button></div>
    </form>;
  }

  function detailsBox(item: Demarcation) {
    const form = details!;
    const input = (key: Exclude<keyof DetailsForm, 'tenantsByDirection' | 'tenantContacts'>, label: string, props: Record<string, unknown> = {}) => <label className="text-sm">{label}
      <input className={field} value={form[key] ?? ''} onChange={event => setDetails({ ...form, [key]: event.target.value })} {...props} /></label>;
    return <form className={panel + ' grid gap-3 sm:grid-cols-4'} data-section="edit" onSubmit={event => {
      event.preventDefault();
      void run(async () => { await updateDemarcationDetails(uid!, item, form); setDetails(undefined); }, t('Details saved.', 'ବିବରଣୀ ସଂରକ୍ଷିତ।'));
    }}>
      <h2 className="font-bold text-emerald-950 sm:col-span-4">{t('Edit details', 'ବିବରଣୀ ସମ୍ପାଦନ')}</h2>
      {input('liCaseNo', t('LI case no. (Tahasil)', 'LI ମାମଲା ନଂ (ତହସିଲ)'), { maxLength: 40 })}
      {input('reference', t("Tahasildar's letter no.", 'ତହସିଲଦାରଙ୍କ ପତ୍ର ନଂ'), { maxLength: 80 })}
      {input('applicant', t('Applicant (party)', 'ଆବେଦକ (ପକ୍ଷ)'), { maxLength: 80 })}
      {input('applicantFather', t("Father's / husband's name", 'ପିତା / ସ୍ୱାମୀଙ୍କ ନାମ'), { maxLength: 80 })}
      {input('applicantCaste', t('Caste', 'ଜାତି'), { maxLength: 40 })}
      {input('applicantAddress', t('Address (At/Po)', 'ଠିକଣା'), { maxLength: 120 })}
      {input('applicantPermanentAddress', t('Permanent address (if different)', 'ସ୍ଥାୟୀ ଠିକଣା (ଅଲଗା ହେଲେ)'), { maxLength: 120 })}
      {input('applicantMobile', t('Contact number', 'ମୋବାଇଲ ନଂ'), { maxLength: 40, inputMode: 'tel' })}
      {input('slotDate', t('Portal slot date', 'ପୋର୍ଟାଲ ସ୍ଲଟ ତାରିଖ'), { type: 'date' })}
      {input('slotNo', t('Slot no.', 'ସ୍ଲଟ ନଂ'), { maxLength: 10 })}
      {input('village', t('Village', 'ଗ୍ରାମ'), { maxLength: 60, required: true, list: 'demarcation-villages' })}
      {input('khata', t('Khata no.', 'ଖାତା ନଂ'), { maxLength: 40 })}
      {input('plot', t('Plot no.', 'ପ୍ଲଟ ନଂ'), { maxLength: 80 })}
      {input('area', t('Area (acres)', 'ରକବା (ଏକର)'), { maxLength: 30 })}
      {input('kisam', t('Kisam', 'କିସମ'), { maxLength: 40 })}
      {input('policeStation', t('Police station', 'ଥାନା'), { maxLength: 60 })}
      {groundFields(form, next => setDetails({ ...form, ...next }))}
      {tenantBoxes(form.tenantsByDirection, form.boundaryTenants, (byDirection, unsorted) => setDetails({ ...form, tenantsByDirection: byDirection, boundaryTenants: unsorted }))}
      <fieldset className="grid gap-2 sm:col-span-4" data-tenant-contacts>
        <legend className="text-sm">{t("Boundary tenants' address, mobile and email, as on the portal (optional; leave blank for government land)", 'ପୋର୍ଟାଲ ପାଇଁ ଚୌହଦୀ ପ୍ରଜାଙ୍କ ଠିକଣା, ମୋବାଇଲ ଓ ଇମେଲ (ଇଚ୍ଛାଧୀନ; ସରକାରୀ ଜମି ପାଇଁ ଖାଲି ରଖନ୍ତୁ)')}</legend>
        {directions.map(direction => <div key={direction} className="grid gap-2 sm:grid-cols-[6rem_2fr_1fr_1.5fr] sm:items-center">
          <span className="text-sm">{t(directionEnglish[direction], directionOdia[direction])}</span>
          {(['address', 'mobile', 'email'] as const).map(part => <input key={part} className={field + ' mt-0'} aria-label={`${directionEnglish[direction]} ${part}`}
            maxLength={part === 'address' ? 200 : part === 'mobile' ? 40 : 120} value={form.tenantContacts[direction]?.[part] ?? ''}
            placeholder={part === 'address' ? t('Address', 'ଠିକଣା') : part === 'mobile' ? t('Mobile', 'ମୋବାଇଲ') : t('Email', 'ଇମେଲ')}
            onChange={event => setDetails({ ...form, tenantContacts: { ...form.tenantContacts, [direction]: { ...cleanContacts(form.tenantContacts)[direction], [part]: event.target.value } } })} />)}
        </div>)}
      </fieldset>
      <div className="flex gap-2 sm:col-span-4"><button type="submit" className={strong} disabled={busy}>{t('Save', 'ସଂରକ୍ଷଣ')}</button>
        <button type="button" className={outline} onClick={() => setDetails(undefined)}>{t('Cancel', 'ବାତିଲ')}</button></div>
    </form>;
  }

  /** Why the case came (SOP 1a–e), with a few words such as the court case or requisition number. */
  function groundFields(value: { ground?: Ground; groundNote?: string }, change: (next: { ground?: Ground; groundNote?: string }) => void) {
    return <>
      <label className="text-sm">{t('Why the case came', 'ମାମଲାର କାରଣ')}<select className={field} value={value.ground ?? 'application'} onChange={event => change({ ground: event.target.value as Ground })}>
        {grounds.map(ground => <option key={ground} value={ground}>{t(groundEnglish[ground], groundOdia[ground])}</option>)}
      </select></label>
      <label className="text-sm">{t('Its no. / note (optional)', 'ସଂଖ୍ୟା / ଟିପ୍ପଣୀ (ଇଚ୍ଛାଧୀନ)')}<input className={field} maxLength={120} value={value.groundNote ?? ''} onChange={event => change({ groundNote: event.target.value })}
        placeholder={t('e.g. court case no.', 'ଯଥା: ଅଦାଲତ ମାମଲା ନଂ')} /></label>
    </>;
  }

  /** The boundary tenants under East / West / North / South, one per line; names from before directions stay under "direction not set". */
  function tenantBoxes(byDirection: Partial<Record<Direction, string>>, unsorted: string, change: (byDirection: Partial<Record<Direction, string>>, unsorted: string) => void) {
    return <fieldset className="grid gap-2 sm:col-span-4 sm:grid-cols-4">
      <legend className="text-sm">{t('Boundary tenants by direction (one per line; they all get one notice)', 'ଦିଗ ଅନୁଯାୟୀ ଚୌହଦୀ ପ୍ରଜା (ପ୍ରତି ଧାଡ଼ିରେ ଜଣେ; ସମସ୍ତଙ୍କୁ ଗୋଟିଏ ନୋଟିସ)')}</legend>
      {directions.map(direction => <label key={direction} className="text-sm" data-direction={direction}>{t(directionEnglish[direction], directionOdia[direction])}
        <textarea className={field + ' min-h-20'} maxLength={1500} value={byDirection[direction] ?? ''} onChange={event => change({ ...byDirection, [direction]: event.target.value }, unsorted)}
          placeholder={t('Name, plot no.', 'ନାମ, ପ୍ଲଟ ନଂ')} /></label>)}
      {unsorted.trim() && <label className="text-sm sm:col-span-4" data-direction="unset">{t('Direction not set: move each name to its box', 'ଦିଗ ଦିଆଯାଇନାହିଁ: ପ୍ରତ୍ୟେକ ନାମକୁ ତା’ ଦିଗ ଘରକୁ ନିଅନ୍ତୁ')}
        <textarea className={field + ' min-h-16'} maxLength={3000} value={unsorted} onChange={event => change(byDirection, event.target.value)} /></label>}
    </fieldset>;
  }

  /** One Bhulekh check line in words. */
  function checkLine(entry: LandCheckItem) {
    if (entry.key === 'plot') return entry.ok === false ? t(`Plot ${entry.record} is not on khata`, `ପ୍ଲଟ ${entry.record} ଏହି ଖାତାରେ ନାହିଁ`)
      : entry.ok ? t(`Plot ${entry.record} is on the khata`, `ପ୍ଲଟ ${entry.record} ଖାତାରେ ଅଛି`) : t('No plot no. in the application', 'ଆବେଦନରେ ପ୍ଲଟ ନଂ ନାହିଁ');
    if (entry.key === 'area') return entry.ok === null ? t(`Area: ${entry.record ? `${entry.record} on record; ` : ''}nothing to compare`, `ରକବା: ${entry.record ? `ରେକର୍ଡରେ ${entry.record}; ` : ''}ତୁଳନା ହେଲା ନାହିଁ`)
      : entry.ok ? t(`Area: ${entry.record}`, `ରକବା: ${entry.record}`) : t(`Area: application ${entry.application}, Bhulekh ${entry.record}`, `ରକବା: ଆବେଦନ ${entry.application}, ଭୂଲେଖ ${entry.record}`);
    if (entry.key === 'kisam') return entry.ok === null ? t(`Kisam: ${entry.record || '—'} on record${entry.application ? '' : ' (none in the application)'}`, `କିସମ: ରେକର୍ଡରେ ${entry.record || '—'}`)
      : entry.ok ? t(`Kisam: ${entry.record}`, `କିସମ: ${entry.record}`) : t(`Kisam: application ${entry.application}, Bhulekh ${entry.record}`, `କିସମ: ଆବେଦନ ${entry.application}, ଭୂଲେଖ ${entry.record}`);
    return entry.ok === null ? t('Applicant: nothing to compare', 'ଆବେଦକ: ତୁଳନା ହେଲା ନାହିଁ')
      : entry.ok ? t('Applicant is a recorded tenant', 'ଆବେଦକ ରେକର୍ଡରେ ପ୍ରଜା') : t(`Applicant not found among the recorded tenants (${entry.record})`, `ଆବେଦକ ରେକର୍ଡ ପ୍ରଜାଙ୍କ ମଧ୍ୟରେ ନାହାନ୍ତି (${entry.record})`);
  }

  /** The case's village in the RI circle's list, as Bhulekh knows it. */
  function villageRef(item: Demarcation) {
    const jurisdiction = profile.jurisdiction;
    const name = item.village.trim();
    const found = jurisdiction?.villages.find(village => village.name.trim() === name);
    return jurisdiction && found ? { district: jurisdiction.districtCode, tahasil: jurisdiction.tahasilCode, village: found.code, villageName: found.name } : null;
  }

  /** Reads the khata's RoR from Bhulekh and compares it with the application. */
  async function checkWithBhulekh(item: Demarcation) {
    const ref = villageRef(item);
    if (!ref) {
      setBhulekh({ caseId: item.id, busy: false, message: profile.jurisdiction
        ? t(`"${item.village}" is not in your RI circle's village list: choose the village from the list in Edit details.`, `"${item.village}" ଆପଣଙ୍କ ମଣ୍ଡଳର ଗ୍ରାମ ତାଲିକାରେ ନାହିଁ: ବିବରଣୀ ସମ୍ପାଦନରେ ତାଲିକାରୁ ଗ୍ରାମ ବାଛନ୍ତୁ।`)
        : t('Set your RI circle in Profile Settings first.', 'ପ୍ରଥମେ ପ୍ରୋଫାଇଲରେ ରାଜସ୍ୱ ମଣ୍ଡଳ ବାଛନ୍ତୁ।') });
      return;
    }
    if (!item.khata.trim()) { setBhulekh({ caseId: item.id, busy: false, message: t('Enter the khata no. first.', 'ପ୍ରଥମେ ଖାତା ନଂ ଲେଖନ୍ତୁ।') }); return; }
    setBhulekh({ caseId: item.id, busy: true, message: t('Reading the RoR from Bhulekh…', 'ଭୂଲେଖରୁ ଖତିୟାନ ପଢ଼ାଯାଉଛି…') });
    try {
      const record = await fetchRoR(ref, item.khata, new AbortController().signal, false);
      const items = compareLand(item, record, ref.villageName);
      await saveBhulekhCheck(uid!, item, { at: new Date().toISOString(), khata: record.khata, source: record.source, items }, today);
      setBhulekh(undefined);
    } catch (failure) {
      const reason = (failure as Error)?.name === 'TimeoutError' ? t('Bhulekh took too long to answer.', 'ଭୂଲେଖ ଉତ୍ତର ଦେବାରେ ବିଳମ୍ବ କଲା।')
        : failure instanceof Error ? failure.message : t('Could not read the RoR.', 'ଖତିୟାନ ପଢ଼ିହେଲା ନାହିଁ।');
      setBhulekh({ caseId: item.id, busy: false, message: `${reason} ${t('Try again in a moment, or tick the box by hand.', 'କିଛି ସମୟ ପରେ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ, କିମ୍ବା ହାତରେ ଟିକ୍ କରନ୍ତୁ।')}` });
    }
  }

  function bhulekhBox(item: Demarcation) {
    const state = bhulekh?.caseId === item.id ? bhulekh : undefined;
    const check = item.bhulekhCheck;
    const when = check ? `${displayDate(check.at.slice(0, 10))}, ${new Date(check.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })}` : '';
    return <div className="space-y-1" data-bhulekh-check>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={outline} disabled={busy || state?.busy} onClick={() => void checkWithBhulekh(item)}>{t('Check with Bhulekh', 'ଭୂଲେଖ ସହ ଯାଞ୍ଚ')}</button>
        {check && <span className="text-xs text-slate-600">{t(`Checked ${when}`, `ଯାଞ୍ଚ ${when}`)}</span>}
      </div>
      {state?.message && <p className={`text-sm ${state.busy ? 'text-slate-700' : 'text-rose-800'}`} role="status">{state.message}</p>}
      {check && <ul className="divide-y divide-emerald-900/10 text-sm">{check.items.map(entry => <li key={entry.key} data-check-item={entry.key} data-ok={String(entry.ok)}
        className={`py-1 ${entry.ok === false ? 'text-amber-900' : entry.ok ? 'text-emerald-900' : 'text-slate-600'}`}>{entry.ok === false ? '⚠' : entry.ok ? '✓' : '–'} {checkLine(entry)}</li>)}</ul>}
    </div>;
  }

  /** Opens the Land Search map at the case plot, in a new tab, for the RI to look at the plots around it; and prints the case's trace to scale. */
  function mapButton(item: Demarcation) {
    const ref = villageRef(item);
    if (!ref) return null;
    const plot = item.plot.split(/[,;\s]+/u).find(Boolean);
    const plots = [...new Set(applicationPlots(item.plot))];
    return <div className="mb-2 flex flex-wrap gap-2"><a className={outline} href={landMapHref({ district: ref.district, tahasil: ref.tahasil, village: ref.village, ...(plot ? { plot } : {}) })}
      target="_blank" rel="noopener" data-open-map>{t('Open on map', 'ମାନଚିତ୍ରରେ ଦେଖନ୍ତୁ')}</a>
      {plots.length > 0 && <ScalePrintButton profile={profile} language={language} village={ref} plots={plots}
        trace={{
          line: [item.liCaseNo && `LI ${item.liCaseNo}`, slLabel(item), item.khata && `${t('Khata', 'ଖତିୟାନ')} ${item.khata}`].filter(Boolean).join(' · '),
          signers: [t('Applicant', 'ଆବେଦନକାରୀ'), ...(['east', 'west', 'north', 'south'] as Direction[]).map(side => t(`${directionEnglish[side]} boundary tenant`, `${directionOdia[side]} ଚଉହଦି ପ୍ରଜା`)), t('Revenue Inspector', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ')],
        }}
        label={t('Print trace', 'ଟ୍ରେସ୍ ପ୍ରିଣ୍ଟ')} className={outline + ' inline-flex items-center gap-1.5'} />}
    </div>;
  }
}
