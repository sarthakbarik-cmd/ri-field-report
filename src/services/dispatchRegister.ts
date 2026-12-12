import type { WorkSource } from './workDeskHistory';
import type { CaseData, LegalHeirEnquiryCase } from '../types';
import type { DocumentReference, Transaction } from 'firebase/firestore';
import { Bytes, collection, doc, getDoc, onSnapshot, query, where, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore';
import type { createGoogleDriveConnection } from './googleDrive';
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
export type IncomingDispatchLink = { id: string; reference: string; url: string };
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

export function issueDispatch(uid: string, id: string, draft: LetterDraft, office: string, officer: string, lastPaperNumber: number | null, layout: NonNullable<DispatchEntry['layout']>, signature?: string,
  buildPdf?: (number: number, date: string) => Promise<Uint8Array>,
  archive?: { drive?: DriveDispatchArchive; incoming?: IncomingDispatchLink; reserveDraft?: boolean; scan?: Uint8Array;
    /** The issued letter page, given its number and date: saved as Rev. 0 instead of a PDF. */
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
    if (archive) {
      if (archive.drive) issued.driveArchive = archive.drive;
      if (archive.reserveDraft) issued.filingStatus = 'draft';
      if (archive.incoming) issued.incoming = archive.incoming;
      if (archive.manual) issued.manual = true;
      if (archive.snapshot) {
        const savedAt = new Date().toISOString();
        issued.snapshots = [{ rev: 0, date, savedAt, parts: writeSnapshotParts(transaction, entry, 0, archive.snapshot(issued.number, date)) }];
      }
    }
    if (buildPdf) {
      const pdf = await buildPdf(issued.number, date);
      checkScanSize(pdf, archive?.scan);
      issued.pdfParts = writePdfParts(transaction, entry, pdf);
      if (archive?.scan) issued.scanParts = writePdfParts(transaction, entry, archive.scan, 'scan');
    }
    if (signature) {
      issued.signedBy = uid;
      issued.signedAt = new Date().toISOString();
      transaction.set(doc(entry, 'files', 'signature'), { image: signature, confirmedAt: serverTimestamp() });
    }
    transaction.set(year, { lastNumber: issued.number });
    transaction.set(entry, issued);
    const due = dispatchDeadline(issued.deadline);
    if (due && !archive?.reserveDraft) transaction.set(dispatchTask(uid, issued), {
      kind: 'task', title: issued.subject, citizen: '', village: '', outcome: '',
      visit: '', scheduled: '', due, completed: '',
      dispatchNumber: issued.number, dispatchYear: date.slice(0, 4),
      ...(issued.incoming ? { incomingFileUrl: issued.incoming.url } : {}),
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
      ...(driveArchive ? { driveArchive } : { filingStatus: 'draft' as const, sourceCase: { kind, id: caseId } }),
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

export async function updateCaseDispatchReport(uid: string, entry: DispatchEntry, kind: CaseDispatchKind,
  caseId: string, pdf: Uint8Array, report?: LegalHeirEnquiryCase) {
  const ref = entryRef(uid, entry);
  const revision = { id: crypto.randomUUID(), status: 'draft' as const };
  const index = caseDispatchRef(uid, kind, caseId);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const current = (await transaction.get(ref)).data() as DispatchEntry | undefined;
    const linked = current?.sourceCase
      ? current.sourceCase.kind === kind && current.sourceCase.id === caseId
      : index.id === entry.id && (await transaction.get(index)).get('year') === entry.date.slice(0, 4);
    if (!current || current.cancelledReason || !linked ||
      current.filingStatus === 'signed-pending' || current.revision?.status === 'signed' ||
      (current.filingStatus !== 'draft' && !current.driveArchive?.url)) {
      throw new Error('This report cannot be updated while filing is pending or the entry is unavailable.');
    }
    const pdfParts = writePdfParts(transaction, ref, pdf);
    for (let index = pdfParts; index < (current.pdfParts ?? 0); index++) {
      transaction.delete(doc(ref, 'files', `pdf-${index}`));
    }
    if (report) transaction.set(doc(ref, 'files', 'legal-preview'), { report: JSON.parse(JSON.stringify(report)) });
    const fields = { pdfParts, sourceCase: { kind, id: caseId }, ...(current.driveArchive?.url ? { revision } : {}) };
    transaction.update(ref, { ...fields, pdfSavedAt: serverTimestamp() });
    return { ...current, ...fields };
  });
}

function checkScanSize(pdf: Uint8Array, scan?: Uint8Array) {
  if (scan && pdf.length + scan.length > 8 * 1024 * 1024) {
    throw new Error('Compress the scanned PDF before saving so both the source and numbered copy fit in the archive.');
  }
}

export async function updateComposedDispatch(uid: string, entry: DispatchEntry, draft: LetterDraft,
  pdf: Uint8Array, incoming?: IncomingDispatchLink, scan?: Uint8Array) {
  checkScanSize(pdf, scan);
  const ref = entryRef(uid, entry);
  const revision = { id: crypto.randomUUID(), status: 'draft' as const };
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const current = (await transaction.get(ref)).data() as DispatchEntry | undefined;
    if (!current || current.cancelledReason || current.sourceCase ||
      ['Annexure III', 'Legal Heir Enquiry'].includes(current.type) ||
      current.filingStatus === 'signed-pending' || current.revision?.status === 'signed' ||
      (current.filingStatus !== 'draft' && !current.driveArchive?.url)) {
      throw new Error('This letter is unavailable for editing.');
    }
    const pdfParts = writePdfParts(transaction, ref, pdf);
    const scanParts = scan ? writePdfParts(transaction, ref, scan, 'scan') : 0;
    for (const [prefix, count, previous] of [['pdf', pdfParts, current.pdfParts], ['scan', scanParts, current.scanParts]] as const) {
      for (let i = count; i < (previous ?? 0); i++) transaction.delete(doc(ref, 'files', `${prefix}-${i}`));
    }
    const fields = { ...draft, fullText: draft.fullText ?? '', scanPlacement: draft.scanPlacement ?? 'center', scanCaption: draft.scanCaption ?? '',
      incoming: incoming ?? null, pdfParts, scanParts, ...(current.driveArchive?.url ? { revision } : {}) };
    transaction.update(ref, { ...fields, pdfSavedAt: serverTimestamp() });
    return { ...current, ...fields };
  });
}

export async function stageSignedDispatch(uid: string, entry: DispatchEntry, pdf: Uint8Array, signature?: string) {
  if (new TextDecoder().decode(pdf.subarray(0, 5)) !== '%PDF-') throw new Error('Choose a readable PDF.');
  const ref = entryRef(uid, entry);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const snapshot = await transaction.get(ref);
    const current = snapshot.data() as DispatchEntry | undefined;
    if (!current || current.cancelledReason || (current.filingStatus !== 'draft' && !current.driveArchive?.url) ||
      current.revision?.status === 'signed' || current.revision?.id !== entry.revision?.id ||
      (signature && current.filingStatus !== 'draft' && !current.revision)) {
      throw new Error('This draft changed or cannot be finalized. Reopen it and retry.');
    }
    const pdfParts = writePdfParts(transaction, ref, pdf);
    for (let i = pdfParts; i < (current.pdfParts ?? 0); i++) transaction.delete(doc(ref, 'files', `pdf-${i}`));
    const signed = { signedAt: new Date().toISOString(), ...(signature ? { signedBy: uid } : {}) };
    const fields = current.driveArchive?.url
      ? { pdfParts, revision: { id: current.revision?.id ?? crypto.randomUUID(), status: 'signed' as const, ...signed } }
      : { filingStatus: 'signed-pending' as const, pdfParts, ...signed };
    if (signature && !current.driveArchive?.url) transaction.set(doc(ref, 'files', 'signature'), { image: signature });
    transaction.update(ref, fields);
    return { ...current, ...fields };
  });
}

