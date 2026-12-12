import { doc, getDoc, onSnapshot, runTransaction } from 'firebase/firestore';
import type { Transaction, DocumentReference } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  caseDispatchRef, dispatchDate, register,
  type DispatchEntry, type IssuedSnapshot, type LetterDraft, type SnapshotReportKind,
} from './dispatchRegister';

/**
 * Workspace reports (PPAS, Column 2, House Damage, LRMS) are issued with the next Dispatch
 * number. No PDF is made: the issued page itself is saved as an HTML snapshot and
 * reprinted with the browser. Revisions add Rev. 1, Rev. 2… and keep earlier pages.
 */

/** Reports that cannot be edited after issue except through Revise. */
export const LOCKED_REPORTS: ReadonlySet<SnapshotReportKind> = new Set(['farmer-verification']);

// Odia text is up to 3 bytes per character; 250,000 characters stays well under Firestore's 1 MiB document limit.
const partSize = 250_000;
export const maxSnapshotLength = 4_000_000;

function entryRefFor(uid: string, entry: Pick<DispatchEntry, 'id' | 'date'>) {
  return doc(register(uid, entry.date.slice(0, 4)), 'entries', entry.id);
}

function writeSnapshot(transaction: Transaction, ref: DocumentReference, rev: number, html: string) {
  if (!html.trim()) throw new Error('The report page is empty.');
  if (html.length > maxSnapshotLength) throw new Error('The report page is too large to save.');
  const parts = Math.ceil(html.length / partSize);
  for (let index = 0; index < parts; index++) {
    transaction.set(doc(ref, 'files', `snapshot-${rev}-${index}`), { text: html.slice(index * partSize, (index + 1) * partSize) });
  }
  return parts;
}

export function watchIssuedSnapshotReport(uid: string, kind: SnapshotReportKind, caseId: string,
  receive: (entry: DispatchEntry | undefined) => void, fail: (error: Error) => void) {
  let stopEntry: (() => void) | undefined;
  const stopIndex = onSnapshot(caseDispatchRef(uid, kind, caseId), index => {
    stopEntry?.();
    stopEntry = undefined;
    const year = index.get('year') as string | undefined;
    if (!index.exists() || !year) { receive(undefined); return; }
    stopEntry = onSnapshot(doc(register(uid, year), 'entries', (index.get('entryId') as string | undefined) ?? index.id),
      entry => receive(entry.exists() ? entry.data() as DispatchEntry : undefined), fail);
  }, fail);
  return () => { stopEntry?.(); stopIndex(); };
}

export function issueSnapshotReport(uid: string, kind: SnapshotReportKind, caseId: string, details: {
  subject: string; language: LetterDraft['language']; office: string; officer: string; lastPaperNumber: number | null;
  /** The issued page, given its number and date (known only inside the transaction). */
  html: (number: number, date: string) => string;
}) {
  const date = dispatchDate();
  const year = date.slice(0, 4);
  const counterRef = register(uid, year);
  const index = caseDispatchRef(uid, kind, caseId);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const previous = await transaction.get(index);
    let entryId = index.id;
    if (previous.exists()) {
      const previousId = (previous.get('entryId') as string | undefined) ?? index.id;
      const existing = await transaction.get(doc(register(uid, previous.get('year')), 'entries', previousId));
      if (!existing.exists()) throw new Error('The issued report is unavailable in the Dispatch Register.');
      // A cancelled issue keeps its number in the register; issuing again takes a new number and entry.
      if (!existing.get('cancelledReason')) return existing.data() as DispatchEntry;
      entryId = `${index.id}:${crypto.randomUUID().slice(0, 8)}`;
    }
    const ref = doc(counterRef, 'entries', entryId);
    const counter = await transaction.get(counterRef);
    const lastNumber = counter.exists() ? counter.get('lastNumber') : details.lastPaperNumber;
    if (!Number.isSafeInteger(lastNumber) || lastNumber < 0 || lastNumber >= Number.MAX_SAFE_INTEGER) {
      throw new Error('Enter the last number in the paper register, or 0 for a new series.');
    }
    const number = lastNumber + 1;
    const savedAt = new Date().toISOString();
    const parts = writeSnapshot(transaction, ref, 0, details.html(number, date));
    const row: DispatchEntry = {
      type: 'Other', language: details.language, recipient: '', subject: details.subject, reference: '', deadline: '',
      body: '', enclosure: '', id: entryId, number, date, office: details.office, officer: details.officer,
      sourceCase: { kind, id: caseId }, pdfParts: 0, snapshots: [{ rev: 0, date, savedAt, parts }],
    };
    transaction.set(counterRef, { lastNumber: number });
    transaction.set(ref, row);
    transaction.set(index, entryId === index.id ? { year } : { year, entryId });
    return row;
  });
}

/** Opens a locked report for revision. */
export function openSnapshotRevision(uid: string, entry: DispatchEntry) {
  const ref = entryRefFor(uid, entry);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const current = (await transaction.get(ref)).data() as DispatchEntry | undefined;
    if (!current?.snapshots?.length || current.cancelledReason) throw new Error('This report cannot be revised.');
    transaction.update(ref, { revisionOpen: true });
  });
}

/** Saves the current page as the next revision (Rev. N) and locks the report again. */
export function saveSnapshotRevision(uid: string, entry: DispatchEntry, html: string) {
  const ref = entryRefFor(uid, entry);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const current = (await transaction.get(ref)).data() as DispatchEntry | undefined;
    if (!current?.snapshots?.length || current.cancelledReason) throw new Error('This report cannot be revised.');
    const rev = Math.max(...current.snapshots.map(item => item.rev)) + 1;
    const snapshot: IssuedSnapshot = { rev, date: dispatchDate(), savedAt: new Date().toISOString(), parts: writeSnapshot(transaction, ref, rev, html) };
    const snapshots = [...current.snapshots, snapshot];
    transaction.update(ref, { snapshots, revisionOpen: false });
    return { ...current, snapshots, revisionOpen: false };
  });
}

export async function readSnapshot(uid: string, entry: DispatchEntry, rev = latestRevision(entry)?.rev ?? 0) {
  const snapshot = entry.snapshots?.find(item => item.rev === rev);
  if (!snapshot) throw new Error('This issued page is unavailable.');
  const ref = entryRefFor(uid, entry);
  const parts = await Promise.all(Array.from({ length: snapshot.parts }, (_, index) => getDoc(doc(ref, 'files', `snapshot-${rev}-${index}`))));
  if (parts.some(part => typeof part.get('text') !== 'string')) throw new Error('Part of the issued page is missing.');
  return parts.map(part => part.get('text') as string).join('');
}

export function latestRevision(entry: DispatchEntry) {
  return entry.snapshots?.reduce<IssuedSnapshot | undefined>((latest, item) => !latest || item.rev > latest.rev ? item : latest, undefined);
}
