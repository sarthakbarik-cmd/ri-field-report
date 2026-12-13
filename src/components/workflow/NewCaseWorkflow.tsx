import { auth } from '../../lib/firebase';
import { saveFamiliesFromCompletedCase } from '../../services/saveCaseFamilies';
import React, { useState } from 'react';
import { CaseData, OfflineCorrection, FieldVerification } from '../../types';
import { WorkflowProgressBar } from './WorkflowProgressBar';
import { BhulekhKhataLookup } from '../modules/BhulekhKhataLookup';
import type { CorrectionKhata } from '../modules/BhulekhKhataLookup';
import { getRIProfile, generateCaseId } from '../../utils/storage';
import { useAuth } from '../../lib/AuthContext';
import { Step2VerifyROR } from './Step2VerifyROR';
import { Step3SelectRTs } from './Step3SelectRTs';
import { Step4LegalHeirs } from './Step4LegalHeirs';
import { Step5FieldVerification } from './Step5FieldVerification';
import { Step6ReviewReport } from './Step6ReviewReport';
import { useIssuedReport } from '../common/ReportPreviewAction';
import { useNavKey } from '../../lib/navigation';

interface NewCaseWorkflowProps {
  caseData: CaseData;
  onUpdateCase: (updated: CaseData) => void;
  language: 'en' | 'or';
  initialStep?: number;
}

