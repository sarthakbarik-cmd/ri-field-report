import { useEffect, useMemo, useRef, useState } from 'react';
import { guardedLeave, useNavKey } from '../../lib/navigation';
import { BackButton, Breadcrumbs } from '../common/Navigation';
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import type { RIProfile } from '../../types';
import { useAuth } from '../../lib/AuthContext';
import { db } from '../../lib/firebase';
import { WorkDesk } from './WorkDesk';
import { DispatchModule } from './DispatchModule';
import type { DispatchReply } from './DispatchModule';
import { FormatsTab } from './FormatsTab';
import type { MakerRequest } from './LetterFormats';
import type { LettersTarget, WriteTarget } from './letters/LettersWorkspace';
import { IncomingLetterLink } from '../common/IncomingLetterLink';
import type { WorkSource } from '../../services/workDeskHistory';
import { dispatchDate, watchDispatch } from '../../services/dispatchRegister';
import type { DispatchEntry } from '../../services/dispatchRegister';
import { watchIncoming } from '../../services/incomingLetters';
import type { IncomingLetter } from '../../services/incomingLetters';
import { agendaItems, demarcationAlerts, demarcationTaskTitle, isDemarcationDay, letterCounts, taskLabel, todayItems } from '../../utils/officeToday';
import { assignMissingSerials, nextStep, watchDemarcations } from '../../services/demarcations';
import type { Demarcation } from '../../services/demarcations';
import type { AgendaItem, DeskTask, TodayItem, TodaySource } from '../../utils/officeToday';
import { displayDate } from '../../utils/reportSnapshot';

export type OfficeTab = 'today' | 'calendar' | 'outward' | 'formats' | 'tasks';
/** What to open in the Demarcation workspace: a case, or a new case from an inward letter. */
export type DemarcationTarget = { caseId?: string; startLetterId?: string };

const panel = 'rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-4 shadow-sm';
const outline = 'rounded-lg border border-emerald-900/20 px-3 py-1.5 text-sm disabled:opacity-50';
const strong = 'rounded-lg bg-emerald-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50';

/**
 * Office Desk: writing letters, the calendar and tasks, with a Today list of what needs attention. The received
 * and sent registers are in Letters; the rest moves to sections of its own one by one (plan.md, item 7).
 */
