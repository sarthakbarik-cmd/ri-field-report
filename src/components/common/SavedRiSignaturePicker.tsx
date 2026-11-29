import { useEffect, useState } from 'react';
import { signatureLanguages, watchProfileSignature } from '../../services/profileSignatures';
import type { SignatureLanguage } from '../../services/profileSignatures';

export function SavedRiSignaturePicker({ uid, defaultLanguage, applied, onApply }: {
  uid: string; defaultLanguage: SignatureLanguage; applied?: string; onApply: (image: string) => void;
}) {
  const [choice, setChoice] = useState<SignatureLanguage>();
  const [images, setImages] = useState<Partial<Record<SignatureLanguage, string>>>({});
  const [error, setError] = useState('');
  const language = choice ?? defaultLanguage;
  const image = images[language];

  useEffect(() => {
    const stops = (['en', 'or'] as const).map(slot => watchProfileSignature(uid, slot,
      value => setImages(previous => ({ ...previous, [slot]: value })),
      () => setError('Could not load the saved RI signatures.')));
    return () => stops.forEach(stop => stop());
  }, [uid]);

  return <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 print:hidden">
    <label className="block text-sm font-medium">Saved RI signature
      <select className="ml-2 rounded border border-slate-300 p-1" value={language}
        onChange={event => setChoice(event.target.value as SignatureLanguage)}>
        {Object.entries(signatureLanguages).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select>
    </label>
    {image ? <img src={image} alt="Selected RI signature" className="h-12 max-w-full object-contain" />
      : <p className="text-xs">{error || 'Add a signature for this language in Profile Settings.'}</p>}
    <button type="button" disabled={!image || image === applied} className="mr-3 text-sm text-indigo-800 underline disabled:opacity-50"
      onClick={() => { if (image) onApply(image); }}>{image && image === applied ? 'Signature applied' : 'Apply to this report'}</button>
    {applied && <button type="button" className="text-sm text-slate-700 underline" onClick={() => onApply('')}>Clear from this report</button>}
  </section>;
}
