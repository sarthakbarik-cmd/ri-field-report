import { collection, doc, onSnapshot, runTransaction } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export type IncomingDetails = {
  sender: string;
  reference: string;
  subject: string;
  letterDate: string;
  received: string;
  due: string;
  nextStep: string;
  filename: string;
};

export type IncomingLetter = IncomingDetails & {
  id: string;
  fileHash: string;
  account: string;
  driveFileId?: string;
  file?: { id: string; name: string; url: string; driveId: string; account: string; provider?: 'google-drive' };
};

const incoming = (uid: string) => collection(db, 'users', uid, 'incomingLetters');
const checkAccount = (uid: string) => {
  if (auth.currentUser?.uid !== uid) throw new Error('The signed-in RI account changed.');
};

export function watchIncoming(uid: string, onRows: (rows: IncomingLetter[]) => void, onError: (error: Error) => void) {
  return onSnapshot(incoming(uid), snapshot => onRows(snapshot.docs.map(item => ({ ...item.data(), id: item.id } as IncomingLetter))
    .sort((a, b) => b.received.localeCompare(a.received))), onError);
}

export async function queueIncoming(uid: string, record: IncomingLetter) {
  const ref = doc(incoming(uid), record.id);
  return runTransaction(db, async transaction => {
    checkAccount(uid);
    const stored = await transaction.get(ref);
    if (stored.exists()) {
      const previous = stored.data() as IncomingLetter;
      if (previous.fileHash !== record.fileHash || previous.account !== record.account) {
        throw new Error('Select the original PDF and the same storage account to retry.');
      }
      return previous;
    }
    transaction.set(ref, record);
    return record;
  });
}

export async function finishIncoming(uid: string, record: IncomingLetter, file: NonNullable<IncomingLetter['file']>) {
  const ref = doc(incoming(uid), record.id);
  await runTransaction(db, async transaction => {
    checkAccount(uid);
    const item = await transaction.get(ref);
    if (!item.exists() || item.get('account') !== file.account) throw new Error('The pending letter could not be matched to this storage account.');
    if (item.get('file')) return;
    if (item.get('driveFileId') && item.get('driveFileId') !== file.id) throw new Error('The uploaded file does not match the reserved Drive ID.');
    transaction.update(ref, { file, filedAt: new Date().toISOString() });
    if (record.due) transaction.set(doc(db, 'users', uid, 'workDesk', `incoming-${record.id}`), {
      kind: 'task', title: record.subject, citizen: '', village: '', outcome: record.nextStep,
      visit: '', scheduled: '', due: record.due, completed: '', incomingLetterId: record.id, incomingFileUrl: file.url,
    });
  });
}

export async function incomingFileHash(file: File) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

export function incomingFilename(value: string) {
  const title = value.trim().replace(/\.pdf$/i, '').replace(/["*:<>?\/\\|\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').slice(0, 100);
  return `${title || 'Incoming letter'}.pdf`;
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
  return wanted ? rows.filter(row => row.file && key(row.reference) === wanted &&
    (!letterDate || !row.letterDate || row.letterDate === letterDate)) : [];
}
