import { useEffect, useMemo, useState } from 'react';
import { guardedLeave, useNavKey } from '../../lib/navigation';
import { BackButton, Breadcrumbs } from '../common/Navigation';
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import type { RIProfile } from '../../types';
import { useAuth } from '../../lib/AuthContext';
import { db } from '../../lib/firebase';
import { WorkDesk } from './WorkDesk';
import { IncomingLetters } from './IncomingLetters';
import { DispatchModule } from './DispatchModule';
import type { DispatchReply } from './DispatchModule';
import { IncomingLetterLink } from '../common/IncomingLetterLink';
import type { WorkSource } from '../../services/workDeskHistory';
import { dispatchDate, watchDispatch, watchUnnumberedDispatchCases } from '../../services/dispatchRegister';
import type { DispatchEntry } from '../../services/dispatchRegister';
import { watchIncoming } from '../../services/incomingLetters';
import type { IncomingLetter } from '../../services/incomingLetters';
import { agendaItems, demarcationAlerts, letterCounts, todayItems } from '../../utils/officeToday';
import { DemarcationDesk } from './DemarcationDesk';
import { nextStep, watchDemarcations } from '../../services/demarcations';
import type { Demarcation } from '../../services/demarcations';
import type { DispatchDemarcation } from './DispatchModule';
import type { AgendaItem, DeskTask, TodayItem, TodaySource } from '../../utils/officeToday';
import { displayDate } from '../../utils/reportSnapshot';

export type OfficeTab = 'today' | 'calendar' | 'inward' | 'outward' | 'demarcation' | 'tasks';

const panel = 'rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-4 shadow-sm';
const outline = 'rounded-lg border border-emerald-900/20 px-3 py-1.5 text-sm disabled:opacity-50';
const strong = 'rounded-lg bg-emerald-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50';

/**
 * Office Desk: incoming letters, Dispatch, the calendar and tasks in one place, with a Today list of what
 * needs attention across them.
 */
