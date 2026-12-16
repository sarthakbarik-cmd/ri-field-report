import { collection, deleteDoc, doc, getDoc, onSnapshot, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { dispatchDate, downloadArchivedPdf, readArchivedPdf } from './dispatchRegister';
import { writeSnapshotParts } from './snapshotParts';

export const followUpFields = [
  ['caseNo', 'Encroachment case no.'],
  ['order', 'Order no. and date'],
  ['assessment', 'Assessment / rent'],
  ['cess', 'Cess'],
  ['backRent', 'Back rent'],
  ['penalty', 'Penalty'],
  ['evictionOrder', 'Eviction order no. and date'],
  ['evictionDate', 'Date of eviction'],
  ['proceeds', 'Sale proceeds / recovery'],
  ['execution', 'Execution / further action and date'],
  ['registerIx', 'Register IX serial'],
  ['jForm', 'J Form guard file serial'],
  ['registerRemarks', 'Register remarks'],
] as const;
export type FollowUp = Partial<Record<typeof followUpFields[number][0], string>>;

export const occupationModes = ['Cultivation', 'House construction', 'Other'] as const;
export const occupationOdia: Record<string, string> = {
  Cultivation: 'ଚାଷ', 'House construction': 'ଗୃହ ନିର୍ମାଣ', Other: 'ଅନ୍ୟାନ୍ୟ',
};

export function occupiedLandAssessment(rate: string, acres: string) {
  const decimal = /^(?:\d+(?:\.\d*)?|\.\d+)$/u;
  if (!decimal.test(rate.trim()) || !decimal.test(acres.trim())) return '';
  const result = Number(rate) * Number(acres);
  return Number.isFinite(result) ? result.toFixed(2) : '';
}

export interface GForm {
  format?: 'odia';
  /** Optional, for the RI's reference: kept in the app and the Excel export, never printed. */
  mobile?: string;
  circle: string;
  tahasil: string;
  subdivision: string;
  district: string;
  village: string;
  name: string;
  father: string;
  address: string;
  category: string;
  khata: string;
  plot: string;
  fullArea: string;
  occupiedArea: string;
  kisam: string;
  /** The khata's recorded name from Bhulekh, kept so the land class can be suggested next time (older forms have none). */
  khataName?: string;
  landClass: string;
  areaType: string;
  municipalHouse: string;
  municipalUse: string;
  municipalReserved: string;
  landless: string;
  ownLand: string;
  familyLand: string;
  homestead: string;
  income: string;
  occupation: string;
  inspectionDate: string;
  previousCase: string;
  taram: string;
  comparable: string;
  occupiedAssessment: string;
  remarks: string;
  officer: string;
}

export interface GEntry extends GForm {
  signed?: boolean;
  id: string;
  year: string;
  serial: number;
  reportDate: string;
  /** G-forms issued before saved pages kept a PDF (pdfParts > 0). */
  pdfParts: number;
  /** The page as issued, saved as files/snapshot-0-<n>. */
  pageParts?: number;
  followUp: FollowUp;
}

export function financialYear(date: string) {
  const start = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) < 4 ? 1 : 0);
  return `${start}-${String(start + 1).slice(-2)}`;
}

export function gSerial(entry: Pick<GEntry, 'serial' | 'year'>) {
  return `${entry.serial}/${entry.year}`;
}

function yearRef(uid: string, year: string) {
  return doc(db, 'users', uid, 'encroachmentYears', year);
}

function entryRef(uid: string, entry: Pick<GEntry, 'id' | 'year'>) {
  return doc(yearRef(uid, entry.year), 'entries', entry.id);
}

export function watchGEntries(uid: string, year: string, receive: (rows: GEntry[]) => void, fail: (error: Error) => void) {
  return onSnapshot(collection(yearRef(uid, year), 'entries'), snapshot => {
    receive(snapshot.docs.map(item => item.data() as GEntry).sort((a, b) => a.serial - b.serial));
  }, fail);
}

/** A G Form saved without a serial number, to finish and issue later (on any device). */
export interface GDraft {
  id: string;
  form: GForm;
  otherLandClass: string;
  savedAt: string;
}

const draftRef = (uid: string, id: string) => doc(db, 'users', uid, 'encroachmentDrafts', id);

