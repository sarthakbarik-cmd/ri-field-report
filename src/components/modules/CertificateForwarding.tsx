import type { ReactNode } from 'react';
import communityLists from '../../data/certificateCommunities.json';
import { useState } from 'react';
import type { RIProfile } from '../../types';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { readBhulekhTenants } from '../../utils/bhulekhCorrection';
import { normalizeCertificateName as nameKey, parseCertificateApplication } from '../../utils/certificateForwarding';
import { BhulekhKhataLookup, type KhataSelection } from './BhulekhKhataLookup';

const certificates = { ST: 'Scheduled Tribe', SC: 'Scheduled Caste', SEBC: 'Socially and Educationally Backward Classes', OBC: 'Other Backward Classes' };
const communitySources = {
  ST: '/2024-03/ST%20Community%20List%20Final.pdf',
  SC: '/2020-02/ScheduledCast_List.pdf',
  SEBC: '/2024-01/216%20REVISED%20LIST%20OF%20SEBC%20AS%20PER%20NOTIFICATION%20OF%20GOVERNMENT%20OF%20ODISHA%2019.01.2024%20Final.pdf',
  OBC: '/2021-09/OBC_List_Central_Web-upload_.pdf',
};
const relationships = [
  ['father', 'Father', 'ପିତା'], ['grandfather', 'Grandfather', 'ଜେଜେବାପା'],
  ['great-grandfather', 'Great-grandfather', 'ଅଣଜେଜେବାପା'], ['other', 'Other', 'ଅନ୍ୟ'],
] as const;
const findings = [
  ['exact', 'Exact spelling match', 'ବନାନ ମେଳ ଖାଉଛି'],
  ['variation', 'Name variation verified as the same person', 'ନାମ ଭିନ୍ନ, ବ୍ୟକ୍ତି ସମାନ ବୋଲି ଯାଞ୍ଚ ହୋଇଛି'],
  ['different', 'Different person', 'ଭିନ୍ନ ବ୍ୟକ୍ତି'],
  ['unknown', 'Unable to confirm', 'ନିଶ୍ଚିତ କରିହେଲା ନାହିଁ'],
] as const;
const evidenceOptions = [
  ['bhulekh', 'Official Bhulekh RoR', 'ସରକାରୀ ଭୂଲେଖ ଖତିୟାନ'],
  ['manual', 'RoR copy checked manually', 'ଖତିୟାନ ନକଲ ଯାଞ୍ଚ'],
  ['lineage', 'Lineage document', 'ବଂଶାବଳୀ ପ୍ରମାଣ'],
  ['field', 'Field enquiry', 'କ୍ଷେତ୍ର ତଦନ୍ତ'],
  ['other', 'Other', 'ଅନ୍ୟ'],
] as const;
const fields = [
  ['reference', 'Application reference', 'ଆବେଦନ ସଂଖ୍ୟା'], ['applicant', 'Applicant', 'ଆବେଦନକାରୀ'],
  ['parent', 'Father’s name', 'ପିତାଙ୍କ ନାମ'], ['village', 'Permanent village', 'ସ୍ଥାୟୀ ଗ୍ରାମ'],
  ['circle', 'RI Circle', 'ରାଜସ୍ୱ ମଣ୍ଡଳ'], ['tahasil', 'Tahasil', 'ତହସିଲ'],
  ['purpose', 'Purpose', 'ଉଦ୍ଦେଶ୍ୟ'], ['community', 'Claimed community', 'ଆବେଦନରେ ଉଲ୍ଲେଖିତ ଜାତି'],
  ['landDistrict', 'RoR district', 'ଖତିୟାନ ଜିଲ୍ଲା'], ['landTahasil', 'RoR Tahasil', 'ଖତିୟାନ ତହସିଲ'],
  ['landVillage', 'RoR village', 'ଖତିୟାନ ମୌଜା'], ['khata', 'Khata number', 'ଖାତା ସଂଖ୍ୟା'],
  ['tenant', 'Tenant in application', 'ଆବେଦନରେ ଉଲ୍ଲେଖିତ ରୟତ'], ['relation', 'Relationship as entered', 'ଆବେଦନରେ ଉଲ୍ଲେଖିତ ସମ୍ପର୍କ'],
] as const;
function locationKey(value: string) {
  return nameKey(value).replace(/^(keonjhar|kendujhar|କେନ୍ଦୁଝର)$/, 'kendujhar').replace(/^ଚମ୍ପୁଆ$/, 'champua');
}

