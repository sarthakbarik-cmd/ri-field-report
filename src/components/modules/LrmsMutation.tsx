import { LrmsGenealogy, MutationGenealogyPage, type MutationFamily } from './LrmsGenealogy';
import { ReportPreviewAction } from '../common/ReportPreviewAction';
import type { LrmsOutcome } from '../../utils/lrmsMutation';
import { getRIProfile } from '../../utils/storage';
import { LrmsEvidence } from './LrmsEvidence';
import { useState } from 'react';
import { buildLrmsForwarding, mutationApprovalReady, mutationLandChecks, parseLrmsMutation } from '../../utils/lrmsMutation';

const field = 'block w-full rounded-lg border border-emerald-900/25 bg-white p-2';
const panel = 'space-y-4 rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-5';
const fields = [
  ['caseNumber', 'Mutation case number', 'ମ୍ୟୁଟେସନ୍ ମାମଲା ସଂଖ୍ୟା'], ['instituted', 'Institution date', 'ମାମଲା ରୁଜୁ ତାରିଖ'],
  ['applicant', 'Applicant', 'ଆବେଦନକାରୀ'], ['parent', 'Father / husband', 'ପିତା / ସ୍ୱାମୀ'],
  ['address', 'Address', 'ଠିକଣା'], ['contact', 'Contact', 'ଯୋଗାଯୋଗ'], ['mouza', 'Mouza', 'ମୌଜା'],
  ['deedNumber', 'Deed number', 'ଦଲିଲ ସଂଖ୍ୟା'], ['deedDate', 'Deed date', 'ଦଲିଲ ତାରିଖ'],
  ['rorDate', 'RoR verification report date', 'ଖତିୟାନ ଯାଞ୍ଚ ତାରିଖ'],
  ['policeStation', 'Police station', 'ଥାନା'], ['registrationOffice', 'Registration office', 'ପଞ୍ଜୀକରଣ କାର୍ଯ୍ୟାଳୟ'],
  ['hearingDate', 'Hearing date', 'ଶୁଣାଣି ତାରିଖ'], ['caseStatus', 'Case status', 'ମାମଲା ସ୍ଥିତି'],
  ['possessionType', 'Possession type', 'ଦଖଲ ପ୍ରକାର'], ['possessionStatus', 'Possession status', 'ଦଖଲ ସ୍ଥିତି'],
  ['furtherHearing', 'Further hearing', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣି'], ['applicantHolding', 'Applicant has a holding', 'ଆବେଦନକାରୀଙ୍କ ଖାତା ଅଛି'],
  ['measurementFee', 'Measurement fee', 'ମାପ ଶୁଳ୍କ'],
  ['buyer', 'Buyer', 'କ୍ରେତା'], ['proposedArea', 'Proposed mutation area (acres)', 'ପ୍ରସ୍ତାବିତ ରକବା (ଏକର)'],
] as const;

const enquiryQuestions = [
        ['field', 'Field verification done?', 'କ୍ଷେତ୍ର ଯାଞ୍ଚ ହୋଇଛି କି?'], ['notice', 'Individual notices served?', 'ବ୍ୟକ୍ତିଗତ ନୋଟିସ୍ ତାମିଲ ହୋଇଛି କି?'],
        ['general', 'General notice published?', 'ସାଧାରଣ ନୋଟିସ୍ ପ୍ରକାଶ ହୋଇଛି କି?'], ['return', 'Service return received?', 'ତାମିଲ ରିପୋର୍ଟ ମିଳିଛି କି?'],
        ['objection', 'Objection received?', 'ଆପତ୍ତି ମିଳିଛି କି?'], ['deed', 'Original deed compared?', 'ମୂଳ ଦଲିଲ ଯାଞ୍ଚ ହୋଇଛି କି?'],
        ['expired', 'Objection period expired before hearing?', 'ଶୁଣାଣି ପୂର୍ବରୁ ଆପତ୍ତି ଅବଧି ଶେଷ ହୋଇଛି କି?'],
        ['sketch', 'Sketch map on record?', 'ନକ୍ସା ମାମଲା ରେକର୍ଡରେ ଅଛି କି?'],
      ] as const;

const approvalChoices = [
  ['authority', 'Approving officer', 'ଅନୁମୋଦନକାରୀ ଅଧିକାରୀ', [['tahasildar', 'Tahasildar', 'ତହସିଲଦାର'], ['additional', 'Additional Tahasildar', 'ଅତିରିକ୍ତ ତହସିଲଦାର']]],
  ['attendance', 'Attendance at hearing', 'ଶୁଣାଣିରେ ଉପସ୍ଥିତି', [['applicant', 'Applicant appeared', 'ଆବେଦନକାରୀ ଉପସ୍ଥିତ'], ['representative', 'Representative appeared', 'ପ୍ରତିନିଧି ଉପସ୍ଥିତ'], ['absent', 'Applicant absent', 'ଆବେଦନକାରୀ ଅନୁପସ୍ଥିତ']]],
  ['deedType', 'Deed type', 'ଦଲିଲ ପ୍ରକାର', [['sale', 'Sale', 'ବିକ୍ରୟ'], ['gift', 'Gift', 'ଦାନ'], ['partition', 'Partition', 'ଭାଗବଣ୍ଟା']]],
  ['deedResult', 'Original deed comparison result', 'ମୂଳ ଦଲିଲ ତୁଳନା ଫଳ', [['agrees', 'Agrees with the copy', 'ନକଲ ସହ ମେଳ'], ['differs', 'Discrepancies found', 'ଭିନ୍ନତା ମିଳିଲା']]],
  ['enquiryOfficer', 'Field enquiry conducted by', 'କ୍ଷେତ୍ର ତଦନ୍ତ କରିଥିବା କର୍ମଚାରୀ', [['ri', 'RI', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ'], ['amin', 'Amin', 'ଅମିନ'], ['ari', 'ARI', 'ସହକାରୀ ରାଜସ୍ୱ ନିରୀକ୍ଷକ']]],
  ['enquiryReport', 'Field enquiry report on record', 'ତଦନ୍ତ ରିପୋର୍ଟ ରେକର୍ଡରେ ଅଛି', [['yes', 'Yes', 'ହଁ'], ['no', 'No', 'ନା']]],
  ['fee', 'Measurement fee status', 'ମାପ ଶୁଳ୍କ ସ୍ଥିତି', [['exempt', 'Not applicable', 'ପ୍ରଯୁଜ୍ୟ ନୁହେଁ'], ['paid', 'Paid', 'ଦାଖଲ ହୋଇଛି'], ['pending', 'Pending', 'ବାକି ଅଛି']]],
] as const;

export function LrmsMutation({ language }: { language: 'en' | 'or' }) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [revision, setRevision] = useState(0);
  const [source, setSource] = useState('');
  const [extracted, setExtracted] = useState<ReturnType<typeof parseLrmsMutation>>();
  const [review, setReview] = useState<typeof extracted>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [outcome, setOutcome] = useState<LrmsOutcome['kind']>('mutation');
  const [rejectionReason, setRejectionReason] = useState('');
  const [hearingReason, setHearingReason] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [draftOutcome, setDraftOutcome] = useState<LrmsOutcome['kind']>();
  const [family, setFamily] = useState<MutationFamily>();
  const [succession, setSuccession] = useState(false);
  const [heirIds, setHeirIds] = useState<string[]>([]);
  const [draftBeneficiaries, setDraftBeneficiaries] = useState('');
  const eligibleHeirs = family?.members.filter(member => !member.isDeceased && member.name.trim() && member.relationship.trim()) ?? [];
  const selectedHeirs = eligibleHeirs.filter(member => heirIds.includes(member.id));
  const successionReady = Boolean(family?.root.trim() && selectedHeirs.length && family.members.every(member => member.name.trim() && member.relationship.trim()));
  const beneficiaries = succession ? (successionReady ? selectedHeirs.map(member => member.name.trim()).join(', ') : '') : review?.applicant.trim() ?? '';
  const approvalReview = review && { ...review, beneficiaries };
  const draftMatches = draftOutcome === outcome && (outcome !== 'mutation' || (Boolean(beneficiaries) && beneficiaries === draftBeneficiaries));
  const [showReport, setShowReport] = useState(false);
  const [reportLanguage, setReportLanguage] = useState(language);
  const reportText = (en: string, or: string) => reportLanguage === 'or' ? or : en;
  const [findings, setFindings] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [forwarding, setForwarding] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  async function copyForwarding() {
    try {
      await navigator.clipboard.writeText(forwarding);
      setCopyStatus(t('Draft copied.', 'ଖସଡ଼ା କପି ହୋଇଛି।'));
    } catch {
      setCopyStatus(t('Select the draft text and copy it manually.', 'ଖସଡ଼ା ବାଛି କପି କରନ୍ତୁ।'));
    }
  }

  return <section className="mx-auto max-w-6xl space-y-4 p-4">
    <form className={panel} onSubmit={event => {
      event.preventDefault();
      if (!source.trim()) return;
      const result = parseLrmsMutation(source);
      setExtracted(result);
      setReview(result);
      setAnswers({});
      setOutcome('mutation');
      setRejectionReason('');
      setHearingReason('');
      setNextDate('');
      setDraftOutcome(undefined);
      setFamily(undefined);
      setSuccession(false);
      setHeirIds([]);
      setDraftBeneficiaries('');
      setShowReport(false);
      setFindings('');
      setRecommendation('');
      setForwarding('');
      setCopyStatus('');
      setRevision(value => value + 1);
    }}>
      <h1 className="text-2xl font-bold">{t('LRMS Mutation Forwarding', 'LRMS ମ୍ୟୁଟେସନ୍ ପ୍ରେରଣ')}</h1>
      <p className="text-sm text-emerald-950">{t('Case details stay on this page until you leave or reload.', 'ପୃଷ୍ଠା ଛାଡ଼ିବା ବା ପୁଣି ଲୋଡ୍ କରିବା ପର୍ଯ୍ୟନ୍ତ ମାମଲା ବିବରଣୀ ଏଠାରେ ରହିବ।')}</p>
      <label className="block">{t('Paste the complete LRMS case', 'ସମ୍ପୂର୍ଣ୍ଣ LRMS ମାମଲା ପେଷ୍ଟ କରନ୍ତୁ')}
        <textarea className={field} rows={8} required value={source} onChange={event => setSource(event.target.value)} />
      </label>
      <button className="rounded-lg bg-emerald-900 px-4 py-2 text-white">{t('Extract case details', 'ମାମଲା ବିବରଣୀ ପଢ଼ନ୍ତୁ')}</button>
    </form>
    {review && extracted && <section className={panel}>
      <h2 className="text-lg font-bold">{t('Review extracted details', 'ମାମଲା ବିବରଣୀ ଯାଞ୍ଚ')}</h2>
      {!extracted.caseNumber && <p role="alert">{t('Case number was missing or unreadable. Enter it below.', 'ମାମଲା ସଂଖ୍ୟା ମିଳିଲା ନାହିଁ। ତଳେ ଲେଖନ୍ତୁ।')}</p>}
      <p className="text-sm">{t('Check the deed details against the original and correct the fields below as needed.', 'ମୂଳ ଦଲିଲ ସହ ବିବରଣୀ ଯାଞ୍ଚ କରି ଆବଶ୍ୟକ ହେଲେ ତଳେ ସଂଶୋଧନ କରନ୍ତୁ।')}</p>
      <div className="grid gap-3 sm:grid-cols-3">{fields.map(([key, en, or]) => <label key={key}>{t(en, or)}
        <input className={field} value={review[key]} onChange={event => setReview({ ...review, [key]: event.target.value })} />
      </label>)}</div>
      <label className="block">{t('Seller(s) from LRMS remarks', 'LRMS ମନ୍ତବ୍ୟରୁ ବିକ୍ରେତା')}
        <textarea className={field} rows={3} value={review.seller} onChange={event => setReview({ ...review, seller: event.target.value })} />
      </label>
      <label className="block">{t('Recorded tenants from LRMS', 'LRMS ଅନୁଯାୟୀ ରେକର୍ଡଭୁକ୍ତ ରୟତ')}
        <textarea className={field} rows={4} value={review.recordedTenants} onChange={event => setReview({ ...review, recordedTenants: event.target.value })} />
      </label>
      <h3 className="font-bold">{t('Land schedule', 'ଜମିର ବିବରଣୀ')}</h3>
      {!review.plots.length && <p>{t('No plot rows were extracted. Check the pasted schedule or add a row.', 'ପ୍ଲଟ୍ ବିବରଣୀ ମିଳିଲା ନାହିଁ। ପେଷ୍ଟ ଯାଞ୍ଚ କରନ୍ତୁ ବା ଧାଡ଼ି ଯୋଡ଼ନ୍ତୁ।')}</p>}
      {review.plots.map((plot, index) => <div key={index} className="grid gap-2 sm:grid-cols-4">
        {([['khata', 'Khata', 'ଖାତା'], ['plot', 'Plot', 'ପ୍ଲଟ୍'], ['acres', 'Recorded acres', 'ରେକର୍ଡ ରକବା (ଏକର)'], ['hectares', 'Recorded hectares', 'ରେକର୍ଡ ରକବା (ହେକ୍ଟର)'], ['kisam', 'Kisam', 'କିସମ'], ['satwa', 'Satwa', 'ସତ୍ତ୍ୱ'], ['portalTransaction', 'LRMS transaction acres', 'LRMS କାରବାର ରକବା (ଏକର)'], ['mutationAcres', 'Area for mutation (acres)', 'ମ୍ୟୁଟେସନ୍ ରକବା (ଏକର)']] as const).filter(([key]) => key !== 'mutationAcres' || review.plots.length > 1).map(([key, en, or]) =>
          <label key={key}>{t(en, or)}<input className={field} value={plot[key]} onChange={event => setReview({
            ...review, plots: review.plots.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: event.target.value } : row),
          })} /></label>)}
      </div>)}
      <button type="button" className="rounded-lg border px-3 py-2" onClick={() => setReview({
        ...review, plots: [...review.plots, { khata: '', plot: '', acres: '', hectares: '', kisam: '', satwa: '', portalTransaction: '', mutationAcres: '' }],
      })}>{t('Add plot', 'ପ୍ଲଟ୍ ଯୋଡ଼ନ୍ତୁ')}</button>
      {extracted.plots.length === 1 && extracted.proposedArea && extracted.plots[0].portalTransaction &&
        Number(extracted.proposedArea) !== Number(extracted.plots[0].portalTransaction) && <p className="text-amber-900">
          {t('Confirm the mutation area. LRMS transaction acres differ from the prior remarks.', 'ମ୍ୟୁଟେସନ୍ ରକବା ଯାଞ୍ଚ କରନ୍ତୁ। LRMS ଓ ପୂର୍ବ ମନ୍ତବ୍ୟରେ ରକବା ଭିନ୍ନ।')}
          {' '}{extracted.plots[0].portalTransaction} / {extracted.proposedArea}
        </p>}
      {extracted.objectionPeriods.length > 1 && <p className="text-amber-900">
        {t('Confirm the objection period. The order sheet cites different periods.', 'ଆପତ୍ତି ଅବଧି ଯାଞ୍ଚ କରନ୍ତୁ। ଆଦେଶ ପତ୍ରରେ ଭିନ୍ନ ଅବଧି ଅଛି।')}
        {' '}{extracted.objectionPeriods.join(' / ')}
      </p>}
      {extracted.applicant && extracted.buyer && extracted.applicant.toLowerCase() !== extracted.buyer.replace(/^(?:Sri|Shri|Smt)\.?\s+/i, '').toLowerCase() &&
        <p className="text-amber-900">{t('Review applicant and deed buyer names against the original deed. Record the relationship or explanation during enquiry.', 'ଆବେଦନକାରୀ ଓ କ୍ରେତାଙ୍କ ନାମ ମୂଳ ଦଲିଲ ସହ ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>}
      <div key={revision}><LrmsEvidence language={language} review={review} /></div>
      <h3 className="font-bold">{t('Enquiry confirmation', 'ତଦନ୍ତ ନିଶ୍ଚିତକରଣ')}</h3>
      <div className="grid gap-3 sm:grid-cols-2">{enquiryQuestions.map(([key, en, or]) => <label key={key}>{t(en, or)}
        <select className={field} value={answers[key] ?? ''} onChange={event => setAnswers({ ...answers, [key]: event.target.value })}>
          <option value="">{t('Unconfirmed', 'ନିଶ୍ଚିତ ହୋଇନାହିଁ')}</option><option value="yes">{t('Yes', 'ହଁ')}</option><option value="no">{t('No', 'ନା')}</option>
        </select>
      </label>)}</div>
      <section className={panel}>
        <h3 className="font-bold">{t('English forwarding draft', 'ଇଂରାଜୀ ପ୍ରେରଣ ଖସଡ଼ା')}</h3>
        <label className="block">{t('RI outcome', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମତ')}
          <select className={field} value={outcome} onChange={event => { setOutcome(event.target.value as LrmsOutcome['kind']); setCopyStatus(''); }}>
            <option value="mutation">{t('Recommend mutation', 'ମ୍ୟୁଟେସନ୍ ପାଇଁ ସୁପାରିଶ')}</option>
            <option value="rejection">{t('Recommend rejection', 'ନାମଞ୍ଜୁର ପାଇଁ ସୁପାରିଶ')}</option>
            <option value="further-hearing">{t('Further hearing required', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣି ଆବଶ୍ୟକ')}</option>
          </select>
        </label>
        {outcome === 'rejection' && <label className="block">{t('Main reason for rejection', 'ନାମଞ୍ଜୁରର ମୁଖ୍ୟ କାରଣ')}
          <textarea className={field} rows={3} value={rejectionReason} onChange={event => setRejectionReason(event.target.value)} />
        </label>}
        {outcome === 'further-hearing' && <>
          <label className="block">{t('Reason for further hearing', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣିର କାରଣ')}
            <textarea className={field} rows={3} value={hearingReason} onChange={event => setHearingReason(event.target.value)} />
          </label>
          <label className="block">{t('Next hearing date (optional)', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣି ତାରିଖ (ଇଚ୍ଛାଧୀନ)')}
            <input className={field} type="date" value={nextDate} onChange={event => setNextDate(event.target.value)} />
          </label>
        </>}
        {outcome === 'mutation' && <>
          <div className="grid gap-3 sm:grid-cols-2">
            {approvalChoices.filter(([key]) => (key !== 'deedResult' || answers.deed === 'yes') &&
              ((key !== 'enquiryOfficer' && key !== 'enquiryReport') || answers.field === 'yes')).map(([key, en, or, options]) =>
              <label key={key}>{t(en, or)}
                <select className={field} value={answers[key] ?? ''} onChange={event => setAnswers({ ...answers, [key]: event.target.value })}>
                  <option value="">{t('Unverified', 'ଯାଞ୍ଚ ହୋଇନାହିଁ')}</option>
                  {options.map(([value, english, odia]) => <option key={value} value={value}>{t(english, odia)}</option>)}
                </select>
              </label>)}
            {mutationLandChecks.map(([key, en, or]) => <label key={key}>{t(en, or)}
              <select className={field} value={answers[key] ?? ''} onChange={event => setAnswers({ ...answers, [key]: event.target.value })}>
                <option value="">{t('Unverified', 'ଯାଞ୍ଚ ହୋଇନାହିଁ')}</option><option value="yes">{t('Yes', 'ହଁ')}</option><option value="no">{t('No', 'ନା')}</option>
              </select>
            </label>)}
            {answers.attendance === 'representative' && <label>{t('Representative name and capacity', 'ପ୍ରତିନିଧିଙ୍କ ନାମ ଓ ପରିଚୟ')}
              <input className={field} value={answers.representative ?? ''} onChange={event => setAnswers({ ...answers, representative: event.target.value })} />
            </label>}
            {answers.fee === 'paid' && <>
              <label>{t('Receipt number', 'ରସିଦ ସଂଖ୍ୟା')}<input className={field} value={answers.receiptNo ?? ''} onChange={event => setAnswers({ ...answers, receiptNo: event.target.value })} /></label>
              <label>{t('Receipt date', 'ରସିଦ ତାରିଖ')}<input className={field} type="date" value={answers.receiptDate ?? ''} onChange={event => setAnswers({ ...answers, receiptDate: event.target.value })} /></label>
            </>}
          </div>
          <label className="block">{t('Verified possession finding (complete sentence)', 'ଯାଞ୍ଚ ହୋଇଥିବା ଦଖଲ ବିବରଣୀ')}
            <textarea className={field} rows={2} value={answers.possession ?? ''} onChange={event => setAnswers({ ...answers, possession: event.target.value })} />
          </label>

        <label className="block">{t('Confirmed objection period (days)', 'ନିଶ୍ଚିତ ଆପତ୍ତି ଅବଧି (ଦିନ)')}
          <input className={field} inputMode="numeric" value={review.confirmedObjectionDays} onChange={event => setReview({ ...review, confirmedObjectionDays: event.target.value })} />
        </label>
        <fieldset className="space-y-2">
          <legend className="font-semibold">{t('Proposed beneficiaries', 'ପ୍ରସ୍ତାବିତ ହିତାଧିକାରୀ')}</legend>
          <label className="block">
            <select className={field} aria-label={t('Beneficiary basis', 'ହିତାଧିକାରୀଙ୍କ ଆଧାର')} value={succession ? 'heirs' : 'applicant'} onChange={event => {
              const isSuccession = event.target.value === 'heirs';
              setSuccession(isSuccession);
              setCopyStatus('');
              if (isSuccession && !family) setFamily({ root: '', members: [] });
            }}>
              <option value="applicant">{t('Same as applicant', 'ଆବେଦନକାରୀ ନିଜେ')}</option>
              <option value="heirs">{t('Different beneficiaries — succession', 'ଭିନ୍ନ ହିତାଧିକାରୀ — ଉତ୍ତରାଧିକାର')}</option>
            </select>
          </label>
          {!succession && <p>{beneficiaries || t('Enter the applicant name above.', 'ଉପରେ ଆବେଦନକାରୀଙ୍କ ନାମ ଲେଖନ୍ତୁ।')}</p>}
          {succession && <>
            <p className="text-sm">{t('Complete the family tree below, then select the living heirs proposed for mutation.', 'ତଳେ ବଂଶାବଳୀ ପୂରଣ କରନ୍ତୁ, ତାପରେ ଜୀବିତ ଉତ୍ତରାଧିକାରୀ ବାଛନ୍ତୁ।')}</p>
            {eligibleHeirs.map(member => <label key={member.id} className="flex items-center gap-2">
              <input type="checkbox" checked={heirIds.includes(member.id)} onChange={event => {
                setHeirIds(previous => event.target.checked ? [...previous, member.id] : previous.filter(id => id !== member.id));
                setCopyStatus('');
              }} />{member.name}
            </label>)}
          </>}
        </fieldset>
        <label className="block">{t('Enquiry findings and explanations', 'ତଦନ୍ତ ଫଳାଫଳ ଓ ସ୍ପଷ୍ଟୀକରଣ')}
          <textarea className={field} rows={3} value={findings} onChange={event => setFindings(event.target.value)} />
        </label>
        <label className="block">{t('RI recommendation', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମତାମତ')}
          <textarea className={field} rows={2} value={recommendation} onChange={event => setRecommendation(event.target.value)} />
        </label>
        </>}
        {outcome === 'mutation' && !mutationApprovalReady(approvalReview!, answers, findings) && <p className="text-sm text-amber-900">
          {t('Confirm the hearing, deed, enquiry, possession, fee and land checks. Enter the beneficiary and a valid proposed area for each plot. Explain objections, deed discrepancies or restrictions in Enquiry findings.', 'ଶୁଣାଣି, ଦଲିଲ, ତଦନ୍ତ, ଦଖଲ, ଶୁଳ୍କ ଓ ଜମି ବିବରଣୀ ଯାଞ୍ଚ କରନ୍ତୁ। ହିତାଧିକାରୀ ଓ ପ୍ରତ୍ୟେକ ପ୍ଲଟର ପ୍ରସ୍ତାବିତ ରକବା ଲେଖନ୍ତୁ। ଆପତ୍ତି ବା କଟକଣା ତଦନ୍ତ ବିବରଣୀରେ ଲେଖନ୍ତୁ।')}
        </p>}
        <p className="text-sm">{t('Unconfirmed answers are omitted. Review the mutation area, objection period and name differences before pasting into LRMS.', 'ଅନିଶ୍ଚିତ ଉତ୍ତର ବାଦ ଦିଆଯାଏ। LRMS ରେ ପେଷ୍ଟ ପୂର୍ବରୁ ମ୍ୟୁଟେସନ୍ ରକବା, ଆପତ୍ତି ଅବଧି ଓ ନାମ ଭିନ୍ନତା ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>
        <button type="button" disabled={!review.caseNumber.trim() || (outcome === 'mutation' && !mutationApprovalReady(approvalReview!, answers, findings)) || (outcome === 'rejection' && !rejectionReason.trim()) || (outcome === 'further-hearing' && !hearingReason.trim())} className="rounded-lg bg-emerald-900 px-4 py-2 text-white disabled:opacity-50"
          onClick={() => {
            if (forwarding && !window.confirm(t('Replace the current draft with a new draft from the review fields?', 'ବର୍ତ୍ତମାନର ଖସଡ଼ା ବଦଳାଇ ନୂଆ ଖସଡ଼ା କରିବେ କି?'))) return;
            const profile = getRIProfile();
            const decision: LrmsOutcome = outcome === 'rejection' ? { kind: outcome, reason: rejectionReason }
              : outcome === 'further-hearing' ? { kind: outcome, reason: hearingReason, nextDate: nextDate.split('-').reverse().join('/') }
              : { kind: outcome };
            setForwarding(buildLrmsForwarding(approvalReview!, answers, findings, recommendation, { circle: profile.riCircle, tahasil: profile.tahasil }, decision));
            setDraftOutcome(outcome);
            setDraftBeneficiaries(beneficiaries);
            setCopyStatus('');
          }}>{t('Generate forwarding draft', 'ପ୍ରେରଣ ଖସଡ଼ା ପ୍ରସ୍ତୁତ କରନ୍ତୁ')}</button>
        {forwarding && !draftMatches && <p role="status">
          {t('Regenerate the draft for the current outcome and beneficiaries before copying.', 'କପି ପୂର୍ବରୁ ବାଛିଥିବା ଫଳାଫଳ ପାଇଁ ଖସଡ଼ା ପ୍ରସ୍ତୁତ କରନ୍ତୁ।')}
        </p>}
        {forwarding && draftMatches && <>
          <label className="block">{t('Edit draft before copying', 'କପି ପୂର୍ବରୁ ଖସଡ଼ା ସମ୍ପାଦନ କରନ୍ତୁ')}
            <textarea lang="en" className={field} rows={14} value={forwarding} onChange={event => { setForwarding(event.target.value); setCopyStatus(''); }} />
          </label>
          <button type="button" className="rounded-lg border px-3 py-2" onClick={() => void copyForwarding()}>
            {t('Copy for LRMS', 'LRMS ପାଇଁ କପି କରନ୍ତୁ')}
          </button>
        </>}
        {copyStatus && <p role="status">{copyStatus}</p>}
      </section>
      <LrmsGenealogy language={language} family={family} required={outcome === 'mutation' && succession} onChange={value => {
        setFamily(value);
        setHeirIds(previous => previous.filter(id => value?.members.some(member => member.id === id && !member.isDeceased)));
      }} />
      <section className={panel}>
        <div className="flex flex-wrap items-end gap-3">
          <button type="button" className="rounded-lg border px-3 py-2" aria-expanded={showReport}
            disabled={!review.caseNumber.trim()} onClick={() => setShowReport(value => !value)}>
            {showReport ? t('Hide enquiry report', 'ତଦନ୍ତ ପ୍ରତିବେଦନ ଲୁଚାନ୍ତୁ') : t('Preview enquiry report', 'ତଦନ୍ତ ପ୍ରତିବେଦନ ଦେଖନ୍ତୁ')}
          </button>
          {showReport && <label>{t('Report language', 'ପ୍ରତିବେଦନର ଭାଷା')}
            <select className={field} value={reportLanguage} onChange={event => setReportLanguage(event.target.value === 'or' ? 'or' : 'en')}>
              <option value="or">ଓଡ଼ିଆ</option><option value="en">English</option>
            </select>
          </label>}
        </div>
        {showReport && <>
          <article id="lrms-enquiry-report" lang={reportLanguage} className="space-y-3 bg-white p-4 text-black">
            <header className="text-center">
              <h2 className="text-xl font-bold">{reportText('Mutation Field Enquiry Report', 'ମ୍ୟୁଟେସନ୍ କ୍ଷେତ୍ର ତଦନ୍ତ ପ୍ରତିବେଦନ')}</h2>
              <p>{reportText('Mutation Case No.', 'ମ୍ୟୁଟେସନ୍ ମାମଲା ସଂଖ୍ୟା')} {review.caseNumber}</p>
            </header>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
              {fields.filter(([key]) => key !== 'contact' && key !== 'proposedArea' && review[key].trim()).map(([key, en, or]) =>
                <div key={key}><dt className="font-semibold">{reportText(en, or)}</dt><dd>{review[key]}</dd></div>)}
            </dl>
            {review.seller.trim() && <p><strong>{reportText('Seller(s)', 'ବିକ୍ରେତା')}</strong> · {review.seller}</p>}
            {review.recordedTenants.trim() && <p><strong>{reportText('Recorded tenants', 'ରେକର୍ଡଭୁକ୍ତ ରୟତ')}</strong> · {review.recordedTenants}</p>}
            {review.plots.length > 0 && <table className="w-full border-collapse text-sm">
              <caption className="mb-1 text-left font-bold">{reportText('Land schedule', 'ଜମି ବିବରଣୀ')}</caption>
              <thead><tr>{[
                reportText('Khata', 'ଖାତା'), reportText('Plot', 'ପ୍ଲଟ୍'), reportText('Kisam', 'କିସମ'),
                reportText('Recorded acres', 'ରେକର୍ଡ ରକବା (ଏକର)'),
              ].map(label => <th key={label} scope="col" className="border border-slate-400 p-1 text-left">{label}</th>)}</tr></thead>
              <tbody>{review.plots.map((row, index) => <tr key={index}>
                {[row.khata, row.plot, row.kisam, row.acres].map((value, cell) => <td key={cell} className="border border-slate-400 p-1">{value}</td>)}
              </tr>)}</tbody>
            </table>}
            {outcome === 'mutation' && beneficiaries && <p><strong>{reportText('Proposed beneficiaries', 'ପ୍ରସ୍ତାବିତ ହିତାଧିକାରୀ')}</strong> · {beneficiaries}</p>}
            {outcome === 'mutation' && review.proposedArea.trim() && <p>{reportText('Proposed mutation area (acres)', 'ପ୍ରସ୍ତାବିତ ମ୍ୟୁଟେସନ୍ ରକବା (ଏକର)')} · {review.proposedArea}</p>}
            {enquiryQuestions.some(([key]) => answers[key]) && <dl className="grid grid-cols-2 gap-1 text-sm">
              {enquiryQuestions.filter(([key]) => answers[key]).map(([key, en, or]) => <div key={key}>
                <dt className="font-semibold">{reportText(en, or)}</dt>
                <dd>{answers[key] === 'yes' ? reportText('Yes', 'ହଁ') : reportText('No', 'ନା')}</dd>
              </div>)}
            </dl>}
            {findings.trim() && <p className="whitespace-pre-wrap"><strong>{reportText('Enquiry findings', 'ତଦନ୍ତ ଫଳାଫଳ')}</strong>{'\n'}{findings}</p>}
            {outcome === 'mutation' && recommendation.trim() && <p className="whitespace-pre-wrap"><strong>{reportText('RI recommendation', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମତାମତ')}</strong>{'\n'}{recommendation}</p>}
            {outcome === 'rejection' && rejectionReason.trim() && <p className="whitespace-pre-wrap"><strong>{reportText('Reason for recommending rejection', 'ନାମଞ୍ଜୁର ସୁପାରିଶର କାରଣ')}</strong>{'\n'}{rejectionReason}</p>}
            {outcome === 'further-hearing' && hearingReason.trim() && <p className="whitespace-pre-wrap"><strong>{reportText('Reason for further hearing', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣିର କାରଣ')}</strong>{'\n'}{hearingReason}</p>}
            <footer className="break-inside-avoid text-right">
              <div className="ml-auto min-h-10 w-32" data-ri-signature-slot />
              <p>{reportText('Revenue Inspector', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ')}</p>
            </footer>
            <MutationGenealogyPage family={family} language={reportLanguage} caseNumber={review.caseNumber} />
          </article>
          {outcome === 'mutation' && succession && !successionReady
            ? <p role="status">{t('Complete the succession tree and select the proposed heirs before printing.', 'ପ୍ରିଣ୍ଟ ପୂର୍ବରୁ ବଂଶାବଳୀ ପୂରଣ କରି ଉତ୍ତରାଧିକାରୀ ବାଛନ୍ତୁ।')}</p>
            : <ReportPreviewAction targetId="lrms-enquiry-report" language={language} />}
        </>}
      </section>
      <details><summary>{t('Order-sheet history', 'ଆଦେଶ ପତ୍ର ଇତିହାସ')}</summary>
        {extracted.history.map((order, index) => <div className="mt-2" key={index}><strong>{order.date}</strong><p className="whitespace-pre-wrap">{order.notes}</p></div>)}
      </details>
      {extracted.previous && <details><summary>{t('Previous forwarding remarks', 'ପୂର୍ବ ପ୍ରେରଣ ମନ୍ତବ୍ୟ')}</summary>
        <p className="mt-2 whitespace-pre-wrap">{extracted.previous.notes}</p>
      </details>}
    </section>}
  </section>;
}
