import type { WorkSource } from './workDeskHistory';
import type { CaseData, LegalHeirEnquiryCase } from '../types';
import type { DocumentReference, Transaction } from 'firebase/firestore';
import { Bytes, collection, deleteDoc, doc, getDoc, onSnapshot, query, where, runTransaction, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { writeSnapshotParts } from './snapshotParts';
import { auth, db } from '../lib/firebase';
import { withLetter, writeCaseRows } from './demarcations';
import type { Demarcation, LetterStep } from './demarcations';

export const letterTypes = ['Birth enquiry', 'Death enquiry', 'Genealogy', 'Land schedule', 'Grievance', 'Annexure III', 'Legal Heir Enquiry', 'Other'] as const;
export interface LetterDraft {
  type: typeof letterTypes[number];
  language: 'en' | 'or';
  recipient: string;
  subject: string;
  reference: string;
  deadline: string;
  body: string;
  enclosure: string;
  fullText?: string;
  /** The RI's own format the letter was made from, or saved as (e.g. "Police protection request"). */
  formatName?: string;
  /** The saved format it was written from, counted when the letter is issued. */
  formatId?: string;
  /** The category the letter is filed under (e.g. "Demarcation"), shared by incoming and outgoing letters. */
  category?: string;
  /** Dates the letter fixes (a demarcation day, a reminder): reserved in the Office Desk calendar when issued. */
  dates?: LetterDate[];
  /** A demarcation case this letter is a step of: the police intimation, the notice to the party or to the boundary tenants. */
  demarcation?: { id: string; step: LetterStep; /** How the case is known: "Demarcation SL 14/2026 · LI 2381/2026". */ label?: string };
  scanPlacement?: ScanPlacement;
  scanCaption?: string;
}
export type ScanPlacement = 'left' | 'center' | 'right';
/** An event (field visit, hearing, meeting) or a reminder that a letter fixes; time and place are optional. */
export type LetterDate = { id: string; kind: 'event' | 'reminder'; date: string; time: string; title: string; place: string };
/** A received letter a Dispatch letter replies to: `url` for letters filed in Drive, otherwise its text copy by id. */
export type IncomingDispatchLink = { id: string; reference: string; url?: string; inward?: string };
export type DriveDispatchArchive = { id: string; account: string; url?: string };
export interface DispatchEntry extends LetterDraft {
  incoming?: IncomingDispatchLink | null;
  driveArchive?: DriveDispatchArchive;
  id: string;
  number: number;
  date: string;
  office: string;
  officer: string;
  cancelledReason?: string;
  filingStatus?: 'draft' | 'signed-pending' | 'issued';
  revision?: { id: string; status: 'draft' | 'signed'; signedAt?: string; signedBy?: string } | null;
  sourceCase?: { kind: CaseDispatchKind; id: string };
  layout?: { header: string; footer: string; stationeryLanguage?: 'or' };
  pdfParts?: number;
  scanParts?: number;
  signedBy?: string;
  signedAt?: string;
  /** Each time a filed Drive PDF was replaced by a signed revision. Both Drive versions are kept forever. */
  driveRevisions?: DispatchDriveRevision[];
  /** Saved pages of a report issued from a workspace: Rev. 0 is the original issue, later entries are revisions. */
  snapshots?: IssuedSnapshot[];
  /** A locked report opened for revision; it locks again when the revision is saved. */
  revisionOpen?: boolean;
  /** A letter prepared outside the app: the register gives its number; a shrunk copy may be attached later. */
  manual?: boolean;
  copies?: LetterCopy[];
}

export interface LetterCopy {
  rev: number;
  date: string;
  savedAt: string;
  parts: number;
  size: number;
}

export interface IssuedSnapshot {
  rev: number;
  date: string;
  savedAt: string;
  parts: number;
}

export interface DispatchDriveRevision {
  replacedAt: string;
  previousRevisionId: string;
  revisionId: string;
  signedAt?: string;
  signedBy?: string;
}

export function parseDispatchStart(value: string): number | null {
  const digits = value.trim().replace(/[୦-୯]/g, digit => String(digit.charCodeAt(0) - '୦'.charCodeAt(0)));
  if (!digits) return null;
  return /^[0-9]+$/.test(digits) ? Number(digits) : NaN;
}

export function dispatchDate() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
}

