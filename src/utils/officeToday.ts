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
};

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
    // Demarcation days come from their cases (demarcationAlerts), with what is still to do.
    if (task.completed || task.dispatchCancelled || task.id.startsWith('demarcation-')) continue;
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
      reply: task.incomingLetterId ? replies.get(task.incomingLetterId) : undefined,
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
  id: string; village: string; time: string; date: string; dateFixed: boolean;
  policeLetter?: unknown; noticeLetter?: unknown; doneOn?: string; uploadedOn?: string;
};

/**
 * Demarcation reminders for Today: a day passed without "done", today's demarcation, letters not sent
 * within 3 days of the date, and reports done but not uploaded.
 */
export function demarcationAlerts(cases: DemarcationCase[], today: string, t: (en: string, or: string) => string = en => en): TodayItem[] {
  const items: TodayItem[] = [];
  const soon = addDays(today, 3);
  for (const item of cases) {
    if (item.uploadedOn) continue;
    const title = taskLabel({ title: t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ'), time: item.time, place: item.village });
    const base = { key: `demarcation:${item.id}`, source: 'demarcation' as const, title, detail: '', demarcationId: item.id };
    if (item.doneOn) {
      items.push({ ...base, state: 'attention', date: item.doneOn, note: t('done · upload the report on the portal', 'ସମ୍ପୂର୍ଣ୍ଣ · ପ୍ରତିବେଦନ ପୋର୍ଟାଲରେ ଅପଲୋଡ କରନ୍ତୁ') });
      continue;
    }
    const missing = [!item.dateFixed && t('date not confirmed', 'ତାରିଖ ସ୍ଥିର ହୋଇନାହିଁ'), !item.policeLetter && t('police not intimated', 'ପୋଲିସକୁ ସୂଚନା ଦିଆଯାଇନାହିଁ'),
      !item.noticeLetter && t('notice not sent', 'ନୋଟିସ ପଠାଯାଇନାହିଁ')].filter(Boolean).join(' · ');
    if (item.date < today) items.push({ ...base, state: 'overdue', date: item.date, note: t('not marked done', 'ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ ହୋଇନାହିଁ') });
    else if (item.date === today) items.push({ ...base, state: 'scheduled', date: today, note: missing });
    else if (item.date <= soon && missing) items.push({ ...base, state: 'attention', date: item.date, note: missing });
  }
  return items;
}
