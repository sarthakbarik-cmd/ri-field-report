import type { LegalHeirEnquiryCase } from '../types';
import type { DocumentReference, Transaction } from 'firebase/firestore';
import { Bytes, collection, doc, getDoc, onSnapshot, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import type { createGoogleDriveConnection } from './googleDrive';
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
}
export type IncomingDispatchLink = { id: string; reference: string; url: string };
export type DriveDispatchArchive = { id: string; account: string; url?: string };
export interface DispatchEntry extends LetterDraft {
  incoming?: IncomingDispatchLink;
  driveArchive?: DriveDispatchArchive;
  id: string;
  number: number;
  date: string;
  office: string;
  officer: string;
  cancelledReason?: string;
  layout?: { header: string; footer: string; stationeryLanguage?: 'or' };
  pdfParts?: number;
  signedBy?: string;
  signedAt?: string;
}

export function parseDispatchStart(value: string): number | null {
  const digits = value.trim().replace(/[୦-୯]/g, digit => String(digit.charCodeAt(0) - '୦'.charCodeAt(0)));
  if (!digits) return null;
  return /^[0-9]+$/.test(digits) ? Number(digits) : NaN;
}

export function dispatchDate() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
}

function register(uid: string, year: string) {
  return doc(db, 'users', uid, 'dispatchYears', year);
}

export function watchDispatch(uid: string, year: string, onEntries: (entries: DispatchEntry[], fromCache: boolean) => void, onError: (error: Error) => void) {
  return onSnapshot(collection(register(uid, year), 'entries'), { includeMetadataChanges: true }, snapshot => {
    onEntries(snapshot.docs.map(row => row.data() as DispatchEntry).sort((a, b) => b.number - a.number), snapshot.metadata.fromCache);
  }, onError);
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

export function issueDispatch(uid: string, id: string, draft: LetterDraft, office: string, officer: string, lastPaperNumber: number | null, layout: NonNullable<DispatchEntry['layout']>, signature?: string,
  buildPdf?: (number: number, date: string) => Promise<Uint8Array>,
  archive?: { drive: DriveDispatchArchive; incoming?: IncomingDispatchLink }) {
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
    if (archive) {
      issued.driveArchive = archive.drive;
      if (archive.incoming) issued.incoming = archive.incoming;
    }
    if (buildPdf) issued.pdfParts = writePdfParts(transaction, entry, await buildPdf(issued.number, date));
    if (signature) {
      issued.signedBy = uid;
      issued.signedAt = new Date().toISOString();
      transaction.set(doc(entry, 'files', 'signature'), { image: signature, confirmedAt: serverTimestamp() });
    }
    transaction.set(year, { lastNumber: issued.number });
    transaction.set(entry, issued);
    const due = dispatchDeadline(issued.deadline);
    if (due) transaction.set(dispatchTask(uid, issued), {
      kind: 'task', title: issued.subject, citizen: '', village: '', outcome: '',
      visit: '', scheduled: '', due, completed: '',
      dispatchNumber: issued.number, dispatchYear: date.slice(0, 4),
      ...(issued.incoming ? { incomingFileUrl: issued.incoming.url } : {}),
    });
    return issued;
  });
}

export type CaseDispatchKind = 'offline-correction' | 'legal-heir';

function caseDispatchRef(uid: string, kind: CaseDispatchKind, caseId: string) {
  return doc(db, 'users', uid, 'caseDispatch', `${kind}:${encodeURIComponent(caseId)}`);
}

export async function readCaseDispatch(uid: string, kind: CaseDispatchKind, caseId: string) {
  const ref = caseDispatchRef(uid, kind, caseId);
  const index = await getDoc(ref);
  if (!index.exists()) return undefined;
  const snapshot = await getDoc(doc(register(uid, index.get('year')), 'entries', ref.id));
  if (!snapshot.exists()) throw new Error('The issued report is unavailable in the Dispatch Register.');
  return snapshot.data() as DispatchEntry;
}

export function issueCaseDispatch(uid: string, kind: CaseDispatchKind, caseId: string, draft: LetterDraft,
  office: string, officer: string, lastPaperNumber: number | null,
  buildPdf: (number: number, date: string) => Promise<Uint8Array>, signed: boolean, legalPreview?: { report: LegalHeirEnquiryCase; signature?: string }, driveArchive?: DriveDispatchArchive) {
  const date = dispatchDate();
  const year = date.slice(0, 4);
  const counterRef = register(uid, year);
  const index = caseDispatchRef(uid, kind, caseId);
  const ref = doc(counterRef, 'entries', index.id);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const previous = await transaction.get(index);
    if (previous.exists()) {
      const existing = await transaction.get(doc(register(uid, previous.get('year')), 'entries', index.id));
      if (!existing.exists()) throw new Error('The issued report is unavailable in the Dispatch Register.');
      return existing.data() as DispatchEntry;
    }
    const counter = await transaction.get(counterRef);
    const lastNumber = counter.exists() ? counter.get('lastNumber') : lastPaperNumber;
    if (!Number.isSafeInteger(lastNumber) || lastNumber < 0 || lastNumber >= Number.MAX_SAFE_INTEGER) {
      throw new Error('Enter the last number in the paper register, or 0 for a new series.');
    }
    const number = lastNumber + 1;
    const pdf = await buildPdf(number, date);
    const pdfParts = writePdfParts(transaction, ref, pdf);
    const row: DispatchEntry = { ...draft, id: index.id, number, date, office, officer, pdfParts,
      ...(driveArchive ? { driveArchive } : {}),
      ...(signed ? { signedBy: uid, signedAt: new Date().toISOString() } : {}) };
    transaction.set(counterRef, { lastNumber: number });
    transaction.set(ref, row);
    if (legalPreview) transaction.set(doc(ref, 'files', 'legal-preview'), legalPreview);
    transaction.set(index, { year });
    return row;
  });
}