export function register(uid: string, year: string) {
  return doc(db, 'users', uid, 'dispatchYears', year);
}

export function watchDispatch(uid: string, year: string, onEntries: (entries: DispatchEntry[], fromCache: boolean) => void, onError: (error: Error) => void) {
  return onSnapshot(collection(register(uid, year), 'entries'), { includeMetadataChanges: true }, snapshot => {
    onEntries(snapshot.docs.map(row => row.data() as DispatchEntry).sort((a, b) => b.number - a.number), snapshot.metadata.fromCache);
  }, onError);
}

export function watchUnnumberedDispatchCases(uid: string, receive: (sources: WorkSource[]) => void, fail: (error: Error) => void) {
  let candidates: WorkSource[] = [];
  let indexed: Set<string> | undefined;
  const publish = () => {
    const occupied = indexed;
    if (!occupied) return;
    receive(candidates.filter(source => !occupied.has(`${source.module === 'KHANA_2' ? 'offline-correction' : 'legal-heir'}:${encodeURIComponent(source.case.id)}`)));
  };
  const stopCases = onSnapshot(query(collection(db, 'users', uid, 'cases'),
    where('moduleType', 'in', ['KHANA_2', 'LEGAL_HEIR_ENQUIRY'])), snapshot => {
    candidates = snapshot.docs.flatMap((item): WorkSource[] => {
      const data = item.data();
      if (data.moduleType === 'KHANA_2' && data.status === 'Completed') {
        return [{ module: 'KHANA_2', case: { ...data, id: item.id } as CaseData }];
      }
      if (data.moduleType === 'LEGAL_HEIR_ENQUIRY' && ['Report Generated', 'Submitted'].includes(data.status)) {
        return [{ module: 'LEGAL_HEIR_ENQUIRY', case: { ...data, id: item.id } as LegalHeirEnquiryCase }];
      }
      return [];
    });
    publish();
  }, fail);
  const stopIndex = onSnapshot(collection(db, 'users', uid, 'caseDispatch'), snapshot => {
    indexed = new Set(snapshot.docs.map(item => item.id));
    publish();
  }, fail);
  return () => { stopCases(); stopIndex(); };
}

export function dispatchDeadline(value: string) {
  const digits = value.trim().replace(/[୦-୯]/g, digit => String(digit.charCodeAt(0) - '୦'.charCodeAt(0)));
  const dayFirst = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(digits);
  const iso = dayFirst ? `${dayFirst[3]}-${dayFirst[2].padStart(2, '0')}-${dayFirst[1].padStart(2, '0')}` : digits;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const date = new Date(iso);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : '';
}

function dispatchTask(uid: string, entry: DispatchEntry) {
  return doc(db, 'users', uid, 'workDesk', `dispatch-${entry.date.slice(0, 4)}-${entry.id}`);
}

function letterDateTask(uid: string, entry: Pick<DispatchEntry, 'date' | 'id'>, dateId: string) {
  return doc(db, 'users', uid, 'workDesk', `dispatch-${entry.date.slice(0, 4)}-${entry.id}-date-${dateId}`);
}

const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Only complete dates are kept: a date and a title. */
export function cleanLetterDates(dates: LetterDate[] | undefined) {
  return (dates ?? []).map(item => ({ ...item, title: item.title.trim(), place: item.place.trim(), time: /^\d{2}:\d{2}$/.test(item.time) ? item.time : '' }))
    .filter(item => validDate(item.date) && item.title);
}

/** How a letter date reads in a calendar: "10:00 Demarcation · Satahalia". */
export function letterDateLabel(item: LetterDate) {
  return [item.time, item.title].filter(Boolean).join(' ') + (item.place ? ` · ${item.place}` : '');
}

/**
 * Puts a letter's dates in the Office Desk calendar (and so in the linked calendar app): one Work Desk row each.
 * Rows of dates removed in a revision are deleted; a row marked done stays done.
 */
