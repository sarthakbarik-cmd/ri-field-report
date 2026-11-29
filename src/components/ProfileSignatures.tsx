import { useEffect, useState } from 'react';
import { auth } from '../lib/firebase';
import { prepareSignature, removeProfileSignature, saveProfileSignature, signatureLanguages, watchProfileSignature } from '../services/profileSignatures';
import type { SignatureLanguage } from '../services/profileSignatures';

const slots = ['en', 'or'] as const;

export function ProfileSignatures({ uid }: { uid: string }) {
  const [images, setImages] = useState<Partial<Record<SignatureLanguage, string>>>({});
  const [loaded, setLoaded] = useState<Partial<Record<SignatureLanguage, boolean>>>({});
  const [active, setActive] = useState<SignatureLanguage>();
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const unsubscribers = slots.map(language => watchProfileSignature(uid, language, image => {
      setImages(previous => ({ ...previous, [language]: image }));
      setLoaded(previous => ({ ...previous, [language]: true }));
    }, error => setNotice(error.message)));
    return () => unsubscribers.forEach(stop => stop());
  }, [uid]);

  async function change(language: SignatureLanguage, file?: File) {
    setActive(language);
    setNotice('');
    try {
      const image = file ? await prepareSignature(file) : undefined;
      if (auth.currentUser?.uid !== uid) throw new Error('Sign in again before managing your signatures.');
      if (image) await saveProfileSignature(uid, language, image);
      else await removeProfileSignature(uid, language);
      setNotice(`${signatureLanguages[language]} signature ${image ? 'saved' : 'removed'}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not update the signature.');
    } finally {
      setActive(undefined);
    }
  }

  return <section className="space-y-2 rounded-xl border border-slate-200 p-3" aria-labelledby="profile-signatures">
    <h3 id="profile-signatures" className="font-semibold">Saved RI signatures / ସଞ୍ଚିତ ସ୍ୱାକ୍ଷର</h3>
    <p className="text-xs text-slate-600">Choose a PNG to save or replace a signature for this account.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {slots.map(language => <div key={language} className="space-y-2 rounded-lg border border-slate-200 p-2">
        <label className="block text-sm font-medium">{signatureLanguages[language]} signature
          <input className="mt-1 block w-full text-xs" type="file" accept="image/png,.png"
            disabled={Boolean(active) || !loaded[language]} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void change(language, file);
            }} />
        </label>
        {images[language] ? <><img className="h-12 max-w-full object-contain" src={images[language]} alt={`Saved ${signatureLanguages[language]} signature`} />
          <button className="text-xs text-rose-800 underline" type="button" disabled={Boolean(active)}
            onClick={() => { if (window.confirm(`Remove the saved ${signatureLanguages[language]} signature?`)) void change(language); }}>Remove signature</button></>
          : <p className="text-xs text-slate-600">{loaded[language] ? 'No saved signature' : 'Checking saved signature…'}</p>}
      </div>)}
    </div>
    <p role="status" className="text-xs">{active ? 'Updating signature…' : notice}</p>
  </section>;
}