const input = 'block w-full rounded-lg border border-slate-300 bg-white p-2';
const button = 'rounded-lg bg-emerald-800 px-3 py-2 text-white disabled:opacity-50';

export function CertificateForwarding({ uid, profile, language, onProfile, importedSource, renderBhulekh }: { uid?: string; profile: RIProfile; language: 'or' | 'en'; onProfile: () => void; importedSource?: string; renderBhulekh?: (application: ReturnType<typeof parseCertificateApplication>, apply: (record: KhataSelection, selectedTenant?: string) => void, birthVerification: boolean) => ReactNode }) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const imported = importedSource ? parseCertificateApplication(importedSource) : undefined;
  const [category, setCategory] = useState<keyof typeof certificates>(() => {
    const code = imported?.reference.match(/^E-(ST|SC|SEB|OBC)/)?.[1];
    return code === 'SEB' ? 'SEBC' : code === 'SC' || code === 'OBC' ? code : 'ST';
  });
  const [source, setSource] = useState(importedSource ?? '');
  const [application, setApplication] = useState<ReturnType<typeof parseCertificateApplication>>(imported);
  const [lookupError, setLookupError] = useState('');
  const [ror, setRor] = useState<KhataSelection>();
  const [tenant, setTenant] = useState('');
  const [community, setCommunity] = useState('');
  const [communitySearch, setCommunitySearch] = useState(imported?.community ?? '');
  const [evidence, setEvidence] = useState<string[]>([]);
  const [nameFinding, setNameFinding] = useState('');
  const [otherRelationship, setOtherRelationship] = useState('');
  const [relationship, setRelationship] = useState('');
  const [birthVerification, setBirthVerification] = useState(false);
  const [externalVerification, setExternalVerification] = useState(false);
  const [recipientOverride, setRecipientOverride] = useState<string>();
  const [recipientConfirmed, setRecipientConfirmed] = useState(false);
  const [income, setIncome] = useState('');
  const [outcome, setOutcome] = useState('');
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const backward = category === 'SEBC' || category === 'OBC';
  const matchingVillages = profile.jurisdiction?.villages.filter(village => nameKey(village.name) === nameKey(application?.landVillage ?? '')) ?? [];
  const jurisdictionMatches = (!application?.landTahasil || locationKey(application.landTahasil) === locationKey(profile.tahasil))
    && (!application?.landDistrict || locationKey(application.landDistrict) === locationKey(profile.district));
  const tenants = ror ? readBhulekhTenants(ror.recordedTenantsText, ror.village) : [];
  const communityEntries: { number: number; label: string; note?: string }[] = communityLists[category];
  const selectedCommunity = communityEntries.find(entry => String(entry.number) === community);
  const visibleCommunities = communityEntries.filter(entry => entry === selectedCommunity
    || nameKey(entry.label).includes(nameKey(communitySearch)) || String(entry.number) === communitySearch.trim());
  const confirmedRelationship = relationship === 'self' ? 'Applicant' : relationship === 'other' ? otherRelationship.trim() : relationships.find(([key]) => key === relationship)?.[1];
  const needsTenantCheck = Boolean(birthVerification || tenant || (application?.tenant && (evidence.includes('bhulekh') || evidence.includes('manual'))));
  const identityConfirmed = nameFinding === 'exact' || nameFinding === 'variation';
  const addressTahasil = (birthVerification || externalVerification ? application?.permanentTahasil : application?.presentTahasil)?.trim() ?? '';
  const applyingTahasil = application?.officeTahasil ?? '';
  const recipient = (recipientOverride ?? (addressTahasil || applyingTahasil)).trim();
  const recipientNeedsConfirmation = !addressTahasil || (applyingTahasil && locationKey(applyingTahasil) !== locationKey(addressTahasil))
    || locationKey(recipient) !== locationKey(addressTahasil);
  const canDraft = Boolean(application?.reference.trim() && application.applicant.trim() && recipient && (!recipientNeedsConfirmation || recipientConfirmed) && (externalVerification
    ? application.presentVillage.trim() && application.presentTahasil.trim() && application.village.trim() && application.permanentTahasil.trim() && application.permanentDistrict.trim()
    : outcome
    && (relationship !== 'other' || otherRelationship.trim())
    && (outcome === 'recommend' ? selectedCommunity && evidence.length && (!needsTenantCheck || (confirmedRelationship && identityConfirmed))
      && (!birthVerification || (application.presentVillage.trim() && application.presentTahasil.trim()
        && ((ror && tenant && evidence.includes('bhulekh'))
          || (evidence.includes('manual') && application.khata.trim() && application.landVillage.trim() && application.tenant.trim())))) : reason.trim())));

  function resetTenantFindings() {
    setRelationship('');
    setOtherRelationship('');
    setNameFinding('');
    setEvidence(values => values.filter(value => value !== 'bhulekh'));
  }

  function generate() {
    if (!application || !canDraft) return;
    const certificate = `${certificates[category]} Certificate`;
    const location = [application.village, application.circle && `${application.circle} RI Circle`, application.tahasil && `${application.tahasil} Tahasil`].filter(Boolean).join(', ');
    if (externalVerification || (outcome === 'recommend' && selectedCommunity)) {
      const residence = application.village ? 'village ' + application.village : '';
      const jurisdiction = [application.circle && `${application.circle} RI Circle`, application.tahasil && `${application.tahasil} Tahasil`].filter(Boolean).join(', ');
      const address = [residence, jurisdiction].filter(Boolean).join(residence ? ' under ' : '');
      const salutation = /^shri$/i.test(application.salutation) ? 'Sri' : application.salutation;
      const applicantName = [salutation, application.applicant].filter(Boolean).join(' ');
      const child = /^male$/i.test(application.gender) ? 'S/o' : /^female$/i.test(application.gender) ? 'D/o' : 'child of';
      const spouse = (birthVerification || externalVerification) && application.spouse.trim() ? `wife of ${application.spouse.trim()}` : '';
      const family = [application.parent && `${child} ${application.parent}`, spouse].filter(Boolean).join(' and ');
      const applicant = `The applicant, ${applicantName}${family ? `, ${family}` : ''},`;
      const currentJurisdiction = [application.presentCircle && `${application.presentCircle} RI Circle`, application.presentTahasil && `${application.presentTahasil} Tahasil`].filter(Boolean).join(', ');
      const purpose = /^for service$/i.test(application.purpose.trim()) ? ' for service purposes'
        : application.purpose.trim() ? ` (${application.purpose.trim()})` : '';
      if (externalVerification) {
        const permanentAddress = `village ${application.village}, ${application.permanentTahasil} Tahasil, ${application.permanentDistrict} district`;
        setDraft([
          `${applicant} presently resides in village ${application.presentVillage} under ${currentJurisdiction}. The application records the permanent address as ${permanentAddress}. The applicant has applied for a ${certificate}${purpose}.${
            application.community.trim() ? ` The community stated in the application is “${application.community.trim()}”.` : ''
          }`,
          backward && income.trim() && `The verified annual income of the applicant's parents from all sources is Rs. ${income.trim()}.`,
          `The application is forwarded to the Tahasildar, ${recipient}, for further action at his end to enable verification of the applicant’s caste status by birth by the competent authority having jurisdiction over the applicant’s permanent address at ${permanentAddress}.`,
        ].filter(Boolean).join('\n\n'));
        setCopyStatus('');
        return;
      }
      if (!selectedCommunity) return;
      const verificationCircle = profile.riCircle || application.circle.trim();
      const verificationTahasil = profile.tahasil || application.permanentTahasil.trim();
      const referralOffice = verificationCircle ? `${verificationCircle} RI Circle` : `the RI office for ${verificationTahasil} Tahasil`;
      const introduction = birthVerification
        ? `${applicant} presently resides in village ${application.presentVillage} under ${currentJurisdiction}. The application was referred to ${referralOffice} for verification of caste status by birth.`
        : address
        ? `${applicant} is a permanent resident of ${address}. The applicant has applied for a ${certificate}${purpose}.`
        : `${applicant} has applied for a ${certificate}${purpose}.`;
      const onlineRor = ror && tenant && evidence.includes('bhulekh') ? ror : undefined;
      const manualRor = evidence.includes('manual') && application.khata && application.landVillage;
      const record = onlineRor || (manualRor ? { khata: application.khata, village: application.landVillage } : undefined);
      const recordedName = onlineRor ? tenant : manualRor ? application.tenant : '';
      const relation = confirmedRelationship && identityConfirmed ? confirmedRelationship.toLowerCase() : '';
      const verificationLocation = birthVerification ? [' under ' + referralOffice, verificationCircle && verificationTahasil && `${verificationTahasil} Tahasil`].filter(Boolean).join(', ') : '';
      const rorText = record && [
        `The Record of Rights (RoR) for Khata No. ${record.khata} of Mouza ${record.village}${verificationLocation} was reviewed in support of the claim.`,
        recordedName && (relationship === 'self' && identityConfirmed
          ? `The RoR lists the applicant as a recorded tenant under the name ${recordedName}.`
          : relation ? `The applicant's ${relation} appears in the RoR as ${recordedName}.` : `The RoR records ${recordedName} as a tenant.`),
      ].filter(Boolean).join(' ');
      const listName = { ST: 'notified list of Scheduled Tribes for Odisha', SC: 'notified list of Scheduled Castes for Odisha',
        SEBC: 'Odisha list of Socially and Educationally Backward Classes', OBC: 'Central List of OBCs for Odisha' }[category];
      const listedName = selectedCommunity.label.split(/[,/]/).map(name => name.trim()).find(name => nameKey(name) === nameKey(application.community));
      const communityText = listedName
        ? `The applicant belongs to the ${listedName} community, which is listed at Sl. No. ${selectedCommunity.number} in the ${listName}.`
        : `The applicant's verified community corresponds to Sl. No. ${selectedCommunity.number} in the ${listName} (${selectedCommunity.label}).`;
      const otherEvidence = evidenceOptions.filter(([key]) => key !== 'bhulekh' && (!record || key !== 'manual') && evidence.includes(key)).map(([, label]) => label.toLowerCase());
      const notification = birthVerification && selectedCommunity.note ? ` The list cites ${selectedCommunity.note.replace(/\.$/, '')}.` : '';
      const birthCommunity = listedName ? ` as “${listedName}”` : '';
      setDraft([
        introduction,
        [rorText, otherEvidence.length > 0 && `Evidence reviewed: ${otherEvidence.join(', ')}.`, communityText + notification,
          backward && income.trim() && `The verified annual income of the applicant's parents from all sources is Rs. ${income.trim()}.`].filter(Boolean).join(' '),
        birthVerification
          ? `The application is accordingly forwarded to the Tahasildar, ${recipient}, with confirmation of the applicant's caste status by birth${birthCommunity}, for further necessary action at his end.`
          : `The application is accordingly forwarded to the Tahasildar, ${recipient}, with a recommendation to issue a ${certificate} in favour of the applicant.`,
      ].join('\n\n'));
      setCopyStatus('');
      return;
    }
    setDraft([
      `Application ${application.reference}\n${application.applicant}${application.parent ? `, whose father is ${application.parent},` : ''} has applied for a ${certificate}${application.purpose ? ` (purpose stated: ${application.purpose})` : ''}.${location ? ` The application lists the permanent address as ${location}.` : ''}`,
      [
        application.community && `The application states the community as ${application.community}.`,
        ror && tenant && evidence.includes('bhulekh') && `The Bhulekh RoR for Khata No. ${ror.khata} of Mouza ${ror.village} was reviewed and lists ${tenant} as a recorded tenant.`,
        relationship === 'self' && identityConfirmed && 'The applicant is a recorded tenant.',
        relationship !== 'self' && confirmedRelationship && identityConfirmed && `The recorded tenant is the applicant's ${confirmedRelationship.toLowerCase()}.`,
        nameFinding && `Name finding: ${findings.find(([key]) => key === nameFinding)?.[1]}.`,
        evidence.length > 0 && `Evidence reviewed: ${evidenceOptions.filter(([key]) => evidence.includes(key)).map(([, label]) => label).join(', ')}.`,
        selectedCommunity && `The verified community corresponds to ${category === 'OBC' ? 'Central OBC (Odisha)' : `Odisha ${category}`} entry ${selectedCommunity.number} (${selectedCommunity.label}).`,
        community === 'unverified' && 'The community could not be verified.',
        backward && income.trim() && `Verified annual parental income from all sources: Rs. ${income.trim()}.`,
      ].filter(Boolean).join(' '),
      outcome === 'pending' ? `The application is forwarded to the Tahasildar, ${recipient}, for further verification. Reason: ${reason.trim()}`
          : `The application is forwarded to the Tahasildar, ${recipient}. Issuance of the ${certificate} is not recommended. Reason: ${reason.trim()}`,
    ].filter(Boolean).join('\n\n'));
    setCopyStatus('');
  }

  return <section className="mx-auto max-w-5xl space-y-4 p-4" onChange={() => setCopyStatus('')}>
    <h1 className="text-2xl font-bold">{t('eDistrict Certificate Forwarding', 'ଇ-ଜିଲ୍ଲା ପ୍ରମାଣପତ୍ର ଅଗ୍ରେଷଣ')}</h1>
    <div className="space-y-3 rounded-xl border bg-white p-4">
      <label>{t('Certificate category', 'ପ୍ରମାଣପତ୍ର ବର୍ଗ')}
        <select className={input} value={category} onChange={event => { setCategory(event.target.value as typeof category); setCommunity(''); setCommunitySearch(application?.community ?? ''); setDraft(''); }}>
          {Object.keys(certificates).map(key => <option key={key}>{key}</option>)}
        </select>
      </label>
      <label>{t('Paste eDistrict application details', 'ଇ-ଜିଲ୍ଲା ଆବେଦନ ବିବରଣୀ ପେଷ୍ଟ କରନ୍ତୁ')}
        <textarea className={input} rows={6} value={source} onChange={event => setSource(event.target.value)} />
      </label>
      <button type="button" className={button} disabled={!source.trim()} onClick={() => {
        const parsed = parseCertificateApplication(source);
        setRecipientOverride(undefined); setRecipientConfirmed(false);
        setBirthVerification(false);
        setExternalVerification(false);
        setApplication({ ...parsed, circle: parsed.circle || profile.riCircle, tahasil: parsed.tahasil || profile.tahasil });
        setSource(''); setLookupError(''); setRor(undefined); setTenant(''); setCommunity(''); setCommunitySearch(parsed.community); setEvidence([]); resetTenantFindings();
        setOutcome(''); setReason(''); setIncome(''); setDraft('');
      }}>{t('Extract application details', 'ଆବେଦନ ବିବରଣୀ ବାହାର କରନ୍ତୁ')}</button>
    </div>
    {application && <>
      <div className="space-y-2 rounded-xl border bg-white p-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={birthVerification} onChange={event => {
            const checked = event.target.checked;
            setRecipientOverride(undefined); setRecipientConfirmed(false);
            setBirthVerification(checked);
            if (checked) setExternalVerification(false);
            if (checked && !application.landVillage) setApplication({ ...application, landVillage: application.village });
            resetTenantFindings();
            setDraft('');
          }} />
          {t('Confirm referral for caste-by-birth verification', 'ଜନ୍ମସୂତ୍ରେ ଜାତି ଯାଞ୍ଚ ପାଇଁ ପ୍ରେରିତ ହୋଇଥିବା ନିଶ୍ଚିତ କରନ୍ତୁ')}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={externalVerification} onChange={event => {
            setRecipientOverride(undefined); setRecipientConfirmed(false);
            setExternalVerification(event.target.checked);
            if (event.target.checked) setBirthVerification(false);
            resetTenantFindings();
            setDraft('');
          }} />
          {t('Request caste-by-birth verification at the permanent address', 'ସ୍ଥାୟୀ ଠିକଣାରେ ଜନ୍ମସୂତ୍ରେ ଜାତି ଯାଞ୍ଚ ପାଇଁ ଅନୁରୋଧ')}
        </label>
        {!birthVerification && !externalVerification && application.presentTahasil && application.tahasil &&
          locationKey(application.presentTahasil) !== locationKey(application.tahasil) &&
          locationKey(application.tahasil) === locationKey(profile.tahasil) &&
          <p>{t('The present and permanent addresses are in different Tahasils. Check whether this is a caste-by-birth referral.', 'ବର୍ତ୍ତମାନ ଓ ସ୍ଥାୟୀ ଠିକଣା ଭିନ୍ନ ତହସିଲରେ ଅଛି। ଜନ୍ମସୂତ୍ରେ ଜାତି ଯାଞ୍ଚ ପାଇଁ ପ୍ରେରିତ ହୋଇଛି କି ଦେଖନ୍ତୁ।')}</p>}
        {([
          ['presentVillage', 'Present village', 'ବର୍ତ୍ତମାନ ଗ୍ରାମ'],
          ['presentCircle', 'Present RI circle', 'ବର୍ତ୍ତମାନ ରାଜସ୍ୱ ମଣ୍ଡଳ'],
          ['presentTahasil', 'Present Tahasil', 'ବର୍ତ୍ତମାନ ତହସିଲ'],
          ['spouse', 'Husband’s name', 'ସ୍ୱାମୀଙ୍କ ନାମ'],
        ] as const).map(([key, en, or]) => <label key={key}>{t(en, or)}
          <input className={input} value={application[key]} onChange={event => {
            setApplication({ ...application, [key]: event.target.value }); setRecipientConfirmed(false); setDraft('');
          }} />
        </label>)}
      </div>
      <div className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2">
        {importedSource !== undefined && <label>Applicant gender
          <select className={input} value={application.gender.toLowerCase()} onChange={event => {
            setApplication({ ...application, gender: event.target.value }); setDraft('');
          }}>
            <option value="">Unspecified</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </label>}
        {fields.filter(([key]) => !externalVerification || ['reference', 'applicant', 'parent', 'village', 'purpose', 'community'].includes(key)).map(([key, en, or]) => <label key={key}>{t(en, or)}{['reference', 'applicant'].includes(key) && ' *'}
          <input className={input} value={application[key]} onChange={event => {
            setApplication({ ...application, [key]: event.target.value });
            setLookupError('');
            if (key === 'community') { setCommunity(''); setCommunitySearch(event.target.value); }
            setDraft('');
            if (['landVillage', 'landTahasil', 'landDistrict', 'khata', 'tenant', 'parent', 'applicant', 'relation'].includes(key)) {
              setRor(undefined); setTenant(''); resetTenantFindings();
            }
          }} />
        </label>)}
      </div>
      {(birthVerification || externalVerification) && <div className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2">
        {([
          ['permanentTahasil', 'Permanent Tahasil', 'ସ୍ଥାୟୀ ଠିକଣାର ତହସିଲ'],
          ['permanentDistrict', 'Permanent district', 'ସ୍ଥାୟୀ ଠିକଣାର ଜିଲ୍ଲା'],
        ] as const).map(([key, en, or]) => <label key={key}>{t(en, or)} *
          <input className={input} value={application[key]} onChange={event => {
            setApplication({ ...application, [key]: event.target.value }); setRecipientConfirmed(false); setDraft('');
          }} />
        </label>)}
      </div>}
      <div className="space-y-2 rounded-xl border bg-white p-4">
        <label>{t('Forward to Tahasildar of', 'ଯେଉଁ ତହସିଲଦାରଙ୍କୁ ପଠାଯିବ')} *
          <input className={input} value={recipientOverride ?? recipient} onChange={event => {
            setRecipientOverride(event.target.value); setRecipientConfirmed(false); setDraft('');
          }} />
        </label>
        <p>{t('Address Tahasil', 'ଠିକଣାର ତହସିଲ')} · {addressTahasil || '—'} | {t('Applying office Tahasil', 'ଆବେଦନ କାର୍ଯ୍ୟାଳୟର ତହସିଲ')} · {applyingTahasil || '—'}</p>
        {recipientNeedsConfirmation && <label className="flex items-center gap-2">
          <input type="checkbox" checked={recipientConfirmed} onChange={event => {
            setRecipientConfirmed(event.target.checked); setDraft('');
          }} />
          {t('Confirm forwarding recipient', 'ଯାହାଙ୍କୁ ପଠାଯିବ ନିଶ୍ଚିତ କରନ୍ତୁ')}
        </label>}
      </div>
      {!externalVerification && <>
      <section className="space-y-2 rounded-xl border bg-white p-4">
      <h2 className="font-semibold">{t('Bhulekh RoR verification', 'ଭୂଲେଖ ଖତିୟାନ ଯାଞ୍ଚ')}</h2>
      {!jurisdictionMatches && <p role="status">{t('The pasted RoR district or Tahasil differs from your profile. Check the extracted location before applying a RoR.', 'ଆବେଦନର ଜିଲ୍ଲା ବା ତହସିଲ ପ୍ରୋଫାଇଲ୍ ସହ ମେଳ ଖାଉନାହିଁ। ଖତିୟାନ ନେବା ପୂର୍ବରୁ ସ୍ଥାନ ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>}
      {uid && profile.jurisdiction?.villages.length ? <div key={JSON.stringify([application.reference, application.landVillage, application.khata, matchingVillages.map(village => village.code)])}><BhulekhKhataLookup
        uid={uid} profile={profile} language={language} initialKhata={application.khata}
        initialVillage={matchingVillages.length === 1 ? matchingVillages[0].code : ''}
        onKhata={result => {
          setRor(undefined); setTenant(''); resetTenantFindings(); setDraft(''); setLookupError('');
          if (!jurisdictionMatches || (application.khata && normalizeNumber(application.khata) !== result.khata)
            || (matchingVillages.length === 1 && nameKey(result.village) !== nameKey(matchingVillages[0].name))) {
            setLookupError(t('The selected RoR differs from the reviewed village or khata. Review the application fields first.', 'ବଛା ଖତିୟାନର ମୌଜା ବା ଖାତା ମେଳ ଖାଉନାହିଁ। ଆବେଦନ ବିବରଣୀ ଯାଞ୍ଚ କରନ୍ତୁ।'));
            return;
          }
          setRor(result);
        }}
      /></div> : uid ? <p>{t('Set up your Bhulekh villages in ', 'ଭୂଲେଖ ମୌଜା ସେଟ୍ କରନ୍ତୁ ')}
        <button type="button" className="underline" onClick={onProfile}>{t('RI Profile', 'ଅଧିକାରୀ ପ୍ରୋଫାଇଲ୍')}</button>.
      </p> : renderBhulekh ? renderBhulekh(application, (result, selectedTenant) => {
        setRor(result); setTenant(selectedTenant ?? ''); resetTenantFindings(); setDraft('');
      }, birthVerification) : <p>{t('Sign in to use your Bhulekh village list.', 'ଭୂଲେଖ ମୌଜା ତାଲିକା ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p>}
      </section>
      {lookupError && <p role="alert">{lookupError}</p>}
      {ror && <div className="space-y-2 rounded-xl border bg-white p-4">
        <p>{ror.village} · {ror.khata}</p>
        <p>{t('Application tenant', 'ଆବେଦନରେ ରୟତ')} · {application.tenant || '—'}</p>
        <p>{t('Applicant’s father', 'ଆବେଦନକାରୀଙ୍କ ପିତା')} · {application.parent || '—'}</p>
        <label>{t('Select the relevant Bhulekh tenant', 'ସମ୍ପୃକ୍ତ ଭୂଲେଖ ରୟତ ବାଛନ୍ତୁ')}
          <select className={input} value={tenant} onChange={event => { setTenant(event.target.value); resetTenantFindings(); setDraft(''); }}>
            <option value="">—</option>
            {[...new Set(tenants.map(person => person.name))].map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        {tenant && <p>{(relationship === 'self' ? nameKey(application.applicant) === nameKey(tenant) : application.tenant && nameKey(application.tenant) === nameKey(tenant) && (nameKey(application.relation) !== 'father' || !application.parent || nameKey(application.parent) === nameKey(tenant)))
          ? t('Entered names match the selected spelling. Confirm the relationship separately.', 'ନାମର ବନାନ ମେଳ ଖାଉଛି। ସମ୍ପର୍କ ପୃଥକ ଭାବେ ଯାଞ୍ଚ କରନ୍ତୁ।')
          : t('Name variation found. Review both names and select the name finding.', 'ନାମରେ ଭିନ୍ନତା ଅଛି। ଉଭୟ ନାମ ଯାଞ୍ଚ କରି ଫଳ ବାଛନ୍ତୁ।')}</p>}
      </div>}
      <div className="space-y-3 rounded-xl border bg-white p-4">
        <label>{t('Recorded tenant’s relationship to the applicant', 'ଆବେଦନକାରୀଙ୍କ ସହ ରୟତଙ୍କ ସମ୍ପର୍କ')}
          <select className={input} value={relationship} onChange={event => { setRelationship(event.target.value); setDraft(''); }}>
            <option value="">—</option>
            {birthVerification && <option value="self">{t('Applicant (recorded in own name)', 'ଆବେଦନକାରୀଙ୍କ ନିଜ ନାମରେ')}</option>}
            {relationships.map(([key, en, or]) => <option key={key} value={key}>{t(en, or)}</option>)}
          </select>
        </label>
        {application.relation && <p className="text-sm">{t('Relationship entered in the application', 'ଆବେଦନରେ ଉଲ୍ଲେଖିତ ସମ୍ପର୍କ')} · {application.relation}</p>}
        {relationship === 'other' && <label>{t('Enter the relationship', 'ସମ୍ପର୍କ ଲେଖନ୍ତୁ')} *
          <input className={input} value={otherRelationship} onChange={event => { setOtherRelationship(event.target.value); setDraft(''); }} />
        </label>}
        <label>{t('Name finding', 'ନାମ ଯାଞ୍ଚ ଫଳ')}
          <select className={input} value={nameFinding} onChange={event => { setNameFinding(event.target.value); setDraft(''); }}>
            <option value="">—</option>
            {findings.map(([key, en, or]) => <option key={key} value={key}>{t(en, or)}</option>)}
          </select>
        </label>
        <details className="rounded-lg border p-2">
          <summary className="cursor-pointer">{t('Evidence reviewed', 'ଯାଞ୍ଚ ହୋଇଥିବା ପ୍ରମାଣ')} ({evidence.length})</summary>
          {evidenceOptions.map(([key, en, or]) => <label key={key} className="mt-2 flex items-center gap-2">
            <input type="checkbox" checked={evidence.includes(key)} disabled={key === 'bhulekh' && (!ror || !tenant)} onChange={event => {
              const checked = event.target.checked;
              setEvidence(values => checked ? [...values, key] : values.filter(value => value !== key));
              setDraft('');
            }} />
            {t(en, or)}
          </label>)}
          {ror && tenant && <p className="mt-2 text-sm">{ror.village} · {ror.khata} · {tenant}</p>}
        </details>
        <div className="space-y-2">
          <label>{t('Search official community list', 'ସରକାରୀ ଜାତି ତାଲିକାରେ ଖୋଜନ୍ତୁ')}
            <input type="search" className={input} value={communitySearch} onChange={event => setCommunitySearch(event.target.value)} />
          </label>
          <label>{t('Verified community', 'ଯାଞ୍ଚ ହୋଇଥିବା ଜାତି')}
            <select className={input} value={community} onChange={event => { setCommunity(event.target.value); setDraft(''); }}>
              <option value="">—</option>
              {visibleCommunities.map(entry => <option key={entry.number} value={entry.number}>{entry.number}. {entry.label}</option>)}
              <option value="unverified">{t('Unable to verify', 'ଯାଞ୍ଚ କରିହେଲା ନାହିଁ')}</option>
            </select>
          </label>
          {selectedCommunity?.note && <p className="text-sm">{selectedCommunity.note}</p>}
          <a className="text-sm underline" target="_blank" rel="noreferrer" href={`https://stsc.odisha.gov.in/sites/default/files${communitySources[category]}`}>
            {t('Open official list', 'ସରକାରୀ ତାଲିକା ଖୋଲନ୍ତୁ')}
          </a>
        </div>
      </div>
      </>}
      <div className="space-y-3 rounded-xl border bg-white p-4">
        {backward && <label>{t('Verified annual parental income (₹), if applicable', 'ଯାଞ୍ଚ ହୋଇଥିବା ପିତାମାତାଙ୍କ ବାର୍ଷିକ ଆୟ (₹), ପ୍ରଯୁଜ୍ୟ ହେଲେ')}
          <input className={input} type="number" min="0" value={income} onChange={event => { setIncome(event.target.value); setDraft(''); }} />
        </label>}
        {!externalVerification && <><label>{t('RI outcome', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମତ')}
          <select className={input} value={outcome} onChange={event => { setOutcome(event.target.value); setDraft(''); }}>
            <option value="">—</option><option value="recommend">{t('Recommended', 'ସୁପାରିସ')}</option>
            <option value="pending">{t('Further verification required', 'ଅଧିକ ଯାଞ୍ଚ ଆବଶ୍ୟକ')}</option>
            <option value="reject">{t('Not recommended', 'ସୁପାରିସ ନାହିଁ')}</option>
          </select>
        </label>
        {outcome && outcome !== 'recommend' && <label>{t('Reason', 'କାରଣ')} *
          <textarea className={input} value={reason} onChange={event => { setReason(event.target.value); setDraft(''); }} />
        </label>}
        </>}
        <button className={button} type="button" disabled={!canDraft} onClick={generate}>{t('Generate English forwarding draft', 'ଇଂରାଜୀ ଅଗ୍ରେଷଣ ଖସଡ଼ା ପ୍ରସ୍ତୁତ କରନ୍ତୁ')}</button>
      </div>
      {draft && <div className="space-y-2 rounded-xl border bg-white p-4">
        <label>{t('Editable forwarding draft', 'ସମ୍ପାଦନଯୋଗ୍ୟ ଅଗ୍ରେଷଣ ଖସଡ଼ା')}
          <textarea lang="en" className={input} rows={10} value={draft} onChange={event => setDraft(event.target.value)} />
        </label>
        <button className={button} type="button" onClick={async () => {
          try { await navigator.clipboard.writeText(draft); setCopyStatus(t('Copied.', 'କପି ହୋଇଛି।')); }
          catch { setCopyStatus(t('Select and copy the text manually.', 'ଲେଖା ବାଛି ନିଜେ କପି କରନ୍ତୁ।')); }
        }}>{t('Copy for eDistrict', 'ଇ-ଜିଲ୍ଲା ପାଇଁ କପି କରନ୍ତୁ')}</button>
        {copyStatus && <p role="status">{copyStatus}</p>}
      </div>}
    </>}
  </section>;
}
