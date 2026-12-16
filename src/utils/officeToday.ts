import type { WorkSource } from '../services/workDeskHistory';

/** A Work Desk row as stored in users/{uid}/workDesk. */
export type DeskTask = {
  id: string;
  kind: 'task' | 'grievance';
  title: string;
  citizen?: string;
  village?: string;
  mobile?: string;
  outcome?: string;
  incomingLetterId?: string;
  incomingFileUrl?: string;
  dispatchNumber?: number;
  dispatchYear?: string;
  dispatchCancelled?: boolean;
  visit?: string;
  scheduled?: string;
  due?: string;
  completed?: string;
  /** Letter dates: "10:00", the place, and whether it is an event or a reminder. */
  time?: string;
  place?: string;
  dateKind?: 'event' | 'reminder';
  calendarTitle?: string;
  /** A demarcation case's row: its day, or the task for one step (managed in the Demarcation workspace). */
  demarcationId?: string;
  demarcationStep?: 'day' | 'date' | 'police' | 'notices' | 'upload';
};

/** The case's day in the calendar (its reminders come from the case, with what is still to do). */
export const isDemarcationDay = (task: Pick<DeskTask, 'id' | 'demarcationStep'>) =>
  task.id.startsWith('demarcation-') && (!task.demarcationStep || task.demarcationStep === 'day');

/** How a row reads in a list or calendar: "10:00 Demarcation · Testgaon". */
export function taskLabel(task: Pick<DeskTask, 'title' | 'time' | 'place' | 'village'>) {
  const place = task.place || '';
  return [task.time, task.title].filter(Boolean).join(' ') + (place ? ` · ${place}` : '');
}

export type AgendaItem = {
  key: string;
  date: string;
  /** scheduled: something happens that day; due: a deadline falls that day. */
  when: 'scheduled' | 'due';
  source: TodaySource;
  label: string;
  detail: string;
  task: DeskTask;
};

/** The days after today: what is scheduled and what falls due, by date and time. */
export function agendaItems(tasks: DeskTask[], today: string, days = 7): AgendaItem[] {
  const last = addDays(today, days);
  const items: AgendaItem[] = [];
  for (const task of tasks) {
    if (task.completed || task.dispatchCancelled) continue;
    const source = taskSource(task);
    const detail = source === 'outward' && task.dispatchNumber ? `Dispatch No. ${task.dispatchNumber}/${task.dispatchYear ?? ''}`
      : source === 'grievance' ? [task.citizen, task.village].filter(Boolean).join(' · ') : '';
    const scheduled = task.scheduled || task.visit;
    if (scheduled && scheduled > today && scheduled <= last) items.push({ key: `s:${task.id}`, date: scheduled, when: 'scheduled', source, label: taskLabel(task), detail, task });
    if (task.due && task.due > today && task.due <= last && task.due !== scheduled) items.push({ key: `d:${task.id}`, date: task.due, when: 'due', source, label: task.title, detail, task });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || (a.task.time || '99').localeCompare(b.task.time || '99') || a.label.localeCompare(b.label));
}

