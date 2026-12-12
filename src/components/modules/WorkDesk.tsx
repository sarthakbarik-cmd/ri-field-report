import type { RIProfile } from '../../types';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { IncomingLetterLink } from '../common/IncomingLetterLink';
import { watchWorkHistory } from '../../services/workDeskHistory';
import type { WorkHistoryItem, WorkSource } from '../../services/workDeskHistory';
import { downloadDispatchPdf } from '../../services/dispatchRegister';
import { displayDate } from '../../utils/reportSnapshot';
import { workDeskHoliday } from '../../utils/workDeskHolidays';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { addDoc, collection, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { useAuth } from '../../lib/AuthContext';
import { db } from '../../lib/firebase';
import { dispatchDate } from '../../services/dispatchRegister';

type Work = {
  kind: 'task' | 'grievance';
  title: string;
  calendarTitle?: string;
  citizen: string;
  village: string;
  villageCode?: string;
  mobile?: string;
  outcome: string;
  incomingFileUrl?: string;
  incomingLetterId?: string;
  dispatchNumber?: number;
  dispatchYear?: string;
  dispatchCancelled?: boolean;
  visit: string;
  scheduled: string;
  due: string;
  completed: string;
};
type WorkRow = Work & { id: string };
type Filter = 'due-today' | 'today' | 'upcoming' | 'overdue' | 'done' | 'activity' | 'all';

const empty: Work = { kind: 'task', title: '', citizen: '', village: '', outcome: '', visit: '', scheduled: '', due: '', completed: '' };
const panel = 'rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-4 shadow-sm';
const button = 'rounded-lg bg-emerald-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const field = 'mt-1 block w-full rounded-lg border border-emerald-900/25 bg-white px-3 py-2 text-sm';
const outline = 'rounded-lg border border-emerald-900/20 px-3 py-2 text-sm';

function datesForMonth(month: string) {
  const [year, number] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from({ length: first.getUTCDay() + days }, (_, index) => {
    const day = index - first.getUTCDay() + 1;
    return day > 0 ? `${month}-${String(day).padStart(2, '0')}` : '';
  });
}

function relevantDates(row: Work) {
  return [row.scheduled, row.due, row.visit, row.completed].filter(Boolean);
}

/**
 * Office Desk's Calendar and Tasks & grievances tabs. The calendar view shows the month with holidays and
 * letters, and the work of the chosen day; the tasks view lists work by filter and holds the task form.
 */
export function WorkDesk({ language, profile, onProfile, onOpenSource, onOpenDispatch, view, letters }: {
  language: 'en' | 'or';
  profile: RIProfile;
  onProfile: () => void;
  onOpenSource: (source: WorkSource) => void;
  onOpenDispatch: (year: string, number: number) => void;
  view: 'calendar' | 'tasks';
  /** Letters received and sent per date. */
  letters?: Map<string, { inward: number; outward: number }>;
}) {
  const { user, login } = useAuth();
  const uid = user?.uid;
  const today = dispatchDate();
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [rows, setRows] = useState<WorkRow[]>([]);
  const [history, setHistory] = useState<WorkHistoryItem[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(view === 'calendar' ? today : '');
  const [filter, setFilter] = useState<Filter>('today');
  const [editor, setEditor] = useState<Work>();
  const [editingId, setEditingId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const villages = profile.jurisdiction?.villages ?? [];
  const selectedVillage = editor?.villageCode
    ? villages.find(village => village.code === editor.villageCode && village.name === editor.village)
    : villages.find(village => village.name === editor?.village);
  const villageValue = selectedVillage?.code ?? (editor?.village ? 'saved-village' : '');
  const mobile = normalizeNumber(editor?.mobile ?? '').replace(/[\s()-]/g, '').replace(/^\+91(?=\d{10}$)/, '');
  const invalidMobile = Boolean(editor?.kind === 'grievance' && mobile && !/^\d{10}$/.test(mobile));

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(collection(db, 'users', uid, 'workDesk'), snapshot => {
      setRows(snapshot.docs.map(item => ({ ...item.data() as Work, id: item.id }))
        .filter(row => !row.dispatchCancelled || row.completed));
      setLoading(false);
      setError('');
    }, failure => {
      setLoading(false);
      setError(failure.message);
    });
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    return watchWorkHistory(uid, setHistory, failure => setHistoryError(failure.message));
  }, [uid]);

  const visibleHistory = history.filter(item => selectedDay ? item.date === selectedDay :
    filter === 'done' || filter === 'all' || (filter === 'activity' && item.date < today) || (filter === 'today' && item.date === today));
  const sourceLabel = (module: WorkHistoryItem['module']) => module === 'ENCROACHMENT'
    ? t('G Form · Encroachment', 'ଖ ଫର୍ମ · ଜବରଦଖଲ') : module === 'DISASTER_MANAGEMENT'
    ? t('Disaster / House Damage', 'ବିପର୍ଯ୍ୟୟ ଓ ଗୃହ କ୍ଷତି') : module === 'LEGAL_HEIR_ENQUIRY'
    ? t('Legal Heir Enquiry', 'ଉତ୍ତରାଧିକାରୀ ତଦନ୍ତ') : module === 'COLUMN_2_CAMP'
    ? t('Column 2 Camp · Annexure II', 'ଖାନା-୨ କ୍ୟାମ୍ପ · ପରିଶିଷ୍ଟ II')
    : t('Khana-2 Offline Correction', 'ଖାନା-୨ ଅଫଲାଇନ୍ ସଂଶୋଧନ');

  const views: [Filter, string][] = [
    ['today', t('Today', 'ଆଜି')], ...(filter === 'due-today' ? [['due-today', t('Due today', 'ଆଜି ଶେଷ ତାରିଖ')] as [Filter, string]] : []), ['upcoming', t('Upcoming', 'ଆଗାମୀ')],
    ['overdue', t('Overdue', 'ସମୟ ଅତିକ୍ରାନ୍ତ')], ['done', t('Work Done', 'ସମ୍ପୂର୍ଣ୍ଣ କାର୍ଯ୍ୟ')],
    ['activity', t('Past Activity', 'ପୂର୍ବ କାର୍ଯ୍ୟକଳାପ')], ['all', t('All', 'ସମସ୍ତ')],
  ];
  const inView = (row: Work) => {
    if (selectedDay) return relevantDates(row).includes(selectedDay);
    if (filter === 'done') return !!row.completed;
    if (filter === 'due-today') return !row.completed && row.due === today;
    if (filter === 'overdue') return !row.completed && !!row.due && row.due < today;
    if (filter === 'upcoming') return !row.completed && relevantDates(row).some(date => date > today);
    if (filter === 'activity') return [row.scheduled, row.visit, row.completed].some(date => date && date < today);
    return filter === 'all' || relevantDates(row).includes(today);
  };
  const dueToday = rows.filter(row => !row.completed && row.due === today).length;
  const overdue = rows.filter(row => !row.completed && row.due && row.due < today).length;

  async function completeTask(id: string) {
    if (!uid || busy) return;
    setBusy(true);
    setError('');
    try {
      await updateDoc(doc(db, 'users', uid, 'workDesk', id), {
        completed: today, updatedAt: new Date().toISOString(),
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  const visible = rows.filter(inView).sort((a, b) => {
    if (filter === 'done') return b.completed.localeCompare(a.completed);
    return (a.due || a.scheduled || a.visit || '9999').localeCompare(b.due || b.scheduled || b.visit || '9999');
  });

  function open(kind: Work['kind']) {
    setEditingId('');
    const grievanceDate = kind === 'grievance' ? dispatchDate() : '';
    setEditor({ ...empty, kind, visit: grievanceDate, scheduled: grievanceDate || selectedDay });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!uid || !editor || busy || !editor.title.trim() || invalidMobile) return;
    setBusy(true);
    setError('');
    try {
      const payload = { ...editor, ...(editor.kind === 'grievance' ? {
        mobile,
        villageCode: selectedVillage?.code ?? editor.villageCode ?? '',
      } : {}), title: editor.title.trim(), calendarTitle: editor.calendarTitle?.trim() ?? '', updatedAt: new Date().toISOString() };
      if (editingId) await updateDoc(doc(db, 'users', uid, 'workDesk', editingId), payload);
      else await addDoc(collection(db, 'users', uid, 'workDesk'), payload);
      setEditor(undefined);
      setSelectedDay(view === 'calendar' ? selectedDay : '');
      setFilter(payload.completed ? 'done' : 'all');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }

  function holidayLabel(date: string) {
    const holiday = workDeskHoliday(date);
    const weekly = holiday.weekly === 'sunday' ? t('Sunday', 'ରବିବାର') :
      holiday.weekly === 'second' ? t('2nd Saturday', 'ଦ୍ୱିତୀୟ ଶନିବାର') :
      holiday.weekly === 'fourth' ? t('4th Saturday', 'ଚତୁର୍ଥ ଶନିବାର') : '';
    const name = holiday.optional && holiday.name ? `${holiday.name} (${t('optional', 'ଇଚ୍ଛାଧୀନ')})` : holiday.name;
    return [weekly, name].filter(Boolean).join(' · ');
  }

  function moveMonth(change: number) {
    const [year, number] = month.split('-').map(Number);
    setMonth(new Date(Date.UTC(year, number - 1 + change, 1)).toISOString().slice(0, 7));
    if (view === 'tasks') setSelectedDay('');
  }

  return <section className="space-y-4">
    {uid && <div className="flex flex-wrap gap-2">
      <button type="button" className={button} disabled={busy} onClick={() => open('task')}>{t('New task', 'ନୂଆ କାର୍ଯ୍ୟ')}</button>
      <button type="button" className={outline} disabled={busy} onClick={() => open('grievance')}>{t('Log grievance', 'ଅଭିଯୋଗ ଲେଖନ୍ତୁ')}</button>
    </div>}
    {historyError && <p role="alert" className="text-sm text-rose-800">{t("Could not load the full case history.", "ସମ୍ପୂର୍ଣ୍ଣ ମାମଲା ଇତିହାସ ଲୋଡ୍ ହୋଇପାରିଲା ନାହିଁ।")} {historyError}</p>}
    {error && <p role="alert" className="text-sm text-rose-800">{error}</p>}
    {!uid ? <button type="button" className={button} onClick={() => void login().catch(failure => setError(String(failure)))}>
      {t('Sign in to open Work Desk', 'କାର୍ଯ୍ୟ ପଞ୍ଜି ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ')}
    </button> : <>
      {view === 'tasks' && (overdue > 0 || dueToday > 0) && <section aria-label={t('Deadline reminders', 'ଶେଷ ତାରିଖ ସ୍ମରଣ')}
        className={panel + ' flex flex-wrap items-center gap-2'}>
        {overdue > 0 && <button type="button" className={outline + ' text-rose-800'} onClick={() => { setSelectedDay(''); setFilter('overdue'); }}>
          {t('Overdue', 'ସମୟ ଅତିକ୍ରାନ୍ତ')} · {overdue}
        </button>}
        {dueToday > 0 && <button type="button" className={outline} onClick={() => { setSelectedDay(''); setFilter('due-today'); }}>
          {t('Due today', 'ଆଜି ଶେଷ ତାରିଖ')} · {dueToday}
        </button>}
      </section>}
      {editor && <form className={panel + ' grid gap-3 sm:grid-cols-2'} onSubmit={save}>
        <h2 className="font-bold sm:col-span-2">{editor.kind === 'grievance' ? t('Citizen grievance', 'ନାଗରିକ ଅଭିଯୋଗ') : t('Task', 'କାର୍ଯ୍ୟ')}</h2>
        <label className="sm:col-span-2">{editor.kind === 'grievance' ? t('Issue or request', 'ଅଭିଯୋଗ ବା ଅନୁରୋଧ') : t('Task title', 'କାର୍ଯ୍ୟର ନାମ')}
          <input className={field} required value={editor.title} onChange={event => setEditor({ ...editor, title: event.target.value })} />
        </label>
        <label className="sm:col-span-2">{t('Calendar display title (optional)', 'କ୍ୟାଲେଣ୍ଡର ଶୀର୍ଷକ (ଇଚ୍ଛାଧୀନ)')}
          <input className={field} maxLength={100} value={editor.calendarTitle ?? ''}
            placeholder={t('e.g. Field visit', 'ଯଥା: କ୍ଷେତ୍ର ପରିଦର୍ଶନ')}
            onChange={event => setEditor({ ...editor, calendarTitle: event.target.value })} />
          <span className="text-xs">{t('Use an office-work label without citizen details.', 'ନାଗରିକ ବିବରଣୀ ବିନା କାର୍ଯ୍ୟର ନାମ ଲେଖନ୍ତୁ।')}</span>
        </label>
        {editor.kind === 'grievance' && <>
          <label>{t('Citizen name', 'ନାଗରିକଙ୍କ ନାମ')}<input className={field} value={editor.citizen} onChange={event => setEditor({ ...editor, citizen: event.target.value })} /></label>
          <label>{t('Mobile number (optional)', 'ମୋବାଇଲ୍ ନମ୍ବର (ଇଚ୍ଛାଧୀନ)')}
            <input className={field} type="tel" autoComplete="tel" value={editor.mobile ?? ''}
              aria-invalid={invalidMobile || undefined} aria-describedby={invalidMobile ? 'grievance-mobile-error' : undefined}
              onChange={event => setEditor({ ...editor, mobile: event.target.value })} />
            {invalidMobile && <span id="grievance-mobile-error" className="text-sm text-red-800">
              {t('Enter a 10-digit mobile number.', '୧୦ ଅଙ୍କର ମୋବାଇଲ୍ ନମ୍ବର ଲେଖନ୍ତୁ।')}
            </span>}
          </label>
          <label>{t('Village (optional)', 'ଗ୍ରାମ (ଇଚ୍ଛାଧୀନ)')}
            <select className={field} value={villageValue} onChange={event => {
              const village = villages.find(option => option.code === event.target.value);
              setEditor({ ...editor, village: village?.name ?? '', villageCode: village?.code ?? '' });
            }}>
              <option value="">{t('Select village', 'ଗ୍ରାମ ବାଛନ୍ତୁ')}</option>
              {villageValue === 'saved-village' && <option value="saved-village">{editor.village}</option>}
              {villages.map(village => <option key={village.code} value={village.code}>{village.name}</option>)}
            </select>
          </label>
          {!villages.length && <p className="text-sm sm:col-span-2">
            {t('Set up your village list in', 'ଗ୍ରାମ ତାଲିକା ସେଟ୍ କରନ୍ତୁ')}{' '}
            <button type="button" className="underline" onClick={onProfile}>{t('RI Profile', 'ଅଧିକାରୀ ପ୍ରୋଫାଇଲ୍')}</button>.
          </p>}
          <label>{t('Visit date', 'ସାକ୍ଷାତ ତାରିଖ')}<input className={field} type="date" required max={today} value={editor.visit} onChange={event => setEditor({ ...editor, visit: event.target.value })} /></label>
        </>}
        <label>{t('Scheduled date', 'ନିର୍ଦ୍ଧାରିତ ତାରିଖ')}<input className={field} type="date" value={editor.scheduled} onChange={event => setEditor({ ...editor, scheduled: event.target.value })} /></label>
        <label>{t('Deadline', 'ଶେଷ ତାରିଖ')}<input className={field} type="date" value={editor.due} onChange={event => setEditor({ ...editor, due: event.target.value })} /></label>
        <label>{t('Completed date (optional)', 'ସମ୍ପୂର୍ଣ୍ଣ ତାରିଖ (ଇଚ୍ଛାଧୀନ)')}<input className={field} type="date" max={today} value={editor.completed} onChange={event => setEditor({ ...editor, completed: event.target.value })} /></label>
        <label className="sm:col-span-2">{t('Action taken or next step', 'ଗ୍ରହଣ କରାଯାଇଥିବା ପଦକ୍ଷେପ')}
          <textarea className={field} rows={2} value={editor.outcome} onChange={event => setEditor({ ...editor, outcome: event.target.value })} />
        </label>
        <div className="flex gap-2">
          {!editor.completed && <button type="button" className={outline} disabled={busy}
            onClick={() => setEditor({ ...editor, completed: today })}>
            {editor.kind === 'grievance' ? t('Resolved today', 'ଆଜି ସମାଧାନ ହେଲା') : t('Completed today', 'ଆଜି ସମ୍ପୂର୍ଣ୍ଣ ହେଲା')}
          </button>}
          <button type="submit" className={button} disabled={busy || invalidMobile}>{t('Save', 'ସଂରକ୍ଷଣ')}</button>
          <button type="button" className={outline} disabled={busy} onClick={() => setEditor(undefined)}>{t('Cancel', 'ବାତିଲ')}</button>
        </div>
      </form>}
      <div className={view === 'calendar' ? 'grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]' : ''}>
        {view === 'calendar' && <section className={panel}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <button type="button" className={outline} aria-label={t('Previous month', 'ପୂର୍ବ ମାସ')} onClick={() => moveMonth(-1)}>‹</button>
            <h2 className="font-bold">{new Intl.DateTimeFormat(language === 'or' ? 'or-IN' : 'en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T00:00:00Z'))}</h2>
            <button type="button" className={outline} aria-label={t('Next month', 'ପରବର୍ତ୍ତୀ ମାସ')} onClick={() => moveMonth(1)}>›</button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {Array.from({length: 7}, (_, index) => <span key={index} className="pb-1 text-xs text-slate-600">
              {new Intl.DateTimeFormat(language === 'or' ? 'or-IN' : 'en-IN', { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 0, 4 + index)))}
            </span>)}
            {datesForMonth(month).map((date, index) => {
              if (!date) return <span key={index} />;
              const holiday = workDeskHoliday(date);
              const label = holidayLabel(date);
              const color = holiday.closed ? 'border-red-200 bg-red-50 text-red-800' :
                holiday.optional ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-emerald-900/10 bg-white';
              const count = rows.filter(row => relevantDates(row).includes(date)).length + history.filter(item => item.date === date).length;
              const mail = letters?.get(date);
              const mailLabel = mail ? [mail.inward ? `${mail.inward} ${t('in', 'ଆଗମ')}` : '', mail.outward ? `${mail.outward} ${t('out', 'ପ୍ରେରଣ')}` : ''].filter(Boolean).join(' · ') : '';
              return <button key={date} type="button" aria-pressed={selectedDay === date} aria-label={`${displayDate(date)} · ${count}${mailLabel ? ` · ${mailLabel}` : ''}${label ? ` · ${label}` : ''}`} title={[label, mailLabel].filter(Boolean).join(' · ') || undefined}
                className={`min-h-10 rounded-lg border text-sm ${color} ${selectedDay === date ? 'ring-2 ring-emerald-800' :
                  date === today ? 'font-bold ring-1 ring-emerald-700' : ''}`}
                onClick={() => setSelectedDay(selectedDay === date ? '' : date)}>
                {Number(date.slice(-2))}{count > 0 && <span className="block text-xs">• {count}</span>}
                {mail && <span className="block text-[10px] text-sky-800">{mail.inward ? `↓${mail.inward}` : ''}{mail.inward && mail.outward ? ' ' : ''}{mail.outward ? `↑${mail.outward}` : ''}</span>}
              </button>;
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded bg-red-50 px-2 py-1 text-red-800">{t('Office / weekly holiday', 'କାର୍ଯ୍ୟାଳୟ / ସାପ୍ତାହିକ ଛୁଟି')}</span>
            <span className="rounded bg-amber-50 px-2 py-1 text-amber-900">{t('Optional holiday', 'ଇଚ୍ଛାଧୀନ ଛୁଟି')}</span>
            <span className="rounded bg-sky-50 px-2 py-1 text-sky-800">{t('↓ letters received · ↑ letters sent', '↓ ପ୍ରାପ୍ତ ପତ୍ର · ↑ ପ୍ରେରିତ ପତ୍ର')}</span>
          </div>
          <ul className="mt-3 space-y-1 text-sm">
            {datesForMonth(month).filter(date => date && workDeskHoliday(date).name).map(date =>
              <li key={date}><button type="button" className="text-left hover:underline" onClick={() => setSelectedDay(date)}>
                <span className="font-semibold">{Number(date.slice(-2))}</span> · {holidayLabel(date)}
              </button></li>)}
          </ul>
        </section>}
        <section className={panel + ' space-y-3'}>
          {view === 'tasks' && <div className="flex flex-wrap gap-1">
            {views.map(([id, label]) => <button key={id} type="button" aria-pressed={!selectedDay && filter === id}
              className={!selectedDay && filter === id ? button : outline} onClick={() => { setSelectedDay(''); setFilter(id); }}>{label}</button>)}
          </div>}
          {view === 'calendar' && !selectedDay && <p className="text-sm text-slate-600">{t('Choose a day to see its work.', 'କାମ ଦେଖିବା ପାଇଁ ଏକ ଦିନ ବାଛନ୍ତୁ।')}</p>}
          {selectedDay && <div>
            <h2 className="font-semibold">{displayDate(selectedDay)}</h2>
            {holidayLabel(selectedDay) && <p className={workDeskHoliday(selectedDay).closed ? 'text-red-800' : 'text-amber-900'}>{holidayLabel(selectedDay)}</p>}
            {letters?.get(selectedDay) && <p className="text-sm text-sky-800">{t(`Letters received ${letters.get(selectedDay)!.inward} · sent ${letters.get(selectedDay)!.outward}`, `ପ୍ରାପ୍ତ ପତ୍ର ${letters.get(selectedDay)!.inward} · ପ୍ରେରିତ ${letters.get(selectedDay)!.outward}`)}</p>}
          </div>}
          {loading ? <p>{t('Loading work…', 'କାର୍ଯ୍ୟ ଲୋଡ୍ ହେଉଛି…')}</p> : !visible.length && !visibleHistory.length && <p className="text-sm text-slate-600">{t('No work in this view.', 'ଏଠାରେ କୌଣସି କାର୍ଯ୍ୟ ନାହିଁ।')}</p>}
          <ul className="space-y-2">
            {visibleHistory.map(item => <li key={item.id} className="space-y-2 rounded-xl border border-emerald-900/15 bg-white p-3">
              <strong>{sourceLabel(item.module)}</strong>
              <p className="break-words text-sm">{item.reference}{item.location && ` · ${item.location}`}</p>
              <p className="text-xs text-slate-600">{item.module === 'ENCROACHMENT' ? t('Issued', 'ଜାରି') : t('Completed', 'ସମ୍ପୂର୍ଣ୍ଣ')} · {displayDate(item.date)}
                {item.dispatch && ` · ${t('Dispatch no.', 'ପ୍ରେରଣ ସଂଖ୍ୟା')} ${item.dispatch.number}`}</p>
              <div className="flex flex-wrap gap-2">
                {item.source && <button type="button" className={outline} onClick={() => { if (item.source) onOpenSource(item.source); }}>
                  {t('Open case', 'ମାମଲା ଖୋଲନ୍ତୁ')}
                </button>}
                {item.dispatch?.driveArchive?.url && <a className={outline} href={item.dispatch.driveArchive.url} target="_blank" rel="noreferrer">
                  {t('Archived PDF (old) · Drive', 'ପୁରୁଣା ସଂରକ୍ଷିତ PDF · Drive')}
                </a>}
                {Boolean(item.dispatch?.pdfParts) && <button type="button" className={outline} onClick={() => {
                  if (item.dispatch) void downloadDispatchPdf(uid, item.dispatch).catch(failure => setError(String(failure)));
                }}>{t('Archived PDF (old)', 'ପୁରୁଣା ସଂରକ୍ଷିତ PDF')}</button>}
              </div>
            </li>)}
            {visible.map(({ id, ...row }) => <li key={id} className="rounded-xl border border-emerald-900/15 bg-white p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 break-words">
                  <strong>{row.title}</strong>
                  {row.kind === 'grievance' && (row.citizen || row.mobile || row.village) && <p className="text-xs text-slate-600">
                    {[row.citizen, row.mobile, row.village].filter(Boolean).join(' · ')}
                  </p>}
                  {row.dispatchNumber && <p className="text-xs text-slate-600">
                    {t('Dispatch no.', 'ପ୍ରେରଣ ସଂଖ୍ୟା')} {row.dispatchNumber}/{row.dispatchYear}
                    {row.dispatchCancelled && ` · ${t('Cancelled', 'ବାତିଲ')}`}
                  </p>}
                  <p className="text-xs text-slate-600">{row.completed ? `${t('Completed', 'ସମ୍ପୂର୍ଣ୍ଣ')} · ${displayDate(row.completed)}` :
                    row.due ? `${t('Due', 'ଶେଷ ତାରିଖ')} · ${displayDate(row.due)}` : displayDate(row.scheduled || row.visit)}</p>
                  {row.dispatchYear && row.dispatchNumber && <button type="button" className="mr-3 text-sm text-emerald-900 underline"
                    onClick={() => onOpenDispatch(row.dispatchYear!, row.dispatchNumber!)}>
                    {t('Open dispatch letter', 'ପ୍ରେରିତ ପତ୍ର ଖୋଲନ୍ତୁ')}
                  </button>}
                  {(row.incomingFileUrl || row.incomingLetterId) && <IncomingLetterLink uid={uid} id={row.incomingLetterId} url={row.incomingFileUrl}
                    className="text-sm text-emerald-900 underline">
                    {t('Open incoming letter', 'ପ୍ରାପ୍ତ ପତ୍ର ଖୋଲନ୍ତୁ')}
                  </IncomingLetterLink>}
                  {row.outcome && <p className="mt-1 whitespace-pre-wrap text-sm">{row.outcome}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!row.completed && <button type="button" className={outline} disabled={busy || Boolean(editor)}
                    onClick={() => void completeTask(id)}>{t('Mark done', 'ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ')}</button>}
                <button type="button" className={outline} disabled={busy} onClick={() => { setEditingId(id); setEditor(row); }}>{t('Edit', 'ସମ୍ପାଦନ')}</button>
                </div>
              </div>
            </li>)}
          </ul>
        </section>
      </div>
    </>}
  </section>;
}
