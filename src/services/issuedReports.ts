import { collection, doc, getDoc, onSnapshot, runTransaction } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import {
  caseDispatchRef, dispatchDate, register,
  type DispatchEntry, type IssuedSnapshot, type LetterCopy, type LetterDraft, type CaseDispatchKind,
} from './dispatchRegister';
import { cleanLetterDates, readArchivedPdf, updateLetterDates, writePdfParts } from './dispatchRegister';
import { writeSnapshotParts } from './snapshotParts';
export { maxSnapshotLength } from './snapshotParts';

/**
 * Case reports (Khana-2, Legal Heir, PPAS, Column 2, House Damage, LRMS) are issued with the next Dispatch
 * number. No PDF is made: the issued page itself is saved as an HTML snapshot and
 * reprinted with the browser. Revisions add Rev. 1, Rev. 2… and keep earlier pages.
 */

/** Reports that cannot be edited after issue except through Revise. */
export const LOCKED_REPORTS: ReadonlySet<CaseDispatchKind> = new Set(['farmer-verification', 'offline-correction', 'legal-heir']);

function entryRefFor(uid: string, entry: Pick<DispatchEntry, 'id' | 'date'>) {
  return doc(register(uid, entry.date.slice(0, 4)), 'entries', entry.id);
}

const writeSnapshot = writeSnapshotParts;

export function watchIssuedSnapshotReport(uid: string, kind: CaseDispatchKind, caseId: string,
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

/** Issued offline corrections (Khana-2 reports) by case id: their Dispatch number, date and latest revision. */
export function watchOfflineLetters(uid: string, receive: (letters: Map<string, { number: number; date: string; rev?: number }>) => void,
  fail: (error: Error) => void) {
  const prefix = 'offline-correction:';
  let latest = 0;
  return onSnapshot(collection(db, 'users', uid, 'caseDispatch'), snapshot => {
    const run = ++latest;
    const indexes = snapshot.docs.filter(item => item.id.startsWith(prefix) && typeof item.get('year') === 'string');
    Promise.all(indexes.map(async index => {
      const entry = await getDoc(doc(register(uid, index.get('year') as string), 'entries', (index.get('entryId') as string | undefined) ?? index.id));
      if (!entry.exists()) return undefined;
      const data = entry.data() as DispatchEntry;
      return [decodeURIComponent(index.id.slice(prefix.length)), { number: data.number, date: data.date, rev: latestRevision(data)?.rev || undefined }] as const;
    })).then(rows => {
      if (run === latest) receive(new Map(rows.filter((row): row is NonNullable<typeof row> => Boolean(row))));
    }, fail);
  }, fail);
}

export function issueSnapshotReport(uid: string, kind: CaseDispatchKind, caseId: string, details: {
  subject: string; language: LetterDraft['language']; office: string; officer: string; lastPaperNumber: number | null;
  /** Register fields such as type, recipient and reference. */
  letter?: Partial<Pick<LetterDraft, 'type' | 'recipient' | 'reference'>>;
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
      type: details.letter?.type ?? 'Other', language: details.language, recipient: details.letter?.recipient ?? '',
      subject: details.subject, reference: details.letter?.reference ?? '', deadline: '',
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
    if (!current || current.cancelledReason) throw new Error('This report cannot be revised.');
    transaction.update(ref, { revisionOpen: true });
  });
}

/** The Rev. number the next revision of this entry gets (an entry issued before saved pages counts its PDF as Rev. 0). */
export function nextRevision(entry: DispatchEntry) {
  const latest = latestRevision(entry);
  return latest ? latest.rev + 1 : 1;
}

/**
 * Saves the current page as the next revision (Rev. N) under the same number and locks the report again.
 * `fields` updates the register details of a revised letter.
 */
export function saveSnapshotRevision(uid: string, entry: DispatchEntry, html: string | ((rev: number, date: string) => string),
  fields: Partial<LetterDraft> & { incoming?: DispatchEntry['incoming'] } = {}) {
  const ref = entryRefFor(uid, entry);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const current = (await transaction.get(ref)).data() as DispatchEntry | undefined;
    if (!current || current.cancelledReason) throw new Error('This report cannot be revised.');
    const rev = nextRevision(current);
    const date = dispatchDate();
    const page = typeof html === 'function' ? html(rev, date) : html;
    const snapshot: IssuedSnapshot = { rev, date, savedAt: new Date().toISOString(), parts: writeSnapshot(transaction, ref, rev, page) };
    const snapshots = [...(current.snapshots ?? []), snapshot];
    const changes = Object.fromEntries(Object.entries({ ...fields, ...(fields.dates ? { dates: cleanLetterDates(fields.dates) } : {}), snapshots, revisionOpen: false })
      .filter(([, value]) => value !== undefined));
    transaction.update(ref, changes);
    const revised = { ...current, ...changes } as DispatchEntry;
    if (fields.dates) updateLetterDates(transaction, uid, revised, current.dates);
    return revised;
  });
}

/** Closes a numbered draft from before saved pages: it was signed on paper, so no further filing step remains. */
export function markLegacyIssued(uid: string, entry: DispatchEntry) {
  const ref = entryRefFor(uid, entry);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const current = (await transaction.get(ref)).data() as DispatchEntry | undefined;
    if (!current || current.cancelledReason) throw new Error('This letter is unavailable.');
    transaction.update(ref, { filingStatus: 'issued', revision: null, issuedOnPaperAt: new Date().toISOString() });
    return { ...current, filingStatus: 'issued' as const, revision: null };
  });
}

/** Attaches a (shrunk) copy of a manual letter; a later copy is kept as the next Rev. */
export function attachLetterCopy(uid: string, entry: DispatchEntry, pdf: Uint8Array) {
  const ref = entryRefFor(uid, entry);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const current = (await transaction.get(ref)).data() as DispatchEntry | undefined;
    if (!current || current.cancelledReason) throw new Error('This letter is unavailable.');
    const rev = current.copies?.length ? Math.max(...current.copies.map(item => item.rev)) + 1 : 0;
    const copy: LetterCopy = { rev, date: dispatchDate(), savedAt: new Date().toISOString(), size: pdf.length,
      parts: writePdfParts(transaction, ref, pdf, `copy-${rev}`) };
    const copies = [...(current.copies ?? []), copy];
    transaction.update(ref, { copies });
    return { ...current, copies };
  });
}

export function readLetterCopy(uid: string, entry: DispatchEntry, copy: LetterCopy) {
  return readArchivedPdf(entryRefFor(uid, entry), copy.parts, `copy-${copy.rev}`);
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
