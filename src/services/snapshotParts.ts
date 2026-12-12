import { doc } from 'firebase/firestore';
import type { DocumentReference, Transaction } from 'firebase/firestore';

// Odia text is up to 3 bytes per character; 250,000 characters stays well under Firestore's 1 MiB document limit.
const partSize = 250_000;
export const maxSnapshotLength = 4_000_000;

/** Writes an issued page (HTML) as files/snapshot-<rev>-<n> and returns how many parts it took. */
export function writeSnapshotParts(transaction: Transaction, ref: DocumentReference, rev: number, html: string) {
  if (!html.trim()) throw new Error('The report page is empty.');
  if (html.length > maxSnapshotLength) throw new Error('The report page is too large to save.');
  const parts = Math.ceil(html.length / partSize);
  for (let index = 0; index < parts; index++) {
    transaction.set(doc(ref, 'files', `snapshot-${rev}-${index}`), { text: html.slice(index * partSize, (index + 1) * partSize) });
  }
  return parts;
}
