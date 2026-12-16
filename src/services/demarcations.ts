import { collection, deleteDoc, doc, onSnapshot, runTransaction } from 'firebase/firestore';
import type { Transaction } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

/** A Dispatch letter that did one step of the case (number 0: sent without a Dispatch number from the app). */
export type StepLetter = { year: string; number: number; date: string };

/** The letters of a case: the police intimation, the notice to the party, and one notice to all boundary tenants. */
export type LetterStep = 'police' | 'notice' | 'tenants';
export const letterSteps: LetterStep[] = ['police', 'notice', 'tenants'];
export const letterField = (step: LetterStep) => `${step}Letter` as 'policeLetter' | 'noticeLetter' | 'tenantsLetter';

export type HistoryEvent = 'started' | 'date-kept' | 'date-changed' | 'adjourned' | 'letter' | 'letter-cancelled' | 'sent-outside'
  | 'done' | 'not-possible' | 'uploaded' | 'reopened' | 'edited' | 'land-checked';
/** One line of the case's history: what happened and when (detail: a date, a letter number, a reason). */
export type HistoryEntry = { at: string; event: HistoryEvent; step?: LetterStep; detail?: string };

/**
 * A demarcation case, from the Tahasildar's letter to the report uploaded on the portal:
 * ① letter received ② date fixed ③ police intimated ④ notices to the party and boundary tenants ⑤ field day ⑥ uploaded.
 * Known by the RI's own serial (SL) and the Tahasil's LI case number; in Dispatch, by the inward letter.
 */
