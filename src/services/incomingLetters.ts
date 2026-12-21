import { collection, doc, getDoc, onSnapshot, runTransaction } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth, db } from '../lib/firebase';
import { cleanLetterDates, letterDateLabel } from './dispatchRegister';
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

/** A meeting, hearing or report date Gemini found in a letter, offered for the calendar. */
export type ReadingEvent = { date: string; time: string; kind: 'event' | 'reminder'; title: string; place: string };
/** What Gemini read from a letter: register fields only (no transcription is kept). */
export type IncomingReading = Omit<IncomingDetails, 'received' | 'nextStep'> & {
  summary: string; language: 'or' | 'en' | 'mixed'; pages: number; unclear: boolean; events: ReadingEvent[];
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
  /** Meetings, hearings and other dates the letter fixes; each is also a calendar row. */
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
export async function saveIncoming(uid: string, id: string, details: IncomingDetails, reading: { summary?: string; unclear?: boolean },
  lastPaperNumber: number | null, dates: LetterDate[] = []) {
  if (!details.sender.trim() || !details.subject.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(details.received)) {
    throw new Error('Enter the sender, subject and received date.');
  }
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
    const record: IncomingLetter = {
      ...clean, id, inward: { year, number: last + 1 }, savedAt: new Date().toISOString(),
      summary: reading.summary?.trim() ?? '', textSource: 'none', textLength: 0, unclear: Boolean(reading.unclear),
    };
    const fixed = cleanLetterDates(dates);
    if (fixed.length) record.dates = fixed;
    transaction.set(counterRef, { lastNumber: last + 1 });
    transaction.set(ref, record);
    if (clean.due) transaction.set(doc(db, 'users', uid, 'workDesk', `incoming-${id}`), {
      kind: 'task', title: clean.subject, citizen: '', village: '', outcome: '',
      visit: '', scheduled: '', due: clean.due, completed: '', incomingLetterId: id,
    });
    // Each date in the letter is its own calendar row (and so reaches the linked calendar app).
    for (const item of fixed) transaction.set(doc(db, 'users', uid, 'workDesk', `incoming-${id}-date-${item.id}`), {
      kind: 'task', title: item.title, calendarTitle: letterDateLabel(item).slice(0, 100), citizen: '', village: item.place,
      outcome: item.kind === 'reminder' ? 'Reminder' : 'Event', visit: '', scheduled: item.date, due: '', completed: '',
      time: item.time, place: item.place, dateKind: item.kind, incomingLetterId: id, updatedAt: new Date().toISOString(),
    });
    return record;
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

type ReadRequest = { mimeType: string; base64: string; categories?: string[] }
  | { kind: 'outgoing' | 'format'; text: string; categories?: string[] };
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

/** What Gemini read from a letter the RI pasted to send: To, Subject, Reference and a category. */
export type OutgoingReading = { recipient: string; subject: string; reference: string; category: string; language: 'or' | 'en' | 'mixed' };
/** Words Gemini thinks change from letter to letter, for making a format. */
export type BlankSuggestion = { text: string; label: string; kind: 'text' | 'date' | 'time' };

export async function readOutgoingWithGemini(text: string, categories: string[]) {
  try {
    return (await readLetter({ kind: 'outgoing', text: text.slice(0, 40_000), categories: categories.slice(0, 60) })).data as OutgoingReading;
  } catch (error) {
    throw readingError(error);
  }
}

export async function suggestBlanksWithGemini(text: string) {
  try {
    return ((await readLetter({ kind: 'format', text: text.slice(0, 40_000) })).data as { blanks: BlankSuggestion[] }).blanks ?? [];
  } catch (error) {
    throw readingError(error);
  }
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
