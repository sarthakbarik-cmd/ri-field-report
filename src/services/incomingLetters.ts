import { collection, doc, getDoc, onSnapshot, runTransaction, writeBatch } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth, db } from '../lib/firebase';
import type { LetterDate } from './dispatchRegister';

export type IncomingDetails = {
  sender: string;
  reference: string;
  subject: string;
  letterDate: string;
  received: string;
  due: string;
  /** Only on letters filed before 3f (Gemini no longer suggests a next action). */
  nextStep?: string;
  /** What the letter is about, for filing (shared with outgoing letters and formats). */
  category?: string;
};

/** What Gemini read from a letter: register fields only (no transcription is kept). */
export type IncomingReading = Omit<IncomingDetails, 'received' | 'nextStep'> & {
  summary: string; language: 'or' | 'en' | 'mixed'; pages: number; unclear: boolean;
};

export type IncomingLetter = IncomingDetails & {
  id: string;
  /** Inward number in the yearly incoming series, written on the paper letter. */
  inward?: { year: string; number: number };
  savedAt?: string;
  summary?: string;
  /** How the text copy was made: letters filed from 3f on have none ('none'); the Drive scan is their copy. */
  textSource?: 'gemini' | 'typed' | 'none';
  textLength?: number;
  unclear?: boolean;
  /** The due date was set by the app (7 working days). On every letter saved with the Letters form; missing on older ones. */
  dueAuto?: boolean;
  /** For information only: no due date, done from the start. */
  infoOnly?: boolean;
  /** Marked done by the RI on this date (a reply or a finished case makes a letter done without this). */
  doneOn?: string;
  /** Older letters: meetings, hearings and other dates the letter fixes; each is also a calendar row. */
  dates?: LetterDate[];
  // Letters filed in Google Drive before text copies.
  filename?: string;
  fileHash?: string;
  account?: string;
  driveFileId?: string;
  file?: { id: string; name: string; url: string; driveId: string; account: string; provider?: 'google-drive' };
  /** The scan in the RI's Google Drive (3e): opens with its link, without sign-in, while shared. */
  scan?: { fileId: string; url: string; name: string; mimeType: string; size: number; shared: boolean; savedAt: string };
};

export const MAX_INCOMING_TEXT = 60_000;
const incoming = (uid: string) => collection(db, 'users', uid, 'incomingLetters');
const textRef = (uid: string, id: string) => doc(incoming(uid), id, 'files', 'text');
const inwardYear = (uid: string, year: string) => doc(db, 'users', uid, 'incomingYears', year);
const checkAccount = (uid: string) => {
  if (auth.currentUser?.uid !== uid) throw new Error('The signed-in RI account changed.');
};

export function watchIncoming(uid: string, onRows: (rows: IncomingLetter[]) => void, onError: (error: Error) => void) {
  return onSnapshot(incoming(uid), snapshot => onRows(snapshot.docs.map(item => ({ ...item.data(), id: item.id } as IncomingLetter))
    .sort((a, b) => b.received.localeCompare(a.received) || (b.inward?.number ?? 0) - (a.inward?.number ?? 0))), onError);
}

export const isFiled = (row: IncomingLetter) => Boolean(row.inward || row.file);
export const inwardLabel = (row: Pick<IncomingLetter, 'inward'>) => row.inward ? `${row.inward.number}/${row.inward.year}` : '';

/** Whether the first letter of this year still needs the last number of the paper inward register. */
export async function needsPaperInward(uid: string, year: string) {
  return !(await getDoc(inwardYear(uid, year))).exists();
}

/**
 * Saves a received letter with the next inward number. No text copy is kept: the scan goes to Google Drive.
 * Saving twice with the same id returns the first save.
 */
