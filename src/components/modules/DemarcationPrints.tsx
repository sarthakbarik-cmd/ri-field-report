import type { ReactNode } from 'react';
import type { RIProfile } from '../../types';
import type { Demarcation, Direction } from '../../services/demarcations';
import { directedTenants, directionOdia, directions, groundOdia, missingLetters, slLabel } from '../../services/demarcations';
import { displayDate } from '../../utils/reportSnapshot';
import { PrintReportButton } from '../common/PrintReport';
import { odiaProfileLabels } from '../../utils/profileOdia';

export type DemarcationPrint = 'slip' | 'report';

const odiaDigits = (text: string) => text.replace(/[0-9]/gu, digit => '୦୧୨୩୪୫୬୭୮୯'[Number(digit)]);
/** A dotted blank, as on the printed form, or the value written over it. */
const fill = (value: string | undefined, width = 'min-w-40') =>
  <span className={`inline-block border-b border-dotted border-black px-1 align-bottom ${width}`}>{value?.trim() || '\u00a0'}</span>;

/**
 * The two field-day papers, in Odia: SOP Annexure-2 (the memorandum of demarcation, an exact copy of the form, with the case's
 * details written in its blanks and the rest left to fill on the spot) and the RI's own slip for the day with the SOP checklist.
 */
