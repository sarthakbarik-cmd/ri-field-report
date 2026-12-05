import { useState } from 'react';
import type { RIProfile } from '../../types';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { readBhulekhTenants } from '../../utils/bhulekhCorrection';
import { normalizeCertificateName as nameKey, parseCertificateApplication } from '../../utils/certificateForwarding';
import { BhulekhKhataLookup, type KhataSelection } from './BhulekhKhataLookup';

const certificates = { ST: 'Scheduled Tribe', SC: 'Scheduled Caste', SEBC: 'Socially and Educationally Backward Classes', OBC: 'Other Backward Classes' };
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

export function CertificateForwarding({ uid, profile, language, onProfile }: { uid?: string; profile: RIProfile; language: 'or' | 'en'; onProfile: () => void }) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [category, setCategory] = useState<keyof typeof certificates>('ST');
  const [source, setSource] = useState('');
  const [application, setApplication] = useState<ReturnType<typeof parseCertificateApplication>>();
  const [lookupError, setLookupError] = useState('');
  const [ror, setRor] = useState<KhataSelection>();
  const [tenant, setTenant] = useState('');
  const [community, setCommunity] = useState('');
  const [evidence, setEvidence] = useState('');
  const [relationship, setRelationship] = useState('');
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
  const canDraft = Boolean(application?.reference.trim() && application.applicant.trim() && outcome
    && (outcome === 'recommend' ? community.trim() && evidence.trim() && (!tenant || relationship.trim()) : reason.trim()));

  function generate() {
    if (!application || !canDraft) return;
    const certificate = `${certificates[category]} Certificate`;
    const location = [application.village, application.circle && `${application.circle} RI Circle`, application.tahasil && `${application.tahasil} Tahasil`].filter(Boolean).join(', ');
    setDraft([
      `Application ${application.reference}\n${application.applicant}${application.parent ? `, whose father is ${application.parent},` : ''} has applied for a ${certificate}${application.purpose ? ` (purpose stated: ${application.purpose})` : ''}.${location ? ` The application lists the permanent address as ${location}.` : ''}`,
      [
        application.community && `The application states the community as ${application.community}.`,
        ror && tenant && `The Bhulekh RoR for Khata No. ${ror.khata} of Mouza ${ror.village} was reviewed and lists ${tenant} as a recorded tenant.`,
        relationship.trim() && `Confirmed relationship and name findings: ${relationship.trim()}`,
        evidence.trim() && `Evidence reviewed: ${evidence.trim()}`,
        community.trim() && `Verified community: ${community.trim()}.`,
        backward && income.trim() && `Verified annual parental income from all sources: Rs. ${income.trim()}.`,
      ].filter(Boolean).join(' '),
      outcome === 'recommend' ? `Issuance of the ${certificate} is recommended.`
        : outcome === 'pending' ? `The application is forwarded for further verification. Reason: ${reason.trim()}`
          : `Issuance of the ${certificate} is not recommended. Reason: ${reason.trim()}`,
    ].filter(Boolean).join('\n\n'));
    setCopyStatus('');
  }

  return <section className="mx-auto max-w-5xl space-y-4 p-4" onChange={() => setCopyStatus('')}>
    <h1 className="text-2xl font-bold">{t('eDistrict Certificate Forwarding', 'ଇ-ଜିଲ୍ଲା ପ୍ରମାଣପତ୍ର ଅଗ୍ରେଷଣ')}</h1>
    <div className="space-y-3 rounded-xl border bg-white p-4">
      <label>{t('Certificate category', 'ପ୍ରମାଣପତ୍ର ବର୍ଗ')}
        <select className={input} value={category} onChange={event => { setCategory(event.target.value as typeof category); setDraft(''); }}>
          {Object.keys(certificates).map(key => <option key={key}>{key}</option>)}
        </select>
      </label>
      <label>{t('Paste eDistrict application details', 'ଇ-ଜିଲ୍ଲା ଆବେଦନ ବିବରଣୀ ପେଷ୍ଟ କରନ୍ତୁ')}
        <textarea className={input} rows={6} value={source} onChange={event => setSource(event.target.value)} />
      </label>
      <button type="button" className={button} disabled={!source.trim()} onClick={() => {
        const parsed = parseCertificateApplication(source);
        setApplication({ ...parsed, circle: parsed.circle || profile.riCircle, tahasil: parsed.tahasil || profile.tahasil });
        setSource(''); setLookupError(''); setRor(undefined); setTenant(''); setCommunity(''); setEvidence(''); setRelationship('');
        setOutcome(''); setReason(''); setIncome(''); setDraft('');
      }}>{t('Extract application details', 'ଆବେଦନ ବିବରଣୀ ବାହାର କରନ୍ତୁ')}</button>
    </div>
    {application && <>
      <div className="grid gap-3 rounded-xl border bg-white p-4 sm:grid-cols-2">
        {fields.map(([key, en, or]) => <label key={key}>{t(en, or)}{['reference', 'applicant'].includes(key) && ' *'}
          <input className={input} value={application[key]} onChange={event => {
            setApplication({ ...application, [key]: event.target.value });
            setLookupError('');
            setDraft('');
            if (['landVillage', 'landTahasil', 'landDistrict', 'khata', 'tenant', 'parent', 'applicant', 'relation'].includes(key)) {
              setRor(undefined); setTenant(''); setRelationship('');
            }
          }} />
        </label>)}
      </div>
      <section className="space-y-2 rounded-xl border bg-white p-4">
      <h2 className="font-semibold">{t('Bhulekh RoR verification', 'ଭୂଲେଖ ଖତିୟାନ ଯାଞ୍ଚ')}</h2>
      {!jurisdictionMatches && <p role="status">{t('The pasted RoR district or Tahasil differs from your profile. Check the extracted location before applying a RoR.', 'ଆବେଦନର ଜିଲ୍ଲା ବା ତହସିଲ ପ୍ରୋଫାଇଲ୍ ସହ ମେଳ ଖାଉନାହିଁ। ଖତିୟାନ ନେବା ପୂର୍ବରୁ ସ୍ଥାନ ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>}
      {uid && profile.jurisdiction?.villages.length ? <div key={JSON.stringify([application.reference, application.landVillage, application.khata, matchingVillages.map(village => village.code)])}><BhulekhKhataLookup
        uid={uid} profile={profile} language={language} initialKhata={application.khata}
        initialVillage={matchingVillages.length === 1 ? matchingVillages[0].code : ''}
        onKhata={result => {
          setRor(undefined); setTenant(''); setRelationship(''); setDraft(''); setLookupError('');
          if (!jurisdictionMatches || (application.khata && normalizeNumber(application.khata) !== result.khata)
            || (matchingVillages.length === 1 && nameKey(result.village) !== nameKey(matchingVillages[0].name))) {
            setLookupError(t('The selected RoR differs from the reviewed village or khata. Review the application fields first.', 'ବଛା ଖତିୟାନର ମୌଜା ବା ଖାତା ମେଳ ଖାଉନାହିଁ। ଆବେଦନ ବିବରଣୀ ଯାଞ୍ଚ କରନ୍ତୁ।'));
            return;
          }
          setRor(result);
        }}
      /></div> : uid ? <p>{t('Set up your Bhulekh villages in ', 'ଭୂଲେଖ ମୌଜା ସେଟ୍ କରନ୍ତୁ ')}
        <button type="button" className="underline" onClick={onProfile}>{t('RI Profile', 'ଅଧିକାରୀ ପ୍ରୋଫାଇଲ୍')}</button>.
      </p> : <p>{t('Sign in to use your Bhulekh village list.', 'ଭୂଲେଖ ମୌଜା ତାଲିକା ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p>}
      </section>
      {lookupError && <p role="alert">{lookupError}</p>}
      {ror && <div className="space-y-2 rounded-xl border bg-white p-4">
        <p>{ror.village} · {ror.khata}</p>
        <p>{t('Application tenant', 'ଆବେଦନରେ ରୟତ')} · {application.tenant || '—'}</p>
        <p>{t('Applicant’s father', 'ଆବେଦନକାରୀଙ୍କ ପିତା')} · {application.parent || '—'}</p>
        <label>{t('Select the relevant Bhulekh tenant', 'ସମ୍ପୃକ୍ତ ଭୂଲେଖ ରୟତ ବାଛନ୍ତୁ')}
          <select className={input} value={tenant} onChange={event => { setTenant(event.target.value); setRelationship(''); setDraft(''); }}>
            <option value="">—</option>
            {[...new Set(tenants.map(person => person.name))].map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        {tenant && <p>{[application.tenant, application.parent].filter(Boolean).every(name => nameKey(name) === nameKey(tenant))
          ? t('Entered names match the selected spelling. Confirm the relationship separately.', 'ନାମର ବନାନ ମେଳ ଖାଉଛି। ସମ୍ପର୍କ ପୃଥକ ଭାବେ ଯାଞ୍ଚ କରନ୍ତୁ।')
          : t('Name variation found. Review both names and record how the identity and relationship were confirmed.', 'ନାମରେ ଭିନ୍ନତା ଅଛି। ପରିଚୟ ଓ ସମ୍ପର୍କ କିପରି ଯାଞ୍ଚ ହେଲା ଲେଖନ୍ତୁ।')}</p>}
      </div>}
      <div className="space-y-3 rounded-xl border bg-white p-4">
        <label>{t('Confirmed relationship and name findings', 'ଯାଞ୍ଚ ହୋଇଥିବା ସମ୍ପର୍କ ଓ ନାମ ବିବରଣୀ')}
          <textarea className={input} value={relationship} onChange={event => { setRelationship(event.target.value); setDraft(''); }} />
        </label>
        <label>{t('Evidence reviewed, including any manual RoR check', 'ଯାଞ୍ଚ ହୋଇଥିବା ପ୍ରମାଣ ଓ ଖତିୟାନ ବିବରଣୀ')}
          <textarea className={input} value={evidence} onChange={event => { setEvidence(event.target.value); setDraft(''); }} />
        </label>
        <label>{t('Verified community', 'ଯାଞ୍ଚ ହୋଇଥିବା ଜାତି')}
          <input className={input} value={community} onChange={event => { setCommunity(event.target.value); setDraft(''); }} />
        </label>
        {backward && <label>{t('Verified annual parental income (₹), if applicable', 'ଯାଞ୍ଚ ହୋଇଥିବା ପିତାମାତାଙ୍କ ବାର୍ଷିକ ଆୟ (₹), ପ୍ରଯୁଜ୍ୟ ହେଲେ')}
          <input className={input} type="number" min="0" value={income} onChange={event => { setIncome(event.target.value); setDraft(''); }} />
        </label>}
        <label>{t('RI outcome', 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମତ')}
          <select className={input} value={outcome} onChange={event => { setOutcome(event.target.value); setDraft(''); }}>
            <option value="">—</option><option value="recommend">{t('Recommended', 'ସୁପାରିସ')}</option>
            <option value="pending">{t('Further verification required', 'ଅଧିକ ଯାଞ୍ଚ ଆବଶ୍ୟକ')}</option>
            <option value="reject">{t('Not recommended', 'ସୁପାରିସ ନାହିଁ')}</option>
          </select>
        </label>
        {outcome && outcome !== 'recommend' && <label>{t('Reason', 'କାରଣ')} *
          <textarea className={input} value={reason} onChange={event => { setReason(event.target.value); setDraft(''); }} />
        </label>}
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
