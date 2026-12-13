import { FlaskConical, Search } from 'lucide-react';
import type { RIProfile } from '../../../types';
import { LandLookup } from '../../land/LandLookup';
import { initialLandLink } from '../../../lib/landSearch/links';

let linkUsed = false;

/** Land Search page: the shared land lookup, full width. Opened from a module's "Map" link it starts on that plot. */
export function LandSearch({ uid, profile, language, onProfile }: {
  uid?: string; profile: RIProfile; language: 'en' | 'or'; onProfile?: () => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const j = profile.jurisdiction;
  const link = !linkUsed && initialLandLink && j && initialLandLink.district === String(Number(j.districtCode)) && initialLandLink.tahasil === String(Number(j.tahasilCode))
    ? initialLandLink : null;
  linkUsed = true;
  if (!uid) return <p>{t('Sign in to use Land Search.', 'ଜମି ଖୋଜା ବ୍ୟବହାର ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p>;
  return <section className="jade-glass space-y-4 rounded-2xl p-4 sm:p-5">
    <h1 className="flex items-center gap-2 text-xl font-bold"><Search aria-hidden="true" className="h-5 w-5" />{t('Land Search', 'ଜମି ଖୋଜା')}
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900"><FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />Beta</span>
    </h1>
    <p className="text-sm text-slate-700">{t('Read live from Bhulekh and ORSAC 4kGeo in your browser, for your RI circle. Owner names are kept only while this page is open and are never saved.',
      'ଆପଣଙ୍କ ମଣ୍ଡଳ ପାଇଁ ଭୂଲେଖ ଓ ORSAC 4kGeo ରୁ ସିଧାସଳଖ ପଢ଼ାଯାଏ। ମାଲିକଙ୍କ ନାମ କେବଳ ଏହି ପୃଷ୍ଠା ଖୋଲା ଥିବା ବେଳେ ରହେ, ସେଭ୍ ହୁଏ ନାହିଁ।')}</p>
    <LandLookup page uid={uid} profile={profile} language={language} purpose="reference" onProfile={onProfile}
      initialVillage={link?.village} initialPlot={link?.plot} initialTab={link ? 'map' : undefined} />
  </section>;
}
