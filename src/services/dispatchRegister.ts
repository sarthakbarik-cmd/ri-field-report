import type { WorkSource } from './workDeskHistory';
import type { CaseData, LegalHeirEnquiryCase } from '../types';
import type { DocumentReference, Transaction } from 'firebase/firestore';
import { Bytes, collection, doc, getDoc, onSnapshot, query, where, runTransaction, serverTimestamp } from 'firebase/firestore';
import { writeSnapshotParts } from './snapshotParts';
import { auth, db } from '../lib/firebase';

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
  scanPlacement?: ScanPlacement;
  scanCaption?: string;
}
export type ScanPlacement = 'left' | 'center' | 'right';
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
    const lastNumber = counter.exists() ? counter.get('lastNumber') : lastPaperNumber;
    if (!Number.isSafeInteger(lastNumber) || lastNumber < 0 || lastNumber >= Number.MAX_SAFE_INTEGER) {
      throw new Error('Enter the last number in the paper register, or 0 for a new series.');
    }
    const issued: DispatchEntry = { ...draft, id, number: lastNumber + 1, date, office, officer, layout, pdfParts: 0 };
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
    return issued;
  });
}

/** Workspaces whose reports are issued with a Dispatch number and kept as page snapshots. */
export type SnapshotReportKind = 'farmer-verification' | 'column-2-camp' | 'house-damage' | 'lrms-enquiry';
export type CaseDispatchKind = 'offline-correction' | 'legal-heir' | SnapshotReportKind;

export function caseDispatchRef(uid: string, kind: CaseDispatchKind, caseId: string) {
  return doc(db, 'users', uid, 'caseDispatch', `${kind}:${encodeURIComponent(caseId)}`);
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
    transaction.update(ref, { cancelledReason: reason });
    if (task.exists()) transaction.update(taskRef, { dispatchCancelled: true });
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
