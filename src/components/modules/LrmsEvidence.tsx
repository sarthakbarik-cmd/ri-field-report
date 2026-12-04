import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { getRIProfile } from '../../utils/storage';
import type { parseLrmsMutation } from '../../utils/lrmsMutation';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { BhulekhKhataLookup, type CorrectionKhata } from './BhulekhKhataLookup';
import { GFormPlotLookup, type VerifiedPlot } from './GFormPlotLookup';

const panel = 'space-y-3 rounded-xl border border-emerald-900/15 p-4';

export function LrmsEvidence({ language, review }: { language: 'en' | 'or'; review: ReturnType<typeof parseLrmsMutation> }) {
  const { user } = useAuth();
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [mode, setMode] = useState<'khata' | 'plot'>('khata');
  const [khatas, setKhatas] = useState<CorrectionKhata[]>([]);
  const [mapped, setMapped] = useState<VerifiedPlot>();
  const profile = user ? getRIProfile(user.uid) : undefined;

  return <section className={panel}>
      <h3 className="font-bold">{t('Bhulekh and BhuNaksha verification', 'ଭୂଲେଖ ଓ ଭୂନକ୍ସା ଯାଞ୍ଚ')}</h3>
      {!user || !profile ? <p>{t('Sign in with your RI profile to look up official records.', 'ସରକାରୀ ରେକର୍ଡ ଖୋଜିବା ପାଇଁ RI ପ୍ରୋଫାଇଲ୍‌ରେ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p> : <>
        <p className="text-sm">{t('Select the same mouza shown in LRMS before comparing the results.', 'ଫଳାଫଳ ତୁଳନା ପୂର୍ବରୁ LRMS ରେ ଥିବା ମୌଜା ବାଛନ୍ତୁ।')} {review.mouza}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-lg border px-3 py-2" aria-pressed={mode === 'khata'} onClick={() => setMode('khata')}>Bhulekh · {t('Khata', 'ଖାତା')}</button>
          <button type="button" className="rounded-lg border px-3 py-2" aria-pressed={mode === 'plot'} onClick={() => setMode('plot')}>BhuNaksha · {t('Plot', 'ପ୍ଲଟ୍')}</button>
        </div>
        {mode === 'khata' ? <BhulekhKhataLookup uid={user.uid} profile={profile} language={language} onCorrection={record => {
          setKhatas(previous => [...previous.filter(item => item.khata !== record.khata || item.village !== record.village), record]);
        }} /> : <GFormPlotLookup uid={user.uid} profile={profile} language={language} referenceOnly onMatch={setMapped} />}
      </>}
      {mapped && <p className="text-sm">BhuNaksha / Bhulekh · {mapped.village} · {mapped.khata}/{mapped.plot} · {mapped.fullArea} ac · {mapped.kisam}</p>}
      {khatas.map(record => <div key={JSON.stringify([record.village, record.khata])} className={panel}>
        <strong>Bhulekh · {record.village} · {record.khata}</strong>
        <p className="whitespace-pre-wrap text-sm">{record.recordedTenantsText}</p>
        {review.seller && <p className="text-sm">{t('Compare the deed seller with the recorded tenants, including parent or spouse details.', 'ବିକ୍ରେତାଙ୍କ ନାମ ଏବଂ ପିତା ବା ସ୍ୱାମୀଙ୍କ ବିବରଣୀ ରେକର୍ଡ ସହ ତୁଳନା କରନ୍ତୁ।')} {review.seller}</p>}
        {review.plots.filter(row => normalizeNumber(row.khata) === normalizeNumber(record.khata)).map((row, index) => {
          const official = record.plots.find(plot => normalizeNumber(plot.plot) === normalizeNumber(row.plot));
          return <p className="text-sm" key={index}>{t('Plot', 'ପ୍ଲଟ୍')} {row.plot} · LRMS {row.acres || '—'} ac {row.kisam} · Bhulekh {official
            ? `${official.area || '—'} ac ${official.kisam}`
            : t('Plot missing from this result', 'ଏହି ଫଳାଫଳରେ ପ୍ଲଟ୍ ମିଳିଲା ନାହିଁ')}</p>;
        })}
      </div>)}
    </section>;
}