export const NewCaseWorkflow: React.FC<NewCaseWorkflowProps> = ({
  caseData,
  onUpdateCase,
  language,
  initialStep = 1,
}) => {
  const [requestedStep, setCurrentStep] = useState<number>(initialStep);
  // An issued report locks the case at its report until the officer opens a revision there.
  const { locked, entry: issuedEntry } = useIssuedReport('offline-correction', caseData.id);
  const currentStep = locked ? 6 : requestedStep;
  const [maxReachedStep, setMaxReachedStep] = useState<number>(initialStep);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState('');

  // Each step is a screen in the Back history.
  useNavKey('offline.step', requestedStep, step => { setCurrentStep(step); setMaxReachedStep(max => Math.max(max, step)); }, !locked);

  const goToStep = (step: number) => {
    if (locked) return;
    setCurrentStep(step);
    if (step > maxReachedStep) setMaxReachedStep(step);
  };

  // Helper to persist partial updates
  const handlePartialUpdate = (updates: Partial<CaseData>) => {
    if (locked) return caseData;
    let newCase = { ...caseData, ...updates };

    // Automatically update Case ID if draft ID and doc fields exist
    if (
      newCase.rorDocument.tahasil &&
      newCase.rorDocument.mouza &&
      newCase.rorDocument.khataNumber &&
      newCase.id.includes('DRAFT')
    ) {
      newCase.id = generateCaseId(
        newCase.rorDocument.tahasil,
        newCase.rorDocument.mouza,
        newCase.rorDocument.khataNumber
      );
    }

    // Saved to Firestore by the parent (online-only; no browser copy).
    const saved = { ...newCase, updatedAt: new Date().toISOString() };
    onUpdateCase(saved);
    return saved;
  };

  const { user } = useAuth();
  const profile = getRIProfile(user?.uid ?? null);
  const odia = language === 'or';

  const handleBhulekhSelection = (land: CorrectionKhata) => {
    handlePartialUpdate({
      rorDocument: {
        district: profile.district ?? '', tahasil: profile.tahasil ?? '',
        mouza: land.village, village: land.village, thana: land.thana,
        khataNumber: land.khata, totalRakba: land.area ? `Ac. ${land.area}` : '',
        sourceFileName: 'Bhulekh RoR', pageCount: 2, bhulekhSource: land.source,
        sourceTenantsText: land.recordedTenantsText,
      },
      recordedTenants: land.tenants,
      plots: land.plots.map((plot, index) => ({
        id: `bhulekh-plot-${index + 1}`, plotNo: plot.plot,
        kisam: plot.kisam, area: `Ac. ${plot.area}`, sourcePage: 2,
      })),
      selectedRTIds: [],
      verification: { ...caseData.verification, place: land.village },
    });
    goToStep(2);
  };

  return (
    <div className="pb-12 space-y-6">
      {/* Workflow Progress Indicator Bar */}
      <WorkflowProgressBar
        currentStep={currentStep}
        onSelectStep={goToStep}
        maxReachedStep={maxReachedStep}
      />

      {/* Workflow Step Views */}
      <main className="px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        {issuedEntry && <div className="mx-auto mb-3 max-w-5xl rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 print:hidden">
          {locked
            ? (odia ? `ପ୍ରେରଣ ସଂଖ୍ୟା ${issuedEntry.number} ରେ ଜାରି। ମାମଲା ଲକ୍; ପରିବର୍ତ୍ତନ ପାଇଁ ତଳେ "ସଂଶୋଧନ" ବ୍ୟବହାର କରନ୍ତୁ।` : `Issued as Dispatch No. ${issuedEntry.number}. This case is locked; use Revise below to change it.`)
            : (odia ? `ପ୍ରେରଣ ସଂଖ୍ୟା ${issuedEntry.number} ସଂଶୋଧନ ପାଇଁ ଖୋଲା। ସଂଶୋଧନ କରି ରିପୋର୍ଟରେ ସଂରକ୍ଷଣ କରନ୍ତୁ।` : `Revision open for Dispatch No. ${issuedEntry.number}. Edit the case, then save the revision on the report.`)}
        </div>}
        {currentStep === 1 && (
          <section className="mx-auto max-w-4xl space-y-4 rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-xl font-bold">{odia ? 'ଭୂଲେଖରୁ ଖତିୟାନ ବାଛନ୍ତୁ' : 'Select a Bhulekh Record of Rights'}</h2>
            {caseData.rorDocument.khataNumber ? (
              <button type="button" className="rounded-lg bg-indigo-700 px-3 py-2 text-white" onClick={() => goToStep(2)}>
                {odia ? 'ସଂରକ୍ଷିତ ଖତିୟାନ ସହ ଆଗକୁ ବଢ଼ନ୍ତୁ' : 'Continue with saved RoR'}
              </button>
            ) : user && profile.jurisdiction ? (
              <div key={JSON.stringify([user.uid, profile.jurisdiction])}><BhulekhKhataLookup language={language} uid={user.uid} profile={profile} onCorrection={handleBhulekhSelection} /></div>
            ) : <p className="text-sm">{user
              ? (odia ? 'ପ୍ରୋଫାଇଲରେ ନିଜ ରାଜସ୍ୱ ମଣ୍ଡଳ ଯାଞ୍ଚ କରି ସଂରକ୍ଷଣ କରନ୍ତୁ।' : 'Verify and save your RI jurisdiction in Profile Settings.')
              : (odia ? 'ନିଜ ମଣ୍ଡଳର ମୌଜା ବାଛିବା ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।' : 'Sign in to select a village in your RI circle.')}</p>}
          </section>
        )}

        {currentStep === 2 && (
          <Step2VerifyROR
            caseData={caseData}
            onUpdateCaseData={handlePartialUpdate}
            onNext={() => goToStep(3)}
            onBack={() => goToStep(1)}
            language={language}
          />
        )}

        {currentStep === 3 && (
          <Step3SelectRTs
            caseData={caseData}
            onUpdateSelectedRTs={(selectedIds) => handlePartialUpdate({ selectedRTIds: selectedIds })}
            onNext={() => goToStep(4)}
            onBack={() => goToStep(2)}
            language={language}
          />
        )}

        {currentStep === 4 && (
          <Step4LegalHeirs
            caseData={caseData}
            onUpdateCorrections={(corrections) => handlePartialUpdate({ offlineCorrections: corrections })}
            onUpdateCaseData={handlePartialUpdate}
            onNext={() => goToStep(5)}
            onBack={() => goToStep(3)}
            language={language}
          />
        )}

        {currentStep === 5 && (
          <Step5FieldVerification
            caseData={caseData}
            onUpdateVerification={(verification) => handlePartialUpdate({ verification })}
            onNext={() => goToStep(6)}
            onBack={() => goToStep(4)}
            language={language}
          />
        )}

        {currentStep === 6 && (
          <div>
            {completeError && <p role="alert" className="mx-auto max-w-5xl p-2 text-sm text-rose-800">{completeError}</p>}
            <Step6ReviewReport
              caseData={caseData}
              locked={locked}
              completing={completing}
              onEditStep={(step) => { if (!completing) goToStep(step); }}
              onCompleteCase={async () => {
                if (completing) return;
                setCompleting(true);
                setCompleteError('');
                const uid = auth.currentUser?.uid;
                const completed = handlePartialUpdate({
                  status: 'Completed',
                  completedAt: caseData.completedAt || new Date().toISOString(),
                  verifiedAt: caseData.verifiedAt || new Date().toISOString(),
                });
                try {
                  if (uid) await saveFamiliesFromCompletedCase(uid, { kind: 'KHANA_2', data: completed });
                  // Stay on the report review so issuance can follow completion.
                } catch {
                  setCompleteError('Case saved. The family Vault could not sync. Complete the case again to retry.');
                } finally {
                  setCompleting(false);
                }
              }}
              language={language}
            />
          </div>
        )}
      </main>
    </div>
  );
};
