import { deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

export type SignatureLanguage = 'en' | 'or';
export const signatureLanguages = { en: 'English', or: 'Odia' } as const;

function signatureRef(uid: string, language: SignatureLanguage) {
  return doc(db, 'users', uid, 'dispatchSignatures', language);
}

export async function readProfileSignature(uid: string, language: SignatureLanguage) {
  const snapshot = await getDoc(signatureRef(uid, language));
  return snapshot.get('image') as string | undefined;
}

export function saveProfileSignature(uid: string, language: SignatureLanguage, image: string) {
  if (!image.startsWith('data:image/png;base64,') || image.length > 850_000) {
    throw new Error('Choose a PNG signature smaller than 620 KB.');
  }
  return setDoc(signatureRef(uid, language), { image, updatedAt: serverTimestamp() });
}

export function removeProfileSignature(uid: string, language: SignatureLanguage) {
  return deleteDoc(signatureRef(uid, language));
}

export function watchProfileSignature(uid: string, language: SignatureLanguage, onValue: (image?: string) => void, onError: (error: Error) => void) {
  return onSnapshot(signatureRef(uid, language), snapshot => onValue(snapshot.get('image')), onError);
}

export async function prepareSignature(file: File) {
  if ((file.type !== 'image/png' && !/\.png$/i.test(file.name)) || file.size > 10_000_000) {
    throw new Error('Choose a PNG signature under 10 MB.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const ratio = Math.min(1, 600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to prepare this signature.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
