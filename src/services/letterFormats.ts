import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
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

/** Letter types to start from; the RI can name any other. */
export const suggestedFormatNames = {
  en: ['Demarcation notice', 'Police protection request', 'Birth enquiry report', 'Death enquiry report', 'Report to Tahasildar', 'Encroachment report'],
  or: ['ସୀମା ନିର୍ଦ୍ଧାରଣ ନୋଟିସ', 'ପୋଲିସ ସୁରକ୍ଷା ଅନୁରୋଧ', 'ଜନ୍ମ ତଦନ୍ତ ପ୍ରତିବେଦନ', 'ମୃତ୍ୟୁ ତଦନ୍ତ ପ୍ରତିବେଦନ', 'ତହସିଲଦାରଙ୍କୁ ପ୍ରତିବେଦନ', 'ଜବରଦଖଲ ପ୍ରତିବେଦନ'],
};

/** Which format each demarcation letter is written from: a saved format's id, or 'standard' for the app's own letter. */
export type DemarcationFormats = Partial<Record<'police' | 'notice' | 'tenants', string>>;
const demarcationChoice = (uid: string) => doc(db, 'users', uid, 'preferences', 'demarcationFormats');

export function watchDemarcationFormats(uid: string, receive: (choice: DemarcationFormats) => void, fail: (error: Error) => void) {
  return onSnapshot(demarcationChoice(uid), snapshot => receive((snapshot.data()?.formats ?? {}) as DemarcationFormats), fail);
}

export function chooseDemarcationFormat(uid: string, step: 'police' | 'notice' | 'tenants', formatId: string) {
  return setDoc(demarcationChoice(uid), { formats: { [step]: formatId }, savedAt: new Date().toISOString() }, { merge: true });
}
