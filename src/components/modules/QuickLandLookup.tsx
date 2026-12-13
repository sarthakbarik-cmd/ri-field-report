import { useState } from 'react';
import { MapPin } from 'lucide-react';
import type { RIProfile } from '../../types';
import { BhulekhKhataLookup } from './BhulekhKhataLookup';
import { GFormPlotLookup } from './GFormPlotLookup';

export function QuickLandLookup({ uid, profile, language, onProfile, page = false }: {
  uid?: string; profile: RIProfile; language: 'en' | 'or'; onProfile?: () => void;
  /** Shown as its own workspace page: always open, with a page heading. */
  page?: boolean;
}) {
  const [opened, setOpen] = useState(false);
  const open = page || opened;
  const Heading = page ? 'h1' : 'h2';
  const [mode, setMode] = useState<'khata' | 'plot'>('khata');
  const t = (en: string, or: string) => language === 'or' ? or : en;
  return <section className="jade-glass rounded-2xl p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Heading className={`flex items-center gap-2 font-bold ${page ? 'text-xl' : ''}`}><MapPin aria-hidden="true" className="h-5 w-5" />
        {t('Quick Land Lookup', 'ଭୂଲେଖ ଓ ଭୂନକ୍ଷା ଖୋଜା')}
      </Heading>
      {!page && <button type="button" aria-expanded={open} aria-controls="daily-land-lookup"
        className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white"
        onClick={() => setOpen(value => !value)}>
        {open ? t('Close lookup', 'ଖୋଜା ବନ୍ଦ କରନ୍ତୁ') : t('Open lookup', 'ଖୋଜନ୍ତୁ')}
      </button>}
    </div>
    {open && <div id="daily-land-lookup" className="mt-4 space-y-3">
      {!uid ? <p>{t('Sign in to use your RI jurisdiction.', 'ନିଜ ମଣ୍ଡଳର ତଥ୍ୟ ଖୋଜିବା ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p>
        : !profile.jurisdiction ? <button type="button" className="underline" onClick={onProfile}>
          {t('Set RI jurisdiction in Profile Settings', 'ପ୍ରୋଫାଇଲରେ ରାଜସ୍ୱ ମଣ୍ଡଳ ବାଛନ୍ତୁ')}
        </button> : <>
          <div className="flex flex-wrap gap-2">
            {(['khata', 'plot'] as const).map(value => <button type="button" key={value} aria-pressed={mode === value}
              className={`rounded-lg border px-3 py-1.5 text-sm ${mode === value ? 'bg-indigo-700 text-white' : 'bg-white'}`}
              onClick={() => setMode(value)}>
              {value === 'khata' ? t('By khata', 'ଖତିୟାନ ଅନୁସାରେ') : t('By plot', 'ପ୍ଲଟ ଅନୁସାରେ')}
            </button>)}
          </div>
          <div key={JSON.stringify([uid, profile.jurisdiction, mode])}>
            {mode === 'khata' ? <BhulekhKhataLookup uid={uid} profile={profile} referenceOnly language={language} />
              : <GFormPlotLookup uid={uid} profile={profile} referenceOnly language={language} />}
          </div>
        </>}
    </div>}
  </section>;
}
