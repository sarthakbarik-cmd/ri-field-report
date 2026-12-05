import { formatRecordedTenant, parseRecordedTenants } from '../../utils/recordedTenants';
import { LrmsGenealogy, MutationGenealogyPage, type MutationFamily } from './LrmsGenealogy';
import { ReportPreviewAction } from '../common/ReportPreviewAction';
import type { LrmsOutcome } from '../../utils/lrmsMutation';
import { getRIProfile } from '../../utils/storage';
import { useState } from 'react';
import { buildLrmsForwarding, mutationApprovalMissing, mutationLandChecks, parseLrmsMutation } from '../../utils/lrmsMutation';

const field = 'block w-full rounded-lg border border-emerald-900/25 bg-white p-2 aria-invalid:border-rose-600';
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

const reportChecks = [
  ['khataMatch', 'Does the khata number match the RoR?', 'ଖତିୟାନ ସହ ଖାତା ନମ୍ବର ମେଳ ଖାଉଛି କି?'],
  ['areaMatch', 'Does the recorded area match the RoR?', 'ଖତିୟାନ ସହ ରେକର୍ଡ ରକବା ମେଳ ଖାଉଛି କି?'],
  ['tenantMatch', 'Do the recorded tenant names match the RoR?', 'ଖତିୟାନ ସହ ରୟତଙ୍କ ନାମ ମେଳ ଖାଉଛି କି?'],
  ['tenantDeceased', 'Is a relevant recorded tenant deceased?', 'ସମ୍ପୃକ୍ତ ରେକର୍ଡଭୁକ୍ତ ରୟତଙ୍କ ମୃତ୍ୟୁ ହୋଇଛି କି?'],
  ['buyerDeceased', 'Is the deed buyer deceased?', 'ଦଲିଲର କ୍ରେତାଙ୍କ ମୃତ୍ୟୁ ହୋଇଛି କି?'],
  ['shareSale', 'Was the deed executed by only one co-sharer of the recorded holding?', 'ଯୌଥ ଖାତାର କେବଳ ଜଣେ ସହ-ଅଂଶୀଦାର ଦଲିଲ ସମ୍ପାଦନ କରିଛନ୍ତି କି?'],
] as const;

const reportPartyFields = [
  ['sellerFather', 'Seller’s father’s name', 'ବିକ୍ରେତାଙ୍କ ପିତାଙ୍କ ନାମ'], ['sellerCaste', 'Seller’s caste', 'ବିକ୍ରେତାଙ୍କ ଜାତି'], ['sellerAddress', 'Seller’s address', 'ବିକ୍ରେତାଙ୍କ ଠିକଣା'],
  ['buyerFather', 'Buyer’s father’s name', 'କ୍ରେତାଙ୍କ ପିତାଙ୍କ ନାମ'], ['buyerCaste', 'Buyer’s caste', 'କ୍ରେତାଙ୍କ ଜାତି'], ['buyerAddress', 'Buyer’s address', 'କ୍ରେତାଙ୍କ ଠିକଣା'],
] as const;