export function addDays(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export type TodaySource = 'inward' | 'outward' | 'grievance' | 'task' | 'case' | 'demarcation';
export type TodayState = 'overdue' | 'due-today' | 'attention' | 'scheduled' | 'awaiting-number';

export type TodayItem = {
  key: string;
  source: TodaySource;
  state: TodayState;
  title: string;
  detail: string;
  date: string;
  task?: DeskTask;
  /** The Dispatch letter that answered this incoming letter, if one was issued. */
  reply?: { year: string; number: number };
  caseSource?: WorkSource;
  /** Why it needs attention, for demarcation reminders. */
  note?: string;
  demarcationId?: string;
};

/** Where a desk row came from: an incoming letter's deadline, a Dispatch letter's deadline, or the RI's own entry. */
export function taskSource(task: DeskTask): TodaySource {
  if (task.id.startsWith('demarcation-')) return 'demarcation';
  if (task.id.startsWith('incoming-') || (task.incomingLetterId && !task.dispatchNumber)) return 'inward';
  if (task.id.startsWith('dispatch-') || task.dispatchNumber) return 'outward';
  return task.kind === 'grievance' ? 'grievance' : 'task';
}

function caseLabel(source: WorkSource) {
  if (source.module === 'KHANA_2') {
    const ror = (source.case as { rorDocument?: { mouza?: string; khataNumber?: string } }).rorDocument;
    return `Offline correction · ${ror?.mouza ?? ''} · Khata ${ror?.khataNumber ?? ''}`;
  }
  const item = source.case as { caseNo?: string; id: string };
  return `Legal heir enquiry · ${item.caseNo || item.id}`;
}

/**
 * What needs attention today: overdue and due-today deadlines, work scheduled for today,
 * and completed cases still waiting for their Dispatch number.
 */
export function todayItems({ tasks, unnumbered, replies, today }: {
  tasks: DeskTask[];
  unnumbered: WorkSource[];
  /** Issued Dispatch letters by the incoming letter they answer. */
  replies: Map<string, { year: string; number: number }>;
  today: string;
}): TodayItem[] {
  const items: TodayItem[] = [];
  for (const task of tasks) {
    // Demarcation days come from their cases (demarcationAlerts), with what is still to do; their step tasks are listed here.
    if (task.completed || task.dispatchCancelled || isDemarcationDay(task)) continue;
    const state: TodayState | undefined = task.due && task.due < today ? 'overdue'
      : task.due === today ? 'due-today'
      : task.scheduled === today || task.visit === today ? 'scheduled' : undefined;
    if (!state) continue;
    const source = taskSource(task);
    items.push({
      key: `task:${task.id}`, source, state, task,
      title: state === 'scheduled' ? taskLabel(task) : task.title,
      detail: source === 'grievance' ? [task.citizen, task.village].filter(Boolean).join(' · ')
        : source === 'outward' && task.dispatchNumber ? `Dispatch No. ${task.dispatchNumber}/${task.dispatchYear ?? ''}` : task.outcome ?? '',
      date: state === 'scheduled' ? today : task.due ?? today,
      reply: task.incomingLetterId && source !== 'demarcation' ? replies.get(task.incomingLetterId) : undefined,
      ...(task.demarcationId ? { demarcationId: task.demarcationId } : {}),
    });
  }
  for (const source of unnumbered) {
    items.push({ key: `case:${source.module}:${source.case.id}`, source: 'case', state: 'awaiting-number', title: caseLabel(source), detail: '', date: '', caseSource: source });
  }
  const order: Record<TodayState, number> = { overdue: 0, 'due-today': 1, attention: 2, scheduled: 3, 'awaiting-number': 4 };
  return items.sort((a, b) => order[a.state] - order[b.state] || a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

/** Letters received and sent on each date, for the calendar. */
export function letterCounts(incoming: { received?: string }[], outgoing: { date: string; cancelledReason?: string }[]) {
  const counts = new Map<string, { inward: number; outward: number }>();
  const bump = (date: string | undefined, key: 'inward' | 'outward') => {
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const row = counts.get(date) ?? { inward: 0, outward: 0 };
    row[key] += 1;
    counts.set(date, row);
  };
  incoming.forEach(row => bump(row.received, 'inward'));
  outgoing.filter(row => !row.cancelledReason).forEach(row => bump(row.date, 'outward'));
  return counts;
}

/** The fields of a demarcation case the reminders need. */
export type DemarcationCase = {
  id: string; village: string; time: string; date: string; dateFixed: boolean; sl?: number; slYear?: string;
  policeLetter?: unknown; noticeLetter?: unknown; tenantsLetter?: unknown; doneOn?: string; uploadedOn?: string;
};

/**
 * Demarcation reminders for Today: today's field day (with any letter still not sent) and a field day passed without its result.
 * The steps before and after (date, police, notices, upload) are Office Desk tasks with their own due dates.
 */
export function demarcationAlerts(cases: DemarcationCase[], today: string, t: (en: string, or: string) => string = en => en): TodayItem[] {
  const items: TodayItem[] = [];
  for (const item of cases) {
    if (item.uploadedOn || item.doneOn) continue;
    const title = taskLabel({ title: `${t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')}${item.sl ? ` SL ${item.sl}/${item.slYear ?? ''}` : ''}`, time: item.time, place: item.village });
    const base = { key: `demarcation:${item.id}`, source: 'demarcation' as const, title, detail: '', demarcationId: item.id };
    const missing = [!item.dateFixed && t('date not confirmed', 'ତାରିଖ ସ୍ଥିର ହୋଇନାହିଁ'), !item.policeLetter && t('police not intimated', 'ପୋଲିସକୁ ସୂଚନା ଦିଆଯାଇନାହିଁ'),
      !item.noticeLetter && t('notice to party not sent', 'ପକ୍ଷଙ୍କୁ ନୋଟିସ ପଠାଯାଇନାହିଁ'),
      !item.tenantsLetter && t('boundary tenants notice not sent', 'ଚକଦାରଙ୍କୁ ନୋଟିସ ପଠାଯାଇନାହିଁ')].filter(Boolean).join(' · ');
    if (item.date < today) items.push({ ...base, state: 'overdue', date: item.date, note: t('field day result not entered', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଫଳାଫଳ ଲେଖାଯାଇନାହିଁ') });
    else if (item.date === today) items.push({ ...base, state: 'scheduled', date: today, note: missing });
  }
  return items;
}

/** A demarcation step task's title in the interface language: "Police intimation · Demarcation SL 14/2026 · Testgaon". */
export function demarcationTaskTitle(task: DeskTask, t: (en: string, or: string) => string = en => en) {
  const labels = { date: t('Fix the date', 'ତାରିଖ ସ୍ଥିର କରନ୍ତୁ'), police: t('Police intimation', 'ପୋଲିସକୁ ସୂଚନା'),
    notices: t('Notices to party and boundary tenants', 'ପକ୍ଷ ଓ ଚକଦାରଙ୍କୁ ନୋଟିସ'), upload: t('Upload report on portal', 'ପୋର୍ଟାଲରେ ପ୍ରତିବେଦନ ଅପଲୋଡ') };
  if (!task.demarcationStep || task.demarcationStep === 'day') return task.title;
  const name = task.title.split(' · ').slice(1).join(' · ').replace(/^Demarcation/, t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ'));
  return [labels[task.demarcationStep], name, task.village].filter(Boolean).join(' · ');
}
