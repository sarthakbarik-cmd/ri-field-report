import { useState, type ReactNode } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { printIncomingText } from '../../utils/incomingPrint';

/** Opens a received letter: its scan in Google Drive when it has one (or an older Drive file), otherwise a print of its text copy. */
export function IncomingLetterLink({ uid, id, url, className, children }: {
  uid?: string; id?: string; url?: string; className?: string; children: ReactNode;
}) {
  const [error, setError] = useState('');
  if (url) return <a className={className} href={url} target="_blank" rel="noreferrer">{children}</a>;
  if (!uid || !id) return null;
  return <>
    <button type="button" className={className} onClick={() => {
      setError('');
      void getDoc(doc(db, 'users', uid, 'incomingLetters', id)).then(snapshot => {
        const scan = snapshot.get('scan') as { url?: string; shared?: boolean } | undefined;
        // (window.open with "noopener" always returns null, so the opener is cleared by hand.)
        const tab = scan?.shared && scan.url ? window.open(scan.url, '_blank') : null;
        if (tab) { tab.opener = null; return; }
        return printIncomingText(uid, id);
      }).catch(failure => setError(failure instanceof Error ? failure.message : String(failure)));
    }}>{children}</button>
    {error && <span role="alert" className="block text-xs text-rose-800">{error}</span>}
  </>;
}