export function OfficeDesk({ language, profile, onProfile, onOpenSource, onOpenCaseReport, initialTab = 'today', initialEntry, onTab, onHome }: {
  language: 'en' | 'or';
  profile: RIProfile;
  onProfile: () => void;
  /** Opens a completed case from the calendar history. */
  onOpenSource: (source: WorkSource) => void;
  /** Opens a completed case's report so its Dispatch number can be assigned. */
  onOpenCaseReport: (source: WorkSource) => void;
  initialTab?: OfficeTab;
  /** A Dispatch letter to open in the Outward register. */
  initialEntry?: { year: string; number: number };
  onTab?: (tab: OfficeTab) => void;
  /** Opens Home (breadcrumb, and Back when Office Desk was opened directly). */
  onHome?: () => void;
}) {
  const { user, login } = useAuth();
  const uid = user?.uid;
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const today = dispatchDate();
  const [tab, setTabState] = useState<OfficeTab>(initialTab);
  const [entry, setEntry] = useState(initialEntry);
  const [reply, setReply] = useState<DispatchReply>();
  const [demarcations, setDemarcations] = useState<Demarcation[]>([]);
  const [startFrom, setStartFrom] = useState<IncomingLetter>();
  const [writing, setWriting] = useState<DispatchDemarcation>();
  const [tasks, setTasks] = useState<DeskTask[]>([]);
  const [incoming, setIncoming] = useState<IncomingLetter[]>([]);
  const [outgoing, setOutgoing] = useState<DispatchEntry[]>([]);
  const [lastYear, setLastYear] = useState<DispatchEntry[]>([]);
  const [unnumbered, setUnnumbered] = useState<WorkSource[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Remounts the Outward tab when it is opened for a reply or a particular letter.
  const [outwardKey, setOutwardKey] = useState(0);

  const setTab = (next: OfficeTab) => {
    setTabState(next);
    onTab?.(next);
  };
  // Each tab is a screen in the Back history.
  useNavKey('office.tab', tab, next => { setTabState(next); onTab?.(next); });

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
      watchUnnumberedDispatchCases(uid, setUnnumbered, fail),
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
    const order = { overdue: 0, 'due-today': 1, attention: 2, scheduled: 3, 'awaiting-number': 4 };
    return [...todayItems({ tasks, unnumbered, replies, today }), ...demarcationAlerts(demarcations, today, t)]
      .sort((a, b) => order[a.state] - order[b.state] || a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, unnumbered, replies, today, demarcations, language]);
  const openDemarcations = demarcations.filter(item => nextStep(item) < 7).length;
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
    setReply({
      id: letter.id,
      reference: `${letter.reference}${letter.letterDate ? `, dated ${displayDate(letter.letterDate)}` : ''}`,
      subject: letter.subject,
    });
    setWriting(undefined);
    setEntry(undefined);
    setOutwardKey(key => key + 1);
    setTab('outward');
  };
  const openLetter = (year: string, number: number) => {
    setReply(undefined);
    setWriting(undefined);
    setEntry({ year, number });
    setOutwardKey(key => key + 1);
    setTab('outward');
  };

  /** The police letter or notice of a demarcation case, opened in Compose with the case's details. */
  const writeDemarcationLetter = (item: Demarcation, step: 'police' | 'notice') => {
    const letter = incoming.find(row => row.id === item.incomingLetterId);
    const reference = item.reference ? `${item.reference}${letter?.letterDate ? `, dated ${displayDate(letter.letterDate)}` : ''}` : '';
    setReply(undefined);
    setEntry(undefined);
    setWriting({ id: item.id, step, incomingId: item.incomingLetterId,
      values: { applicant: item.applicant, village: item.village, khata: item.khata, plot: item.plot, date: item.date, time: item.time, reference } });
    setOutwardKey(key => key + 1);
    setTab('outward');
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
    ['inward', t('Inward', 'ପ୍ରାପ୍ତ ପତ୍ର')],
    ['outward', t('Outward · Dispatch', 'ପ୍ରେରଣ')],
    ['demarcation', `${t('Demarcations', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')}${openDemarcations ? ` · ${openDemarcations}` : ''}`],
    ['tasks', t('Tasks & grievances', 'କାର୍ଯ୍ୟ ଓ ଅଭିଯୋଗ')],
  ];
  const sourceLabel: Record<TodaySource, string> = {
    inward: t('Inward letter', 'ପ୍ରାପ୍ତ ପତ୍ର'), outward: t('Dispatch', 'ପ୍ରେରଣ'), grievance: t('Grievance', 'ଅଭିଯୋଗ'),
    task: t('Task', 'କାର୍ଯ୍ୟ'), case: t('Case', 'ମାମଲା'), demarcation: t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ'),
  };
  const stateLabel = (item: TodayItem) => item.state === 'overdue' ? `${t('Overdue since', 'ଶେଷ ତାରିଖ ଗତ')} ${displayDate(item.date)}${item.note ? ` · ${item.note}` : ''}`
    : item.state === 'due-today' ? t('Due today', 'ଆଜି ଶେଷ ତାରିଖ')
    : item.state === 'attention' ? `${displayDate(item.date)} · ${item.note ?? ''}`
    : item.state === 'scheduled' ? `${t('Scheduled today', 'ଆଜି ନିର୍ଦ୍ଧାରିତ')}${item.note ? ` · ${item.note}` : ''}`
    : t('Completed · awaiting Dispatch number', 'ସମ୍ପୂର୍ଣ୍ଣ · ପ୍ରେରଣ ସଂଖ୍ୟା ବାକି');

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
        {!items.length && <p className="text-sm text-slate-600">{t('Nothing due today.', 'ଆଜି କିଛି ବାକି ନାହିଁ।')}</p>}
        <ul className="space-y-2">{items.map(item => {
          const letter = letterFor(item);
          return <li key={item.key} data-today-item={item.source} className={`rounded-xl border bg-white p-3 ${item.state === 'overdue' ? 'border-rose-300' : 'border-emerald-900/15'}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 break-words">
                <span className="mr-2 rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">{sourceLabel[item.source]}</span>
                <strong>{item.title}</strong>
                <p className={`text-xs ${item.state === 'overdue' ? 'text-rose-800' : 'text-slate-600'}`}>{stateLabel(item)}
                  {item.detail ? ` · ${item.detail}` : ''}</p>
                {item.reply && <p className="text-xs text-emerald-800">{t('Reply sent', 'ଉତ୍ତର ପଠାଗଲା')} · {t('Dispatch No.', 'ପ୍ରେରଣ ସଂଖ୍ୟା')} {item.reply.number}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {item.source === 'inward' && letter && !item.reply && letter.reference.trim() &&
                  <button type="button" className={strong} onClick={() => openReply(letter)}>{t('Reply', 'ଉତ୍ତର ଲେଖନ୍ତୁ')}</button>}
                {item.source === 'inward' && letter && /demarc|ସୀମା|ମାପ/iu.test(`${letter.subject} ${letter.summary ?? ''}`) && !demarcations.some(other => other.incomingLetterId === letter.id) &&
                  <button type="button" className={outline} onClick={() => { setStartFrom(letter); setTab('demarcation'); }}>{t('Start demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଆରମ୍ଭ')}</button>}
                {item.source === 'inward' && item.task?.incomingLetterId &&
                  <IncomingLetterLink uid={uid} id={item.task.incomingLetterId} url={item.task.incomingFileUrl} className={outline}>
                    {t('Open letter', 'ପତ୍ର ଖୋଲନ୍ତୁ')}</IncomingLetterLink>}
                {item.source === 'outward' && item.task?.dispatchNumber && item.task.dispatchYear &&
                  <button type="button" className={outline} onClick={() => openLetter(item.task!.dispatchYear!, item.task!.dispatchNumber!)}>
                    {t('Open dispatch letter', 'ପ୍ରେରିତ ପତ୍ର ଖୋଲନ୍ତୁ')}</button>}
                {item.task && <button type="button" className={item.source === 'inward' && !item.reply && letter?.reference.trim() ? outline : strong} disabled={busy}
                  onClick={() => void markDone(item.task!)}>{t('Mark done', 'ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ')}</button>}
                {item.demarcationId && <button type="button" className={strong} onClick={() => setTab('demarcation')}>{t('Open case', 'ମାମଲା ଖୋଲନ୍ତୁ')}</button>}
                {item.caseSource && <button type="button" className={strong} onClick={() => onOpenCaseReport(item.caseSource!)}>
                  {t('Open report to issue', 'ଜାରି ପାଇଁ ପ୍ରତିବେଦନ ଖୋଲନ୍ତୁ')}</button>}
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
                  <strong>{item.label}</strong>
                  {item.detail && <span className="text-slate-600"> · {item.detail}</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {item.task.dispatchNumber && item.task.dispatchYear && <button type="button" className={outline}
                    onClick={() => openLetter(item.task.dispatchYear!, item.task.dispatchNumber!)}>{t('Open dispatch letter', 'ପ୍ରେରିତ ପତ୍ର ଖୋଲନ୍ତୁ')}</button>}
                  {item.source === 'demarcation' && <button type="button" className={outline} onClick={() => setTab('demarcation')}>{t('Open case', 'ମାମଲା ଖୋଲନ୍ତୁ')}</button>}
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
      {tab === 'inward' && <IncomingLetters uid={uid} language={language} onReply={openReply} replies={replies}
        demarcations={new Set(demarcations.map(item => item.incomingLetterId ?? ''))}
        onStartDemarcation={letter => { setStartFrom(letter); setTab('demarcation'); }}
        villages={profile.jurisdiction?.villages.map(village => village.name) ?? []} />}
      {tab === 'outward' && <div key={outwardKey}>
        <DispatchModule embedded profile={profile} interfaceLanguage={language} initialEntry={entry} initialReply={reply} initialDemarcation={writing} onOpenSource={onOpenCaseReport} />
      </div>}
      {tab === 'demarcation' && <DemarcationDesk uid={uid} language={language} villages={profile.jurisdiction?.villages.map(village => village.name) ?? []}
        cases={demarcations} incoming={incoming} startFrom={startFrom} onStartHandled={() => setStartFrom(undefined)}
        onWriteLetter={writeDemarcationLetter} onOpenLetter={openLetter} />}
    </>}
  </section>;
}