export async function fileSignedDispatch(uid: string, entry: DispatchEntry, connection?: ReturnType<typeof createGoogleDriveConnection>) {
  if (!connection) throw new Error('Connect Google Drive to file the signed copy.');
  if (entry.revision?.status === 'signed') return uploadDispatchPdf(uid, entry, connection);
  if (entry.filingStatus !== 'signed-pending') throw new Error('Save a signed copy first.');
  const ref = entryRef(uid, entry);
  const fileId = entry.driveArchive?.id ?? await connection.allocateFileId();
  const ready = await runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const snapshot = await transaction.get(ref);
    const current = snapshot.data() as DispatchEntry | undefined;
    if (current?.filingStatus === 'issued' && current.driveArchive?.url) return current;
    if (!current || current.cancelledReason || current.filingStatus !== 'signed-pending') throw new Error('The signed copy is unavailable.');
    if (current.driveArchive) return current;
    const driveArchive = { id: fileId, account: connection.accountId };
    transaction.update(ref, { driveArchive });
    return { ...current, driveArchive };
  });
  return uploadDispatchPdf(uid, ready, connection);
}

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
    if (current.cancelledReason) throw new Error('The dispatch entry was voided.');
    for (let index = 0; index < (current.pdfParts ?? 0); index++) {
      transaction.delete(doc(ref, 'files', `pdf-${index}`));
    }
    const driveArchive = { ...reserved, url: file.url };
    const status = current.filingStatus === 'signed-pending' ? { filingStatus: 'issued' as const } : {};
    transaction.update(ref, { ...status, driveArchive, pdfParts: 0, pdfSavedAt: serverTimestamp() });
    const due = dispatchDeadline(current.deadline);
    if (status.filingStatus && due) transaction.set(dispatchTask(uid, current), {
      kind: 'task', title: current.subject, citizen: '', village: '', outcome: '',
      visit: '', scheduled: '', due, completed: '', dispatchNumber: current.number, dispatchYear: current.date.slice(0, 4),
      ...(current.incoming ? { incomingFileUrl: current.incoming.url } : {}),
    });
    return { ...current, ...status, driveArchive, pdfParts: 0 };
  });
}