function writeLetterDates(transaction: Transaction, uid: string, entry: DispatchEntry, previous: LetterDate[] = []) {
  const dates = cleanLetterDates(entry.dates);
  for (const item of previous) {
    if (!dates.some(next => next.id === item.id)) transaction.delete(letterDateTask(uid, entry, item.id));
  }
  for (const item of dates) {
    transaction.set(letterDateTask(uid, entry, item.id), {
      kind: 'task', title: item.title, calendarTitle: letterDateLabel(item).slice(0, 100),
      citizen: '', village: item.place, outcome: item.kind === 'reminder' ? 'Reminder' : 'Event', visit: '',
      scheduled: item.date, due: '', time: item.time, place: item.place, dateKind: item.kind,
      dispatchNumber: entry.number, dispatchYear: entry.date.slice(0, 4), dispatchCancelled: false,
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  }
}

/** A revision changes the letter's dates: the calendar follows. */
export function updateLetterDates(transaction: Transaction, uid: string, entry: DispatchEntry, previous: LetterDate[] = []) {
  writeLetterDates(transaction, uid, entry, previous);
}

export function issueDispatch(uid: string, id: string, draft: LetterDraft, office: string, officer: string, lastPaperNumber: number | null, layout: NonNullable<DispatchEntry['layout']>,
  archive?: { incoming?: IncomingDispatchLink;
    /** The issued letter page, given its number and date: saved as Rev. 0. */
    snapshot?: (number: number, date: string) => string;
    /** Reserve a number for a letter prepared outside the app. */
    manual?: boolean }) {
  const date = dispatchDate();
  const year = register(uid, date.slice(0, 4));
  const entry = doc(year, 'entries', id);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const existing = await transaction.get(entry);
    if (existing.exists()) return existing.data() as DispatchEntry;
    const counter = await transaction.get(year);
    // A reply closes the follow-up of the inward letter it answers (a demarcation's letters do not: the case does).
    const inwardTask = archive?.incoming && !archive.incoming.url && !draft.demarcation ? doc(db, 'users', uid, 'workDesk', `incoming-${archive.incoming.id}`) : undefined;
    const inwardOpen = inwardTask ? await transaction.get(inwardTask) : undefined;
    const caseRef = draft.demarcation ? doc(db, 'users', uid, 'demarcations', draft.demarcation.id) : undefined;
    const storedCase = caseRef ? await transaction.get(caseRef) : undefined;
    const lastNumber = counter.exists() ? counter.get('lastNumber') : lastPaperNumber;
    if (!Number.isSafeInteger(lastNumber) || lastNumber < 0 || lastNumber >= Number.MAX_SAFE_INTEGER) {
      throw new Error('Enter the last number in the paper register, or 0 for a new series.');
    }
    const issued: DispatchEntry = { ...draft, dates: cleanLetterDates(draft.dates), id, number: lastNumber + 1, date, office, officer, layout, pdfParts: 0 };
    if (archive?.incoming) issued.incoming = archive.incoming;
    if (archive?.manual) issued.manual = true;
    if (archive?.snapshot) {
      const savedAt = new Date().toISOString();
      issued.snapshots = [{ rev: 0, date, savedAt, parts: writeSnapshotParts(transaction, entry, 0, archive.snapshot(issued.number, date)) }];
    }
    transaction.set(year, { lastNumber: issued.number });
    transaction.set(entry, issued);
    const due = dispatchDeadline(issued.deadline);
    if (due) transaction.set(dispatchTask(uid, issued), {
      kind: 'task', title: issued.subject, citizen: '', village: '', outcome: '',
      visit: '', scheduled: '', due, completed: '',
      dispatchNumber: issued.number, dispatchYear: date.slice(0, 4),
      ...(issued.incoming ? issued.incoming.url ? { incomingFileUrl: issued.incoming.url } : { incomingLetterId: issued.incoming.id } : {}),
    });
    writeLetterDates(transaction, uid, issued);
    // The case's step is done, and its Office Desk task with it.
    if (caseRef && issued.demarcation && storedCase?.exists()) {
      const next = withLetter({ ...storedCase.data(), id: storedCase.id } as Demarcation, issued.demarcation.step,
        { year: date.slice(0, 4), number: issued.number, date }, 'letter');
      transaction.set(caseRef, next);
      writeCaseRows(transaction, uid, next);
    }
    if (inwardTask && inwardOpen?.exists() && !inwardOpen.get('completed')) {
      transaction.update(inwardTask, { completed: date, completedBy: `dispatch-${date.slice(0, 4)}-${issued.number}`, updatedAt: new Date().toISOString() });
    }
    return issued;
  });
}

