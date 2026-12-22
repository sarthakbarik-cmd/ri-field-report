import type { ReactNode } from 'react';
import { areaSummary, PlotSketch } from './DemarcationFieldVisit';
import { chainLabel, chainMetres, checkBoundary, dmsLabel, metresLabel } from '../../utils/fieldSurvey';
import type { Demarcation, Direction } from '../../services/demarcations';
import { cleanContacts, directedTenants, directionEnglish, directionOdia, directions, groundOdia } from '../../services/demarcations';
import { displayDate } from '../../utils/reportSnapshot';
import { PrintReportButton } from '../common/PrintReport';

export type DemarcationPrint = 'report';

const odiaDigits = (text: string) => text.replace(/[0-9]/gu, digit => '୦୧୨୩୪୫୬୭୮୯'[Number(digit)]);
/** A dotted blank, as on the printed form, or the value written over it. */
const fill = (value: string | undefined, width = 'min-w-40') =>
  <span className={`inline-block border-b border-dotted border-black px-1 align-bottom ${width}`}>{value?.trim() || '\u00a0'}</span>;

/** Where the RI works, for the portal sheet's District / Tahasil boxes (in Odia, as the portal shows them). */
export type PrintOffice = { district: string; tahasil: string; circle: string };

/**
 * The field-day paper: SOP Annexure-2 (the memorandum of demarcation), an exact copy of the form in Odia, with the case's
 * details written in its blanks and the rest left to fill and sign on the spot; then the portal entry sheet, in the order
 * of the portal's Demarcation Field Visit screen, to fill at the field and copy into the portal afterwards.
 */