export async function uploadDispatchPdf(uid: string, entry: DispatchEntry, connection?: ReturnType<typeof createGoogleDriveConnection>) {
  const archive = entry.driveArchive;
  const revision = entry.revision;
  if (!archive || (archive.url && revision?.status !== 'signed')) return entry;
  if (!connection || connection.accountId !== archive.account) {
    throw new Error('Reconnect the Google Drive account used to issue this report.');
  }
  const filename = `Letter-${entry.date.slice(0, 4)}-${entry.number}.pdf`;
  if (archive.url && revision?.status === 'signed') {
    const ref = entryRef(uid, entry);
    const current = (await getDoc(ref)).data() as DispatchEntry | undefined;
    if (current?.cancelledReason || current?.revision?.id !== revision.id || current.revision.status !== 'signed') {
      throw new Error('This replacement is no longer pending.');
    }
    const pdf = await readDispatchPdf(uid, current);
    const replaced = await connection.replacePdf(archive.id, new File([pdf], filename, { type: 'application/pdf' }));
    return runTransaction(db, async transaction => {
      const latest = (await transaction.get(ref)).data() as DispatchEntry | undefined;
      if (!latest || auth.currentUser?.uid !== uid) throw new Error('The dispatch entry is unavailable.');
      if (latest.revision?.id !== revision.id) return latest;
      for (let index = 0; index < (latest.pdfParts ?? 0); index++) transaction.delete(doc(ref, 'files', `pdf-${index}`));
      const record: DispatchDriveRevision = {
        replacedAt: new Date().toISOString(),
        ...replaced,
        ...(revision.signedAt ? { signedAt: revision.signedAt } : {}),
        ...(revision.signedBy ? { signedBy: revision.signedBy } : {}),
      };
      const fields = {
        revision: null, pdfParts: 0, signedAt: revision.signedAt!, signedBy: revision.signedBy ?? '',
        driveRevisions: [...(latest.driveRevisions ?? []), record],
      };
      transaction.delete(doc(ref, 'files', 'signature'));
      transaction.update(ref, { ...fields, pdfSavedAt: serverTimestamp() });
      return { ...latest, ...fields };
    });
  }
  const pdf = await readDispatchPdf(uid, entry);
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

export async function readFiledDispatchPdf(entry: DispatchEntry, connection?: ReturnType<typeof createGoogleDriveConnection>) {
  const archive = entry.driveArchive;
  if (!archive?.url) throw new Error('The filed PDF is unavailable.');
  if (!connection || connection.accountId !== archive.account) {
    throw new Error('Reconnect the Google Drive account used to file this report.');
  }
  return connection.downloadPdf(archive.id);
}

export function readDispatchScan(uid: string, entry: DispatchEntry) {
  return readArchivedPdf(entryRef(uid, entry), entry.scanParts, 'scan');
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
