import type { ReactNode } from 'react';
import type { Demarcation, Direction } from '../../services/demarcations';
import { directedTenants, directionOdia, groundOdia } from '../../services/demarcations';
import { displayDate } from '../../utils/reportSnapshot';
import { PrintReportButton } from '../common/PrintReport';

export type DemarcationPrint = 'report';

const odiaDigits = (text: string) => text.replace(/[0-9]/gu, digit => '୦୧୨୩୪୫୬୭୮୯'[Number(digit)]);
/** A dotted blank, as on the printed form, or the value written over it. */
const fill = (value: string | undefined, width = 'min-w-40') =>
  <span className={`inline-block border-b border-dotted border-black px-1 align-bottom ${width}`}>{value?.trim() || '\u00a0'}</span>;

/**
 * The field-day paper: SOP Annexure-2 (the memorandum of demarcation), an exact copy of the form in Odia, with the case's
 * details written in its blanks and the rest left to fill and sign on the spot.
 */
export function DemarcationPrints({ item, language, onClose }: {
  kind: DemarcationPrint; item: Demarcation; language: 'en' | 'or'; onClose: () => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const id = 'demarcation-annexure2';
  return <section className="space-y-2 rounded-2xl border border-emerald-900/15 bg-white p-4" data-demarcation-print="report">
    <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
      <h2 className="font-bold text-emerald-950">{t('Field-day report (SOP Annexure-2)', 'ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀ (Annexure-2)')}</h2>
      <div className="flex gap-2">
        <PrintReportButton targetId={id} language={language} />
        <button type="button" className="rounded-lg border border-emerald-900/20 bg-white px-3 py-1.5 text-sm" onClick={onClose}>{t('Close', 'ବନ୍ଦ')}</button>
      </div>
    </div>
    <p className="text-xs text-slate-600 print:hidden">{t('Only the details already in the case are written in; everything else stays blank to fill and sign on the spot.', 'ମାମଲାରେ ଥିବା ବିବରଣୀ ହିଁ ଲେଖାଯାଇଛି; ବାକି ଘଟଣାସ୍ଥଳରେ ପୂରଣ ଓ ଦସ୍ତଖତ ହେବ।')}</p>
    <div className="overflow-x-auto"><Annexure2 id={id} item={item} /></div>
  </section>;
}

function tenantsIn(item: Demarcation, direction: Direction) {
  return directedTenants(item).filter(tenant => tenant.direction === direction).map(tenant => tenant.name).join(', ');
}

/** SOP Annexure-2, line for line. */
function Annexure2({ id, item }: { id: string; item: Demarcation }) {
  const applicant = [item.applicant, item.applicantFather && `ପିତା/ସ୍ୱାମୀ ${item.applicantFather}`, item.applicantCaste && `ଜାତି ${item.applicantCaste}`,
    item.applicantAddress || (item.village && `ଗ୍ରାମ ${item.village}`)].filter(Boolean).join(', ');
  const subject = item.ground ? `${groundOdia[item.ground]}${item.groundNote ? ` (${item.groundNote})` : ''}` : '';
  const caseNo = [item.liCaseNo && `LI ${item.liCaseNo}`, item.sl && `(ଆମ କ୍ର.ନଂ ${item.sl}/${item.slYear ?? ''})`].filter(Boolean).join(' ');
  const numbered = (number: string, children: ReactNode, className = '') => <div className={`flex gap-6 ${className}`}><span className="w-6 shrink-0">{number}।</span><div className="min-w-0 flex-1">{children}</div></div>;
  const unsorted = directedTenants(item).filter(tenant => !tenant.direction).map(tenant => tenant.name).join(', ');
  return <article id={id} data-paper lang="or" className="mx-auto w-[700px] bg-white p-2 text-[15px] leading-relaxed text-black">
    <p className="text-right font-semibold underline" lang="en">Annexure-2</p>
    <h1 className="mb-4 text-center text-base font-semibold">ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀ</h1>
    <div className="space-y-3">
      {numbered('୧', <>ମୋକଦ୍ଦମା ନଂ: {fill(caseNo)}</>)}
      {numbered('୨', <>ଆବେଦନକାରୀ ଙ୍କ ନାମ, ପିତା/ସ୍ୱାମୀ ଙ୍କ ନାମ, ଜାତି ଓ ଠିକଣା :- {fill(applicant, 'min-w-64')}</>)}
      {numbered('୩', <>ବିଷୟ / ସୂଚନା (ଯଦି ଥାଏ) {fill(subject, 'min-w-56')}</>)}
      {numbered('୪', <>ଉପସ୍ଥିତ ଚଉହଦି ପ୍ରଜା ଙ୍କ ନାମ ଓ ସ୍ୱାକ୍ଷର</>)}
      <div className="grid grid-cols-2 gap-x-8 gap-y-5 pt-1" data-annexure-tenants>
        {(['east', 'west', 'north', 'south'] as Direction[]).map(direction => <div key={direction} className="flex items-end gap-2">
          <span className="shrink-0">{directionOdia[direction]} :</span>
          <span className="flex min-h-12 flex-1 items-end border-b border-dotted border-black px-1">{tenantsIn(item, direction) || '\u00a0'}</span>
        </div>)}
      </div>
      {unsorted && <p className="text-sm">ଦିଗ ଦିଆଯାଇନାହିଁ: {unsorted}</p>}
      {numbered('୫', <>ଭୂମି ଅନୁସୂଚି :-</>, 'pt-4')}
      <table className="w-full border-collapse border-2 border-black text-left">
        <thead><tr>{['ମୌଜା ର ନାମ', 'ପ୍ରଜାଙ୍କ ନାମ', 'ଖାତା ନଂ', 'ପ୍ଲଟ ନଂ', 'ରକବା', 'କିସମ', 'ମନ୍ତବ୍ୟ'].map(heading =>
          <th key={heading} className="border border-black px-2 py-1 font-normal">{heading}</th>)}</tr></thead>
        <tbody><tr className="h-12 align-top">{[item.village, item.applicant, item.khata, item.plot, item.area ?? '', item.kisam ?? '', ''].map((value, index) =>
          <td key={index} className="border border-black px-2 py-1">{value}</td>)}</tr></tbody>
      </table>
      {numbered('୬', <>ତଦନ୍ତ କରିବା ତାରିଖ :- {fill(item.date ? odiaDigits(displayDate(item.date)) : '', 'min-w-28')}</>, 'pt-6')}
      {numbered('୭', <>ସୀମା ନିର୍ଦ୍ଧାରଣ ର ସମ୍ପୂର୍ଣ୍ଣ ତଦନ୍ତ ବିବରଣୀ :-</>)}
      <div className="h-36 border-2 border-black" data-annexure-box />
      <p>ଘୋଷଣାନାମା</p>
      <p className="text-justify">ମୁଁ/ଆମ୍ଭେ ଏତଦ୍ବାରା ସ୍ୱୀକାର କରୁଅଛୁ କି ଯେ ଉପୋରକ୍ତ ପ୍ଲଟର ଚୌହଦି କୁ ସରଜମିନ ରେ ମ୍ୟାପ ଅନୁଯାୟୀ ସଠିକ୍ ଭାବେ ମାପ କରାଯାଇଛି।ମାପ ସମୟରେ ବ୍ୟବହୃତ ସର୍ଭେ ଯନ୍ତ୍ରପାତିର ସଠିକତା, ନକ୍ସା ଓ ପଦ୍ଧତି ଉପରେ ପୂର୍ଣ୍ଣ ସହମତି ପ୍ରକାଶ କରୁଅଛି/କରୁଅଛୁ।</p>
      <p>ଆବେଦନକାରୀ , ଚୌହଦୀ ପ୍ରଜା ଓ ଉପସ୍ଥିତ ସାକ୍ଷୀ ମାନଙ୍କର ସ୍ୱାକ୍ଷର :-</p>
      <div className="space-y-8 pl-16 pt-2"><p>୧.</p><p>୨.</p></div>
      {numbered('୮', <>ମାନଚିତ୍ର ସଲଗ୍ନ :-</>, 'pt-4')}
      <p className="pt-6">୧ {fill('', 'min-w-48')}</p>
      <div className="ml-auto w-fit pt-6 text-center" data-ri-signoff>
        <p>ତଦନ୍ତକାରୀଙ୍କ ନାମ ଓ ପଦବୀ</p>
        <p>ଲାଇସେନ୍ସପ୍ରାପ୍ତ ସର୍ଭେୟର/ ଅମିନ/ ସହକାରୀ ରାଜସ୍ୱ ନିରୀକ୍ଷକ/ ରାଜସ୍ୱ ନିରୀକ୍ଷକ</p>
      </div>
      <div className="flex justify-between pt-14"><p>ବିଭାଗୀୟ ଅଫିସର୍ /ପୋଲିସ ଅଧିକାରୀ</p><p className="pr-16">ତହସିଲଦାର/ଅତିରିକ୍ତ ତହସିଲଦାର</p></div>
    </div>
  </article>;
}