export function DemarcationPrints({ item, language, office, onClose }: {
  kind: DemarcationPrint; item: Demarcation; language: 'en' | 'or'; office: PrintOffice; onClose: () => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const id = 'demarcation-annexure2';
  return <section className="space-y-2 rounded-2xl border border-emerald-900/15 bg-white p-4" data-demarcation-print="report">
    <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
      <h2 className="font-bold text-emerald-950">{t('Field-day report (Annexure-2 + portal sheet)', 'ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀ (Annexure-2 + ପୋର୍ଟାଲ ପତ୍ର)')}</h2>
      <div className="flex gap-2">
        <PrintReportButton targetId={id} language={language} />
        <button type="button" className="rounded-lg border border-emerald-900/20 bg-white px-3 py-1.5 text-sm" onClick={onClose}>{t('Close', 'ବନ୍ଦ')}</button>
      </div>
    </div>
    <p className="text-xs text-slate-600 print:hidden">{t('Only the details already in the case are written in; everything else stays blank to fill and sign on the spot.', 'ମାମଲାରେ ଥିବା ବିବରଣୀ ହିଁ ଲେଖାଯାଇଛି; ବାକି ଘଟଣାସ୍ଥଳରେ ପୂରଣ ଓ ଦସ୍ତଖତ ହେବ।')}</p>
    <div className="overflow-x-auto"><div id={id} className="space-y-6">
      <Annexure2 item={item} />
      <PortalSheet item={item} office={office} />
    </div></div>
  </section>;
}

function tenantsIn(item: Demarcation, direction: Direction) {
  return directedTenants(item).filter(tenant => tenant.direction === direction).map(tenant => tenant.name).join(', ');
}

/** SOP Annexure-2, line for line. */
function Annexure2({ item }: { item: Demarcation }) {
  const applicant = [item.applicant, item.applicantFather && `ପିତା/ସ୍ୱାମୀ ${item.applicantFather}`, item.applicantCaste && `ଜାତି ${item.applicantCaste}`,
    item.applicantAddress || (item.village && `ଗ୍ରାମ ${item.village}`)].filter(Boolean).join(', ');
  const subject = item.ground ? `${groundOdia[item.ground]}${item.groundNote ? ` (${item.groundNote})` : ''}` : '';
  const caseNo = [item.liCaseNo && `LI ${item.liCaseNo}`, item.sl && `(ଆମ କ୍ର.ନଂ ${item.sl}/${item.slYear ?? ''})`].filter(Boolean).join(' ');
  const numbered = (number: string, children: ReactNode, className = '') => <div className={`flex gap-6 ${className}`}><span className="w-6 shrink-0">{number}।</span><div className="min-w-0 flex-1">{children}</div></div>;
  const unsorted = directedTenants(item).filter(tenant => !tenant.direction).map(tenant => tenant.name).join(', ');
  /** Who signs Annexure-2: the applicant, a boundary tenant on each side, then witnesses. */
  const signers = ['ଆବେଦନକାରୀ', ...(['east', 'west', 'north', 'south'] as Direction[]).map(direction => `${directionOdia[direction]} ଚଉହଦି ପ୍ରଜା`),
    ...Array.from({ length: 5 }, () => 'ସାକ୍ଷୀ')];
  return <article data-paper lang="or" className="mx-auto flex w-[700px] flex-col bg-white p-2 text-[14px] leading-snug text-black print:min-h-[272mm]">
    <p className="text-right font-semibold underline" lang="en">Annexure-2</p>
    <h1 className="mb-2 text-center text-base font-semibold">ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀ</h1>
    <div className="flex grow flex-col space-y-1.5">
      {numbered('୧', <>ମୋକଦ୍ଦମା ନଂ: {fill(caseNo)}</>)}
      {numbered('୨', <>ଆବେଦନକାରୀ ଙ୍କ ନାମ, ପିତା/ସ୍ୱାମୀ ଙ୍କ ନାମ, ଜାତି ଓ ଠିକଣା :- {fill(applicant, 'min-w-64')}</>)}
      {numbered('୩', <>ବିଷୟ / ସୂଚନା (ଯଦି ଥାଏ) {fill(subject, 'min-w-56')}</>)}
      {numbered('୪', <>ଉପସ୍ଥିତ ଚଉହଦି ପ୍ରଜା ଙ୍କ ନାମ ଓ ସ୍ୱାକ୍ଷର</>)}
      <div className="grid grid-cols-2 gap-x-8 gap-y-1.5" data-annexure-tenants>
        {(['east', 'west', 'north', 'south'] as Direction[]).map(direction => <div key={direction} className="flex items-end gap-2">
          <span className="shrink-0">{directionOdia[direction]} :</span>
          <span className="flex min-h-6 min-w-0 grow basis-0 items-end border-b border-dotted border-black px-1">{tenantsIn(item, direction) || '\u00a0'}</span>
        </div>)}
      </div>
      {unsorted && <p className="text-sm">ଦିଗ ଦିଆଯାଇନାହିଁ: {unsorted}</p>}
      {numbered('୫', <>ଭୂମି ଅନୁସୂଚି :-</>, 'pt-1')}
      <table className="w-full border-collapse border-2 border-black text-left">
        <thead><tr>{['ମୌଜା ର ନାମ', 'ପ୍ରଜାଙ୍କ ନାମ', 'ଖାତା ନଂ', 'ପ୍ଲଟ ନଂ', 'ରକବା', 'କିସମ', 'ମନ୍ତବ୍ୟ'].map(heading =>
          <th key={heading} className="border border-black px-2 py-1 font-normal">{heading}</th>)}</tr></thead>
        <tbody><tr className="h-10 align-top">{[item.village, item.applicant, item.khata, item.plot, item.area ?? '', item.kisam ?? '', ''].map((value, index) =>
          <td key={index} className="border border-black px-2 py-1">{value}</td>)}</tr></tbody>
      </table>
      {numbered('୬', <>ତଦନ୍ତ କରିବା ତାରିଖ :- {fill(item.date ? odiaDigits(displayDate(item.date)) : '', 'min-w-28')}</>, 'pt-1')}
      {numbered('୭', <>ସୀମା ନିର୍ଦ୍ଧାରଣ ର ସମ୍ପୂର୍ଣ୍ଣ ତଦନ୍ତ ବିବରଣୀ :-</>)}
      <div className="min-h-12 grow border-2 border-black" data-annexure-box />
      <p>ଘୋଷଣାନାମା</p>
      <p className="text-justify">ମୁଁ/ଆମ୍ଭେ ଏତଦ୍ବାରା ସ୍ୱୀକାର କରୁଅଛୁ କି ଯେ ଉପୋରକ୍ତ ପ୍ଲଟର ଚୌହଦି କୁ ସରଜମିନ ରେ ମ୍ୟାପ ଅନୁଯାୟୀ ସଠିକ୍ ଭାବେ ମାପ କରାଯାଇଛି।ମାପ ସମୟରେ ବ୍ୟବହୃତ ସର୍ଭେ ଯନ୍ତ୍ରପାତିର ସଠିକତା, ନକ୍ସା ଓ ପଦ୍ଧତି ଉପରେ ପୂର୍ଣ୍ଣ ସହମତି ପ୍ରକାଶ କରୁଅଛି/କରୁଅଛୁ।</p>
      <p>ଆବେଦନକାରୀ , ଚୌହଦୀ ପ୍ରଜା ଓ ଉପସ୍ଥିତ ସାକ୍ଷୀ ମାନଙ୍କର ସ୍ୱାକ୍ଷର :-</p>
      <div className="grid grid-cols-2 gap-x-6 gap-y-0.5" data-annexure-signatures>
        {signers.map((label, index) => <div key={index} className="flex min-w-0 items-end gap-1">
          <span className="shrink-0 text-[12px]">{odiaDigits(String(index + 1))}. {label}</span>
          <span className="h-8 min-w-0 grow basis-0 border-b border-dotted border-black" />
        </div>)}
      </div>
      {numbered('୮', <>ମାନଚିତ୍ର ସଲଗ୍ନ :-</>, 'pt-1')}
      <p className="pt-1">୧ {fill('', 'min-w-48')}</p>
      <div className="ml-auto w-fit pt-3 text-center" data-ri-signoff>
        <p>ତଦନ୍ତକାରୀଙ୍କ ନାମ ଓ ପଦବୀ</p>
        <p>ଲାଇସେନ୍ସପ୍ରାପ୍ତ ସର୍ଭେୟର/ ଅମିନ/ ସହକାରୀ ରାଜସ୍ୱ ନିରୀକ୍ଷକ/ ରାଜସ୍ୱ ନିରୀକ୍ଷକ</p>
      </div>
      <div className="flex justify-between pt-8"><p>ବିଭାଗୀୟ ଅଫିସର୍ /ପୋଲିସ ଅଧିକାରୀ</p><p className="pr-16">ତହସିଲଦାର/ଅତିରିକ୍ତ ତହସିଲଦାର</p></div>
    </div>
  </article>;
}

/** Acres as written ("0.4300", "0.43 Ac") in hectares to four places; blank if it isn't a number. */
export function hectares(area?: string) {
  const acres = Number((area ?? '').replace(/[୦-୯]/gu, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit))).match(/\d+(?:\.\d+)?/)?.[0] ?? NaN);
  return Number.isFinite(acres) ? (acres * 0.40468564224).toFixed(4) : '';
}