export function LrmsMutation({ language }: { language: 'en' | 'or' }) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [source, setSource] = useState('');
  const [extracted, setExtracted] = useState<ReturnType<typeof parseLrmsMutation>>();
  const [review, setReview] = useState<typeof extracted>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [outcome, setOutcome] = useState<LrmsOutcome['kind']>('mutation');
  const [rejectionReason, setRejectionReason] = useState('');
  const [hearingReason, setHearingReason] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [draftVersion, setDraftVersion] = useState('');
  const [family, setFamily] = useState<MutationFamily>();
  const [succession, setSuccession] = useState(false);
  const [heirIds, setHeirIds] = useState<string[]>([]);
  const eligibleHeirs = family?.members.filter(member => !member.isDeceased && member.name.trim() && member.relationship.trim()) ?? [];
  const selectedHeirs = eligibleHeirs.filter(member => heirIds.includes(member.id));
  const successionReady = Boolean(family?.root.trim() && selectedHeirs.length && family.members.every(member => member.name.trim() && member.relationship.trim()));
  const beneficiaries = succession ? (successionReady ? selectedHeirs.map(member => member.name.trim()).join(', ') : '') : review?.applicant.trim() ?? '';
  const [sellerOverride, setSellerOverride] = useState<string>();
  const tenantSuggestions = parseRecordedTenants(review?.recordedTenants ?? '', review?.mouza);
  const prefilledSellers = answers.shareSale === 'no' && tenantSuggestions.length > 0;
  const suggestedSellers = tenantSuggestions.map(person => formatRecordedTenant(person, 'or')).join('\n');
  const seller = prefilledSellers ? sellerOverride ?? suggestedSellers : review?.seller ?? '';
  const approvalReview = review && { ...review, beneficiaries, seller };
  const [reviewedVersion, setReviewedVersion] = useState('');
  const [showReport, setShowReport] = useState(false);
  const [reportLanguage, setReportLanguage] = useState<'or' | 'en'>('or');
  const reportText = (en: string, or: string) => reportLanguage === 'or' ? or : en;
  const [findings, setFindings] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [forwarding, setForwarding] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  const hasDeath = answers.buyerDeceased === 'yes' || answers.tenantDeceased === 'yes';
  const bothAlive = answers.tenantDeceased === 'no' && (answers.buyerDeceased === 'no' || !(review?.deedNumber || review?.buyer));
  const needsTree = !bothAlive && ((outcome === 'mutation' && succession) || (hasDeath && answers.affectsSuccession === 'yes'));
  const familyComplete = Boolean(family?.root.trim() && family.members.length && family.members.every(member => member.name.trim() && member.relationship.trim()));
  const visibleChecks = [
    ...reportChecks.filter(([key]) => key !== 'buyerDeceased' || Boolean(review?.deedNumber || review?.buyer)),
    ...(hasDeath && !succession ? [['affectsSuccession', 'Does succession affect this case?', 'ଏହି ମାମଲାରେ ଉତ୍ତରାଧିକାର ପ୍ରଯୁଜ୍ୟ କି?']] as const : []),
    ...(needsTree ? [['annexure', 'Include a separate genealogy page?', 'ପୃଥକ ବଂଶାବଳୀ ପୃଷ୍ଠା ଯୋଡ଼ିବେ କି?']] as const : []),
    ...(answers.shareSale === 'yes' ? [['consent', 'Has consent been obtained from all co-tenants?', 'ସମସ୍ତ ସହ-ରୟତଙ୍କ ସମ୍ମତି ନିଆଯାଇଛି କି?']] as const : []),
  ];
  const hasRorMismatch = ['khataMatch', 'areaMatch', 'tenantMatch'].some(key => answers[key] === 'no');
  const missing = new Set(visibleChecks.filter(([key]) => !answers[key]).map(([key]) => String(key)));
  if (!review?.caseNumber.trim()) missing.add('caseNumber');
  if (hasRorMismatch && !answers.rorNotes?.trim()) missing.add('rorNotes');
  if (answers.shareSale === 'yes' && answers.consent === 'no' && !answers.pendingConsent?.trim()) missing.add('pendingConsent');
  if (needsTree && !familyComplete) missing.add('genealogy');
  if (outcome === 'mutation' && succession && (!successionReady || bothAlive)) missing.add('beneficiaries');
  if (outcome === 'mutation' && approvalReview) {
    for (const key of mutationApprovalMissing(approvalReview, answers, findings)) missing.add(key);
    if (!succession && !approvalReview.applicant.trim()) missing.add('applicant');
  }
  if (outcome === 'rejection' && !rejectionReason.trim()) missing.add('rejectionReason');
  if (outcome === 'further-hearing' && !hearingReason.trim()) missing.add('hearingReason');
  const reportReady = missing.size === 0;

  function star(key: string) {
    return missing.has(key) && <span className="ml-1 font-bold text-rose-700" aria-label={t('Required', 'ଆବଶ୍ୟକ')}>*</span>;
  }
  function reason(key: string, en = 'Select an answer to confirm the report.', or = 'ରିପୋର୍ଟ ନିଶ୍ଚିତ କରିବା ପାଇଁ ଉତ୍ତର ବାଛନ୍ତୁ।') {
    return missing.has(key) && <span className="block text-sm text-rose-800" id={`lrms-required-${key}`}>{t(en, or)}</span>;
  }
  function invalid(key: string) {
    return missing.has(key) ? { 'aria-invalid': true, 'aria-describedby': `lrms-required-${key}` } : {};
  }
  const version = JSON.stringify([review, answers, outcome, findings, recommendation, rejectionReason, hearingReason, nextDate, family, beneficiaries, seller]);
  const draftMatches = draftVersion === version;
  const evidenceSummary = [
    ...([['khataMatch', 'Khata number'], ['areaMatch', 'Recorded area'], ['tenantMatch', 'Recorded tenant names']] as const).map(([key, label]) =>
      answers[key] === 'yes' ? `${label} matched the RoR on manual review.` : answers[key] === 'no' ? `${label} differed from the RoR on manual review.` : ''),
    hasRorMismatch && answers.rorNotes,
    answers.tenantDeceased === 'yes' && 'A relevant recorded tenant is deceased.',
    answers.buyerDeceased === 'yes' && 'The deed buyer is deceased.',
    answers.shareSale === 'yes' && (answers.consent === 'yes' ? 'Consent was obtained from all co-tenants.'
      : answers.consent === 'no' ? `Consent remains pending for: ${answers.pendingConsent}.` : ''),
  ].filter(Boolean).join(' ');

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
      setSellerOverride(undefined);
      setOutcome('mutation');
      setRejectionReason('');
      setHearingReason('');
      setNextDate('');
      setDraftVersion('');
      setReviewedVersion('');
      setFamily(undefined);
      setSuccession(false);
      setHeirIds([]);
      setShowReport(false);
      setFindings('');
      setRecommendation('');
      setForwarding('');
      setCopyStatus('');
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
      <div className="grid gap-3 sm:grid-cols-3">{fields.map(([key, en, or]) => <label key={key}>{t(en, or)}{star(key)}
        <input {...invalid(key)} className={field} value={review[key]} onChange={event => setReview({ ...review, [key]: event.target.value })} />
        {key === 'proposedArea' ? reason(key, 'Enter a positive area no greater than the recorded area.', 'ରେକର୍ଡ ରକବାଠାରୁ ଅଧିକ ନ ହୋଇ ଶୂନ୍ୟଠାରୁ ଅଧିକ ରକବା ଲେଖନ୍ତୁ।')
          : key === 'measurementFee' ? reason(key, 'Enter the amount paid when the fee status is Paid.', 'ଶୁଳ୍କ ଦାଖଲ ହୋଇଥିଲେ ଦାଖଲ ରାଶି ଲେଖନ୍ତୁ।')
          : reason(key, 'Enter this case detail to confirm the report.', 'ରିପୋର୍ଟ ନିଶ୍ଚିତ କରିବା ପାଇଁ ଏହି ବିବରଣୀ ଲେଖନ୍ତୁ।')}
      </label>)}</div>
      <label className="block">{t('Recorded tenants from LRMS', 'LRMS ଅନୁଯାୟୀ ରେକର୍ଡଭୁକ୍ତ ରୟତ')}
        <textarea className={field} rows={4} value={review.recordedTenants} onChange={event => setReview({ ...review, recordedTenants: event.target.value })} />
      </label>
      <h3 className="font-bold">{t('Land schedule', 'ଜମିର ବିବରଣୀ')}</h3>
      {star('plots')}{reason('plots', 'Add a plot with its khata number and plot number.', 'ଖାତା ଓ ପ୍ଲଟ୍ ନମ୍ବର ସହ ଏକ ପ୍ଲଟ୍ ଯୋଡ଼ନ୍ତୁ।')}
      {!review.plots.length && <p>{t('No plot rows were extracted. Check the pasted schedule or add a row.', 'ପ୍ଲଟ୍ ବିବରଣୀ ମିଳିଲା ନାହିଁ। ପେଷ୍ଟ ଯାଞ୍ଚ କରନ୍ତୁ ବା ଧାଡ଼ି ଯୋଡ଼ନ୍ତୁ।')}</p>}
      {review.plots.map((plot, index) => <div key={index} className="grid gap-2 sm:grid-cols-4">
        {([['khata', 'Khata', 'ଖାତା'], ['plot', 'Plot', 'ପ୍ଲଟ୍'], ['acres', 'Recorded acres', 'ରେକର୍ଡ ରକବା (ଏକର)'], ['hectares', 'Recorded hectares', 'ରେକର୍ଡ ରକବା (ହେକ୍ଟର)'], ['kisam', 'Kisam', 'କିସମ'], ['satwa', 'Satwa', 'ସତ୍ତ୍ୱ'], ['portalTransaction', 'LRMS transaction acres', 'LRMS କାରବାର ରକବା (ଏକର)'], ['mutationAcres', 'Area for mutation (acres)', 'ମ୍ୟୁଟେସନ୍ ରକବା (ଏକର)']] as const).filter(([key]) => key !== 'mutationAcres' || review.plots.length > 1).map(([key, en, or]) =>
          <label key={key}>{t(en, or)}{star(`${key}-${index}`)}<input {...invalid(`${key}-${index}`)} className={field} value={plot[key]} onChange={event => setReview({
            ...review, plots: review.plots.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: event.target.value } : row),
          })} />{reason(`${key}-${index}`, key === 'mutationAcres' ? 'Enter a positive area no greater than the recorded area.' : key === 'acres' ? 'Enter a positive recorded area.' : 'Enter this plot detail.', 'ଏହି ପ୍ଲଟ୍‌ର ସଠିକ ବିବରଣୀ ଲେଖନ୍ତୁ।')}</label>)}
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
      <section className={panel}>
        <h3 className="font-bold">{t('Manual RoR and succession checks', 'ଖତିୟାନ ଓ ଉତ୍ତରାଧିକାର ଯାଞ୍ଚ')}</h3>
        <div className="grid gap-3 sm:grid-cols-2">{visibleChecks.map(([key, en, or]) => <label key={key}>{t(en, or)}{star(key)}
          <select {...invalid(key)} className={field} value={answers[key] ?? ''} onChange={event => setAnswers({ ...answers, [key]: event.target.value })}>
            <option value="">{t('Select', 'ବାଛନ୍ତୁ')}</option><option value="yes">{t('Yes', 'ହଁ')}</option><option value="no">{t('No', 'ନା')}</option>
            {!['annexure', 'affectsSuccession'].includes(key) && <option value="unverified">{t('Unverified', 'ଯାଞ୍ଚ ହୋଇନାହିଁ')}</option>}
          </select>
        {reason(key)}</label>)}</div>
        {hasRorMismatch && <label>{t('Explain the RoR discrepancy', 'ଖତିୟାନର ଅମେଳ ବିବରଣୀ')}{star('rorNotes')}
          <textarea {...invalid('rorNotes')} className={field} value={answers.rorNotes ?? ''} onChange={event => setAnswers({ ...answers, rorNotes: event.target.value })} />
        {reason('rorNotes', 'Explain which RoR details differ.', 'ଖତିୟାନର କେଉଁ ବିବରଣୀ ଭିନ୍ନ ତାହା ଲେଖନ୍ତୁ।')}</label>}
        {answers.shareSale === 'yes' && answers.consent === 'no' && <label>{t('Co-tenants whose consent is pending', 'ସମ୍ମତି ଦେବାକୁ ବାକି ଥିବା ସହ-ରୟତ')}{star('pendingConsent')}
          <input {...invalid('pendingConsent')} className={field} value={answers.pendingConsent ?? ''} onChange={event => setAnswers({ ...answers, pendingConsent: event.target.value })} />
        {reason('pendingConsent', 'List the co-tenants whose consent is pending.', 'ସମ୍ମତି ବାକି ଥିବା ସହ-ରୟତଙ୍କ ନାମ ଲେଖନ୍ତୁ।')}</label>}
        <label className="block">{t('Deed executant details', 'ଦଲିଲ ସମ୍ପାଦନକାରୀଙ୍କ ବିବରଣୀ')}
          <textarea className={field} rows={prefilledSellers ? Math.min(tenantSuggestions.length + 1, 10) : 3}
            value={seller} onChange={event => {
              if (prefilledSellers) setSellerOverride(event.target.value);
              else setReview({ ...review, seller: event.target.value });
            }} />
        </label>
        {prefilledSellers && <div className="flex flex-wrap items-center gap-2 text-sm">
          <p>{t('Prefilled from the recorded tenants. Check the deed and keep only its executants.', 'ରେକର୍ଡଭୁକ୍ତ ରୟତଙ୍କ ତଥ୍ୟରୁ ପୂରଣ ହୋଇଛି। ଦଲିଲ ଯାଞ୍ଚ କରି କେବଳ ସମ୍ପାଦନକାରୀଙ୍କ ତଥ୍ୟ ରଖନ୍ତୁ।')}</p>
          {sellerOverride !== undefined && <button type="button" className="rounded border px-2 py-1" onClick={() => {
            if (window.confirm(t('Replace the edited sellers with the RoR suggestions?', 'ସମ୍ପାଦିତ ତଥ୍ୟ ବଦଳାଇ ଖତିୟାନ ତଥ୍ୟ ନେବେ କି?'))) setSellerOverride(undefined);
          }}>{t('Restore RoR suggestions', 'ଖତିୟାନ ତଥ୍ୟ ପୁନଃ ନିଅନ୍ତୁ')}</button>}
        </div>}
        <div className="grid gap-2 sm:grid-cols-3">{reportPartyFields.filter(([key]) => !key.startsWith('seller') || answers.shareSale === 'yes').map(([key,en,or]) => <label key={key}>{t(en,or)}
          <input className={field} value={answers[key] ?? ''} onChange={event => setAnswers({ ...answers, [key]: event.target.value })} />
        </label>)}</div>
      </section>
      <h3 className="font-bold">{t('Enquiry confirmation', 'ତଦନ୍ତ ନିଶ୍ଚିତକରଣ')}</h3>
      <div className="grid gap-3 sm:grid-cols-2">{enquiryQuestions.map(([key, en, or]) => <label key={key}>{t(en, or)}{star(key)}
        <select {...invalid(key)} className={field} value={answers[key] ?? ''} onChange={event => setAnswers({ ...answers, [key]: event.target.value })}>
          <option value="">{t('Unconfirmed', 'ନିଶ୍ଚିତ ହୋଇନାହିଁ')}</option><option value="yes">{t('Yes', 'ହଁ')}</option><option value="no">{t('No', 'ନା')}</option>
        </select>
      {reason(key)}</label>)}</div>
      <section className={panel}>
        <h3 className="font-bold">{t('Enquiry findings and outcome', 'ତଦନ୍ତ ଫଳାଫଳ ଓ ସୁପାରିସ')}</h3>
        <label className="block">{t('RI outcome', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମତ')}
          <select className={field} value={outcome} onChange={event => { setOutcome(event.target.value as LrmsOutcome['kind']); setCopyStatus(''); }}>
            <option value="mutation">{t('Recommend mutation', 'ମ୍ୟୁଟେସନ୍ ପାଇଁ ସୁପାରିଶ')}</option>
            <option value="rejection">{t('Recommend rejection', 'ନାମଞ୍ଜୁର ପାଇଁ ସୁପାରିଶ')}</option>
            <option value="further-hearing">{t('Further hearing required', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣି ଆବଶ୍ୟକ')}</option>
          </select>
        </label>
        {outcome === 'rejection' && <label className="block">{t('Main reason for rejection', 'ନାମଞ୍ଜୁରର ମୁଖ୍ୟ କାରଣ')}{star('rejectionReason')}
          <textarea {...invalid('rejectionReason')} className={field} rows={3} value={rejectionReason} onChange={event => setRejectionReason(event.target.value)} />
        {reason('rejectionReason', 'Enter the main ground for recommending rejection.', 'ନାମଞ୍ଜୁର ସୁପାରିସର କାରଣ ଲେଖନ୍ତୁ।')}</label>}
        {outcome === 'further-hearing' && <>
          <label className="block">{t('Reason for further hearing', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣିର କାରଣ')}{star('hearingReason')}
            <textarea {...invalid('hearingReason')} className={field} rows={3} value={hearingReason} onChange={event => setHearingReason(event.target.value)} />
          {reason('hearingReason', 'Enter why another hearing is required.', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣିର କାରଣ ଲେଖନ୍ତୁ।')}</label>
          <label className="block">{t('Next hearing date (optional)', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣି ତାରିଖ (ଇଚ୍ଛାଧୀନ)')}
            <input className={field} type="date" value={nextDate} onChange={event => setNextDate(event.target.value)} />
          </label>
        </>}
        {outcome === 'mutation' && <>
          <div className="grid gap-3 sm:grid-cols-2">
            {approvalChoices.filter(([key]) => (key !== 'deedResult' || answers.deed === 'yes') &&
              ((key !== 'enquiryOfficer' && key !== 'enquiryReport') || answers.field === 'yes')).map(([key, en, or, options]) =>
              <label key={key}>{t(en, or)}{star(key)}
                <select {...invalid(key)} className={field} value={answers[key] ?? ''} onChange={event => setAnswers({ ...answers, [key]: event.target.value })}>
                  <option value="">{t('Unverified', 'ଯାଞ୍ଚ ହୋଇନାହିଁ')}</option>
                  {options.map(([value, english, odia]) => <option key={value} value={value}>{t(english, odia)}</option>)}
                </select>
              {reason(key)}</label>)}
            {mutationLandChecks.map(([key, en, or]) => <label key={key}>{t(en, or)}{star(key)}
              <select {...invalid(key)} className={field} value={answers[key] ?? ''} onChange={event => setAnswers({ ...answers, [key]: event.target.value })}>
                <option value="">{t('Unverified', 'ଯାଞ୍ଚ ହୋଇନାହିଁ')}</option><option value="yes">{t('Yes', 'ହଁ')}</option><option value="no">{t('No', 'ନା')}</option>
              </select>
            {reason(key)}</label>)}
            {answers.attendance === 'representative' && <label>{t('Representative name and capacity', 'ପ୍ରତିନିଧିଙ୍କ ନାମ ଓ ପରିଚୟ')}{star('representative')}
              <input {...invalid('representative')} className={field} value={answers.representative ?? ''} onChange={event => setAnswers({ ...answers, representative: event.target.value })} />
            {reason('representative', 'Enter the representative’s name and capacity.', 'ପ୍ରତିନିଧିଙ୍କ ନାମ ଓ ପରିଚୟ ଲେଖନ୍ତୁ।')}</label>}
            {answers.fee === 'paid' && <>
              <label>{t('Receipt number', 'ରସିଦ ସଂଖ୍ୟା')}{star('receiptNo')}<input {...invalid('receiptNo')} className={field} value={answers.receiptNo ?? ''} onChange={event => setAnswers({ ...answers, receiptNo: event.target.value })} />{reason('receiptNo', 'Enter the receipt number for the fee paid.', 'ଦାଖଲ ଶୁଳ୍କର ରସିଦ ନମ୍ବର ଲେଖନ୍ତୁ।')}</label>
              <label>{t('Receipt date', 'ରସିଦ ତାରିଖ')}{star('receiptDate')}<input {...invalid('receiptDate')} className={field} type="date" value={answers.receiptDate ?? ''} onChange={event => setAnswers({ ...answers, receiptDate: event.target.value })} />{reason('receiptDate', 'Enter the date on the receipt.', 'ରସିଦ ତାରିଖ ଲେଖନ୍ତୁ।')}</label>
            </>}
          </div>
          <label className="block">{t('Verified possession finding (complete sentence)', 'ଯାଞ୍ଚ ହୋଇଥିବା ଦଖଲ ବିବରଣୀ')}{star('possession')}
            <textarea {...invalid('possession')} className={field} rows={2} value={answers.possession ?? ''} onChange={event => setAnswers({ ...answers, possession: event.target.value })} />
          {reason('possession', 'Record the verified possession finding.', 'ଯାଞ୍ଚ ହୋଇଥିବା ଦଖଲ ବିବରଣୀ ଲେଖନ୍ତୁ।')}</label>

        <label className="block">{t('Confirmed objection period (days)', 'ନିଶ୍ଚିତ ଆପତ୍ତି ଅବଧି (ଦିନ)')}{star('confirmedObjectionDays')}
          <input {...invalid('confirmedObjectionDays')} className={field} inputMode="numeric" value={review.confirmedObjectionDays} onChange={event => setReview({ ...review, confirmedObjectionDays: event.target.value })} />
        {reason('confirmedObjectionDays', 'Enter a positive whole number when expiry is confirmed.', 'ଅବଧି ଶେଷ ନିଶ୍ଚିତ ହେଲେ ଶୂନ୍ୟଠାରୁ ଅଧିକ ପୂର୍ଣ୍ଣ ସଂଖ୍ୟା ଲେଖନ୍ତୁ।')}</label>
        <fieldset className="space-y-2">
          <legend className="font-semibold">{t('Proposed beneficiaries', 'ପ୍ରସ୍ତାବିତ ହିତାଧିକାରୀ')}{star('beneficiaries')}</legend>
          <label className="block">
            <select {...invalid('beneficiaries')} className={field} aria-label={t('Beneficiary basis', 'ହିତାଧିକାରୀଙ୍କ ଆଧାର')} value={succession ? 'heirs' : 'applicant'} onChange={event => {
              const isSuccession = event.target.value === 'heirs';
              setSuccession(isSuccession);
              setCopyStatus('');
              if (isSuccession && !family) setFamily({ root: '', members: [] });
            }}>
              <option value="applicant">{t('Same as applicant', 'ଆବେଦନକାରୀ ନିଜେ')}</option>
              <option value="heirs" disabled={bothAlive}>{t('Different beneficiaries — succession', 'ଭିନ୍ନ ହିତାଧିକାରୀ — ଉତ୍ତରାଧିକାର')}</option>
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
          {reason('beneficiaries', bothAlive && succession ? 'Both parties are alive. Select Same as applicant or correct their status.' : succession ? 'Complete the genealogy and select the proposed living heirs.' : 'Enter the applicant’s name above.', 'ଆବେଦନକାରୀଙ୍କ ନାମ ଲେଖନ୍ତୁ କିମ୍ବା ବଂଶାବଳୀ ପୂରଣ କରି ଉତ୍ତରାଧିକାରୀ ବାଛନ୍ତୁ।')}
        </fieldset>
        <label className="block">{t('Enquiry findings and explanations', 'ତଦନ୍ତ ଫଳାଫଳ ଓ ସ୍ପଷ୍ଟୀକରଣ')}{star('findings')}
          <textarea {...invalid('findings')} className={field} rows={3} value={findings} onChange={event => setFindings(event.target.value)} />
        {reason('findings', 'Explain the objection, deed discrepancy, or restriction recorded above.', 'ଉପରେ ଥିବା ଆପତ୍ତି, ଦଲିଲର ଅମେଳ ବା କଟକଣା ବୁଝାନ୍ତୁ।')}</label>
        <label className="block">{t('RI recommendation', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମତାମତ')}
          <textarea className={field} rows={2} value={recommendation} onChange={event => setRecommendation(event.target.value)} />
        </label>
        </>}
        <p className="text-sm">{t('Unconfirmed answers are omitted. Review the mutation area, objection period and name differences before pasting into LRMS.', 'ଅନିଶ୍ଚିତ ଉତ୍ତର ବାଦ ଦିଆଯାଏ। LRMS ରେ ପେଷ୍ଟ ପୂର୍ବରୁ ମ୍ୟୁଟେସନ୍ ରକବା, ଆପତ୍ତି ଅବଧି ଓ ନାମ ଭିନ୍ନତା ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>
      </section>
      {missing.has('genealogy') && <p>{star('genealogy')}{reason('genealogy', 'Enter the deceased person and each heir’s name and relationship in the genealogy below.', 'ତଳେ ବଂଶାବଳୀରେ ମୃତ ବ୍ୟକ୍ତିଙ୍କ ନାମ ଓ ପ୍ରତ୍ୟେକ ଉତ୍ତରାଧିକାରୀଙ୍କ ନାମ ଏବଂ ସମ୍ପର୍କ ଲେଖନ୍ତୁ।')}</p>}
      {needsTree && <LrmsGenealogy language={language} family={family ?? { root: '', members: [] }} required onChange={value => {
        setFamily(value);
        setHeirIds(previous => previous.filter(id => value?.members.some(member => member.id === id && !member.isDeceased)));
      }} />}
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
          <article id="lrms-enquiry-report" data-landscape-report lang={reportLanguage} className="space-y-3 bg-white p-4 text-black">
            <header className="text-center">
              <h2 className="text-xl font-bold">{reportText('Mutation Field Enquiry Report', 'ଦାଖଲ ଖାରଜ ତଦନ୍ତ ରିପୋର୍ଟ')}</h2>
              <p>{reportText('Mutation Case No.', 'ମ୍ୟୁଟେସନ୍ ମାମଲା ସଂଖ୍ୟା')} {review.caseNumber}</p>
            </header>
            <div className="grid grid-cols-3 divide-x rounded border text-sm">
              <div className="p-2"><strong>{reportText('Seller', 'ବିକ୍ରେତା')}</strong><p className="whitespace-pre-wrap">{seller || '—'}</p>
                {answers.shareSale === 'yes' && reportPartyFields.slice(0, 3).map(([key,en,or]) => <p key={key}>{reportText(en,or)} · {answers[key] || '—'}</p>)}</div>
              <div className="p-2">{fields.filter(([key]) => ['mouza', 'hearingDate', 'deedNumber', 'deedDate', 'registrationOffice', 'policeStation'].includes(key) && review[key].trim()).map(([key,en,or]) =>
                <p key={key}><strong>{reportText(en,or)}</strong> · {review[key]}</p>)}</div>
              <div className="p-2"><p><strong>{reportText('Applicant', 'ଆବେଦନକାରୀ')}</strong> · {review.applicant || '—'}</p>
                <p><strong>{reportText('Buyer', 'କ୍ରେତା')}</strong> · {review.buyer || '—'}</p>
                {reportPartyFields.slice(3).map(([key,en,or]) => <p key={key}>{reportText(en,or)} · {answers[key] || '—'}</p>)}</div>
            </div>
            {review.plots.length > 0 && <div className="overflow-x-auto"><table className="w-full border-collapse text-xs [&_th]:border [&_th]:p-1 [&_td]:border [&_td]:p-1">
              <thead><tr className="bg-slate-100"><th colSpan={6}>{reportText('Existing RoR', 'ହାଲ ବନ୍ଦୋବସ୍ତ ମୁତାବକ')}</th><th colSpan={6}>{reportText('Enquiry findings', 'ତଦନ୍ତ ମୁତାବକ')}</th></tr>
                <tr>{[
                  ['Recorded tenants','ରୟତଙ୍କ ନାମ'], ['Khata','ଖାତା'], ['Plot','ପ୍ଲଟ୍'], ['Recorded acres','ରେକର୍ଡ ରକବା (ଏକର)'], ['Deed acres','ଦଲିଲ ରକବା (ଏକର)'], ['Kisam','କିସମ'],
                  ['Proposed tenants','ପ୍ରସ୍ତାବିତ ରୟତ'], ['New khata','ନୂଆ ଖାତା'], ['New plot','ନୂଆ ପ୍ଲଟ୍'], ['Proposed acres','ପ୍ରସ୍ତାବିତ ରକବା (ଏକର)'], ['Kisam','କିସମ'], ['Remarks','ମନ୍ତବ୍ୟ'],
                ].map(([en,or], index) => <th key={index} scope="col">{reportText(en,or)}</th>)}</tr>
              </thead>
              <tbody>{review.plots.map((row, index) => {
                const area = review.plots.length === 1 ? review.proposedArea : row.mutationAcres;
                const total = Number(row.acres);
                const proposed = Number(area);
                const valid = Boolean(row.plot.trim() && row.acres.trim() && proposed > 0 && proposed <= total);
                const partial = valid && proposed < total;
                const proposedPlot = valid ? row.plot.trim() + (partial ? '/1' : '') : '';
                return <tr key={index}>
                  {[review.recordedTenants, row.khata, row.plot, row.acres, row.portalTransaction, row.kisam].map((value, cell) => <td key={cell} className="whitespace-pre-wrap">{value}</td>)}
                  {outcome === 'mutation' ? [beneficiaries, '', proposedPlot, valid ? area : '', valid ? row.kisam : '',
                    partial ? `${reportText('Balance', 'ଅବଶିଷ୍ଟ ରକବା')} ${(total - proposed).toFixed(4)} ${reportText('acres', 'ଏକର')}` : '',
                  ].map((value, cell) => <td key={cell}>{value}</td>) : <td colSpan={6}>{outcome === 'rejection'
                    ? reportText('No RoR change proposed.', 'ଖତିୟାନରେ ପରିବର୍ତ୍ତନ ପ୍ରସ୍ତାବିତ ନୁହେଁ।')
                    : reportText('Further hearing required.', 'ପରବର୍ତ୍ତୀ ଶୁଣାଣି ଆବଶ୍ୟକ।')}</td>}
                </tr>;
              })}</tbody>
            </table></div>}
            <h3 className="font-bold">{reportText('Enquiry remarks', 'ତଦନ୍ତ ମନ୍ତବ୍ୟ')}</h3>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>{reportText('Possession', 'ଦଖଲ ସ୍ଥିତି')} · {answers.possession || reportText('Unverified', 'ଯାଞ୍ଚ ହୋଇନାହିଁ')}</li>
              <li>{reportText('Seller and RoR name discrepancy and genealogy', 'ବିକ୍ରେତା ଓ ଖତିୟାନ ରୟତଙ୍କ ନାମରେ ଅମେଳ ଏବଂ କୁର୍ସିନାମା')} · {answers.rorNotes || reportText('See RoR and succession checks below.', 'ତଳେ ଖତିୟାନ ଓ ବଂଶାବଳୀ ଯାଞ୍ଚ ଦେଖନ୍ତୁ।')}</li>
              <li>{reportText('Permission for restricted transfer', 'ହସ୍ତାନ୍ତର କଟକଣା ଓ ଦକ୍ଷ ଅଧିକାରୀଙ୍କ ଅନୁମତି')} · {answers.transfer === 'no' ? reportText('Restriction does not apply.', 'କଟକଣା ପ୍ରଯୁଜ୍ୟ ନୁହେଁ।') : answers.transfer === 'yes' ? reportText('Restriction applies. See enquiry findings.', 'କଟକଣା ପ୍ରଯୁଜ୍ୟ। ତଦନ୍ତ ଫଳାଫଳ ଦେଖନ୍ତୁ।') : reportText('Unverified', 'ଯାଞ୍ଚ ହୋଇନାହିଁ')}</li>
            </ol>
            <dl className="grid grid-cols-2 gap-1 text-xs">
              {[...visibleChecks, ...mutationLandChecks].map(([key,en,or]) => <div key={key}><dt className="font-semibold">{reportText(en,or)}</dt>
                <dd>{answers[key] === 'yes' ? reportText('Yes', 'ହଁ') : answers[key] === 'no' ? reportText('No', 'ନା') : reportText('Unverified', 'ଯାଞ୍ଚ ହୋଇନାହିଁ')}</dd></div>)}
            </dl>
            {answers.shareSale === 'yes' && answers.consent === 'no' && <p>{reportText('Consent pending', 'ସମ୍ମତି ବାକି')} · {answers.pendingConsent}</p>}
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
            <footer className="lrms-report-signatures break-inside-avoid pt-5 text-xs" data-ri-signoff>
              <div>{reportText('Applicant signature', 'ଦରଖାସ୍ତକାରୀଙ୍କ ସ୍ୱାକ୍ଷର')}</div>
              <div>{reportText('Seller signature (if applicable)', 'ବିକ୍ରେତାଙ୍କ ସ୍ୱାକ୍ଷର (ପ୍ରଯୁଜ୍ୟ ହେଲେ)')}</div>
              <div>{reportText('Witness signatures', 'ସାକ୍ଷୀଙ୍କ ସ୍ୱାକ୍ଷର')}<br />୧. ______________<br />୨. ______________<br />୩. ______________</div>
              <div><div className="min-h-8 w-28" data-ri-signature-slot />{reportText('RI signature and date', 'ତଦନ୍ତକାରୀଙ୍କ ସ୍ୱାକ୍ଷର ଓ ତାରିଖ')} __________</div>
            </footer>
            {needsTree && familyComplete && answers.annexure === 'no' && <p className="text-sm">
              <strong>{reportText('Succession details', 'ଉତ୍ତରାଧିକାର ବିବରଣୀ')}</strong> · {family?.root} · {family?.members.filter(member => !member.isDeceased).map(member => member.name).join(', ')}
            </p>}
            {needsTree && familyComplete && answers.annexure === 'yes' && <MutationGenealogyPage family={family} language={reportLanguage} caseNumber={review.caseNumber} />}
          </article>
          {!reportReady
            ? <p role="status">{t('Complete the required enquiry answers and the case outcome before printing.', 'ପ୍ରିଣ୍ଟ ପୂର୍ବରୁ ଆବଶ୍ୟକ ତଦନ୍ତ ଉତ୍ତର ଓ ସୁପାରିସ ପୂରଣ କରନ୍ତୁ।')}</p>
            : <ReportPreviewAction targetId="lrms-enquiry-report" language={language} />}
        </>}
      </section>
      <section className={panel}>
        <h3 className="font-bold">{t('English LRMS forwarding draft', 'ଇଂରାଜୀ LRMS ପ୍ରେରଣ ଖସଡ଼ା')}</h3>
        <button type="button" disabled={!showReport || !reportReady} className="rounded-lg border px-3 py-2 disabled:opacity-50"
          onClick={() => setReviewedVersion(version)}>{t('Confirm enquiry report reviewed', 'ତଦନ୍ତ ରିପୋର୍ଟ ଯାଞ୍ଚ ନିଶ୍ଚିତ କରନ୍ତୁ')}</button>
        {reviewedVersion !== version && <p className="text-sm">{(!reportReady ? t('Resolve the starred fields above to enable confirmation.', 'ନିଶ୍ଚିତ କରିବା ପାଇଁ ଉପରେ ତାରକା ଚିହ୍ନିତ ତଥ୍ୟ ପୂରଣ କରନ୍ତୁ।') : t('Preview and confirm the current enquiry report before generating forwarding text.', 'ପ୍ରେରଣ ଖସଡ଼ା ପୂର୍ବରୁ ତଦନ୍ତ ରିପୋର୍ଟ ଦେଖି ଯାଞ୍ଚ ନିଶ୍ଚିତ କରନ୍ତୁ।'))}</p>}
        <button type="button" disabled={!reportReady || reviewedVersion !== version} className="rounded-lg bg-emerald-900 px-4 py-2 text-white disabled:opacity-50"
          onClick={() => {
            if (forwarding && !window.confirm(t('Replace the current draft with a new draft from the review fields?', 'ବର୍ତ୍ତମାନର ଖସଡ଼ା ବଦଳାଇ ନୂଆ ଖସଡ଼ା କରିବେ କି?'))) return;
            const profile = getRIProfile();
            const decision: LrmsOutcome = outcome === 'rejection' ? { kind: outcome, reason: rejectionReason }
              : outcome === 'further-hearing' ? { kind: outcome, reason: hearingReason, nextDate: nextDate.split('-').reverse().join('/') }
              : { kind: outcome };
            setForwarding(buildLrmsForwarding(approvalReview!, answers, findings, recommendation, { circle: profile.riCircle, tahasil: profile.tahasil }, decision, evidenceSummary));
            setDraftVersion(version);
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
      <details><summary>{t('Order-sheet history', 'ଆଦେଶ ପତ୍ର ଇତିହାସ')}</summary>
        {extracted.history.map((order, index) => <div className="mt-2" key={index}><strong>{order.date}</strong><p className="whitespace-pre-wrap">{order.notes}</p></div>)}
      </details>
      {extracted.previous && <details><summary>{t('Previous forwarding remarks', 'ପୂର୍ବ ପ୍ରେରଣ ମନ୍ତବ୍ୟ')}</summary>
        <p className="mt-2 whitespace-pre-wrap">{extracted.previous.notes}</p>
      </details>}
    </section>}
  </section>;
}