export async function saveIncoming(uid: string, id: string, details: IncomingDetails, extra: { summary?: string; unclear?: boolean; dueAuto: boolean; infoOnly: boolean; today: string },
  lastPaperNumber: number | null) {
  if (!details.sender.trim() || !details.subject.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(details.received)) {
    throw new Error('Enter the sender, subject and received date.');
  }
  if (!extra.infoOnly && !/^\d{4}-\d{2}-\d{2}$/.test(details.due)) throw new Error('Enter the due date, or tick "For information only".');
  const year = details.received.slice(0, 4);
  const ref = doc(incoming(uid), id);
  const counterRef = inwardYear(uid, year);
  return runTransaction(db, async transaction => {
    checkAccount(uid);
    const stored = await transaction.get(ref);
    if (stored.exists()) return { ...stored.data(), id } as IncomingLetter;
    const counter = await transaction.get(counterRef);
    const last = counter.exists() ? counter.get('lastNumber') : lastPaperNumber;
    if (!Number.isSafeInteger(last) || last < 0) throw new Error('Enter the last number in the paper inward register, or 0 for a new series.');
    const clean = Object.fromEntries(Object.entries(details).filter(([key, value]) => key !== 'nextStep' && value !== undefined)
      .map(([key, value]) => [key, String(value).trim()])) as IncomingDetails;
    if (extra.infoOnly) clean.due = '';
    const record: IncomingLetter = {
      ...clean, id, inward: { year, number: last + 1 }, savedAt: new Date().toISOString(),
      summary: extra.summary?.trim() ?? '', textSource: 'none', textLength: 0, unclear: Boolean(extra.unclear),
      dueAuto: extra.dueAuto && !extra.infoOnly, ...(extra.infoOnly ? { infoOnly: true, doneOn: extra.today } : {}),
    };
    transaction.set(counterRef, { lastNumber: last + 1 });
    transaction.set(ref, record);
    if (clean.due) transaction.set(dueRow(uid, id), dueTask(record, clean.due));
    return record;
  });
}

/** The letter's calendar row: its due date, and whether the work is done. */
const dueRow = (uid: string, id: string) => doc(db, 'users', uid, 'workDesk', `incoming-${id}`);
const dueTask = (letter: Pick<IncomingLetter, 'id' | 'subject'>, due: string) => ({
  kind: 'task', title: letter.subject, citizen: '', village: '', outcome: '',
  visit: '', scheduled: '', due, completed: '', incomingLetterId: letter.id,
});

/** Mark done (a date) or Undo (''): the letter and its calendar row change together. */
export function setIncomingDone(uid: string, id: string, doneOn: string) {
  return runTransaction(db, async transaction => {
    checkAccount(uid);
    const ref = doc(incoming(uid), id);
    const letter = await transaction.get(ref);
    const row = await transaction.get(dueRow(uid, id));
    if (!letter.exists()) throw new Error('This letter is unavailable.');
    transaction.update(ref, { doneOn, infoOnly: false });
    if (row.exists()) transaction.update(row.ref, { completed: doneOn, completedBy: doneOn ? 'marked' : '', updatedAt: new Date().toISOString() });
  });
}

/** Marks several older letters done together. */
export async function markIncomingDone(uid: string, letters: { id: string; hasRow: boolean }[], doneOn: string) {
  checkAccount(uid);
  for (let from = 0; from < letters.length; from += 200) {
    const batch = writeBatch(db);
    for (const { id, hasRow } of letters.slice(from, from + 200)) {
      batch.update(doc(incoming(uid), id), { doneOn });
      if (hasRow) batch.update(dueRow(uid, id), { completed: doneOn, completedBy: 'marked', updatedAt: new Date().toISOString() });
    }
    await batch.commit();
  }
}

/** Changes a letter's due date after filing; the calendar follows. */
export function changeIncomingDue(uid: string, id: string, due: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('Enter the due date.');
  return runTransaction(db, async transaction => {
    checkAccount(uid);
    const ref = doc(incoming(uid), id);
    const letter = await transaction.get(ref);
    const rowRef = dueRow(uid, id);
    const row = await transaction.get(rowRef);
    if (!letter.exists()) throw new Error('This letter is unavailable.');
    transaction.update(ref, { due, ...(letter.get('dueAuto') ? { dueAuto: false } : {}) });
    if (row.exists()) transaction.update(rowRef, { due, updatedAt: new Date().toISOString() });
    else transaction.set(rowRef, dueTask({ id, subject: String(letter.get('subject') ?? '') }, due));
  });
}

/** Corrects the text copy later; the register keeps a note that it was edited. */
export async function updateIncomingText(uid: string, row: IncomingLetter, text: string) {
  const clean = text.trim();
  if (clean.length > MAX_INCOMING_TEXT) throw new Error('The text copy is too long to save.');
  const ref = doc(incoming(uid), row.id);
  return runTransaction(db, async transaction => {
    checkAccount(uid);
    if (!(await transaction.get(ref)).exists()) throw new Error('This letter is unavailable.');
    transaction.set(textRef(uid, row.id), { text: clean, editedAt: new Date().toISOString() });
    transaction.update(ref, { textLength: clean.length, unclear: clean.includes('[unclear]'), textEditedAt: new Date().toISOString() });
  });
}