export function DemarcationPrints({ kind, item, profile, language, onClose }: {
  kind: DemarcationPrint; item: Demarcation; profile: RIProfile; language: 'en' | 'or'; onClose: () => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const id = kind === 'report' ? 'demarcation-annexure2' : 'demarcation-field-slip';
  return <section className="space-y-2 rounded-2xl border border-emerald-900/15 bg-white p-4" data-demarcation-print={kind}>
    <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
      <h2 className="font-bold text-emerald-950">{kind === 'report' ? t('Spot report (SOP Annexure-2)', 'ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀ (Annexure-2)') : t('Field-day slip', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ଦିନର ସ୍ଲିପ')}</h2>
      <div className="flex gap-2">
        <PrintReportButton targetId={id} language={language} />
        <button type="button" className="rounded-lg border border-emerald-900/20 bg-white px-3 py-1.5 text-sm" onClick={onClose}>{t('Close', 'ବନ୍ଦ')}</button>
      </div>
    </div>
    <p className="text-xs text-slate-600 print:hidden">{kind === 'report'
      ? t('Only the details already in the case are written in; everything else stays blank to fill and sign on the spot.', 'ମାମଲାରେ ଥିବା ବିବରଣୀ ହିଁ ଲେଖାଯାଇଛି; ବାକି ଘଟଣାସ୍ଥଳରେ ପୂରଣ ଓ ଦସ୍ତଖତ ହେବ।')
      : t('Always in Odia. Take it to the field with the case papers.', 'ସର୍ବଦା ଓଡ଼ିଆରେ। ମାମଲା କାଗଜ ସହ ଘଟଣାସ୍ଥଳକୁ ନିଅନ୍ତୁ।')}</p>
    <div className="overflow-x-auto">{kind === 'report' ? <Annexure2 id={id} item={item} /> : <FieldSlip id={id} item={item} profile={profile} />}</div>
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

/** The RI's slip for the field day: where, when, the land, who to expect, and the SOP's field checklist. */
function FieldSlip({ id, item, profile }: { id: string; item: Demarcation; profile: RIProfile }) {
  const row = (label: string, value?: string) => <tr><th className="w-44 border border-black px-2 py-1 text-left align-top font-semibold">{label}</th>
    <td className="border border-black px-2 py-1">{value?.trim() || '\u00a0'}</td></tr>;
  const missing = missingLetters(item);
  const letters = [['ପୋଲିସକୁ ସୂଚନା', item.policeLetter], ['ପକ୍ଷଙ୍କୁ ନୋଟିସ', item.noticeLetter], ['ଚୌହଦୀ ପ୍ରଜାଙ୍କୁ ନୋଟିସ', item.tenantsLetter]] as const;
  const checklist = [
    'ଆବେଦନକାରୀ ଓ ଚୌହଦୀ ପ୍ରଜାଙ୍କ ଉପସ୍ଥିତି ଲେଖନ୍ତୁ; ଅନୁପସ୍ଥିତଙ୍କ ନାମ ତଦନ୍ତ ବିବରଣୀରେ ଲିପିବଦ୍ଧ କରନ୍ତୁ।',
    'ଅତିକମରେ ତିନୋଟି ସ୍ଥିର ବିନ୍ଦୁ (ଦ୍ୱିସନ୍ଧି / ତ୍ରିସନ୍ଧି / ମୁସ୍ତାକିଲ ଚାନ୍ଦା) ଚିହ୍ନଟ କରି ସେମାନଙ୍କ ସ୍ଥାନାଙ୍କ (coordinates) ଲେଖନ୍ତୁ।',
    'ଲାଗିଥିବା ପ୍ଲଟଗୁଡ଼ିକର ରେକର୍ଡ ରକବା ଓ ମାପ ରକବା ତୁଳନା କରନ୍ତୁ।',
    'ପକ୍ଷମାନଙ୍କ ବୟାନ ଲେଖନ୍ତୁ।',
    'ଜିଓ-ଟ୍ୟାଗ ଫଟୋ ନିଅନ୍ତୁ।',
    'ଟ୍ରେସ ନକ୍ସା ପ୍ରସ୍ତୁତ କରି ଉପସ୍ଥିତ ସମସ୍ତଙ୍କ ଦସ୍ତଖତ ନିଅନ୍ତୁ; ରାଜସ୍ୱ ସୁପରଭାଇଜରଙ୍କ ପ୍ରତିସ୍ୱାକ୍ଷର କରାନ୍ତୁ।',
    'Annexure-2 (ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀ) ଘଟଣାସ୍ଥଳରେ ପୂରଣ କରି ଦସ୍ତଖତ ନିଅନ୍ତୁ।',
    'ତଦନ୍ତ ବିବରଣୀ, ଟ୍ରେସ ନକ୍ସା ଓ ଫଟୋ NIC ଆପ / ପୋର୍ଟାଲରେ ଅପଲୋଡ କରନ୍ତୁ।',
  ];
  const carry = ['ବନ୍ଦୋବସ୍ତ ନକ୍ସା / ଟ୍ରେସ ନକ୍ସା', 'ହାଲ ଖତିୟାନ ନକଲ', 'ମାପ ଯନ୍ତ୍ର (ଚେନ / ଟେପ / ETS / GPS)', 'Annexure-2 ର ନକଲ', 'ନୋଟିସ ପ୍ରାପ୍ତି ନକଲ'];
  const box = <span className="mr-2 inline-block h-3.5 w-3.5 shrink-0 translate-y-0.5 border border-black" />;
  return <article id={id} data-paper lang="or" className="mx-auto w-[700px] space-y-3 bg-white p-2 text-[14px] leading-snug text-black">
    <header className="text-center">
      <h1 className="text-base font-bold">ସୀମା ନିର୍ଦ୍ଧାରଣ ଦିନର ସ୍ଲିପ</h1>
      <p className="text-sm">{[odiaProfileLabels(profile).circle || profile.riCircle, odiaProfileLabels(profile).tahasil || profile.tahasil].filter(Boolean).join(', ')}</p>
    </header>
    <table className="w-full border-collapse"><tbody>
      {row('ଆମ କ୍ର.ନଂ / LI ମାମଲା ନଂ', [slLabel(item), item.liCaseNo && `LI ${item.liCaseNo}`].filter(Boolean).join(' · '))}
      {row('ତାରିଖ ଓ ସମୟ', odiaDigits([displayDate(item.date), item.time].filter(Boolean).join(' · ')))}
      {row('ମୌଜା', item.village)}
      {row('ଖାତା / ପ୍ଲଟ', [item.khata && `ଖାତା ${item.khata}`, item.plot && `ପ୍ଲଟ ${item.plot}`].filter(Boolean).join(' · '))}
      {row('ରକବା / କିସମ', [item.area, item.kisam].filter(Boolean).join(' · '))}
      {row('ଆବେଦନକାରୀ', [item.applicant, item.applicantFather && `ପିତା/ସ୍ୱାମୀ ${item.applicantFather}`, item.applicantAddress].filter(Boolean).join(', '))}
      {row('ମାମଲାର କାରଣ', item.ground ? `${groundOdia[item.ground]}${item.groundNote ? ` (${item.groundNote})` : ''}` : '')}
      {row('ଥାନା', item.policeStation)}
      {row('ତହସିଲଦାରଙ୍କ ପତ୍ର', item.reference)}
    </tbody></table>
    <section>
      <h2 className="font-semibold">ଚୌହଦୀ ପ୍ରଜା</h2>
      <table className="w-full border-collapse"><tbody>
        {directions.map(direction => row(directionOdia[direction], tenantsIn(item, direction)))}
        {directedTenants(item).some(tenant => !tenant.direction) && row('ଦିଗ ଦିଆଯାଇନାହିଁ', directedTenants(item).filter(tenant => !tenant.direction).map(tenant => tenant.name).join(', '))}
      </tbody></table>
    </section>
    <section>
      <h2 className="font-semibold">ପତ୍ର</h2>
      <ul>{letters.map(([label, letter]) => <li key={label}>{letter ? '✓' : '✗'} {label}{letter ? ` · ${letter.number ? odiaDigits(`${letter.number}/${letter.year}`) : 'ଅନ୍ୟ ଉପାୟରେ'} · ${odiaDigits(displayDate(letter.date))}` : ' · ପଠାଯାଇନାହିଁ'}</li>)}</ul>
      {missing.length > 0 && <p className="text-sm font-semibold">ଧ୍ୟାନ ଦିଅନ୍ତୁ: ସମସ୍ତ ପତ୍ର ପଠାଯାଇନାହିଁ।</p>}
      {(item.injunction === 'yes' || item.breachOfPeace === 'yes') && <p className="font-semibold">ଅଦାଲତ ଆଦେଶ / ପୋଲିସ ରିପୋର୍ଟ ଯୋଗୁଁ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯାଇପାରିବ ନାହିଁ (SOP ନିୟମ ୪)।</p>}
    </section>
    <section>
      <h2 className="font-semibold">ସାଙ୍ଗରେ ନିଅନ୍ତୁ</h2>
      <ul className="grid grid-cols-2 gap-x-4">{carry.map(text => <li key={text} className="flex">{box}{text}</li>)}</ul>
    </section>
    <section>
      <h2 className="font-semibold">ଘଟଣାସ୍ଥଳରେ (SOP)</h2>
      <ul className="space-y-1">{checklist.map(text => <li key={text} className="flex">{box}<span>{text}</span></li>)}</ul>
    </section>
    <section>
      <h2 className="font-semibold">ସ୍ଥିର ବିନ୍ଦୁ ଓ ସ୍ଥାନାଙ୍କ</h2>
      <table className="w-full border-collapse"><thead><tr>{['କ୍ର.ନଂ', 'ବିନ୍ଦୁ (ଦ୍ୱିସନ୍ଧି / ତ୍ରିସନ୍ଧି / ମୁସ୍ତାକିଲ ଚାନ୍ଦା)', 'ଅକ୍ଷାଂଶ', 'ଦ୍ରାଘିମା'].map(heading =>
        <th key={heading} className="border border-black px-2 py-1 text-left font-semibold">{heading}</th>)}</tr></thead>
        <tbody>{['୧', '୨', '୩'].map(number => <tr key={number} className="h-8">{[number, '', '', ''].map((value, index) => <td key={index} className="border border-black px-2">{value}</td>)}</tr>)}</tbody>
      </table>
    </section>
    <section>
      <h2 className="font-semibold">ଟିପ୍ପଣୀ</h2>
      <div className="h-24 border border-black" />
    </section>
  </article>;
}
