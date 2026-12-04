import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { getRIProfile } from '../../utils/storage';
import type { parseLrmsMutation } from '../../utils/lrmsMutation';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { BhulekhKhataLookup, type CorrectionKhata } from './BhulekhKhataLookup';
import { GFormPlotLookup, type VerifiedPlot } from './GFormPlotLookup';

const input = 'block w-full rounded-lg border border-emerald-900/25 bg-white p-2';
const panel = 'space-y-3 rounded-xl border border-emerald-900/15 p-4';

export function LrmsEvidence({ language, review }: { language: 'en' | 'or'; review: ReturnType<typeof parseLrmsMutation> }) {
  const { user } = useAuth();
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [deed, setDeed] = useState<File>();
  const [preview, setPreview] = useState<{ file: File; url: string; image?: string; error?: boolean }>();
  const [deedArea, setDeedArea] = useState('');
  const [mode, setMode] = useState<'khata' | 'plot'>('khata');
  const [khatas, setKhatas] = useState<CorrectionKhata[]>([]);
  const [mapped, setMapped] = useState<VerifiedPlot>();
  const profile = user ? getRIProfile(user.uid) : undefined;

  useEffect(() => {
    if (!deed) return;
    let active = true;
    const url = URL.createObjectURL(deed);
    setPreview({ file: deed, url });
    void import('../../utils/rorPdf').then(module => module.previewPdfFirstPage(deed))
      .then(image => { if (active) setPreview({ file: deed, url, image }); })
      .catch(() => { if (active) setPreview({ file: deed, url, error: true }); });
    return () => { active = false; URL.revokeObjectURL(url); };
  }, [deed]);

  return <>
    <section className={panel}>
      <h3 className="font-bold">{t('Original sale deed', 'ମୂଳ ବିକ୍ରୟ ଦଲିଲ')}</h3>
      <label>{t('Choose a sale deed PDF', 'ବିକ୍ରୟ ଦଲିଲ PDF ବାଛନ୍ତୁ')}
        <input className={input} type="file" accept=".pdf,application/pdf" onChange={event => {
          setDeed(event.target.files?.[0]);
          setDeedArea('');
        }} />
      </label>
      {deed && preview?.file === deed && <>
        {preview.image && <img className="max-h-64 max-w-full rounded border" src={preview.image}
          alt={t('First page of sale deed', 'ବିକ୍ରୟ ଦଲିଲର ପ୍ରଥମ ପୃଷ୍ଠା')} />}
        {preview.error && <p role="status">{t('Preview unavailable. Open the PDF to check the deed.', 'ପୂର୍ବଦୃଶ୍ୟ ମିଳିଲା ନାହିଁ। PDF ଖୋଲି ଦଲିଲ ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>}
        <a className="inline-block text-emerald-900 underline" href={preview.url} target="_blank" rel="noreferrer">
          {t('Open full deed PDF', 'ସମ୍ପୂର୍ଣ୍ଣ ଦଲିଲ PDF ଖୋଲନ୍ତୁ')} · {deed.name}
        </a>
        <p className="text-sm">{t('Check the deed number, date, buyer and seller and correct the review fields above.', 'ଦଲିଲ ସଂଖ୍ୟା, ତାରିଖ, କ୍ରେତା ଓ ବିକ୍ରେତା ଯାଞ୍ଚ କରି ଉପର ତଥ୍ୟ ସଂଶୋଧନ କରନ୍ତୁ।')}</p>
        <label>{t('Area conveyed in the deed (acres)', 'ଦଲିଲରେ ହସ୍ତାନ୍ତରିତ ରକବା (ଏକର)')}
          <input className={input} inputMode="decimal" value={deedArea} onChange={event => setDeedArea(event.target.value)} />
        </label>
        {deedArea && review.proposedArea && normalizeNumber(deedArea) !== normalizeNumber(review.proposedArea) &&
          Number(normalizeNumber(deedArea)) !== Number(normalizeNumber(review.proposedArea)) && <p className="text-amber-900">
            {t('Compare the deed area with the proposed mutation area.', 'ଦଲିଲ ରକବା ଓ ପ୍ରସ୍ତାବିତ ମ୍ୟୁଟେସନ୍ ରକବା ତୁଳନା କରନ୍ତୁ।')}
            {' '}{deedArea} / {review.proposedArea}
          </p>}
      </>}
    </section>
    <section className={panel}>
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
    </section>
  </>;
}
