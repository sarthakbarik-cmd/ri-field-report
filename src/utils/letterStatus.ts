import type { IncomingLetter } from '../services/incomingLetters';
import type { DispatchEntry } from '../services/dispatchRegister';
import type { DeskTask } from './officeToday';

export type LetterState = 'overdue' | 'pending' | 'done';
/** Why a letter is done: only 'marked' and 'info' can be undone on the letter itself. */
export type DoneBy = 'reply' | 'case' | 'marked' | 'info';
export type LetterStatus = { state: LetterState; due: string; doneBy?: DoneBy; doneOn?: string };
export type LetterReply = { year: string; number: number; date: string };

/** Issued replies by the received letter they answer. A demarcation's police letter and notices are steps of a case, not replies. */
export function letterReplies(outgoing: DispatchEntry[]) {
  const map = new Map<string, LetterReply>();
  for (const row of outgoing) {
    if (row.incoming?.id && !row.cancelledReason && !row.demarcation) map.set(row.incoming.id, { year: row.date.slice(0, 4), number: row.number, date: row.date });
  }
  return map;
}

/**
 * Whether a received letter is overdue, pending or done. A letter with a demarcation case follows the case: it stays
 * open until the report is on the portal. Any other is done when a reply is issued or it is marked done, here or
 * on its calendar row (which also holds the due date in force).
 */
export function letterStatus(letter: IncomingLetter, { reply, task, demarcation, today }: {
  reply?: LetterReply; task?: DeskTask; demarcation?: { uploadedOn?: string }; today: string;
}): LetterStatus {
  const due = task ? task.due ?? '' : letter.due ?? '';
  const open: LetterStatus = { state: due && due < today ? 'overdue' : 'pending', due };
  if (demarcation) return demarcation.uploadedOn ? { state: 'done', due, doneBy: 'case', doneOn: demarcation.uploadedOn } : open;
  if (reply) return { state: 'done', due, doneBy: 'reply', doneOn: reply.date };
  // The calendar row can also be marked done or reopened on its own, so it decides when there is one.
  const doneOn = task ? task.completed : letter.doneOn;
  if (doneOn) return { state: 'done', due, doneBy: letter.infoOnly ? 'info' : 'marked', doneOn };
  return open;
}

const order: Record<LetterState, number> = { overdue: 0, pending: 1, done: 2 };
/** Overdue, then pending, then done; the newest received first in each. */
export function byInboxOrder<T extends { letter: IncomingLetter; status: LetterStatus }>(a: T, b: T) {
  return order[a.status.state] - order[b.status.state] || b.letter.received.localeCompare(a.letter.received)
    || (b.letter.inward?.number ?? 0) - (a.letter.inward?.number ?? 0);
}

/** Letters saved before the inbox that are still open with nothing ahead: offered to be marked done together. */
export const isOlderOpen = (letter: IncomingLetter, status: LetterStatus, hasCase: boolean, today: string) =>
  letter.dueAuto === undefined && status.state !== 'done' && !hasCase && !(status.due && status.due >= today);

/** Text for searching: Odia digits read as ordinary ones, case ignored. */
export const searchText = (value: string) => value.normalize('NFC').toLowerCase().replace(/[୦-୯]/g, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit)));

/** Sent letters whose answer is still awaited, by `${year}-${letter id}`, with the date it is due. */
export function awaitedReplies(tasks: DeskTask[]) {
  const map = new Map<string, string>();
  for (const task of tasks) {
    const id = /^dispatch-(\d{4}-.+)$/.exec(task.id)?.[1];
    if (id && !id.includes('-date-') && task.due && !task.completed && !task.dispatchCancelled) map.set(id, task.due);
  }
  return map;
}
