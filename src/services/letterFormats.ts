import { collection, deleteDoc, doc, increment, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { FormatField } from '../utils/formatBlanks';

/** A letter format the RI made from one of their letters: its text with {{blanks}}, and what each blank is. */
export interface LetterFormat {
  id: string;
  /** The letter type, e.g. "Police protection request". */
  name: string;
  language: 'en' | 'or';
  text: string;
  fields: FormatField[];
  savedAt: string;
  /** The category it belongs to (e.g. "Demarcation"); English and Odia formats of one name in a category are two versions of it. */
  category?: string;
  /** The letter it was made from, as shown in the Formats tab ("Outward 214/2026", "Inward 45/2026"). */
  madeFrom?: string;
  /** How many issued letters used it, and when last. */
  uses?: number;
  lastUsed?: string;
}

const formats = (uid: string) => collection(db, 'users', uid, 'letterFormats');

export function watchLetterFormats(uid: string, receive: (rows: LetterFormat[]) => void, fail: (error: Error) => void) {
  return onSnapshot(formats(uid), snapshot =>
    receive(snapshot.docs.map(item => item.data() as LetterFormat).sort((a, b) => a.name.localeCompare(b.name))), fail);
}

export function saveLetterFormat(uid: string, format: LetterFormat) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('You are offline. The format was not saved. Reconnect and try again.');
  return setDoc(doc(formats(uid), format.id), format);
}

export function deleteLetterFormat(uid: string, id: string) {
  return deleteDoc(doc(formats(uid), id));
}

/** Renames a format or moves it to another category. */
export function updateFormatDetails(uid: string, format: LetterFormat, details: { name: string; category: string }) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('You are offline. Nothing was changed. Reconnect and try again.');
  return setDoc(doc(formats(uid), format.id), { name: details.name.trim(), category: details.category.trim(), savedAt: new Date().toISOString() }, { merge: true });
}

/** Counts a letter issued from a format. */
export function recordFormatUse(uid: string, formatId: string) {
  return setDoc(doc(formats(uid), formatId), { uses: increment(1), lastUsed: new Date().toISOString() }, { merge: true });
}

/** Categories in use, for the category boxes: from formats and letters, most used first. */
export function knownCategories(...lists: (string | undefined)[][]) {
  const counts = new Map<string, number>();
  for (const value of lists.flat()) {
    const name = value?.trim();
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
}

/** Which format each demarcation letter is written from: a saved format's id, or 'standard' for the app's own letter. */
export type DemarcationFormats = Partial<Record<'police' | 'notice' | 'tenants', string>>;
const demarcationChoice = (uid: string) => doc(db, 'users', uid, 'preferences', 'demarcationFormats');

export function watchDemarcationFormats(uid: string, receive: (choice: DemarcationFormats) => void, fail: (error: Error) => void) {
  return onSnapshot(demarcationChoice(uid), snapshot => receive((snapshot.data()?.formats ?? {}) as DemarcationFormats), fail);
}

export function chooseDemarcationFormat(uid: string, step: 'police' | 'notice' | 'tenants', formatId: string) {
  return setDoc(demarcationChoice(uid), { formats: { [step]: formatId }, savedAt: new Date().toISOString() }, { merge: true });
}
