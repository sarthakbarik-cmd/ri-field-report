import { useState, type ReactNode } from 'react';
import { printIncomingText } from '../../utils/incomingPrint';

/** Opens a received letter: its Drive file for older letters, otherwise a print of its text copy. */
export function IncomingLetterLink({ uid, id, url, className, children }: {
  uid?: string; id?: string; url?: string; className?: string; children: ReactNode;
}) {
  const [error, setError] = useState('');
  if (url) return <a className={className} href={url} target="_blank" rel="noreferrer">{children}</a>;
  if (!uid || !id) return null;
  return <>
    <button type="button" className={className} onClick={() => {
      setError('');
      void printIncomingText(uid, id).catch(failure => setError(failure instanceof Error ? failure.message : String(failure)));
    }}>{children}</button>
    {error && <span role="alert" className="block text-xs text-rose-800">{error}</span>}
  </>;
}
