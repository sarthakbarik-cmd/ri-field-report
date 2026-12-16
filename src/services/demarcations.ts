import { collection, deleteDoc, doc, onSnapshot, runTransaction } from 'firebase/firestore';
import type { Transaction } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

/** A Dispatch letter that did one step of the case. */
export type StepLetter = { year: string; number: number; date: string };

/**
 * A demarcation case, from the Tahasildar's letter to the report uploaded on the portal:
 * ① letter received ② date fixed ③ police intimated ④ notice to party ⑤ done ⑥ uploaded.
 */
export interface Demarcation {
  id: string;
  /** The Tahasildar's letter in the inward register. */
  incomingLetterId?: string;
  reference: string;
  received: string;
  applicant: string;
  village: string;
  khata: string;
  plot: string;
  /** The date the Tahasildar fixed. */
  tahasildarDate: string;
  /** The demarcation date: the Tahasildar's, or the one the RI fixed. */
  date: string;
  time: string;
  /** Step ②: the RI checked the date (kept or changed). */
  dateFixed: boolean;
  changeReason?: string;
  policeLetter?: StepLetter | null;
  noticeLetter?: StepLetter | null;
  /** Letters sent with an earlier date, kept for the record when the date changed. */
  earlierLetters?: (StepLetter & { step: 'police' | 'notice'; forDate: string })[];
  doneOn?: string;
  uploadedOn?: string;
  portalRef?: string;
  createdAt: string;
  updatedAt: string;
}

export type DemarcationDetails = Pick<Demarcation, 'incomingLetterId' | 'reference' | 'received' | 'applicant' | 'village' | 'khata' | 'plot' | 'tahasildarDate' | 'time'>;

const cases = (uid: string) => collection(db, 'users', uid, 'demarcations');
const calendarRow = (uid: string, id: string) => doc(db, 'users', uid, 'workDesk', `demarcation-${id}`);
const check = (uid: string) => { if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.'); };
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

export const demarcationLabel = (item: Pick<Demarcation, 'time' | 'village'>) => `${item.time ? `${item.time} ` : ''}Demarcation${item.village ? ` · ${item.village}` : ''}`;

/** Which step is next, 1–6; 7 when the case is closed. */
export function nextStep(item: Demarcation) {
  if (!item.dateFixed) return 2;
  if (!item.policeLetter) return 3;
  if (!item.noticeLetter) return 4;
  if (!item.doneOn) return 5;
  if (!item.uploadedOn) return 6;
  return 7;
}

export function watchDemarcations(uid: string, receive: (rows: Demarcation[]) => void, fail: (error: Error) => void) {
  return onSnapshot(cases(uid), snapshot => receive(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Demarcation)
    .sort((a, b) => a.date.localeCompare(b.date))), fail);
}

/** The case's day in the Office Desk calendar (and so in the linked calendar app). */
function writeCalendar(transaction: Transaction, uid: string, item: Demarcation) {
  transaction.set(calendarRow(uid, item.id), {
    kind: 'task', title: 'Demarcation', calendarTitle: demarcationLabel(item).slice(0, 100), citizen: '', village: item.village,
    outcome: item.reference ? `Tahasildar letter ${item.reference}` : '', visit: '', scheduled: item.date, due: '', completed: item.doneOn ?? '',
    time: item.time, place: item.village, dateKind: 'event', demarcationId: item.id,
    ...(item.incomingLetterId ? { incomingLetterId: item.incomingLetterId } : {}), updatedAt: new Date().toISOString(),
  }, { merge: true });
}

const clean = (details: DemarcationDetails): DemarcationDetails => ({
  ...details, reference: details.reference.trim(), applicant: details.applicant.trim(), village: details.village.trim(),
  khata: details.khata.trim(), plot: details.plot.trim(), time: /^\d{2}:\d{2}$/.test(details.time) ? details.time : '',
});

/** Step ①: a case from the Tahasildar's letter; its date goes into the calendar at once. */
export function startDemarcation(uid: string, id: string, details: DemarcationDetails) {
  const fields = clean(details);
  if (!validDate(fields.tahasildarDate)) throw new Error('Enter the date the Tahasildar fixed.');
  if (!fields.village) throw new Error('Enter the village.');
  return runTransaction(db, async transaction => {
    check(uid);
    const ref = doc(cases(uid), id);
    const stored = await transaction.get(ref);
    if (stored.exists()) return { ...stored.data(), id } as Demarcation;
    const now = new Date().toISOString();
    const item: Demarcation = { ...fields, id, date: fields.tahasildarDate, dateFixed: false, createdAt: now, updatedAt: now };
    if (!item.incomingLetterId) delete item.incomingLetterId;
    transaction.set(ref, item);
    writeCalendar(transaction, uid, item);
    return item;
  });
}