export function watchGDrafts(uid: string, receive: (drafts: GDraft[]) => void, fail: (error: Error) => void) {
  return onSnapshot(collection(db, 'users', uid, 'encroachmentDrafts'), snapshot => {
    receive(snapshot.docs.map(item => item.data() as GDraft).sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
  }, fail);
}

export function saveGDraft(uid: string, draft: GDraft) {
  // Like case saves: offline, say so at once instead of waiting for the network.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('You are offline. The draft was not saved. Reconnect and try again.');
  return setDoc(draftRef(uid, draft.id), draft);
}

/** Removes a draft; issuing a draft removes it (its id becomes the entry id). */
export function deleteGDraft(uid: string, id: string) {
  return deleteDoc(draftRef(uid, id));
}

export function watchGCounter(uid: string, year: string, receive: (next: number) => void, fail: (error: Error) => void) {
  return onSnapshot(yearRef(uid, year), snapshot => receive(snapshot.get('next') ?? 1), fail);
}

export function changeGStart(uid: string, year: string, next: number) {
  if (!Number.isSafeInteger(next) || next < 1 || next >= Number.MAX_SAFE_INTEGER) throw new Error('Enter a positive whole serial number.');
  const ref = yearRef(uid, year);
  return runTransaction(db, async transaction => {
    const snapshot = await transaction.get(ref);
    if (next <= (snapshot.get('lastIssued') ?? 0)) throw new Error('The next serial must be greater than the last issued number.');
    transaction.set(ref, { next }, { merge: true });
  });
}

export function issueGForm(uid: string, id: string, form: GForm) {
  const reportDate = dispatchDate();
  const year = financialYear(reportDate);
  const counter = yearRef(uid, year);
  const ref = entryRef(uid, { id, year });
  return runTransaction(db, async transaction => {
    const current = await transaction.get(ref);
    if (current.exists()) return current.data() as GEntry;
    const sequence = await transaction.get(counter);
    const serial = sequence.get('next') ?? 1;
    if (!Number.isSafeInteger(serial) || serial < 1 || serial >= Number.MAX_SAFE_INTEGER) throw new Error('The G Form sequence is invalid.');
    // Signed in ink on the printed form; no signature image is stored.
    const entry: GEntry = { ...form, id, year, serial, reportDate, pdfParts: 0, followUp: {}, signed: false };
    transaction.set(counter, { next: serial + 1, lastIssued: serial }, { merge: true });
    transaction.set(ref, entry);
    return entry;
  });
}

export function saveGFollowUp(uid: string, entry: GEntry, followUp: FollowUp, mobile = entry.mobile ?? '') {
  return updateDoc(entryRef(uid, entry), { followUp, mobile });
}

/** Saves the issued G-form page once; a saved page is never replaced. Returns the number of parts. */
export function saveGFormPage(uid: string, entry: GEntry, html: string) {
  const ref = entryRef(uid, entry);
  return runTransaction(db, async transaction => {
    const current = await transaction.get(ref);
    if (!current.exists()) throw new Error('This G Form entry is missing.');
    const saved = current.get('pageParts');
    if (typeof saved === 'number' && saved > 0) return saved;
    const parts = writeSnapshotParts(transaction, ref, 0, html);
    transaction.update(ref, { pageParts: parts });
    return parts;
  });
}

export async function readGFormPage(uid: string, entry: GEntry) {
  if (!entry.pageParts) throw new Error('This G Form page was not saved.');
  const ref = entryRef(uid, entry);
  const parts = await Promise.all(Array.from({ length: entry.pageParts }, (_, index) => getDoc(doc(ref, 'files', `snapshot-0-${index}`))));
  if (parts.some(part => typeof part.get('text') !== 'string')) throw new Error('Part of the saved G Form page is missing.');
  return currentGFormName(parts.map(part => part.get('text') as string).join(''));
}

/**
 * Forms issued before the name was corrected say "ଖ ଫର୍ମ": a reprint says "G ଫର୍ମ" (the letter G is not translated).
 * The saved page itself is not changed.
 */
export function currentGFormName(html: string) {
  return html.normalize('NFC').replace(/ଖ(\s|&nbsp;|\u00a0)ଫର୍ମ/gu, 'G$1ଫର୍ମ');
}

export function readGFormPdf(uid: string, entry: GEntry) {
  return readArchivedPdf(entryRef(uid, entry), entry.pdfParts);
}

export function downloadGForm(uid: string, entry: GEntry) {
  return downloadArchivedPdf(entryRef(uid, entry), entry.pdfParts, `G-Form-${entry.serial}-${entry.year}.pdf`);
}

export const registerIvLabels = [
  'କ୍ରମିକ ସଂଖ୍ୟା', 'G ଫର୍ମ ଦାଖଲ ତାରିଖ', 'ମୌଜା', 'ଖାତା ନଂ', 'ପ୍ଲଟ ନଂ',
  'ମୋଟ ରକବା (ଏକର)', 'ଦଖଲ ରକବା (ଏକର)', 'ଦଖଲକାରୀଙ୍କ ନାମ, ପିତା ଓ ଠିକଣା', 'ଦଖଲର ପ୍ରକାର',
  'ଜବରଦଖଲ ମାମଲା ନଂ', 'ଆଦେଶ ନଂ ଓ ତାରିଖ', 'ଖଜଣା', 'ସେସ୍', 'ବକେୟା ଖଜଣା', 'ଜୋରିମାନା',
  'ଉଚ୍ଛେଦ ଆଦେଶ ନଂ ଓ ତାରିଖ', 'ଉଚ୍ଛେଦ ତାରିଖ', 'ବିକ୍ରୟ ମୂଲ୍ୟ / ଆଦାୟ',
  'ପରବର୍ତ୍ତୀ କାର୍ଯ୍ୟ ଓ ତାରିଖ', 'ରେଜିଷ୍ଟର IX କ୍ରମିକ ନଂ', 'J ଫରମ ଗାର୍ଡ ଫାଇଲ କ୍ରମିକ ନଂ', 'ମନ୍ତବ୍ୟ',
];

/** Register IV columns. The mobile number is added only for the Excel export (the printed register has no such column). */
export function registerColumns(rows: GEntry[], { mobile = false } = {}) {
  return {
    headers: mobile ? [...registerIvLabels, 'ମୋବାଇଲ ନଂ'] : registerIvLabels,
    rows: rows.map(entry => [gSerial(entry), entry.reportDate, entry.village, entry.khata, entry.plot, entry.fullArea, entry.occupiedArea,
      [entry.name, entry.father, entry.address].filter(Boolean).join(' / '), occupationOdia[entry.occupation] ?? entry.occupation,
      ...followUpFields.map(([key]) => entry.followUp?.[key] ?? ''), ...(mobile ? [entry.mobile ?? ''] : [])]),
  };
}