export function cancelDispatch(uid: string, entry: DispatchEntry, reason: string) {
  const ref = doc(register(uid, entry.date.slice(0, 4)), 'entries', entry.id);
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('This letter is unavailable.');
    if (snapshot.get('cancelledReason')) return;
    const taskRef = dispatchTask(uid, entry);
    const task = await transaction.get(taskRef);
    transaction.update(ref, { cancelledReason: reason });
    if (task.exists()) transaction.update(taskRef, { dispatchCancelled: true });
  });
}

function entryRef(uid: string, entry: DispatchEntry) {
  return doc(register(uid, entry.date.slice(0, 4)), 'entries', entry.id);
}

export { readProfileSignature as readDispatchSignature, saveProfileSignature as saveDispatchSignature } from './profileSignatures';

export async function readIssuedSignature(uid: string, entry: DispatchEntry) {
  if (!entry.signedBy) return undefined;
  const snapshot = await getDoc(doc(entryRef(uid, entry), 'files', 'signature'));
  const image = snapshot.get('image') as string | undefined;
  if (!image) throw new Error('The signature saved when this letter was issued is unavailable.');
  return image;
}

export async function readLegalDispatchPreview(uid: string, entry: DispatchEntry) {
  const snapshot = await getDoc(doc(entryRef(uid, entry), 'files', 'legal-preview'));
  return snapshot.data() as { report: LegalHeirEnquiryCase; signature?: string } | undefined;
}

const partSize = 700_000;
export const maxPdfSize = 6_000_000;

export async function finishDispatchDrive(uid: string, entry: DispatchEntry, file: { id: string; account: string; url: string }) {
  const ref = entryRef(uid, entry);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const snapshot = await transaction.get(ref);
    if (!snapshot.exists()) throw new Error('The dispatch entry is unavailable.');
    const current = snapshot.data() as DispatchEntry;
    const reserved = current.driveArchive;
    if (reserved?.id !== file.id || reserved.account !== file.account) throw new Error('The Drive upload does not match the issued letter.');
    if (reserved.url) return current;
    for (let index = 0; index < (current.pdfParts ?? 0); index++) {
      transaction.delete(doc(ref, 'files', `pdf-${index}`));
    }
    const driveArchive = { ...reserved, url: file.url };
    transaction.update(ref, { driveArchive, pdfParts: 0, pdfSavedAt: serverTimestamp() });
    return { ...current, driveArchive, pdfParts: 0 };
  });
}

export async function uploadDispatchPdf(uid: string, entry: DispatchEntry, connection?: ReturnType<typeof createGoogleDriveConnection>) {
  const archive = entry.driveArchive;
  if (!archive || archive.url) return entry;
  if (!connection || connection.accountId !== archive.account) {
    throw new Error('Reconnect the Google Drive account used to issue this report.');
  }
  const pdf = await readDispatchPdf(uid, entry);
  const filename = `Letter-${entry.date.slice(0, 4)}-${entry.number}.pdf`;
  const stored = await connection.upload('dispatch', archive.id, filename, new File([pdf], filename, { type: 'application/pdf' }));
  return finishDispatchDrive(uid, entry, stored);
}

export function saveDispatchPdf(uid: string, entry: DispatchEntry, pdf: Uint8Array) {
  return saveArchivedPdf(entryRef(uid, entry), pdf);
}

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

export function writePdfParts(transaction: Transaction, ref: DocumentReference, pdf: Uint8Array) {
  if (!pdf.length || pdf.length > maxPdfSize) throw new Error('The PDF is empty or exceeds the 6 MB archive limit.');
  const count = Math.ceil(pdf.length / partSize);
  for (let index = 0; index < count; index++) {
    const bytes = Bytes.fromUint8Array(pdf.subarray(index * partSize, (index + 1) * partSize));
    transaction.set(doc(ref, 'files', `pdf-${index}`), { bytes });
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

export async function readArchivedPdf(ref: DocumentReference, count: number | undefined) {
  if (!count) throw new Error('The PDF is pending.');
  const parts = await Promise.all(Array.from({ length: count }, async (_, index) => {
    const snapshot = await getDoc(doc(ref, 'files', `pdf-${index}`));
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