/** Corrects the applicant, village, khata or plot. */
export function updateDemarcationDetails(uid: string, item: Demarcation, details: Pick<Demarcation, 'applicant' | 'village' | 'khata' | 'plot'>) {
  return runTransaction(db, async transaction => {
    check(uid);
    const next = { ...item, applicant: details.applicant.trim(), village: details.village.trim(), khata: details.khata.trim(), plot: details.plot.trim(), updatedAt: new Date().toISOString() };
    if (!next.village) throw new Error('Enter the village.');
    transaction.set(doc(cases(uid), item.id), next);
    writeCalendar(transaction, uid, next);
  });
}

/**
 * Step ②: the date is kept or changed. A changed date after the police letter or notice went means those
 * letters gave the old date: they are kept as earlier letters and the steps are open again.
 */
export function fixDemarcationDate(uid: string, item: Demarcation, date: string, time: string, reason = '') {
  if (!validDate(date)) throw new Error('Enter the demarcation date.');
  const changed = date !== item.date || (time || '') !== (item.time || '');
  return runTransaction(db, async transaction => {
    check(uid);
    const earlier = [...(item.earlierLetters ?? [])];
    if (changed) {
      if (item.policeLetter) earlier.push({ ...item.policeLetter, step: 'police', forDate: item.date });
      if (item.noticeLetter) earlier.push({ ...item.noticeLetter, step: 'notice', forDate: item.date });
    }
    const next: Demarcation = { ...item, date, time: /^\d{2}:\d{2}$/.test(time) ? time : '', dateFixed: true, updatedAt: new Date().toISOString(),
      ...(changed ? { policeLetter: null, noticeLetter: null, earlierLetters: earlier, changeReason: reason.trim() || item.changeReason || '' } : {}) };
    transaction.set(doc(cases(uid), item.id), next);
    writeCalendar(transaction, uid, next);
    return { changed, resend: changed && earlier.length > (item.earlierLetters?.length ?? 0) };
  });
}

/** Step ⑤: done on the spot (the preprinted report is signed there). */
export function markDemarcationDone(uid: string, item: Demarcation, doneOn: string) {
  if (!validDate(doneOn)) throw new Error('Enter the date it was done.');
  return runTransaction(db, async transaction => {
    check(uid);
    const next = { ...item, doneOn, updatedAt: new Date().toISOString() };
    transaction.set(doc(cases(uid), item.id), next);
    writeCalendar(transaction, uid, next);
  });
}

/** Step ⑥: the report is on the portal; the case closes and the Tahasildar's letter is marked done. */
export function markDemarcationUploaded(uid: string, item: Demarcation, uploadedOn: string, portalRef: string) {
  if (!validDate(uploadedOn)) throw new Error('Enter the upload date.');
  return runTransaction(db, async transaction => {
    check(uid);
    const inward = item.incomingLetterId ? doc(db, 'users', uid, 'workDesk', `incoming-${item.incomingLetterId}`) : undefined;
    const inwardRow = inward ? await transaction.get(inward) : undefined;
    transaction.set(doc(cases(uid), item.id), { ...item, uploadedOn, portalRef: portalRef.trim(), updatedAt: new Date().toISOString() });
    if (inward && inwardRow?.exists() && !inwardRow.get('completed')) {
      transaction.update(inward, { completed: uploadedOn, completedBy: `demarcation-${item.id}`, updatedAt: new Date().toISOString() });
    }
  });
}

/** Undoes step ⑤ or ⑥ pressed by mistake. */
export function reopenDemarcationStep(uid: string, item: Demarcation, step: 5 | 6) {
  return runTransaction(db, async transaction => {
    check(uid);
    const next: Demarcation = { ...item, updatedAt: new Date().toISOString() };
    if (step === 5) { delete next.doneOn; delete next.uploadedOn; delete next.portalRef; } else { delete next.uploadedOn; delete next.portalRef; }
    transaction.set(doc(cases(uid), item.id), next);
    writeCalendar(transaction, uid, next);
  });
}

/** Removes a case started by mistake, with its calendar day. Letters issued for it stay in the register. */
export async function deleteDemarcation(uid: string, item: Demarcation) {
  check(uid);
  await deleteDoc(calendarRow(uid, item.id));
  await deleteDoc(doc(cases(uid), item.id));
}

/** Steps ③ and ④ for a letter sent without a Dispatch number from the app (handwritten, or by phone and message). */
export function markStepSentOutside(uid: string, item: Demarcation, step: 'police' | 'notice', date: string) {
  return runTransaction(db, async transaction => {
    check(uid);
    transaction.set(doc(cases(uid), item.id), { [`${step}Letter`]: { year: '', number: 0, date }, updatedAt: new Date().toISOString() }, { merge: true });
  });
}