/** The portal's Demarcation Field Visit screen as a paper sheet: what the case knows is written in, the rest is filled at the field. */
function PortalSheet({ item, office }: { item: Demarcation; office: PrintOffice }) {
  const contacts = cleanContacts(item.tenantContacts);
  const cell = 'border border-black px-2 py-0.5 align-top';
  const data = cell + ' [overflow-wrap:anywhere]';
  const visit = item.fieldVisit;
  const box = (on?: boolean) => <span className="mr-2 inline-flex h-3.5 w-3.5 items-center justify-center border border-black align-[-2px] text-[11px] leading-none">{on ? '✓' : ''}</span>;
  const points = visit?.points ?? [];
  const rows = points.at(-1)?.closing ? points.length : Math.max(6, points.length);
  const check = visit ? checkBoundary(points, visit.diagonal) : undefined;
  const summary = areaSummary(check, item.area);
  const heading = (text: string) => <h2 className="mb-1 mt-1.5 border-b border-black pb-0.5 text-[13px] font-semibold">{text}</h2>;
  const field = (label: string, value?: string) => <div><div className="text-[11px] text-slate-700">{label}</div>
    <div className="min-h-5 border-b border-dotted border-black">{value?.trim() || '\u00a0'}</div></div>;
  const caseNo = item.liCaseNo?.trim() ?? '';
  return <article data-paper data-portal-sheet lang="en" className="mx-auto flex w-[700px] break-before-page flex-col bg-white p-2 text-[13px] leading-snug text-black print:min-h-[272mm]">
    <div className="flex items-baseline justify-between">
      <h1 className="text-base font-semibold">Portal entry sheet — Demarcation field visit</h1>
      <p>Case No. {fill(caseNo, 'min-w-24')}{item.sl ? <span className="ml-2">SL {item.sl}/{item.slYear ?? ''}</span> : null}</p>
    </div>
    {heading('1. Uploaded data (check against the portal)')}
    <div className="grid grid-cols-3 gap-x-4 gap-y-1">
      {field('Name', item.applicant)}{field('Father / husband name', item.applicantFather)}{field('Contact number', item.applicantMobile)}
      {field('Present address', item.applicantAddress)}{field('Permanent address', !item.applicantPermanentAddress?.trim() || item.applicantPermanentAddress.trim() === item.applicantAddress?.trim() ? (item.applicantAddress?.trim() ? 'Same as present address' : '') : item.applicantPermanentAddress)}
      {field('Slot date and number', [item.slotDate && displayDate(item.slotDate), item.slotNo && `Slot ${item.slotNo}`].filter(Boolean).join(' · '))}
      {field('District', office.district)}{field('Tahasil', office.tahasil)}{field('Village', item.village)}
    </div>
    {heading('2. Land schedule')}
    <table className="w-full table-fixed border-collapse"><thead><tr>{['Khata no.', 'Plot no.', 'Total area (acres)', 'Total area (hectares)'].map(text =>
      <th key={text} className={cell + ' text-left font-semibold'}>{text}</th>)}</tr></thead>
      <tbody><tr className="h-7">{[item.khata, item.plot, item.area ?? '', hectares(item.area)].map((value, index) => <td key={index} className={data}>{value}</td>)}</tr></tbody></table>
    {heading('3. Boundary tenant details')}
    <table className="w-full table-fixed border-collapse"><thead><tr>
      {[['Boundary', 'w-[13%]'], ['Name', 'w-[31%]'], ['Address', 'w-[22%]'], ['Mobile no.', 'w-[14%]'], ['Email id', '']].map(([text, width]) =>
        <th key={text} className={`${cell} ${width} text-left font-semibold`}>{text}</th>)}</tr></thead>
      <tbody>{directions.map(direction => <tr key={direction} className="h-6" data-portal-tenant={direction}>
        <td className={cell}>{directionEnglish[direction]}</td>
        <td className={data}>{tenantsIn(item, direction)}</td>
        <td className={data}>{contacts[direction].address}</td><td className={cell}>{contacts[direction].mobile}</td>
        <td className={data}>{contacts[direction].email}</td>
      </tr>)}</tbody></table>
    {heading('4. Demarcation status')}
    <p>{box(visit?.status === 'done')}Demarcation done<span className="ml-8">{box(visit?.status === 'not-possible')}Demarcation not possible — reason:</span> {fill(visit?.status === 'not-possible' ? visit.reason ?? '' : '', 'min-w-56')}</p>
    {heading('5. Reference point (bi-junction / tri-junction)')}
    <div className="grid grid-cols-2 gap-x-4">{field('Reference latitude', dmsLabel(visit?.reference?.lat, 'lat'))}{field('Reference longitude', dmsLabel(visit?.reference?.lng, 'lng'))}</div>
    {heading('6. Points of the plot')}
    <table className="w-full table-fixed border-collapse"><thead><tr>
      {[['No.', 'w-[8%]'], ['Latitude', ''], ['Longitude', ''], ['Distance from previous point (m)', 'w-[24%]'], ['Closing point', 'w-[13%]']].map(([text, width]) =>
        <th key={text} className={`${cell} ${width} text-left font-semibold`}>{text}</th>)}</tr></thead>
      <tbody>{Array.from({ length: rows }, (_, index) => {
        const point = points[index];
        const metres = chainMetres(point?.distance);
        return <tr key={index} className={rows > 6 ? 'h-5' : 'h-6'} data-portal-point={index + 1}><td className={cell}>{index + 1}</td>
          <td className={cell}>{dmsLabel(point?.gps?.lat, 'lat')}</td><td className={cell}>{dmsLabel(point?.gps?.lng, 'lng')}</td>
          <td className={cell}>{metres !== undefined ? `${metresLabel(metres)} (${chainLabel(point?.distance)} ch)` : ''}</td>
          <td className={cell}>{box(point?.closing)}</td></tr>;
      })}</tbody></table>
    {heading('7. Remarks / order sheet')}
    <div className="flex min-h-5 grow gap-2">
      <div className="min-w-0 grow basis-0 whitespace-pre-wrap border border-black px-2 py-0.5 [overflow-wrap:anywhere]" data-portal-remarks>{visit?.remarks?.trim() ?? ''}</div>
      {check?.closed && <div className="flex w-[230px] shrink-0 flex-col items-center border border-black p-1" data-portal-sketch>
        <PlotSketch check={check} width={220} height={118} />
        <p className="text-center text-[10px] leading-tight">{summary}</p>
        <p className="text-center text-[10px] leading-tight text-slate-700">Area check only — not for the portal</p>
      </div>}
    </div>
    {heading('8. Before leaving the field')}
    <div className="grid grid-cols-2 gap-x-4 gap-y-1" data-portal-checks>
      <p>{box(visit?.photosTaken)}Geotagged photos taken — number: {fill(visit?.photoCount ? String(visit.photoCount) : '', 'min-w-12')}</p>
      <p>{box(visit?.traceMap)}Trace map marked on the spot</p>
      <p>{box(visit?.annexureSigned)}Annexure-2 signed: applicant, tenants, witnesses</p>
      <p>{box(visit?.marksShown)}Boundary pillars / marks shown to parties</p>
    </div>
    <p className="mt-1 text-[11px] text-slate-700">Portal upload: geotagged photo, trace map and Annexure-2, each as a PDF of at most 200 KB.</p>
  </article>;
}
