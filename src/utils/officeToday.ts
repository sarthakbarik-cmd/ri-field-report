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
};

export type TodaySource = 'inward' | 'outward' | 'grievance' | 'task' | 'case';
export type TodayState = 'overdue' | 'due-today' | 'scheduled' | 'awaiting-number';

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
};

/** Where a desk row came from: an incoming letter's deadline, a Dispatch letter's deadline, or the RI's own entry. */
export function taskSource(task: DeskTask): TodaySource {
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
    if (task.completed || task.dispatchCancelled) continue;
    const state: TodayState | undefined = task.due && task.due < today ? 'overdue'
      : task.due === today ? 'due-today'
      : task.scheduled === today || task.visit === today ? 'scheduled' : undefined;
    if (!state) continue;
    const source = taskSource(task);
    items.push({
      key: `task:${task.id}`, source, state, task,
      title: task.title,
      detail: source === 'grievance' ? [task.citizen, task.village].filter(Boolean).join(' · ')
        : source === 'outward' && task.dispatchNumber ? `Dispatch No. ${task.dispatchNumber}/${task.dispatchYear ?? ''}` : task.outcome ?? '',
      date: state === 'scheduled' ? today : task.due ?? today,
      reply: task.incomingLetterId ? replies.get(task.incomingLetterId) : undefined,
    });
  }
  for (const source of unnumbered) {
    items.push({ key: `case:${source.module}:${source.case.id}`, source: 'case', state: 'awaiting-number', title: caseLabel(source), detail: '', date: '', caseSource: source });
  }
  const order: Record<TodayState, number> = { overdue: 0, 'due-today': 1, scheduled: 2, 'awaiting-number': 3 };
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