/** Workspaces whose reports are issued with a Dispatch number and kept as page snapshots. */
export type SnapshotReportKind = 'farmer-verification' | 'column-2-camp' | 'house-damage' | 'lrms-enquiry';
export type CaseDispatchKind = 'offline-correction' | 'legal-heir' | SnapshotReportKind;

export function caseDispatchRef(uid: string, kind: CaseDispatchKind, caseId: string) {
  return doc(db, 'users', uid, 'caseDispatch', `${kind}:${encodeURIComponent(caseId)}`);
}

/** The recipient has answered: the letter no longer waits for a reply. */
export function markReplyReceived(uid: string, entry: DispatchEntry, date: string) {
  return updateDoc(dispatchTask(uid, entry), { completed: date, updatedAt: new Date().toISOString() });
}

export function cancelDispatch(uid: string, entry: DispatchEntry, reason: string) {
  const ref = doc(register(uid, entry.date.slice(0, 4)), 'entries', entry.id);
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This letter is unavailable.');
    if (snapshot.get('cancelledReason')) return;
    if ((snapshot.get('filingStatus') === 'signed-pending' || snapshot.get('revision.status') === 'signed')) throw new Error('Finish filing the signed copy before cancelling.');
    const taskRef = dispatchTask(uid, entry);
    const task = await transaction.get(taskRef);
    const dates = cleanLetterDates(snapshot.get('dates') as LetterDate[] | undefined);
    const dateTasks = await Promise.all(dates.map(item => transaction.get(letterDateTask(uid, entry, item.id))));
    const step = snapshot.get('demarcation') as LetterDraft['demarcation'];
    const caseRef = step ? doc(db, 'users', uid, 'demarcations', step.id) : undefined;
    const stored = caseRef ? await transaction.get(caseRef) : undefined;
    // The received letter this one answered is open again (only if this letter closed it).
    const answered = snapshot.get('incoming') as IncomingDispatchLink | null | undefined;
    const inwardRef = answered?.id && !step ? doc(db, 'users', uid, 'workDesk', `incoming-${answered.id}`) : undefined;
    const inward = inwardRef ? await transaction.get(inwardRef) : undefined;
    transaction.update(ref, { cancelledReason: reason });
    if (inwardRef && inward?.exists() && inward.get('completedBy') === `dispatch-${entry.date.slice(0, 4)}-${entry.number}`) {
      transaction.update(inwardRef, { completed: '', completedBy: '', updatedAt: new Date().toISOString() });
    }
    if (task.exists()) transaction.update(taskRef, { dispatchCancelled: true });
    // A cancelled letter's dates leave the calendar.
    dateTasks.forEach(item => { if (item.exists()) transaction.update(item.ref, { dispatchCancelled: true }); });
    // A cancelled police letter or notice: that demarcation step is open again (only if it is the case's current letter).
    const current = stored?.exists() ? stored.get(`${step!.step}Letter`) as { number?: number; year?: string } | null : undefined;
    if (caseRef && stored?.exists() && current?.number === entry.number && current.year === entry.date.slice(0, 4)) {
      const next = withLetter({ ...stored.data(), id: stored.id } as Demarcation, step!.step, null, 'letter-cancelled');
      transaction.set(caseRef, next);
      writeCaseRows(transaction, uid, next);
    }
  });
}