export function OfficeDesk({ language, profile, onProfile, onOpenSource, initialTab = 'today', write, onOpenLetters, onTab, onHome, onOpenDemarcation }: {
  language: 'en' | 'or';
  profile: RIProfile;
  onProfile: () => void;
  /** Opens a completed case from the calendar history. */
  onOpenSource: (source: WorkSource) => void;
  initialTab?: OfficeTab;
  /** Sent from Letters: a reply to write, a sent letter to revise, or a letter to make a format from. */
  write?: WriteTarget;
  /** Opens Letters (a sent letter, or the Sent list). */
  onOpenLetters: (target: LettersTarget) => void;
  onTab?: (tab: OfficeTab) => void;
  /** Opens Home (breadcrumb, and Back when Office Desk was opened directly). */
  onHome?: () => void;
  /** Opens the Demarcation workspace (a case, or a new case from an inward letter). */
  onOpenDemarcation?: (target: DemarcationTarget) => void;
}) {
  const { user, login } = useAuth();
  const uid = user?.uid;
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const today = dispatchDate();
  // Tabs that moved to a workspace of their own (Demarcations, Inward): an old link to one opens Today.
  const known = (value: OfficeTab) => ['today', 'calendar', 'outward', 'formats', 'tasks'].includes(value) ? value : 'today';
  const [tab, setTabState] = useState<OfficeTab>(known(initialTab));
  const [revise, setRevise] = useState(write?.revise);
  const [reply, setReply] = useState<DispatchReply | undefined>(write?.reply);
  // A format to open Compose with (Use on the Formats tab), and the letter being made into a format.
  const [useFormat, setUseFormat] = useState<string>();
  const [maker, setMaker] = useState<MakerRequest | undefined>(write?.maker);
  const [demarcations, setDemarcations] = useState<Demarcation[]>([]);
  const [tasks, setTasks] = useState<DeskTask[]>([]);
  const [incoming, setIncoming] = useState<IncomingLetter[]>([]);
  const [outgoing, setOutgoing] = useState<DispatchEntry[]>([]);
  const [lastYear, setLastYear] = useState<DispatchEntry[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Remounts the Outward tab when it is opened for a reply or a particular letter.
  const [outwardKey, setOutwardKey] = useState(0);

  const setTab = (next: OfficeTab) => {
    setTabState(next);
    onTab?.(next);
  };
  // Each tab is a screen in the Back history.
  useNavKey('office.tab', tab, value => { const next = known(value); setTabState(next); onTab?.(next); });

  useEffect(() => {
    if (!uid) return;
    const fail = (failure: Error) => setError(failure.message);
    const year = today.slice(0, 4);
    const stops = [
      onSnapshot(collection(db, 'users', uid, 'workDesk'), snapshot =>
        setTasks(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as DeskTask)), fail),
      watchIncoming(uid, setIncoming, fail),
      watchDispatch(uid, year, rows => setOutgoing(rows), fail),
      // Replies sent in January can answer letters received in December.
      watchDispatch(uid, String(Number(year) - 1), rows => setLastYear(rows), fail),
      watchDemarcations(uid, setDemarcations, fail),
    ];
    return () => stops.forEach(stop => stop());
  }, [uid, today]);

  const replies = useMemo(() => {
    const map = new Map<string, { year: string; number: number }>();
    for (const row of [...lastYear, ...outgoing]) {
      if (row.incoming?.id && !row.cancelledReason) map.set(row.incoming.id, { year: row.date.slice(0, 4), number: row.number });
    }
    return map;
  }, [outgoing, lastYear]);
  const items = useMemo(() => {
    const order = { overdue: 0, 'due-today': 1, attention: 2, scheduled: 3 };
    return [...todayItems({ tasks, replies, today }), ...demarcationAlerts(demarcations, today, t)]
      .sort((a, b) => order[a.state] - order[b.state] || a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, replies, today, demarcations, language]);
  const openDemarcations = demarcations.filter(item => nextStep(item) < 7).length;
  const weekEnd = useMemo(() => { const value = new Date(today + 'T00:00:00Z'); value.setUTCDate(value.getUTCDate() + 7); return value.toISOString().slice(0, 10); }, [today]);
  const fieldDaysSoon = demarcations.filter(item => !item.doneOn && item.date >= today && item.date <= weekEnd).length;
  const demarcationOverdue = tasks.filter(task => task.demarcationId && task.demarcationStep && task.demarcationStep !== 'day' && !task.completed && task.due && task.due < today).length;
  // Cases started before SL numbers get theirs (and their step tasks) once.
  const numbering = useRef(false);
  useEffect(() => {
    if (!uid || numbering.current || !demarcations.some(item => !item.sl)) return;
    numbering.current = true;
    void assignMissingSerials(uid, demarcations).catch(() => { numbering.current = false; });
  }, [uid, demarcations]);
  const openCase = (caseId?: string) => onOpenDemarcation?.(caseId ? { caseId } : {});
  const letters = useMemo(() => letterCounts(incoming, [...lastYear, ...outgoing]), [incoming, outgoing, lastYear]);
  const overdue = items.filter(item => item.state === 'overdue').length;
  const agenda = useMemo(() => agendaItems(tasks, today, 7), [tasks, today]);
  const agendaDays = useMemo(() => {
    const days = new Map<string, AgendaItem[]>();
    for (const item of agenda) days.set(item.date, [...(days.get(item.date) ?? []), item]);
    return [...days.entries()];
  }, [agenda]);
  const weekday = (date: string) => new Intl.DateTimeFormat(language === 'or' ? 'or-IN' : 'en-IN', { weekday: 'short', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'));

  const openReply = (letter: IncomingLetter) => {
    setUseFormat(undefined);
    setReply({
      id: letter.id,
      reference: `${letter.reference}${letter.letterDate ? `, dated ${displayDate(letter.letterDate)}` : ''}`,
      subject: letter.subject,
    });
    setRevise(undefined);
    setOutwardKey(key => key + 1);
    setTab('outward');
  };
  const openLetter = (year: string, number: number) => onOpenLetters({ tab: 'sent', entry: { year, number } });

  const makeFormat = (request: MakerRequest) => {
    setMaker(request);
    setTab('formats');
    window.scrollTo({ top: 0 });
  };
  async function markDone(task: DeskTask) {
    if (!uid || busy) return;
    setBusy(true);
    setError('');
    try {
      await updateDoc(doc(db, 'users', uid, 'workDesk', task.id), { completed: today, updatedAt: new Date().toISOString() });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  const tabs: [OfficeTab, string][] = [
    ['today', `${t('Today', 'ଆଜି')}${items.length ? ` · ${items.length}` : ''}${overdue ? ` · ${t(`${overdue} overdue`, `${overdue} ବିଳମ୍ବ`)}` : ''}`],
    ['calendar', t('Calendar', 'କ୍ୟାଲେଣ୍ଡର')],
    ['outward', t('Write a letter', 'ପତ୍ର ଲେଖନ୍ତୁ')],
    ['formats', t('Formats', 'ନମୁନା')],
    ['tasks', t('Tasks & grievances', 'କାର୍ଯ୍ୟ ଓ ଅଭିଯୋଗ')],
  ];
  const sourceLabel: Record<TodaySource, string> = {
    inward: t('Inward letter', 'ପ୍ରାପ୍ତ ପତ୍ର'), outward: t('Dispatch', 'ପ୍ରେରଣ'), grievance: t('Grievance', 'ଅଭିଯୋଗ'),
    task: t('Task', 'କାର୍ଯ୍ୟ'), demarcation: t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ'),
  };
  const stateLabel = (item: TodayItem) => item.state === 'overdue' ? `${t('Overdue since', 'ଶେଷ ତାରିଖ ଗତ')} ${displayDate(item.date)}${item.note ? ` · ${item.note}` : ''}`
    : item.state === 'due-today' ? t('Due today', 'ଆଜି ଶେଷ ତାରିଖ')
    : item.state === 'attention' ? `${displayDate(item.date)} · ${item.note ?? ''}`
    : `${t('Scheduled today', 'ଆଜି ନିର୍ଦ୍ଧାରିତ')}${item.note ? ` · ${item.note}` : ''}`;

  const letterFor = (item: TodayItem) => item.task?.incomingLetterId ? incoming.find(row => row.id === item.task!.incomingLetterId) : undefined;

  return <section className="mx-auto max-w-[1440px] space-y-4 p-4 sm:p-6">
    <header className={panel + ' flex flex-wrap items-center justify-between gap-3 bg-emerald-50'}>
      <div className="flex min-w-0 items-center gap-3">
        <BackButton fallback={onHome} language={language} label={t('Home', 'ମୂଳ ପୃଷ୍ଠା')} />
        <div className="min-w-0">
          <Breadcrumbs crumbs={[{ label: t('Home', 'ମୂଳ ପୃଷ୍ଠା'), onClick: onHome }, { label: t('Office Desk', 'କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜି'), onClick: () => setTab('today') },
            { label: tabs.find(([id]) => id === tab)?.[1] ?? '' }]} />
          <h1 className="text-2xl font-bold text-emerald-950">{t('Office Desk', 'କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜି')}</h1>
        </div>
      </div>
      <nav aria-label={t('Office Desk sections', 'କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜି ବିଭାଗ')} className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-white/80 p-1 sm:flex-wrap [&>button]:shrink-0 [&>button]:whitespace-nowrap">
        {tabs.map(([id, label]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined}
          className={tab === id ? strong : 'rounded-lg px-3 py-1.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-100'}
          onClick={() => id !== tab && guardedLeave(() => setTab(id))}>
          {id === 'today' && overdue ? <>{label.slice(0, label.lastIndexOf(' · '))} · <span className={tab === id ? 'text-rose-200' : 'text-rose-700'}>{label.slice(label.lastIndexOf(' · ') + 3)}</span></> : label}
        </button>)}
      </nav>
    </header>
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    {!uid ? <button type="button" className={strong} onClick={() => void login().catch(failure => setError(String(failure)))}>
      {t('Sign in to open Office Desk', 'କାର୍ଯ୍ୟାଳୟ ପଞ୍ଜି ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ')}
    </button> : <>
      {tab === 'today' && <section className={panel + ' space-y-3'} aria-label={t('Today', 'ଆଜି')}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">{t('Needs attention', 'ଧ୍ୟାନ ଦେବା ଆବଶ୍ୟକ')} · {displayDate(today)}</h2>
          {overdue > 0 && <span className="text-sm font-semibold text-rose-800">{t(`${overdue} overdue`, `${overdue}ଟି ସମୟ ଅତିକ୍ରାନ୍ତ`)}</span>}
        </div>
        {onOpenDemarcation && (openDemarcations > 0 || demarcations.length > 0) && <div data-demarcation-summary className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/60 px-3 py-2 text-sm">
          <span><strong>{t('Demarcations', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')}</strong> · {t(`${openDemarcations} active`, `${openDemarcations}ଟି ଚାଲୁ`)}
            {fieldDaysSoon > 0 && ` · ${t(`${fieldDaysSoon} field day(s) this week`, `ଏହି ସପ୍ତାହରେ ${fieldDaysSoon}ଟି`)}`}
            {demarcationOverdue > 0 && <span className="font-semibold text-rose-800"> · {t(`${demarcationOverdue} overdue`, `${demarcationOverdue}ଟି ବିଳମ୍ବ`)}</span>}</span>
          <button type="button" className={outline} onClick={() => openCase()}>{t('Open Demarcation workspace', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଖୋଲନ୍ତୁ')}</button>
        </div>}
        {!items.length && <p className="text-sm text-slate-600">{t('Nothing due today.', 'ଆଜି କିଛି ବାକି ନାହିଁ।')}</p>}
        <ul className="space-y-2">{items.map(item => {
          const letter = letterFor(item);
          return <li key={item.key} data-today-item={item.source} className={`rounded-xl border bg-white p-3 ${item.state === 'overdue' ? 'border-rose-300' : 'border-emerald-900/15'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 break-words">
                <span className="mr-2 rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">{sourceLabel[item.source]}</span>
                <strong>{item.task?.demarcationStep ? demarcationTaskTitle(item.task, t) : item.title}</strong>
                <p className={`text-xs ${item.state === 'overdue' ? 'text-rose-800' : 'text-slate-600'}`}>{stateLabel(item)}
                  {item.detail ? ` · ${item.detail}` : ''}</p>
                {item.reply && <p className="text-xs text-emerald-800">{t('Reply sent', 'ଉତ୍ତର ପଠାଗଲା')} · {t('Dispatch No.', 'ପ୍ରେରଣ ସଂଖ୍ୟା')} {item.reply.number}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {item.source === 'inward' && letter && !item.reply && letter.reference.trim() &&
                  <button type="button" className={strong} onClick={() => openReply(letter)}>{t('Reply', 'ଉତ୍ତର ଲେଖନ୍ତୁ')}</button>}
                {item.source === 'inward' && letter && /demarc|ସୀମା|ମାପ/iu.test(`${letter.subject} ${letter.summary ?? ''}`) && !demarcations.some(other => other.incomingLetterId === letter.id) &&
                  onOpenDemarcation && <button type="button" className={outline} onClick={() => onOpenDemarcation({ startLetterId: letter.id })}>{t('Start demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଆରମ୍ଭ')}</button>}
                {item.source === 'inward' && item.task?.incomingLetterId &&
                  <IncomingLetterLink uid={uid} id={item.task.incomingLetterId} url={item.task.incomingFileUrl} className={outline}>
                    {t('Open letter', 'ପତ୍ର ଖୋଲନ୍ତୁ')}</IncomingLetterLink>}
                {item.source === 'outward' && item.task?.dispatchNumber && item.task.dispatchYear &&
                  <button type="button" className={outline} onClick={() => openLetter(item.task!.dispatchYear!, item.task!.dispatchNumber!)}>
                    {t('Open dispatch letter', 'ପ୍ରେରିତ ପତ୍ର ଖୋଲନ୍ତୁ')}</button>}
                {/* A letter with a demarcation case is done when the case is. */}
                {item.task && item.source !== 'demarcation' && !(item.source === 'inward' && demarcations.some(other => other.incomingLetterId === item.task!.incomingLetterId)) && <button type="button" className={item.source === 'inward' && !item.reply && letter?.reference.trim() ? outline : strong} disabled={busy}
                  onClick={() => void markDone(item.task!)}>{t('Mark done', 'ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ')}</button>}
                {item.demarcationId && <button type="button" className={strong} onClick={() => openCase(item.demarcationId)}>{t('Open case', 'ମାମଲା ଖୋଲନ୍ତୁ')}</button>}
              </div>
            </div>
          </li>;
        })}</ul>
        <section aria-labelledby="coming-up" className="space-y-2 border-t border-emerald-900/10 pt-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="coming-up" className="text-lg font-bold">{t('Coming up · next 7 days', 'ଆଗାମୀ ୭ ଦିନ')}</h2>
            <button type="button" className="text-sm text-emerald-900 underline" onClick={() => setTab('calendar')}>{t('Open calendar', 'କ୍ୟାଲେଣ୍ଡର ଖୋଲନ୍ତୁ')}</button>
          </div>
          {!agenda.length && <p className="text-sm text-slate-600">{t('Nothing scheduled or due in the next 7 days.', 'ଆଗାମୀ ୭ ଦିନରେ କିଛି ନିର୍ଦ୍ଧାରିତ ବା ବାକି ନାହିଁ।')}</p>}
          {agendaDays.map(([date, dayItems]) => <div key={date} data-agenda-day={date}>
            <h3 className="text-sm font-semibold text-emerald-950">{weekday(date)} · {displayDate(date)}</h3>
            <ul className="mt-1 divide-y divide-emerald-900/10 rounded-xl border border-emerald-900/15 bg-white">{dayItems.map(item => {
              const letterId = item.task.incomingLetterId;
              return <li key={item.key} data-agenda-item={item.source} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0 break-words text-sm">
                  <span className="mr-2 rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">{sourceLabel[item.source]}</span>
                  {item.when === 'due' && <span className="mr-1 font-semibold text-amber-900">{t('Due:', 'ଶେଷ ତାରିଖ:')}</span>}
                  {item.task.dateKind === 'reminder' && <span className="mr-1 font-semibold text-amber-900">{t('Reminder:', 'ସ୍ମାରକ:')}</span>}
                  <strong>{item.task.demarcationStep && item.task.demarcationStep !== 'day' ? demarcationTaskTitle(item.task, t)
                    : isDemarcationDay(item.task) ? taskLabel({ ...item.task, title: t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ') }) : item.label}</strong>
                  {item.detail && <span className="text-slate-600"> · {item.detail}</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.task.dispatchNumber && item.task.dispatchYear && <button type="button" className={outline}
                    onClick={() => openLetter(item.task.dispatchYear!, item.task.dispatchNumber!)}>{t('Open dispatch letter', 'ପ୍ରେରିତ ପତ୍ର ଖୋଲନ୍ତୁ')}</button>}
                  {item.source === 'demarcation' && <button type="button" className={outline} onClick={() => openCase(item.task.demarcationId ?? item.task.id.replace(/^demarcation-/, ''))}>{t('Open case', 'ମାମଲା ଖୋଲନ୍ତୁ')}</button>}
                  {letterId && !item.task.dispatchNumber && item.source !== 'demarcation' && <IncomingLetterLink uid={uid} id={letterId} url={item.task.incomingFileUrl} className={outline}>
                    {t('Open letter', 'ପତ୍ର ଖୋଲନ୍ତୁ')}</IncomingLetterLink>}
                </div>
              </li>;
            })}</ul>
          </div>)}
        </section>
      </section>}
      {(tab === 'calendar' || tab === 'tasks') && <div key={tab}><WorkDesk view={tab} letters={letters} language={language} profile={profile}
        onProfile={onProfile} onOpenSource={onOpenSource} onOpenDispatch={openLetter} /></div>}
      {tab === 'outward' && <div key={outwardKey}>
        <DispatchModule embedded view="compose" profile={profile} interfaceLanguage={language} initialEntry={revise} initialReply={reply}
          onOpenRegister={entry => onOpenLetters({ tab: 'sent', ...(entry ? { entry } : { reserve: true }) })} initialFormatId={useFormat} onMakeFormat={makeFormat} />
      </div>}
      {tab === 'formats' && <FormatsTab uid={uid} language={language} profile={profile} request={maker} onRequest={setMaker} onUse={format => {
        setReply(undefined);
        setRevise(undefined);
        setUseFormat(format.id);
        setOutwardKey(key => key + 1);
        setTab('outward');
      }} />}
    </>}
  </section>;
}