export async function readIncomingText(uid: string, id: string) {
  const snapshot = await getDoc(textRef(uid, id));
  return (snapshot.get('text') as string | undefined) ?? '';
}

export async function readIncomingLetter(uid: string, id: string) {
  const snapshot = await getDoc(doc(incoming(uid), id));
  return snapshot.exists() ? { ...snapshot.data(), id } as IncomingLetter : undefined;
}

/** A Drive upload started before text copies that never finished: close it with an inward number and no copy. */
export function closePendingDriveLetter(uid: string, row: IncomingLetter, lastPaperNumber: number | null) {
  const ref = doc(incoming(uid), row.id);
  const year = row.received.slice(0, 4);
  const counterRef = inwardYear(uid, year);
  return runTransaction(db, async transaction => {
    checkAccount(uid);
    const stored = await transaction.get(ref);
    if (!stored.exists()) throw new Error('This letter is unavailable.');
    if (stored.get('inward') || stored.get('file')) return;
    const counter = await transaction.get(counterRef);
    const last = counter.exists() ? counter.get('lastNumber') : lastPaperNumber;
    if (!Number.isSafeInteger(last) || last < 0) throw new Error('Enter the last number in the paper inward register, or 0 for a new series.');
    transaction.set(counterRef, { lastNumber: last + 1 });
    transaction.update(ref, { inward: { year, number: last + 1 }, textSource: 'none', textLength: 0, savedAt: new Date().toISOString() });
  });
}

type ReadRequest = { mimeType: string; base64: string; categories?: string[] };
const readLetter = httpsCallable<ReadRequest, unknown>(
  getFunctions(app, 'asia-south1'), 'readIncomingLetter', { timeout: 130_000 },
);

/** Gemini's message as a plain error; a function not deployed yet or a server fault says reading is unavailable. */
function readingError(error: unknown) {
  const code = String((error as { code?: string }).code ?? '');
  const message = error instanceof Error ? error.message : String(error);
  if (code === 'functions/not-found' || (code === 'functions/internal' && /^internal$/i.test(message))) {
    return new Error('Letter reading is not available yet. Fill in the details by hand.');
  }
  return new Error(message || 'The letter could not be read. Fill in the details by hand.');
}

/** Asks Gemini (through the app's Cloud Function) to read a letter. The file is not stored. */
export async function readIncomingWithGemini(file: Blob, mimeType: string, categories: string[] = []) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  try {
    return (await readLetter({ mimeType, base64: btoa(binary), categories: categories.slice(0, 60) })).data as IncomingReading & { category?: string };
  } catch (error) {
    throw readingError(error);
  }
}

export function matchIncomingReference(reference: string, rows: IncomingLetter[]) {
  const digits = (input: string) => input.normalize('NFC').toLowerCase().trim()
    .replace(/[୦-୯]/g, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit)));
  const key = (input: string) => digits(input)
    .replace(/^(?:(?:letter|memo|ref(?:erence)?)\s*(?:no\.?|number)?|ପତ୍ର\s*ସଂଖ୍ୟା|ସୂତ୍ର)\s*[:.#-]*\s*/u, '')
    .split(/\s*(?:[,;]\s*|\s+)(?:dated\b|date\s*:|dt\.?\s|ତାରିଖ|ତା\.)/u)[0]
    .replace(/\s+/g, '').replace(/[.,:;]+$/u, '');
  const wanted = key(reference);
  const dated = /(?:dated\b|date\s*:|dt\.?\s|ତାରିଖ|ତା\.)\s*(?:(\d{4})[-./](\d{1,2})[-./](\d{1,2})|(\d{1,2})[-./](\d{1,2})[-./](\d{4}))/u.exec(digits(reference));
  const letterDate = dated ? [dated[1] || dated[6], (dated[2] || dated[5]).padStart(2, '0'), (dated[3] || dated[4]).padStart(2, '0')].join('-') : '';
  return wanted ? rows.filter(row => isFiled(row) && key(row.reference) === wanted &&
    (!letterDate || !row.letterDate || row.letterDate === letterDate)) : [];
}