function entryRef(uid: string, entry: DispatchEntry) {
  return doc(register(uid, entry.date.slice(0, 4)), 'entries', entry.id);
}


const partSize = 700_000;
export const maxPdfSize = 6_000_000;

export async function saveArchivedPdf(ref: DocumentReference, pdf: Uint8Array) {
  if (!pdf.length || pdf.length > maxPdfSize) throw new Error('The PDF is empty or exceeds the 6 MB archive limit.');
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('The dispatch entry is unavailable.');
    const existing = snapshot.get('pdfParts');
    if (existing > 0) return existing as number;
    const count = writePdfParts(transaction, ref, pdf);
    transaction.update(ref, { pdfParts: count, pdfSavedAt: serverTimestamp() });
    return count;
  });
}

export function writePdfParts(transaction: Transaction, ref: DocumentReference, pdf: Uint8Array, prefix = 'pdf') {
  if (!pdf.length || pdf.length > maxPdfSize) throw new Error('The PDF is empty or exceeds the 6 MB archive limit.');
  const count = Math.ceil(pdf.length / partSize);
  for (let index = 0; index < count; index++) {
    const bytes = Bytes.fromUint8Array(pdf.subarray(index * partSize, (index + 1) * partSize));
    transaction.set(doc(ref, 'files', `${prefix}-${index}`), { bytes });
  }
  return count;
}

export function downloadDispatchPdf(uid: string, entry: DispatchEntry) {
  return downloadArchivedPdf(entryRef(uid, entry), entry.pdfParts, `Letter-${entry.date.slice(0, 4)}-${entry.number}.pdf`);
}

export function readDispatchPdf(uid: string, entry: DispatchEntry) {
  return readArchivedPdf(entryRef(uid, entry), entry.pdfParts);
}

export async function downloadArchivedPdf(ref: DocumentReference, count: number | undefined, filename: string) {
  downloadFile(await readArchivedPdf(ref, count), filename);
}

export async function readArchivedPdf(ref: DocumentReference, count: number | undefined, prefix = 'pdf') {
  if (!count) throw new Error('The PDF is pending.');
  const parts = await Promise.all(Array.from({ length: count }, async (_, index) => {
    const snapshot = await getDoc(doc(ref, 'files', `${prefix}-${index}`));
    const bytes = snapshot.get('bytes') as Bytes | undefined;
    if (!bytes) throw new Error('The archived PDF is incomplete.');
    return new Uint8Array(bytes.toUint8Array());
  }));
  return new Blob(parts, { type: 'application/pdf' });
}

export function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** A letter being written, saved without a number to finish later (on any device). */
export interface DispatchDraft {
  id: string;
  mode: 'paste' | 'template';
  draft: LetterDraft;
  pasted: string;
  incoming?: { reference: string; id: string };
  savedAt: string;
}

const draftsOf = (uid: string) => collection(db, 'users', uid, 'dispatchDrafts');

export function watchDispatchDrafts(uid: string, receive: (drafts: DispatchDraft[]) => void, fail: (error: Error) => void) {
  return onSnapshot(draftsOf(uid), snapshot =>
    receive(snapshot.docs.map(item => item.data() as DispatchDraft).sort((a, b) => b.savedAt.localeCompare(a.savedAt))), fail);
}

export function saveDispatchDraft(uid: string, draft: DispatchDraft) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('You are offline. The draft was not saved. Reconnect and try again.');
  return setDoc(doc(draftsOf(uid), draft.id), draft);
}

/** Removes a draft; issuing a letter removes its draft (same id). */
export function deleteDispatchDraft(uid: string, id: string) {
  return deleteDoc(doc(draftsOf(uid), id));
}

/** The next Dispatch number of a year, as the register counter holds it (undefined before the first letter). */
export function watchDispatchCounter(uid: string, year: string, receive: (lastNumber: number | undefined) => void, fail: (error: Error) => void) {
  return onSnapshot(register(uid, year), snapshot => {
    const value = snapshot.exists() ? snapshot.get('lastNumber') : undefined;
    receive(Number.isSafeInteger(value) ? value : undefined);
  }, fail);
}
