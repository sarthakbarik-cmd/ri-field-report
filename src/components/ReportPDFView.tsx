import { odiaProfileLabels } from '../utils/profileOdia';
import { dispatchEmblem } from '../utils/dispatchLetter';
import React from 'react';
import { ReportPreviewAction } from './common/ReportPreviewAction';
import { FileText } from 'lucide-react';
import { CaseData } from '../types';
import { OfflineAnnexureIII } from './workflow/OfflineAnnexureIII';
import { FamilyTreeChart } from './workflow/FamilyTreeChart';
import { getRIProfile } from '../utils/storage';

interface ReportPDFViewProps {
  caseData: CaseData;
  showActions?: boolean;
}

export const ReportPDFView: React.FC<ReportPDFViewProps> = ({ caseData, showActions = true }) => {
  const doc = caseData.rorDocument;
  const ver = caseData.verification;
  const riProfile = getRIProfile();

  const effectiveRIName = ver.riName || riProfile.riName || 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ (RI)';
  const effectiveRICircle = ver.riCircle || riProfile.riCircle || '_______________';

  const selectedRTIds = caseData.selectedRTIds || [];
  const selectedRTs = caseData.recordedTenants.filter((rt) => selectedRTIds.includes(rt.id));
  const corrections = caseData.offlineCorrections || [];

  // Helper to format father/husband name in clean Odia revenue standard (e.g. "ସ୍ୱର୍ଗତ ଘାସିରମ ମହାନ୍ତ" without "(Late Son)")
  const formatFatherOrHusband = (parentName?: string, fallbackRtName?: string) => {
    if (!parentName || parentName.trim() === '') return fallbackRtName || '---';
    const cleaned = parentName
      .replace(/\(Late\s+Son\)/gi, '')
      .replace(/\(Late\s+Daughter\)/gi, '')
      .replace(/\(Late\s+Father\)/gi, '')
      .replace(/\(Late\s+Husband\)/gi, '')
      .replace(/\(Late\)/gi, '')
      .replace(/\[Late\]/gi, '')
      .replace(/†/g, '')
      .trim();

    if (
      parentName.toLowerCase().includes('late') ||
      parentName.includes('†') ||
      parentName.includes('ସ୍ୱର୍ଗତ')
    ) {
      return cleaned.startsWith('ସ୍ୱର୍ଗତ') ? cleaned : `ସ୍ୱର୍ଗତ ${cleaned}`;
    }
    return cleaned;
  };

  // Helper to get strictly living legal heirs for a specific RT (Excludes deceased sons, daughters, and non-claimants)
  const getLivingHeirsForRT = (rtId: string) => {
    const corr = corrections.find((c) => c.recordedTenantId === rtId);
    if (!corr || !corr.legalHeirs) return [];
    return corr.legalHeirs.filter((h) => {
      if (h.isDeceased) return false;
      if (h.isClaimantLegalHeir === false) return false;
      const name = (h.name || '').trim();
      if (!name) return false;
      if (name.startsWith('†') || name.includes('ସ୍ୱର୍ଗତ')) return false;
      if (/\b(Late|Deceased|Pre-deceased|Dead|Expired)\b/i.test(name)) return false;
      if (/\b(Late|Deceased|Pre-deceased|Dead|Expired)\b/i.test(h.remarks || '')) return false;
      if (/\b(Late|Deceased|Pre-deceased|Dead|Expired)\b/i.test(h.relationship || '')) return false;
      return true;
    });
  };

  const annexure = caseData.sourceAnnexureII;
  const allHeirs = selectedRTs.flatMap(rt => getLivingHeirsForRT(rt.id));
  const markedApplicants = allHeirs.filter(heir => heir.isApplicant);
  const applicants = markedApplicants.length ? markedApplicants : caseData.applicantName ? [{
    id: 'legacy', name: caseData.applicantName, fatherOrHusbandName: caseData.applicantFather,
    address: caseData.applicantAddress, relationship: caseData.applicantRelation,
  }] : [];
  const visibleName = (name: string, parent?: string) => [name, parent].filter(Boolean).join(' · ');
  const recordedNames = caseData.recordedTenants.map(tenant => ({ id: tenant.id,
    label: visibleName(tenant.name, tenant.fatherOrHusbandName), changed: selectedRTIds.includes(tenant.id) }));
  const proposedNames = recordedNames.filter(tenant => !tenant.changed).concat(
    allHeirs.map(heir => ({ id: heir.id, label: visibleName(heir.name, heir.fatherOrHusbandName), changed: true })));
  const names = (entries: typeof recordedNames) => entries.map((entry, i) => <React.Fragment key={`${entry.id}-${i}`}>
    {i > 0 && ', '}{entry.changed ? <strong>{entry.label}</strong> : entry.label}
  </React.Fragment>);
  const trees = () => selectedRTs.map(rt => <div className="keep-together" key={rt.id}>
    <FamilyTreeChart recordedTenant={rt} legalHeirs={corrections.find(c => c.recordedTenantId === rt.id)?.legalHeirs ?? []}
      isPrintVersion={true} title={`ବଂଶାବଳୀ · ${rt.name}`} />
  </div>);
  const signaturePanel = (rows: { id: string; name: string; father?: string; village?: string; image?: string }[]) =>
    <table className="column2-grid"><thead><tr>{['ନାମ','ପିତାଙ୍କ ନାମ','ଗ୍ରାମ','ସ୍ୱାକ୍ଷର / ଟିପଚିହ୍ନ']
      .map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.id}>
        <td>{row.name}</td><td>{row.father}</td><td>{row.village}</td>
        <td className="h-8">{row.image && <img alt="Recorded signature" src={row.image} className="max-h-8" />}</td>
      </tr>)}</tbody></table>;
  const applicantRows = applicants.map(a => ({ id: a.id, name: a.name, father: a.fatherOrHusbandName, village: a.address || doc.mouza }));
  const riSignoff = <div className="column2-ri-signoff keep-together"><div data-ri-signature-slot className="h-7 border-b" />
    <p>ରାଜସ୍ୱ ନିରୀକ୍ଷକ, {effectiveRICircle}</p></div>;
  const pageHeader = <p className="column2-page-header">Column 2 Correction {doc.mouza} {doc.khataNumber}</p>;
  const plotHeaders = ['ଖାତା ନଂ', 'ପ୍ଲଟ ନଂ', 'ରକବା', 'କିସମ'];
  const plotRows = (caseData.plots ?? []).map(plot => [doc.khataNumber, plot.plotNo, plot.area, plot.kisam]);


  return (
    <div className="case-report max-w-4xl mx-auto my-2 print:m-0 print:p-0 print:max-w-none">
      {/* Top Floating Action Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4 mb-6 print:hidden">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-xs">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              ଅଫିସିଆଲ୍ ରିପୋର୍ଟ (Official Consolidated Tahasildar Reports)
            </h3>
            <p className="text-xs text-slate-500">
              {selectedRTs.length} Deceased RT(s) • Clean official document format without box borders
            </p>
          </div>
        </div>

      </div>

      {showActions && <ReportPreviewAction targetId="khana2-official-report" />}

      {/* PRINTABLE DOCUMENT BODY (CLEAN OFFICIAL REVENUE DOSSIER - NO BOX BORDERS) */}
      <div
        id="khana2-official-report" data-report-source
        className="space-y-6 print:space-y-0 text-slate-900 font-serif leading-normal text-xs sm:text-sm"
      >
        {/* ==================== SECTION 3: APPLICATION TO TAHASILDAR BY APPLICANTS ==================== */}
        <div className="pdf-page column2-sheet w-full bg-white text-slate-900 font-serif p-6 sm:p-8 flex flex-col justify-between print:p-0 mx-auto box-border">
          {pageHeader}
          <div className="space-y-3">
            <div className="flex justify-between items-start">
              <div className="space-y-0.5 text-xs sm:text-sm">
                <p className="font-bold">ମାନନୀୟ</p>
                <p className="font-bold">ଶ୍ରୀଯୁକ୍ତ ତହସିଲଦାର, {doc.tahasil || '_______________'}</p>
              </div>
              {applicants.length > 0 && (
                <div className="text-right text-[11px] font-sans border border-slate-300 rounded p-1.5 bg-slate-50/50">
                  <div className="font-bold text-slate-900">ଆବେଦନକାରୀ / ଯୋଗାଯୋଗ:</div>
                  <div>{applicants.map(a => a.name).join(', ')}</div>
                  <div className="font-mono font-bold text-slate-800">
                    Mo: {caseData.applicantPhone ? `+91 ${caseData.applicantPhone}` : '---'}
                    {caseData.alternatePhone && ` | Alt: ${caseData.alternatePhone}`}
                  </div>
                </div>
              )}
            </div>

            <div className="font-bold text-xs sm:text-sm">
              ବିଷୟ- ସତ୍ୱ ଲିପିରୁ ୨ୟ ଖାନା ସଂଶୋଧନ ନିମନ୍ତେ ଦରଖାସ୍ତ ସମ୍ବନ୍ଧେ ।
            </div>

            <div className="text-xs sm:text-sm text-justify leading-relaxed space-y-2 pt-0.5">
              <p>ମହାଶୟ,</p>
              <p className="indent-6">
                ମୁଁ / ଆମ୍ଭେ ନିମ୍ନ ସ୍ୱାକ୍ଷରକାରୀ ଖାତା ନଂ <strong>{doc.khataNumber || '______'}</strong> ର ଉତ୍ତରାଧିକାରୀ ଜଣାଉ ଅଛୁ କି, ମୌଜା- <strong>{doc.mouza || '_______________'}</strong>, ଖାତା ନଂ- <strong>{doc.khataNumber || '______'}</strong>, ରକବା- <strong>{doc.totalRakba || '______'} (Acres)</strong> ର ଖାତା ରୟତ <strong>{selectedRTs.map((r) => r.name).join(', ')}</strong>, ପିତା: <strong>{selectedRTs.map((r) => r.fatherOrHusbandName || '---').join(', ')}</strong> ମୃତ୍ୟୁ ବରଣ କରିଅଛନ୍ତି । ଯାହା ଫଳରେ ଆମ୍ଭର ଦୈନନ୍ଦିନ ରାଜସ୍ୱ କାର୍ଯ୍ୟ କରିବାରେ ଅସୁବିଧା ହେଉଅଛି ।
              </p>
              <p className="indent-6">
                ଏଣୁ ଆପଣଙ୍କୁ ଅନୁରୋଧ କରୁ କି ମୌଜା - <strong>{doc.mouza || '_______________'}</strong> ର ଖାତା ନଂ <strong>{doc.khataNumber || '______'}</strong> ର ୨ୟ ଖାନା ରେ ଥିବା ରୟତ ଙ୍କ ନାମ ପରିବର୍ତ୍ତନ କରି ଉତ୍ତରାଧିକାରୀ ସୂତ୍ରେ ଆମ୍ଭ ମାନଙ୍କ ନାମ ରେ ପ୍ରତ୍ୟେକ ମୃତ ରୟତଙ୍କ ପୃଥକ ବଂଶାବଳୀ ଅନୁଯାୟୀ ପଟ୍ଟା କରାଗଲେ ଆମ୍ଭେ ଉପକୃତ ହେବୁ ।
              </p>
            </div>

            {/* SEPARATED LEGAL HEIRS TABLES PER DECEASED RT */}
            <div className="pt-1 space-y-3">
              <h3 className="font-bold underline text-xs sm:text-sm">
                ମୃତ ଖାତା ରୟତ ଅନୁଯାୟୀ ପୃଥକ ଉତ୍ତରାଧିକାରୀ ତାଲିକା (Legal Heirs Separated by Deceased RT) :-
              </h3>

              {selectedRTs.map((rt, rtIdx) => {
                const heirsForRT = getLivingHeirsForRT(rt.id);

                return (
                  <div key={rt.id} className="space-y-1 keep-together">
                    {/* Header for Deceased RT - Clean text without box */}
                    <div className="font-bold text-xs sm:text-sm text-slate-900 flex justify-between items-center border-b border-slate-400 pb-0.5">
                      <span>
                        ({rtIdx + 1}) ମୃତ ଖାତା ରୟତ: <span className="text-blue-950 underline">{rt.name}</span> (ପିତା/ସ୍ୱାମୀ: {rt.fatherOrHusbandName || '---'}) ଙ୍କ ୱାରିଶ୍ ଗଣ:
                      </span>
                      <span className="text-[11px] font-sans font-semibold text-slate-700">
                        {heirsForRT.length} ଜଣ ଉତ୍ତରାଧିକାରୀ
                      </span>
                    </div>

                    {/* Table for this RT */}
                    <table className="w-full text-left text-xs border border-slate-800 border-collapse">
                      <thead className="bg-slate-50 font-bold border-b border-slate-800">
                        <tr>
                          <th className="py-1 px-1.5 border border-slate-700 text-center w-8">କ୍ରମ</th>
                          <th className="py-1 px-1.5 border border-slate-700">ଉତ୍ତରାଧିକାରୀ ଙ୍କ ନାମ</th>
                          <th className="py-1 px-1.5 border border-slate-700">ପିତା/ସ୍ୱାମୀ ଙ୍କ ନାମ</th>
                          <th className="py-1 px-1.5 border border-slate-700">ସମ୍ପର୍କ</th>
                          <th className="py-1 px-1.5 border border-slate-700">ମୋବାଇଲ / ଠିକଣା</th>
                        </tr>
                      </thead>
                      <tbody>
                        {heirsForRT.length > 0 ? (
                          heirsForRT.map((h, idx) => (
                            <tr key={h.id}>
                              <td className="py-0.5 px-1.5 border border-slate-700 text-center font-bold">{idx + 1}</td>
                              <td className="py-0.5 px-1.5 border border-slate-700 font-bold">{h.name}</td>
                              <td className="py-0.5 px-1.5 border border-slate-700">{formatFatherOrHusband(h.fatherOrHusbandName, rt.name)}</td>
                              <td className="py-0.5 px-1.5 border border-slate-700">{h.relationship}</td>
                              <td className="py-0.5 px-1.5 border border-slate-700">
                                {h.phone && <span className="font-mono font-semibold text-blue-900 block text-[11px]">Mo: {h.phone}</span>}
                                <span>{h.address || doc.mouza}</span>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-1 px-2 border border-slate-700 text-center text-slate-500 italic text-xs">
                              କୌଣସି ଜୀବିତ ଉତ୍ତରାଧିକାରୀ ତାଲିକାଭୁକ୍ତ ହୋଇନାହାନ୍ତି ।
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          </div>

          <h3 className="font-bold">ମୃତ ରୟତଙ୍କ ଉତ୍ତରାଧିକାରୀ</h3>
          <table className="column2-grid"><thead><tr><th>ନାମ</th><th>ସମ୍ପର୍କ</th><th>ଠିକଣା / ଗ୍ରାମ</th></tr></thead>
            <tbody>{selectedRTs.map(rt => <React.Fragment key={rt.id}>
              <tr><th colSpan={3}>{rt.name}</th></tr>{getLivingHeirsForRT(rt.id).map(heir => <tr key={heir.id}>
                <td>{heir.name}</td><td>{heir.relationshipOther || heir.relationship}</td><td>{heir.address || doc.mouza}</td>
              </tr>)}</React.Fragment>)}</tbody></table>
          <h3 className="font-bold">ଆବେଦନକାରୀଙ୍କ ସ୍ୱାକ୍ଷର</h3>
          {signaturePanel(applicantRows)}
        </div>

        {annexure && <section className="pdf-page column2-sheet">
          {pageHeader}
          <h2 className="text-center font-bold">Annexure II · ମୃତ ରୟତଙ୍କ ବଂଶାବଳୀ ତଦନ୍ତ</h2>
          <p className="column2-band">{doc.mouza} · ଖାତା {doc.khataNumber} · {doc.totalRakba}</p>
          <p>ତଦନ୍ତ ସ୍ଥାନ ଓ ତାରିଖ: {annexure.enquiryPlace} · {annexure.enquiryDate}</p>
          <p>{annexure.recordedTenantsText}</p>
          {trees()}
          <h3 className="font-bold">ଆବେଦନକାରୀଙ୍କ ସ୍ୱାକ୍ଷର</h3>
          {signaturePanel(applicantRows.map(row => {
            const matches = annexure.heirSignatures.filter(entry => entry.signerName.trim() === row.name.trim() &&
              (!entry.fatherOrHusbandName || entry.fatherOrHusbandName.trim() === row.father?.trim()));
            return { ...row, image: matches.length === 1 && applicantRows.filter(a => a.name.trim() === row.name.trim()).length === 1
              ? matches[0].signatureDataUrl : undefined };
          }))}
          <h3 className="font-bold">ସାକ୍ଷୀଙ୍କ ସ୍ୱାକ୍ଷର</h3>
          {signaturePanel(annexure.witnessSignatures.map(w => ({ id: w.id, name: w.signerName,
            father: w.fatherOrHusbandName, village: w.address, image: w.signatureDataUrl })))}
          <div className="column2-ri-signoff">{annexure.riSignatureDataUrl && <img className="ml-auto max-h-8" alt="Annexure II RI signature" src={annexure.riSignatureDataUrl} />}
            ରାଜସ୍ୱ ନିରୀକ୍ଷକ, {effectiveRICircle}</div>
        </section>}
        <OfflineAnnexureIII caseData={caseData} circle={effectiveRICircle} getLivingHeirs={getLivingHeirsForRT} />
        <section className="pdf-page column2-sheet">
          {pageHeader}
          <h2 className="text-center font-bold">କ୍ଷେତ୍ର ତଦନ୍ତ ପ୍ରତିବେଦନ</h2>
          <p className="column2-band">{doc.mouza} · ଖାତା {doc.khataNumber} · {doc.tahasil} · {doc.district}</p>
          <table className="column2-grid"><thead>
            <tr><th colSpan={4}>ହାଲ ରେକର୍ଡ ମୁତାବକ</th><th colSpan={4}>ତଦନ୍ତ ମୁତାବକ ପ୍ରସ୍ତାବିତ ସଂଶୋଧନ</th></tr>
            <tr><td colSpan={4}>{names(recordedNames)}</td><td colSpan={4}>{names(proposedNames)}</td></tr>
            <tr>{[...plotHeaders,...plotHeaders].map((label,i) => <th key={i}>{label}</th>)}</tr>
          </thead><tbody>{plotRows.map((row,index) => <tr key={index}>{[...row,...row].map((value,i) => <td key={i}>{value}</td>)}</tr>)}</tbody></table>
          <div className={selectedRTs.length === 1 && allHeirs.length <= 4 ? 'grid grid-cols-2 gap-3' : 'space-y-2'}>
            <div><h3 className="font-bold">ତଦନ୍ତ ବିବରଣୀ</h3><p>{ver.place} · {ver.date}</p><p>{ver.riRemarks}</p></div>
            <div>{trees()}</div>
          </div>
          <h3 className="font-bold">ଆବେଦନକାରୀ ଓ ସାକ୍ଷୀଙ୍କ ସ୍ୱାକ୍ଷର ପ୍ୟାନେଲ୍</h3>
          <table className="column2-grid"><thead><tr>{['ଭୂମିକା','ନାମ','ପିତାଙ୍କ ନାମ','ଆଧାର ନଂ','ସ୍ୱାକ୍ଷର'].map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{[...applicantRows.map(a => ({ id: a.id, name: a.name, father: a.father, role: 'ଆବେଦନକାରୀ' })),
              ...(ver.witnesses ?? []).map(w => ({ id: w.id, name: w.name, father: w.fatherName, role: 'ସାକ୍ଷୀ' }))]
              .map(row => <tr key={row.id}><td>{row.role}</td><td>{row.name}</td><td>{row.father}</td><td></td><td className="h-8"></td></tr>)}</tbody>
          </table>
          {riSignoff}
        </section>
        {/* ==================== SECTION 5: SELF DECLARATION BY LEGAL HEIRS ==================== */}
        <div className="pdf-page column2-sheet w-full bg-white text-slate-900 font-serif p-6 sm:p-8 flex flex-col justify-between print:p-0 mx-auto box-border">
          {pageHeader}
          <div className="space-y-2">
            <h2 className="text-center text-sm sm:text-base font-bold underline uppercase">
              -: ସ୍ୱକୀୟ ଘୋଷଣାନାମା :- (Self Declaration)
            </h2>

            <p className="text-xs sm:text-sm text-justify leading-snug">
              ଆମ୍ଭେ ନିମ୍ନ ସ୍ୱାକ୍ଷରକାରୀ ଗଣ ମୌଜା- <strong>{doc.mouza || '_______________'}</strong> ର ଖାତା ନଂ - <strong>{doc.khataNumber || '______'}</strong> ର ଖାନା-୨ ରେ ଥିବା ପ୍ରଜା ଙ୍କର ଆମ୍ଭେ ନିମ୍ନଲିଖିତ ମୃତ ରୟତ ଭିତ୍ତିକ ପୃଥକ ଉତ୍ତରାଧିକାରୀ ମାନେ ଅଟୁ।
            </p>

            {trees()}
            {/* SEPARATED LEGAL HEIRS TABLES PER DECEASED RT */}
            <div className="space-y-2">
              <h3 className="font-bold underline text-xs">
                ମୃତ ଖାତା ରୟତ ଭିତ୍ତିକ ଉତ୍ତରାଧିକାରୀ ଗଣଙ୍କ ପୃଥକ ବିବରଣୀ (Heirs Separated by Deceased Tenant):
              </h3>

              {selectedRTs.map((rt, rtIdx) => {
                const heirsForRT = getLivingHeirsForRT(rt.id);

                return (
                  <div key={rt.id} className="space-y-0.5 keep-together">
                    <div className="font-bold text-xs text-slate-900 flex justify-between items-center border-b border-slate-400 pb-0.5">
                      <span>
                        ({rtIdx + 1}) ମୃତ ଖାତା ରୟତ: <strong>{rt.name}</strong> (ପିତା/ସ୍ୱାମୀ: {rt.fatherOrHusbandName || '---'}) ଙ୍କ ବଂଶଧର/ୱାରିଶ୍ ଗଣ:
                      </span>
                      <span className="text-[10px] font-sans text-slate-700 font-semibold">
                        {heirsForRT.length} Legal Heir(s)
                      </span>
                    </div>

                    <table className="w-full text-left text-xs border border-slate-800 border-collapse">
                      <thead className="bg-slate-50 font-bold border-b border-slate-800">
                        <tr>
                          <th className="py-0.5 px-1.5 border border-slate-700 text-center w-8">କ୍ରମ</th>
                          <th className="py-0.5 px-1.5 border border-slate-700">ଉତ୍ତରାଧିକାରୀ ଙ୍କ ନାମ</th>
                          <th className="py-0.5 px-1.5 border border-slate-700">ପିତା/ସ୍ୱାମୀ ଙ୍କ ନାମ</th>
                          <th className="py-0.5 px-1.5 border border-slate-700">ସମ୍ପର୍କ</th>
                          <th className="py-0.5 px-1.5 border border-slate-700">ଠିକଣା</th>
                        </tr>
                      </thead>
                      <tbody>
                        {heirsForRT.length > 0 ? (
                          heirsForRT.map((h, idx) => (
                            <tr key={h.id}>
                              <td className="py-0.5 px-1.5 border border-slate-700 text-center font-bold">{idx + 1}</td>
                              <td className="py-0.5 px-1.5 border border-slate-700 font-bold">{h.name}</td>
                              <td className="py-0.5 px-1.5 border border-slate-700">{formatFatherOrHusband(h.fatherOrHusbandName, rt.name)}</td>
                              <td className="py-0.5 px-1.5 border border-slate-700">{h.relationship}</td>
                              <td className="py-0.5 px-1.5 border border-slate-700">{h.address || doc.mouza}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-0.5 px-1.5 border border-slate-700 text-center text-slate-500 italic text-[11px]">
                              କୌଣସି ଉତ୍ତରାଧିକାରୀ ତାଲିକାଭୁକ୍ତ ହୋଇନାହାନ୍ତି ।
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>

            {/* Tafasil Schedule Line - Clean text line with top/bottom rule */}
            <div className="text-center font-bold text-xs py-0.5 border-t border-b border-slate-700 my-1">
              ତଫସିଲ :- ମୌଜା- {doc.mouza} | ଖାତା - {doc.khataNumber} | ମୋଟ ରକବା - {doc.totalRakba} (Acres)
            </div>

            {/* 4 Statutory Declaration Clauses */}
            <div className="space-y-1 text-xs text-justify leading-normal">
              <p>
                <strong>(୧)</strong> ଏହି କି , ଉକ୍ତ ଜମି କୁ ଆମ୍ଭେ ଦୀର୍ଘଦିନ ଧରି ଶାନ୍ତିପୂର୍ଣ୍ଣ ଭାବରେ ଦଖଲ କରିଆସୁଅଛୁ ।
              </p>
              <p>
                <strong>(୨)</strong> ବର୍ତ୍ତମାନ ବିଭିନ୍ନ ସରକାରୀ ଯୋଜନା ଓ ବ୍ୟାଙ୍କ ଲୋନ୍ ଇତ୍ୟାଦି ପାଇବାରେ ଅସୁବିଧା ହେଉଥିବାରୁ ଉକ୍ତ ଜମି ର ୨ ୟ ଖାନା ରେ ଥିବା ରୟତ ଙ୍କ ନାମ ପରିବର୍ତ୍ତନ କରି ଉତ୍ତରାଧିକାରୀ ସୂତ୍ରେ ପ୍ରତ୍ୟେକ ମୃତ ରୟତଙ୍କ ବଂଶାବଳୀ ଅନୁଯାୟୀ ଆମ୍ଭ ମାନଙ୍କ ନାମ ରେ ପଟ୍ଟା କରିବାକୁ ଆମ୍ଭେ ଚାହୁଁଛୁ ।
              </p>
              <p>
                <strong>(୩)</strong> ଆମ୍ଭେ ସତ୍ୟନିଷ୍ଠ ଭାବରେ ଘୋଷଣା କରୁଅଛୁ ଯେ , ଦରଖାସ୍ତ ରେ ପ୍ରଦତ୍ତ କୃଷିନାମା ଓ ୱାରସଦାର ଙ୍କ ନାମ ସଠିକ ଓ ସତ୍ୟ ଅଟେ ଏବଂ ଏମାନଙ୍କ ଛଡା ଖାତା ରୟତ ଙ୍କ ଅନ୍ୟ କୌଣସି ଉତ୍ତରାଧିକାରୀ ନାହାନ୍ତି। ଯଦି ଭବିଷ୍ୟତ ରେ ଏଥିରେ ତ୍ରୁଟି ପରିଲକ୍ଷିତ ହୁଏ , ତେବେ ଏଥିପାଇଁ ଆମ୍ଭେ ଦାୟୀ ରହିବୁ ଏବଂ ଆଇନ ଅନୁଯାୟୀ ଦଣ୍ଡିତ ହେବୁ।
              </p>
              <p>
                <strong>(୪)</strong> ଏହିକି , ଆମ୍ଭେମାନେ ଧୀରମନ , ସ୍ଥିର ଚିତ୍ତ ହୋଇ ନିଜର ହିତଦୃଷ୍ଟି ରୁ ଏହି ଘୋଷଣାନାମା ରେ ସ୍ୱାକ୍ଷର କରି ତହସିଲଦାର ଙ୍କ ଠାରେ ୨ ୟ ଖାନା ରେ ଥିବା ରୟତ ଙ୍କ ନାମ ପରିବର୍ତ୍ତନ କରି ଉତ୍ତରାଧିକାରୀ ସୂତ୍ରେ ଆମ୍ଭ ମାନଙ୍କ ନାମ ରେ ପଟ୍ଟା କରିବା ନିମନ୍ତେ ଦାଖଲ କଲୁ।
              </p>
            </div>
          </div>

          <p>ସ୍ଥାନ: {ver.place || doc.mouza} · ତାରିଖ: {ver.date}</p>
          {signaturePanel(applicantRows)}
        </div>

        <section className="pdf-page column2-sheet">
          {pageHeader}
          <header className="text-center border-b-2 pb-2">
            <img src={dispatchEmblem} alt="" className="mx-auto h-12" />
            <h2 className="font-bold">ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ କାର୍ଯ୍ୟାଳୟ, {effectiveRICircle}</h2>
            <p>ତହସିଲ {doc.tahasil} · ଜିଲ୍ଲା {doc.district}</p>
          </header>
          <p data-draft-dispatch>ପତ୍ର ସଂଖ୍ୟା: __________ &emsp; ଜାରି ତାରିଖ: __________</p>
          <p>ପ୍ରାପକ: ମାନନୀୟ ଶ୍ରୀଯୁକ୍ତ ତହସିଲଦାର, {odiaProfileLabels(riProfile).tahasil || '________'}</p>
          <p><strong>ବିଷୟ:</strong> {doc.mouza} ମୌଜା, ଖାତା ନଂ {doc.khataNumber} ର ଦ୍ୱିତୀୟ ଖାନା ସଂଶୋଧନ ।</p>
          <p>କ୍ଷେତ୍ର ତଦନ୍ତ ଓ ସଂଲଗ୍ନ ଦଲିଲ ଆଧାରରେ {selectedRTs.map(rt => rt.name).join(', ')}ଙ୍କ ସ୍ଥାନରେ {allHeirs.map(heir => heir.name).join(', ')}ଙ୍କ ନାମ ଅନ୍ତର୍ଭୁକ୍ତ କରି ନିମ୍ନ ତଫସିଲଭୁକ୍ତ ଜମିର ଦ୍ୱିତୀୟ ଖାନା ସଂଶୋଧନ ପାଇଁ ସୁପାରିସ କରାଯାଉଛି ।</p>
          <h3 className="font-bold">ଜମି ତଫସିଲ</h3>
          <p className="column2-band">{doc.mouza} · ଖାତା {doc.khataNumber} · {doc.tahasil} · {doc.district}</p>
          <table className="column2-grid"><thead><tr>{plotHeaders.map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{plotRows.map((row,index) => <tr key={index}>{row.map((value,i) => <td key={i}>{value}</td>)}</tr>)}
              <tr><th colSpan={2}>ମୋଟ</th><td>{doc.totalRakba}</td><td /></tr></tbody></table>
          <p>ସଂଲଗ୍ନ: ଆବେଦନପତ୍ର, {annexure ? 'ପରିଶିଷ୍ଟ II ଓ III' : 'ପରିଶିଷ୍ଟ III'}, ବଂଶାବଳୀ ସହ ତଦନ୍ତ ପ୍ରତିବେଦନ ଏବଂ ଘୋଷଣାନାମା ।</p>
          {riSignoff}
        </section>
      </div>
    </div>
  );
};