export interface Demarcation {
  id: string;
  /** The RI's serial number, counted per year (SL 14/2026). */
  sl?: number;
  slYear?: string;
  /** The Tahasil's Land Identification case number. */
  liCaseNo?: string;
  /** The Tahasildar's letter in the inward register. */
  incomingLetterId?: string;
  reference: string;
  received: string;
  applicant: string;
  /** The party's address for the notice (At/Po). */
  applicantAddress?: string;
  village: string;
  khata: string;
  plot: string;
  area?: string;
  kisam?: string;
  /** The boundary tenants, one per line; all of them get one notice. */
  boundaryTenants?: string;
  /** When the land schedule in the application was checked against the record. */
  landChecked?: string;
  /** The date the Tahasildar fixed. */
  tahasildarDate: string;
  /** The demarcation date: the Tahasildar's, or the one the RI fixed. */
  date: string;
  time: string;
  /** Step ②: the RI checked the date (kept or changed). */
  dateFixed: boolean;
  dateFixedOn?: string;
  changeReason?: string;
  policeLetter?: StepLetter | null;
  noticeLetter?: StepLetter | null;
  tenantsLetter?: StepLetter | null;
  /** Letters sent with an earlier date, kept for the record when the date changed. */
  earlierLetters?: (StepLetter & { step: LetterStep; forDate: string })[];
  /** Step ⑤: the field day. "not-possible" also ends the field work (the reason goes in the report). */
  doneOn?: string;
  result?: 'done' | 'not-possible';
  resultNote?: string;
  uploadedOn?: string;
  portalRef?: string;
  history?: HistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export type DemarcationDetails = Pick<Demarcation, 'incomingLetterId' | 'reference' | 'received' | 'applicant' | 'village' | 'khata' | 'plot' | 'tahasildarDate' | 'time'>
  & Partial<Pick<Demarcation, 'liCaseNo' | 'applicantAddress' | 'area' | 'kisam' | 'boundaryTenants'>>;
/** What "Edit details" can change. */
export type EditableDetails = Partial<Pick<Demarcation, 'liCaseNo' | 'reference' | 'applicant' | 'applicantAddress' | 'village' | 'khata' | 'plot' | 'area' | 'kisam' | 'boundaryTenants'>>;

const cases = (uid: string) => collection(db, 'users', uid, 'demarcations');
const serials = (uid: string, year: string) => doc(db, 'users', uid, 'demarcationYears', year);
/** Office Desk rows of a case: its day (no suffix) and one task per step. */
const rowSuffixes = ['', '-date', '-police', '-notices', '-upload'] as const;
const deskRow = (uid: string, id: string, suffix: typeof rowSuffixes[number]) => doc(db, 'users', uid, 'workDesk', `demarcation-${id}${suffix}`);
const check = (uid: string) => { if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.'); };
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const indiaToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
const plusDays = (date: string, days: number) => {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const log = (item: Demarcation, entry: Omit<HistoryEntry, 'at'>): HistoryEntry[] =>
  [...(item.history ?? []), { at: new Date().toISOString(), ...entry }].slice(-200);

export const slLabel = (item: Pick<Demarcation, 'sl' | 'slYear'>) => item.sl ? `SL ${item.sl}/${item.slYear ?? ''}` : '';
export const demarcationLabel = (item: Pick<Demarcation, 'time' | 'village'>) => `${item.time ? `${item.time} ` : ''}Demarcation${item.village ? ` · ${item.village}` : ''}`;
export const tenantList = (item: Pick<Demarcation, 'boundaryTenants'>) => (item.boundaryTenants ?? '').split('\n').map(line => line.trim()).filter(Boolean);

/** The letters not yet sent for the current date. */
export const missingLetters = (item: Demarcation) => letterSteps.filter(step => !item[letterField(step)]);

/** Which step is next, 2–6; 7 when the case is closed. The letters (③, ④) can go in any order. */
export function nextStep(item: Demarcation) {
  if (!item.dateFixed) return 2;
  if (!item.doneOn && !item.policeLetter) return 3;
  if (!item.doneOn && (!item.noticeLetter || !item.tenantsLetter)) return 4;
  if (!item.doneOn) return 5;
  if (!item.uploadedOn) return 6;
  return 7;
}

export type Stage = 'date' | 'letters' | 'field' | 'upload' | 'closed';
export function stage(item: Demarcation): Stage {
  const step = nextStep(item);
  return step === 2 ? 'date' : step < 5 ? 'letters' : step === 5 ? 'field' : step === 6 ? 'upload' : 'closed';
}

export function watchDemarcations(uid: string, receive: (rows: Demarcation[]) => void, fail: (error: Error) => void) {
  return onSnapshot(cases(uid), snapshot => receive(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Demarcation)
    .sort((a, b) => a.date.localeCompare(b.date))), fail);
}

/**
 * The case's rows in the Office Desk (and so in the linked calendar app): its day, and a task for each step with a due date —
 * fix the date within 2 days of the letter, police any day before the day, notices ideally 7 days before (due 2 days before),
 * the report on the portal within 3 days of the field day. A step's task is done when the step is.
 */
export function writeCaseRows(transaction: Transaction, uid: string, item: Demarcation) {
  const now = new Date().toISOString();
  const name = `Demarcation${item.sl ? ` ${slLabel(item)}` : ''}`;
  const base = {
    kind: 'task', citizen: '', village: item.village, visit: '', time: '', place: item.village, demarcationId: item.id,
    outcome: [item.liCaseNo ? `LI ${item.liCaseNo}` : '', item.reference ? `Tahasildar letter ${item.reference}` : ''].filter(Boolean).join(' · '),
    ...(item.incomingLetterId ? { incomingLetterId: item.incomingLetterId } : {}), updatedAt: now,
  };
  const ended = item.doneOn ?? '';
  transaction.set(deskRow(uid, item.id, ''), {
    ...base, title: 'Demarcation', calendarTitle: `${demarcationLabel(item)}${item.sl ? ` · ${slLabel(item)}` : ''}`.slice(0, 100),
    scheduled: item.date, due: '', completed: ended, time: item.time, dateKind: 'event', demarcationStep: 'day',
  }, { merge: true });
  const received = validDate(item.received) ? item.received : item.createdAt.slice(0, 10);
  const fixBy = plusDays(received, 2) < item.date ? plusDays(received, 2) : item.date;
  transaction.set(deskRow(uid, item.id, '-date'), {
    ...base, title: `Fix the date · ${name}`, scheduled: '', due: fixBy, demarcationStep: 'date',
    completed: item.dateFixed ? item.dateFixedOn || item.updatedAt.slice(0, 10) : ended,
  }, { merge: true });
  transaction.set(deskRow(uid, item.id, '-police'), {
    ...base, title: `Police intimation · ${name}`, scheduled: '', due: plusDays(item.date, -1), demarcationStep: 'police',
    completed: item.policeLetter?.date || ended,
  }, { merge: true });
  const notices = item.noticeLetter && item.tenantsLetter ? [item.noticeLetter.date, item.tenantsLetter.date].sort()[1] : '';
  transaction.set(deskRow(uid, item.id, '-notices'), {
    ...base, title: `Notices to party and boundary tenants · ${name}`, scheduled: plusDays(item.date, -7), due: plusDays(item.date, -2),
    demarcationStep: 'notices', completed: notices || ended,
  }, { merge: true });
  if (item.doneOn) transaction.set(deskRow(uid, item.id, '-upload'), {
    ...base, title: `Upload report on portal · ${name}`, scheduled: '', due: plusDays(item.doneOn, 3), demarcationStep: 'upload',
    completed: item.uploadedOn ?? '',
  }, { merge: true });
  else transaction.delete(deskRow(uid, item.id, '-upload'));
}

/** A letter issued (or cancelled: null) for one step, with its history line. */
export function withLetter(item: Demarcation, step: LetterStep, letter: StepLetter | null, event: HistoryEvent): Demarcation {
  const previous = item[letterField(step)];
  const detail = letter ? letter.number ? `${letter.number}/${letter.year}` : letter.date : previous?.number ? `${previous.number}/${previous.year}` : '';
  return { ...item, [letterField(step)]: letter, history: log(item, { event, step, detail }), updatedAt: new Date().toISOString() };
}

const clean = (details: DemarcationDetails): DemarcationDetails => ({
  ...details, reference: details.reference.trim(), applicant: details.applicant.trim(), village: details.village.trim(),
  khata: details.khata.trim(), plot: details.plot.trim(), time: /^\d{2}:\d{2}$/.test(details.time) ? details.time : '',
  liCaseNo: details.liCaseNo?.trim() ?? '', applicantAddress: details.applicantAddress?.trim() ?? '', area: details.area?.trim() ?? '',
  kisam: details.kisam?.trim() ?? '', boundaryTenants: tenantList(details).join('\n'),
});

/**
 * Step ①: a case from the Tahasildar's letter, with the next SL number (or the one typed); its date and step tasks go
 * into the Office Desk at once.
 */
export function startDemarcation(uid: string, id: string, details: DemarcationDetails, sl?: number) {
  const fields = clean(details);
  if (!validDate(fields.tahasildarDate)) throw new Error('Enter the date the Tahasildar fixed.');
  if (!fields.village) throw new Error('Enter the village.');
  if (sl !== undefined && (!Number.isSafeInteger(sl) || sl < 1)) throw new Error('The SL number must be a whole number.');
  return runTransaction(db, async transaction => {
    check(uid);
    const ref = doc(cases(uid), id);
    const stored = await transaction.get(ref);
    if (stored.exists()) return { ...stored.data(), id } as Demarcation;
    const year = indiaToday().slice(0, 4);
    const counter = await transaction.get(serials(uid, year));
    const last = counter.exists() ? Number(counter.get('lastSl')) || 0 : 0;
    const now = new Date().toISOString();
    const item: Demarcation = { ...fields, id, sl: sl ?? last + 1, slYear: year, date: fields.tahasildarDate, dateFixed: false,
      history: [{ at: now, event: 'started' }], createdAt: now, updatedAt: now };
    if (!item.incomingLetterId) delete item.incomingLetterId;
    transaction.set(serials(uid, year), { lastSl: Math.max(last, item.sl as number) });
    transaction.set(ref, item);
    writeCaseRows(transaction, uid, item);
    return item;
  });
}

/** Cases started before SL numbers: numbered in the order they were started, in the year they were started. */
export function assignMissingSerials(uid: string, rows: Demarcation[]) {
  const missing = rows.filter(item => !item.sl).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!missing.length) return Promise.resolve(0);
  return runTransaction(db, async transaction => {
    check(uid);
    const years = [...new Set(missing.map(item => item.createdAt.slice(0, 4)))];
    const fresh = await Promise.all(missing.map(item => transaction.get(doc(cases(uid), item.id))));
    const counters = await Promise.all(years.map(year => transaction.get(serials(uid, year))));
    const last = new Map(years.map((year, index) => [year, counters[index].exists() ? Number(counters[index].get('lastSl')) || 0 : 0]));
    let count = 0;
    missing.forEach((item, index) => {
      if (!fresh[index].exists() || fresh[index].get('sl')) return;
      const year = item.createdAt.slice(0, 4);
      const sl = (last.get(year) ?? 0) + 1;
      last.set(year, sl);
      const next = { ...(fresh[index].data() as Demarcation), id: item.id, sl, slYear: year };
      transaction.set(doc(cases(uid), item.id), next);
      writeCaseRows(transaction, uid, next);
      count += 1;
    });
    last.forEach((value, year) => transaction.set(serials(uid, year), { lastSl: value }));
    return count;
  });
}

/** Corrects or completes the case's details (LI number, party, land, boundary tenants). */
export function updateDemarcationDetails(uid: string, item: Demarcation, details: EditableDetails) {
  const trimmed = Object.fromEntries(Object.entries(details).map(([key, value]) => [key, key === 'boundaryTenants'
    ? tenantList({ boundaryTenants: value }).join('\n') : (value ?? '').trim()]));
  return runTransaction(db, async transaction => {
    check(uid);
    const next: Demarcation = { ...item, ...trimmed, history: log(item, { event: 'edited' }), updatedAt: new Date().toISOString() };
    if (!next.village) throw new Error('Enter the village.');
    transaction.set(doc(cases(uid), item.id), next);
    writeCaseRows(transaction, uid, next);
  });
}

/** The land schedule in the application was checked against the record (null: not yet). */
export function setLandChecked(uid: string, item: Demarcation, on: string | null) {
  return runTransaction(db, async transaction => {
    check(uid);
    const next: Demarcation = { ...item, updatedAt: new Date().toISOString() };
    if (on) { next.landChecked = on; next.history = log(item, { event: 'land-checked', detail: on }); } else delete next.landChecked;
    transaction.set(doc(cases(uid), item.id), next);
  });
}

/**
 * Step ②: the date is kept or changed (or the field day was adjourned). A changed date after letters went means those letters
 * gave the old date: they are kept as earlier letters and the steps are open again.
 */
export function fixDemarcationDate(uid: string, item: Demarcation, date: string, time: string, reason = '', adjourned = false) {
  if (!validDate(date)) throw new Error('Enter the demarcation date.');
  const changed = date !== item.date || (time || '') !== (item.time || '');
  return runTransaction(db, async transaction => {
    check(uid);
    const earlier = [...(item.earlierLetters ?? [])];
    if (changed) for (const step of letterSteps) {
      const letter = item[letterField(step)];
      if (letter) earlier.push({ ...letter, step, forDate: item.date });
    }
    const event: HistoryEvent = adjourned ? 'adjourned' : changed ? 'date-changed' : 'date-kept';
    const next: Demarcation = { ...item, date, time: /^\d{2}:\d{2}$/.test(time) ? time : '', dateFixed: true,
      dateFixedOn: item.dateFixed && item.dateFixedOn ? item.dateFixedOn : indiaToday(), updatedAt: new Date().toISOString(),
      history: log(item, { event, detail: [changed ? `${item.date} → ${date}` : date, reason.trim()].filter(Boolean).join(' · ') }),
      ...(changed ? { policeLetter: null, noticeLetter: null, tenantsLetter: null, earlierLetters: earlier, changeReason: reason.trim() || item.changeReason || '' } : {}) };
    transaction.set(doc(cases(uid), item.id), next);
    writeCaseRows(transaction, uid, next);
    return { changed, resend: changed && earlier.length > (item.earlierLetters?.length ?? 0) };
  });
}

/** Step ⑤: the field day — done on the spot (the preprinted report is signed there), or not possible, with the reason. */
export function markDemarcationDone(uid: string, item: Demarcation, doneOn: string, result: 'done' | 'not-possible' = 'done', note = '') {
  if (!validDate(doneOn)) throw new Error('Enter the date.');
  if (result === 'not-possible' && !note.trim()) throw new Error('Enter why it could not be done.');
  return runTransaction(db, async transaction => {
    check(uid);
    const next: Demarcation = { ...item, doneOn, result, resultNote: note.trim(), updatedAt: new Date().toISOString(),
      history: log(item, { event: result === 'done' ? 'done' : 'not-possible', detail: [doneOn, note.trim()].filter(Boolean).join(' · ') }) };
    transaction.set(doc(cases(uid), item.id), next);
    writeCaseRows(transaction, uid, next);
  });
}

/** Step ⑥: the report is on the portal; the case closes and the Tahasildar's letter is marked done. */
export function markDemarcationUploaded(uid: string, item: Demarcation, uploadedOn: string, portalRef: string) {
  if (!validDate(uploadedOn)) throw new Error('Enter the upload date.');
  return runTransaction(db, async transaction => {
    check(uid);
    const inward = item.incomingLetterId ? doc(db, 'users', uid, 'workDesk', `incoming-${item.incomingLetterId}`) : undefined;
    const inwardRow = inward ? await transaction.get(inward) : undefined;
    const next: Demarcation = { ...item, uploadedOn, portalRef: portalRef.trim(), updatedAt: new Date().toISOString(),
      history: log(item, { event: 'uploaded', detail: [uploadedOn, portalRef.trim()].filter(Boolean).join(' · ') }) };
    transaction.set(doc(cases(uid), item.id), next);
    writeCaseRows(transaction, uid, next);
    if (inward && inwardRow?.exists() && !inwardRow.get('completed')) {
      transaction.update(inward, { completed: uploadedOn, completedBy: `demarcation-${item.id}`, updatedAt: new Date().toISOString() });
    }
  });
}

/** Undoes step ⑤ or ⑥ pressed by mistake. */
export function reopenDemarcationStep(uid: string, item: Demarcation, step: 5 | 6) {
  return runTransaction(db, async transaction => {
    check(uid);
    const next: Demarcation = { ...item, updatedAt: new Date().toISOString(), history: log(item, { event: 'reopened', detail: step === 5 ? 'field day' : 'upload' }) };
    if (step === 5) { delete next.doneOn; delete next.result; delete next.resultNote; }
    delete next.uploadedOn; delete next.portalRef;
    transaction.set(doc(cases(uid), item.id), next);
    writeCaseRows(transaction, uid, next);
  });
}

/** Removes a case started by mistake, with its Office Desk rows. Letters issued for it stay in the register. */
export async function deleteDemarcation(uid: string, item: Demarcation) {
  check(uid);
  await Promise.all(rowSuffixes.map(suffix => deleteDoc(deskRow(uid, item.id, suffix))));
  await deleteDoc(doc(cases(uid), item.id));
}

/** Steps ③ and ④ for a letter sent without a Dispatch number from the app (handwritten, or by phone and message). */
export function markStepSentOutside(uid: string, item: Demarcation, step: LetterStep, date: string) {
  if (!validDate(date)) throw new Error('Enter the date it was sent.');
  return runTransaction(db, async transaction => {
    check(uid);
    const next = withLetter(item, step, { year: '', number: 0, date }, 'sent-outside');
    transaction.set(doc(cases(uid), item.id), next);
    writeCaseRows(transaction, uid, next);
  });
}

/** Opens a letter step again ("sent another way" pressed by mistake). An issued letter is cancelled in Dispatch instead. */
export function clearStepLetter(uid: string, item: Demarcation, step: LetterStep) {
  return runTransaction(db, async transaction => {
    check(uid);
    const next = withLetter(item, step, null, 'letter-cancelled');
    transaction.set(doc(cases(uid), item.id), next);
    writeCaseRows(transaction, uid, next);
  });
}
