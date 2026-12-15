import { useHeirFields } from '../../lib/heirFields';
import { ageOn, caseAgeDate } from '../../utils/person';
import type { CaseData, LegalHeir, RecordedTenant } from '../../types';

type Row = { tenant: RecordedTenant; status: string; heir?: LegalHeir; treeNumber?: number; relativeRole?: string };

const headers = [
  'କ୍ର.ନଂ', 'ଖାତା ରୟତଙ୍କ ନାମ', 'ମୃତ / ଜୀବିତ', 'ଉତ୍ତରାଧିକାରୀଙ୍କ ନାମ',
  'ପିତା / ସ୍ୱାମୀଙ୍କ ନାମ', 'ସମ୍ପର୍କ', 'ବୟସ', 'ଠିକଣା',
  'ମୃତ ରୟତଙ୍କ ସହିତ ସମ୍ପର୍କ', 'ବଂଶାବଳୀ କ୍ରମିକ ସଂଖ୍ୟା',
];

// Ignore the deceased markers added by the genealogy editor when comparing names.
function comparableName(name?: string) {
  return (name ?? '').normalize('NFC').trim()
    .replace(/^(?:(?:†|late\b|ସ୍ୱର୍ଗତ)\s*)+/iu, '')
    .replace(/\s*\((?:late|ସ୍ୱର୍ଗତ)\)\s*$/iu, '')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

export function inferAnnexureRelativeRole(heir: LegalHeir, tenant: RecordedTenant, family: LegalHeir[]) {
  const name = comparableName(heir.fatherOrHusbandName || heir.parentHeirName);
  if (!name) return '';

  if (!heir.parentHeirId && !heir.parentHeirName && name === comparableName(tenant.name)) {
    if (heir.relationship === 'Son' || heir.relationship === 'Daughter') return 'Father';
    if (heir.relationship === 'Wife' || heir.relationship === 'Widow') return 'Husband';
    return '';
  }

  const parent = family.find(person => person.id === heir.parentHeirId && person.id !== heir.id);
  if (!parent || name !== comparableName(parent.name)) return '';
  const branchRoles: Record<string, { son: string; daughter: string; spouse: string }> = {
    Son: { son: 'Grandson', daughter: 'Granddaughter', spouse: 'Daughter-in-law' },
    Grandson: { son: 'Great-Grandson', daughter: 'Great-Granddaughter', spouse: 'Granddaughter-in-law' },
  };
  const branch = branchRoles[parent.relationship];
  if (!branch) return '';
  if (heir.relationship === branch.son || heir.relationship === branch.daughter) return 'Father';
  return heir.relationship === branch.spouse ? 'Husband' : '';
}

export function OfflineAnnexureIII({ caseData, circle, getLivingHeirs }: {
  caseData: CaseData;
  circle: string;
  getLivingHeirs: (id: string) => LegalHeir[];
}) {
  const { rorDocument: land, verification, recordedTenants, selectedRTIds = [] } = caseData;
  const printMobile = useHeirFields('khana2').on('printMobile');
  const rows = recordedTenants.flatMap<Row>(tenant => {
    const selected = selectedRTIds.includes(tenant.id);
    const heirs = selected ? getLivingHeirs(tenant.id) : [];
    const recordedStatus = tenant.status?.trim() ?? '';
    const correction = caseData.offlineCorrections?.find(item => item.recordedTenantId === tenant.id);
    // Match the enquiry and declaration when a selected tenant has a saved succession.
    const hasSuccession = selected && (heirs.length > 0 || Boolean(correction?.sourceCampFamily));
    const living = !hasSuccession && /^(alive|living|ଜୀବିତ)$/i.test(recordedStatus);
    const deceased = !living && (selected || /^(dead|deceased|ମୃତ)$/i.test(recordedStatus));
    const status = deceased ? 'ମୃତ' : living ? 'ଜୀବିତ' : '';
    const family = correction?.legalHeirs ?? [];
    return heirs.length
      ? heirs.map((heir, index) => ({
        tenant, status, heir, treeNumber: index + 1,
        relativeRole: inferAnnexureRelativeRole(heir, tenant, family),
      }))
      : [{ tenant, status }];
  });

  const pages = [rows.slice(0, 9)];
  for (let index = 9; index < rows.length; index += 16) pages.push(rows.slice(index, index + 16));
  const particulars = [
    ['ତଦନ୍ତ ସ୍ଥାନ ଓ ତାରିଖ', [verification.place, verification.date].filter(Boolean).join(', ')],
    ['ମୌଜାର ନାମ', land.mouza],
    ['ଖାତା ନଂ', land.khataNumber],
    ['ଜମିର ପରିମାଣ', land.totalRakba],
    ['ଖାତା ରୟତଙ୍କ ନାମ', recordedTenants.map(rt => [rt.name, rt.fatherOrHusbandName].filter(Boolean).join(' / ')).join(', ')],
  ];
  const witnesses = verification.witnesses ?? [];
  const cell = 'border border-slate-800 p-1 align-top break-words';

  return pages.map((page, index) => (
    <section key={index} className="pdf-page annexure-iii-page bg-white p-6 sm:p-8 print:p-0 text-[11px] leading-snug">
      <p className="column2-page-header">Column 2 Correction {land.mouza} {land.khataNumber}</p>
      <h2 className="mb-2 text-right text-sm font-bold">Annexure-III</h2>
      {index === 0 ? (
        <>
          <h3 className="text-center text-sm font-bold underline">ଦ୍ୱିତୀୟ ଖାନା ସଂଶୋଧନ ନିମିତ୍ତ ତଦନ୍ତ ବିବରଣୀ</h3>
          <p className="my-2 text-center">ରାଜସ୍ୱ ନିରୀକ୍ଷକ {circle}, ତହସିଲ {land.tahasil}, ଜିଲ୍ଲା {land.district}</p>
          <h4 className="my-2 text-center font-bold">Part-A (to be generated from Bhulekh)</h4>
          <dl className="space-y-1">
            {particulars.map(([label, value], position) => (
              <div key={label} className="grid grid-cols-[33%_1fr] gap-2">
                <dt className="font-semibold">{position + 1}. {label}</dt>
                <dd>{value || '________________'}</dd>
              </div>
            ))}
          </dl>
          <h4 className="mt-3 mb-1 text-center font-bold">Part-B (to be enquired by RI in field)</h4>
          <p className="mb-2">୬. ମୃତ ରୟତଙ୍କ ଉତ୍ତରାଧିକାରୀଙ୍କ ନାମ, ବୟସ, ଠିକଣା ଓ ମୃତକଙ୍କ ସହ ସମ୍ପର୍କ</p>
        </>
      ) : (
        <p className="mb-2 font-semibold">Part-B (continued) · ମୌଜା {land.mouza} · ଖାତା ନଂ {land.khataNumber}</p>
      )}
      <table className="w-full table-fixed border-collapse text-left">
        <colgroup>
          {[5, 11, 7, 14, 13, 8, 5, 16, 12, 9].map((width, i) => <col key={i} style={{ width: width + '%' }} />)}
        </colgroup>
        <thead>
          <tr>{headers.map(label => <th key={label} scope="col" className={cell}>{label}</th>)}</tr>
        </thead>
        <tbody>
          {page.map(({ tenant, status, heir, treeNumber, relativeRole }, rowIndex) => (
            <tr key={rowIndex}>
              {[tenant.serialNo, tenant.name, status, heir?.name,
                heir?.fatherOrHusbandName || heir?.parentHeirName, relativeRole, heir && ageOn(heir, caseAgeDate(caseData)),
                [heir?.address, printMobile && heir?.phone && `ମୋବାଇଲ ${heir.phone}`].filter(Boolean).join(' · '),
                heir?.relationship === 'Other' ? heir.relationshipOther || heir.relationship : heir?.relationship,
                treeNumber].map((value, column) => <td key={column} className={cell}>{value ?? ''}</td>)}
            </tr>
          ))}
          {page.length === 0 && <tr><td colSpan={10} className={cell}>ରୟତଙ୍କ ବିବରଣୀ ଉପଲବ୍ଧ ନାହିଁ</td></tr>}
        </tbody>
      </table>
      {index === pages.length - 1 && (
        <div data-annexure-signatures className="mt-3 space-y-2 keep-together">
          <p>(ମୃତ୍ୟୁ ସାର୍ଟିଫିକେଟ ଓ ଉତ୍ତରାଧିକାରୀ ପ୍ରମାଣପତ୍ର, ଯଦି ଉପଲବ୍ଧ, ସଂଲଗ୍ନ କରିବେ)</p>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="font-semibold">୭. ଉତ୍ତରାଧିକାରୀଙ୍କ ସ୍ୱାକ୍ଷର</p>
              <p className="mt-3">୧. ____________________</p><p className="mt-3">୨. ____________________</p>
            </div>
            <div>
              <p className="font-semibold">ସାକ୍ଷୀଙ୍କ ସ୍ୱାକ୍ଷର ଓ ଠିକଣା</p>
              {Array.from({ length: Math.max(2, witnesses.length) }, (_, i) => (
                <p key={i} className="mt-3">{i + 1}. {[witnesses[i]?.name, witnesses[i]?.address].filter(Boolean).join(', ')} ____________________</p>
              ))}
            </div>
          </div>
          <p className="mt-3">ବଂଶାବଳୀ ବୃକ୍ଷ ପ୍ରତିବେଦନରେ ଦିଆଯାଇଛି ।</p>
          <div data-ri-signoff className="column2-ri-signoff">
            <div data-ri-signature-slot className="ml-auto h-8 w-36 border-b border-slate-400" />
            <p className="font-semibold">ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ସ୍ୱାକ୍ଷର</p>
          </div>
        </div>
      )}
    </section>
  ));
}
