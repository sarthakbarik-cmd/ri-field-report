import { RevenueWorkLink } from './components/modules/RevenueWorkLink';
import { CertificateForwarding } from './components/modules/CertificateForwarding';
import { LrmsWorkspace } from './components/modules/LrmsWorkspace';
import type { WorkSource } from './services/workDeskHistory';
import { OfficeDesk } from './components/modules/OfficeDesk';
import type { DemarcationTarget, OfficeTab } from './components/modules/OfficeDesk';
import { LettersWorkspace } from './components/modules/letters/LettersWorkspace';
import type { LettersTarget, WriteTarget } from './components/modules/letters/LettersWorkspace';
import { DemarcationWorkspace } from './components/modules/DemarcationWorkspace';
import { RtGenealogyVaultModal } from './components/common/RtGenealogyVaultModal';
import { OfflineBanner } from './components/common/OfflineBanner';
import { SignInScreen } from './components/SignInScreen';
import { moveBrowserVaultToCloud } from './services/rtGenealogyRegistryService';
import { EncroachmentModule } from './components/modules/EncroachmentModule';
import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { Dashboard } from './components/Dashboard';
import { CampCorrectionReports } from './components/workflow/CampCorrectionReports';
import { NewCaseWorkflow } from './components/workflow/NewCaseWorkflow';
import { ReportPDFView } from './components/ReportPDFView';
import { AIExtractionLogModal } from './components/AIExtractionLogModal';
import { RIProfileModal } from './components/RIProfileModal';
import { FarmerVerificationModule } from './components/modules/FarmerVerificationModule';
import { LegalHeirEnquiryModule } from './components/modules/LegalHeirEnquiryModule';
import { DisasterManagementModule } from './components/modules/DisasterManagementModule';
import { Column2CampModule } from './components/modules/Column2CampModule';
import { CaseData, RIProfile, ModuleType } from './types';
import {
  createNewEmptyCase,
  getRIProfile,
  setKhana2CasesFromCloud,
  setFarmerCasesFromCloud,
  setLegalHeirCasesFromCloud,
  setColumn2CampRecordsFromCloud,
} from './utils/storage';
import {
  saveCloudCase,
  deleteCloudCase,
  subscribeToCloudCases,
} from './services/cloudSyncService';
import { useAuth } from './lib/AuthContext';
import { guardedLeave, setNavHash, useNavKey } from './lib/navigation';
import { LeaveDialog, PageBar } from './components/common/Navigation';
import { LandSearch } from './components/modules/landSearch/LandSearch';

/** Addresses of the workspaces (after #). An old #dispatch link opens Letters › Sent. */
const moduleHashes: Partial<Record<ModuleType, string>> = {
  CERTIFICATE_FORWARDING: 'certificate-forwarding', LRMS_MUTATION: 'lrms-mutation', WORK_DESK: 'work-desk', LETTERS: 'letters', DEMARCATION: 'demarcation', ENCROACHMENT: 'g-form',
  COLUMN_2_CAMP: 'column-2', KHANA_2: 'column-2', FARMER_VERIFICATION: 'ppas', LEGAL_HEIR_ENQUIRY: 'legal-heir', DISASTER_MANAGEMENT: 'house-damage', LAND_SEARCH: 'land-search',
};
function moduleFromHash(hash: string): ModuleType {
  if (hash === '#dispatch' || hash === '#letters-sent') return 'LETTERS';
  // Old Quick Land Lookup links, and map links that carry a village and plot (#land-search?v=…&plot=…).
  if (hash === '#land-lookup' || hash.startsWith('#land-search?')) return 'LAND_SEARCH';
  const found = (Object.entries(moduleHashes) as [ModuleType, string][]).find(([module, value]) => `#${value}` === hash && module !== 'KHANA_2');
  return found?.[0] ?? 'HOME';
}
setNavHash(snapshot => {
  const module = snapshot['app.module'] as ModuleType | undefined;
  if (!module) return undefined;
  if (module === 'LETTERS' && snapshot['letters.tab'] === 'sent') return 'letters-sent';
  return moduleHashes[module] ?? '';
});

export default function App() {
  const { user, userProfile, loading, updateProfile } = useAuth();
  const [revenueLinkCode] = useState(() => window.location.hash.match(/^#revenue-work-link=([A-Za-z0-9_-]{43})$/)?.[1]);
  const [connectExtension] = useState(() => window.location.hash === '#connect-edistrict-extension');
  const [extensionStatus, setExtensionStatus] = useState('');
  useEffect(() => {
    if (!connectExtension) return;
    const connected = () => setExtensionStatus('Jurisdiction connected. Return to the eDistrict popup.');
    const failed = () => setExtensionStatus('Could not connect. Check that the extension is installed and active.');
    window.addEventListener('ri-edistrict-jurisdiction-connected', connected);
    window.addEventListener('ri-edistrict-jurisdiction-error', failed);
    return () => {
      window.removeEventListener('ri-edistrict-jurisdiction-connected', connected);
      window.removeEventListener('ri-edistrict-jurisdiction-error', failed);
    };
  }, [connectExtension]);
  const [activeModule, setActiveModule] = useState<ModuleType>(() => moduleFromHash(window.location.hash));
  const [workSource, setWorkSource] = useState<WorkSource>();
  // The Column 2 tab to open with a record sent from another screen (the reports page returns to the route tab).
  const [column2Tab, setColumn2Tab] = useState<'print' | 'annexure3'>('print');
  const [cases, setCases] = useState<CaseData[]>([]);
  const [activeCase, setActiveCase] = useState<CaseData | null>(null);
  const [currentView, setCurrentView] = useState<'dashboard' | 'workflow' | 'report'>('dashboard');
  const [casesLoaded, setCasesLoaded] = useState(false);
  // A case to reopen after Back, Forward or a reload, once the case list has loaded.
  const [pendingCaseId, setPendingCaseId] = useState<string>();
  const [guestLanguage, setGuestLanguage] = useState<'en' | 'or'>(() => localStorage.getItem('ri-interface-language') === 'en' ? 'en' : 'or');
  const [savingLanguage, setSavingLanguage] = useState(false);
  const [languageError, setLanguageError] = useState(false);
  const language = user ? userProfile?.interfaceLanguage ?? 'or' : guestLanguage;
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  // Offline correction cases are listed in Column 2: leaving a case returns there.
  useEffect(() => {
    if (pendingCaseId) return;
    if (activeModule === 'KHANA_2' && (currentView === 'dashboard' || ((currentView === 'workflow' || currentView === 'report') && !activeCase))) {
      setActiveModule('COLUMN_2_CAMP');
    }
  }, [activeModule, currentView, activeCase, pendingCaseId]);
  useEffect(() => {
    if (!pendingCaseId) return;
    const found = cases.find(item => item.id === pendingCaseId);
    if (found) { setActiveCase(found); setPendingCaseId(undefined); }
    else if (casesLoaded) setPendingCaseId(undefined);
  }, [pendingCaseId, cases, casesLoaded]);
  async function toggleLanguage() {
    if (savingLanguage) return;
    const next = language === 'or' ? 'en' : 'or';
    if (!user) {
      setGuestLanguage(next);
      localStorage.setItem('ri-interface-language', next);
      return;
    }
    setSavingLanguage(true);
    setLanguageError(false);
    try {
      await updateProfile({ interfaceLanguage: next });
    } catch {
      setLanguageError(true);
    } finally {
      setSavingLanguage(false);
    }
  }
  const [showAILogModal, setShowAILogModal] = useState(false);
  const [showRIProfileModal, setShowRIProfileModal] = useState(false);
  const [showVault, setShowVault] = useState(false);
  const [guestProfile, setGuestProfile] = useState<RIProfile>(() => getRIProfile(null));
  const riProfile = user ? getRIProfile(user.uid) : guestProfile;
  const [workflowInitialStep, setWorkflowInitialStep] = useState(1);

  // Back history: the workspace, the offline case view and open windows.
  useNavKey('app.module', activeModule, setActiveModule);
  useNavKey('app.view', currentView, setCurrentView);
  useNavKey<string | null>('app.case', activeCase?.id ?? null, id => {
    const found = id ? cases.find(item => item.id === id) : undefined;
    setActiveCase(found ?? null);
    setPendingCaseId(id && !found ? id : undefined);
  });
  useNavKey('app.vault', showVault, setShowVault);
  useNavKey('app.profile', showRIProfileModal, setShowRIProfileModal);

  // Khana-2 is online-only: Firestore's live list is the single source of truth.
  // Signed out, there are no cases; a load error is shown, never hidden as an empty list.
  const [caseError, setCaseError] = useState('');
  useEffect(() => {
    setCaseError('');
    if (!user) {
      setCases([]);
      setKhana2CasesFromCloud([]);
      setFarmerCasesFromCloud([]);
      setLegalHeirCasesFromCloud([]);
      setColumn2CampRecordsFromCloud([]);
      return;
    }
    // Families an older version saved offline in this browser go to this account's cloud Vault.
    moveBrowserVaultToCloud(user.uid).catch((err) => console.warn('Offline Vault families not moved yet:', err));
    // A Firestore listener stops for good after one error (a dropped connection, a sign-in token refresh),
    // so reconnect with a growing pause and only show the error if it keeps failing.
    let stop: (() => void) | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let closed = false;
    const listen = () => {
      stop = subscribeToCloudCases(
        user.uid,
        (cloudCases) => {
          failures = 0;
          setCaseError('');
          setCases(cloudCases);
          setCasesLoaded(true);
          setKhana2CasesFromCloud(cloudCases);
        },
        (err) => {
          failures += 1;
          console.warn(`Khana-2 cloud list stopped (${(err as { code?: string }).code ?? err.name}); reconnecting, attempt ${failures}.`);
          if (failures >= 3) setCaseError('Could not load Khana-2 cases from the cloud. Check your connection; the app keeps retrying.');
          stop?.();
          if (!closed) retry = setTimeout(listen, Math.min(30000, 2000 * 2 ** (failures - 1)));
        },
      );
    };
    listen();
    return () => { closed = true; clearTimeout(retry); stop?.(); };
  }, [user]);

  /** Saves a Khana-2 case to Firestore. Returns false (and shows why) if it was not saved. */
  const persistCase = async (updated: CaseData, previousId?: string): Promise<boolean> => {
    if (!user) {
      setCaseError('Sign in to save Khana-2 cases.');
      return false;
    }
    try {
      await saveCloudCase(user.uid, updated);
      // A draft gets its permanent ID once Tahasil, Mouza and Khata are entered: remove the draft copy.
      if (previousId && previousId !== updated.id && previousId.includes('DRAFT')) {
        await deleteCloudCase(user.uid, previousId).catch((err) => console.error('Failed to remove draft case:', err));
      }
      setCaseError('');
      return true;
    } catch (err) {
      setCaseError(err instanceof Error && err.message.startsWith('You are offline')
        ? err.message
        : 'This change was not saved to the cloud. Check your connection and try again.');
      return false;
    }
  };

  const handleRIProfileUpdated = (updated: RIProfile) => {
    if (!user) setGuestProfile(updated);
    if (activeCase) {
      const updatedCase: CaseData = {
        ...activeCase,
        verification: {
          ...activeCase.verification,
          riName: updated.riName,
          riCircle: updated.riCircle,
        },
      };
      setActiveCase(updatedCase);
      void persistCase(updatedCase);
    }
  };

  const handleNewCase = () => {
    if (!user) {
      setCaseError('Sign in to start a Khana-2 case.');
      return;
    }
    const fresh = createNewEmptyCase();
    setActiveCase(fresh);
    setWorkflowInitialStep(1);
    setCurrentView('workflow');
    void persistCase(fresh);
  };

  const handleOpenCase = (id: string, step: number = 2) => {
    const found = cases.find((c) => c.id === id);
    if (found) {
      setActiveCase(found);
      setWorkflowInitialStep(step);
      setCurrentView('workflow');
    }
  };

  const handleViewReport = (id: string) => {
    const found = cases.find((c) => c.id === id);
    if (found) {
      setActiveCase(found);
      setCurrentView('report');
    }
  };

  const handleDeleteCase = async (id: string) => {
    if (!user) return;
    try {
      await deleteCloudCase(user.uid, id);
    } catch (err) {
      setCaseError(err instanceof Error && err.message.startsWith('You are offline')
        ? err.message
        : 'The case was not deleted. Check your connection and try again.');
      return;
    }
    if (activeCase?.id === id) {
      setActiveCase(null);
      setCurrentView('dashboard');
    }
  };

  useEffect(() => { setShowVault(false); setWorkSource(undefined); }, [user?.uid]);

  // Where Letters opens. An old #dispatch link opens Sent, at its letter when the link names one.
  const [lettersTarget, setLettersTarget] = useState<LettersTarget | undefined>(() => {
    if (!['#dispatch', '#letters-sent'].includes(window.location.hash)) return undefined;
    const params = new URLSearchParams(window.location.search);
    const year = params.get('dispatchYear') ?? '';
    const number = Number(params.get('dispatchNumber'));
    return { tab: 'sent', ...(window.location.hash === '#dispatch' && /^\d{4}$/.test(year) && Number.isSafeInteger(number) && number > 0 ? { entry: { year, number } } : {}) };
  });
  // Office Desk's open tab, and what Letters sent it to write.
  const [officeTab, setOfficeTab] = useState<OfficeTab>('today');
  const [writeTarget, setWriteTarget] = useState<WriteTarget>();
  const openLetters = (target: LettersTarget) => guardedLeave(() => {
    handleSelectModule('LETTERS');
    setLettersTarget(target);
  });
  const openWriting = (target: WriteTarget) => guardedLeave(() => {
    handleSelectModule('WORK_DESK');
    setOfficeTab(target.maker ? 'formats' : 'outward');
    setWriteTarget(target);
  });
  // A case (or a new case from an inward letter) to open in the Demarcation workspace, sent from the Office Desk.
  const [demarcationTarget, setDemarcationTarget] = useState<DemarcationTarget>();
  const openDemarcation = (target: DemarcationTarget) => guardedLeave(() => {
    handleSelectModule('DEMARCATION');
    setDemarcationTarget(target);
  });

  // The previous workspace's opening record must not reopen when its workspace is shown again.
  useEffect(() => {
    if (workSource && workSource.module !== activeModule) setWorkSource(undefined);
  }, [workSource, activeModule]);

  const handleSelectModule = (requested: ModuleType) => {
    // Dispatch is Letters › Sent.
    const mod: ModuleType = requested === 'DISPATCH' ? 'LETTERS' : requested;
    setOfficeTab('today');
    setWriteTarget(undefined);
    setLettersTarget(requested === 'DISPATCH' ? { tab: 'sent' } : undefined);
    setWorkSource(undefined);
    setActiveModule(mod === 'KHANA_2' ? 'COLUMN_2_CAMP' : mod);
    setCurrentView('dashboard');
    window.scrollTo(0, 0);
  };

  const goHome = () => guardedLeave(() => handleSelectModule('HOME'));
  /** Back and breadcrumb for workspaces without a header of their own. */
  const workspaceBar = (name: string) => <div className="mx-auto max-w-6xl px-4 pt-4">
    <PageBar language={language} fallback={goHome} backLabel="Home"
      crumbs={[{ label: language === 'or' ? 'ମୂଳ ପୃଷ୍ଠା' : 'Home', onClick: goHome }, { label: name }]} />
  </div>;

  const openWorkSource = (source: WorkSource) => {
    handleSelectModule(source.module);
    setWorkSource(source);
    setColumn2Tab('print');
    if (source.module === 'KHANA_2') {
      setActiveModule('KHANA_2');
      setActiveCase(source.case);
      setCurrentView('report');
    }
  };

  const openDraftNumberReview = (source: WorkSource) => {
    openWorkSource(source);
    if (source.module === 'KHANA_2') {
      setWorkflowInitialStep(6);
      setCurrentView('workflow');
    }
  };

  if (revenueLinkCode) return <RevenueWorkLink code={revenueLinkCode} />;

  // Everything is kept in the cloud, so every workspace needs a signed-in account.
  // While Firebase restores a session the button shows "Please wait…".
  if (!user) {
    return <>
      <OfflineBanner language={language} />
      <SignInScreen language={language} onToggleLanguage={() => void toggleLanguage()} />
    </>;
  }

  return (
    <div className="ri-app min-h-screen bg-slate-100 text-slate-900 flex flex-col font-sans selection:bg-blue-100 selection:text-blue-900">
      <OfflineBanner language={language} />
      {/* Top Navigation Bar */}
      <Header
        currentView={currentView}
        activeModule={activeModule}
        onSelectModule={module => guardedLeave(() => handleSelectModule(module))}
        activeCaseId={activeCase?.id}
        language={language}
        riProfile={riProfile}
        onToggleLanguage={() => void toggleLanguage()}
        onNewCase={() => handleSelectModule('COLUMN_2_CAMP')}
        onGoToDashboard={() => guardedLeave(() => handleSelectModule('HOME'))}
        onOpenAILog={activeCase ? () => setShowAILogModal(true) : undefined}
        onOpenRIProfile={() => setShowRIProfileModal(true)}
        onOpenVault={() => setShowVault(true)}
      />

      {/* Main View Router */}
      <div className="flex-1">
        {/* HOME PORTAL / ALL MODULES OVERVIEW */}
        {activeModule === 'HOME' && (
          <Dashboard
            cases={cases}
            riProfile={riProfile}
            onNewCase={() => handleSelectModule('COLUMN_2_CAMP')}
            onOpenCase={(id, step) => {
              handleOpenCase(id, step);
              setActiveModule('KHANA_2');
            }}
            onViewReport={(id) => {
              handleViewReport(id);
              setActiveModule('KHANA_2');
            }}
            onDeleteCase={handleDeleteCase}
            onSelectModule={handleSelectModule}
            onOpenRIProfile={() => setShowRIProfileModal(true)}
            language={language}
            onOpenVault={() => setShowVault(true)}
          />
        )}

        {/* MODULE 1: KHANA-2 RECORD CORRECTION */}
        {(activeModule === 'KHANA_2' || activeModule === 'HOME') && caseError && (
          <p role="alert" className="mx-auto my-3 max-w-5xl rounded-lg border border-red-300 bg-red-50 px-4 py-2 text-sm text-red-800 print:hidden">
            {caseError}
          </p>
        )}
        {activeModule === 'KHANA_2' && user && (
          <>
            {/* A Column 2 case goes straight to its reports, built from the Column 2 record. */}
            {(currentView === 'workflow' || currentView === 'report') && activeCase?.sourceCampRecordId && (
              <div key={activeCase.id}><CampCorrectionReports
                caseData={activeCase}
                language={language}
                onSave={async (updated) => { setActiveCase(updated); return persistCase(updated); }}
                onEditInColumn2={(record) => {
                  setWorkSource({ module: 'COLUMN_2_CAMP', case: record });
                  setColumn2Tab('annexure3');
                  setActiveCase(null);
                  setCurrentView('dashboard');
                  setActiveModule('COLUMN_2_CAMP');
                  window.scrollTo(0, 0);
                }}
              /></div>
            )}

            {currentView === 'workflow' && activeCase && !activeCase.sourceCampRecordId && <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
              <PageBar language={language} backLabel="Column 2"
                fallback={() => { setActiveCase(null); setCurrentView('dashboard'); setActiveModule('COLUMN_2_CAMP'); }}
                crumbs={[{ label: language === 'or' ? 'ମୂଳ ପୃଷ୍ଠା' : 'Home', onClick: goHome },
                  { label: 'Column 2', onClick: () => handleSelectModule('COLUMN_2_CAMP') },
                  { label: activeCase.rorDocument?.mouza ? `${activeCase.rorDocument.mouza} · Khata ${activeCase.rorDocument.khataNumber || '—'}` : 'Offline case' }]} />
            </div>}
            {currentView === 'workflow' && activeCase && !activeCase.sourceCampRecordId && (
              <NewCaseWorkflow
                caseData={activeCase}
                onUpdateCase={(updated) => {
                  const previousId = activeCase.id;
                  setActiveCase(updated);
                  void persistCase(updated, previousId);
                }}
                language={language}
                initialStep={workflowInitialStep}
              />
            )}

            {currentView === 'report' && activeCase && !activeCase.sourceCampRecordId && (
              <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 print:p-0 print:m-0 print:space-y-0 print:max-w-none">
                <PageBar language={language} backLabel="Column 2"
                  fallback={() => { setActiveCase(null); setCurrentView('dashboard'); setActiveModule('COLUMN_2_CAMP'); }}
                  crumbs={[{ label: language === 'or' ? 'ମୂଳ ପୃଷ୍ଠା' : 'Home', onClick: goHome },
                    { label: 'Column 2', onClick: () => handleSelectModule('COLUMN_2_CAMP') },
                    { label: `${activeCase.rorDocument?.mouza || 'Offline case'} · Khata ${activeCase.rorDocument?.khataNumber || '—'}` },
                    { label: language === 'or' ? 'ପ୍ରତିବେଦନ' : 'Report' }]}
                  actions={<button type="button" onClick={() => handleOpenCase(activeCase.id, 6)}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition">
                    Edit / Export Options
                  </button>} />

                <div className="w-full">
                  <ReportPDFView caseData={activeCase} />
                </div>
              </div>
            )}
          </>
        )}

        {/* MODULE 2: FARMER VERIFICATION & SUCCESSION LAND SHARE (PPAS) */}
        {activeModule === 'FARMER_VERIFICATION' && (
          <FarmerVerificationModule
            onBackToDashboard={goHome}
            language={language}
          />
        )}

        {/* MODULE 3: LEGAL HEIR CERTIFICATE ENQUIRY */}
        {activeModule === 'LEGAL_HEIR_ENQUIRY' && (
          <LegalHeirEnquiryModule
            initialReport={workSource?.module === 'LEGAL_HEIR_ENQUIRY' ? workSource.case : undefined}
            onBackToDashboard={goHome}
            language={language}
          />
        )}

        {/* MODULE 4: DISASTER MANAGEMENT & HOUSE DAMAGE VERIFICATION */}
        {activeModule === 'DISASTER_MANAGEMENT' && (
          <DisasterManagementModule
            initialRecordId={workSource?.module === 'DISASTER_MANAGEMENT' ? workSource.case.id : undefined}
            onBackToHome={goHome}
          />
        )}

        {/* COLUMN 2 CAMP: ANNEXURE-II FIELD COLLECTION & SIGNATURES */}
        {activeModule === 'ENCROACHMENT' && !loading && <div key={user?.uid || 'guest'}>
          {workspaceBar('G Form & Register IV')}
          <EncroachmentModule initialEntry={workSource?.module === 'ENCROACHMENT' ? workSource.case : undefined} language={language} profile={riProfile} />
        </div>}
        {connectExtension && <section className="mx-auto my-4 max-w-2xl space-y-2 rounded-xl border bg-white p-4">
          <h2 className="text-lg font-bold">Connect eDistrict extension</h2>
          <p>Share your RI circle, Tahasil, district and configured Bhulekh villages with the extension on this browser.</p>
          {!loading && <p>{!user ? 'Sign in with your RI Field Report account first.'
            : !riProfile.jurisdiction?.villages.length ? 'Configure Bhulekh villages in RI Profile first.' : null}</p>}
          <button type="button" disabled={loading || !user || !riProfile.jurisdiction?.villages.length}
            className="rounded-lg border px-3 py-2 disabled:opacity-50" onClick={() => {
              setExtensionStatus('Connecting…');
              window.dispatchEvent(new CustomEvent('ri-edistrict-share-jurisdiction', {
                detail: { riCircle: riProfile.riCircle, district: riProfile.district, tahasil: riProfile.tahasil, jurisdiction: riProfile.jurisdiction },
              }));
            }}>Share jurisdiction</button>
          {extensionStatus && <p role="status">{extensionStatus}</p>}
        </section>}
        {activeModule === 'CERTIFICATE_FORWARDING' && !loading && <div key={user?.uid ?? 'guest'}>{workspaceBar('Certificate Forwarding')}<CertificateForwarding uid={user?.uid} profile={riProfile} language={language} onProfile={() => setShowRIProfileModal(true)} /></div>}
        {activeModule === 'LAND_SEARCH' && !loading && <div key={user?.uid ?? 'guest'}>{workspaceBar(language === 'or' ? 'ଜମି ଖୋଜା (ପରୀକ୍ଷାମୂଳକ)' : 'Land Search (Beta)')}<div className="mx-auto max-w-6xl px-4 py-4"><LandSearch uid={user?.uid} profile={riProfile} language={language} onProfile={() => setShowRIProfileModal(true)} /></div></div>}
        {activeModule === 'LRMS_MUTATION' && <div key={user?.uid ?? 'guest'}>{workspaceBar('LRMS')}<LrmsWorkspace language={language} /></div>}
        {activeModule === 'LETTERS' && <div key={user.uid}>
          <LettersWorkspace language={language} profile={riProfile} target={lettersTarget} onHome={goHome}
            onWrite={openWriting} onOpenCaseReport={openDraftNumberReview} onOpenDemarcation={openDemarcation} />
        </div>}
        {activeModule === 'WORK_DESK' && <div key={user.uid}>
          <OfficeDesk language={language} profile={riProfile} onProfile={() => setShowRIProfileModal(true)}
            onOpenSource={openWorkSource} initialTab={officeTab} write={writeTarget} onOpenLetters={openLetters} onTab={setOfficeTab}
            onHome={goHome} onOpenDemarcation={openDemarcation} />
        </div>}
        {activeModule === 'DEMARCATION' && <div key={user?.uid ?? 'guest'}>
          <DemarcationWorkspace language={language} profile={riProfile} target={demarcationTarget} onTargetHandled={() => setDemarcationTarget(undefined)}
            onHome={() => guardedLeave(() => handleSelectModule('HOME'))} />
        </div>}

        {activeModule === 'COLUMN_2_CAMP' && (
          <Column2CampModule
            offlineCases={cases}
            onOpenOfflineCase={(id) => { setActiveModule('KHANA_2'); handleOpenCase(id); }}
            onViewOfflineReport={(id) => { setActiveModule('KHANA_2'); handleViewReport(id); }}
            onDeleteOfflineCase={handleDeleteCase}
            initialReport={workSource?.module === 'COLUMN_2_CAMP' ? workSource.case : undefined}
            initialTab={column2Tab}
            onBackToDashboard={goHome}
            onOpenInKhana2={(correction) => {
              setActiveModule('KHANA_2');
              setActiveCase(correction);
              setWorkflowInitialStep(4);
              setCurrentView('workflow');
            }}
            language={language}
          />
        )}
      </div>

      <LeaveDialog language={language} />

      {/* AI Extraction Log Debug Modal */}
      {activeCase && (
        <AIExtractionLogModal
          isOpen={showAILogModal}
          onClose={() => setShowAILogModal(false)}
          caseData={activeCase}
        />
      )}

      {showVault && user && !loading && (
        <RtGenealogyVaultModal language={language} isOpen onClose={() => setShowVault(false)} />
      )}

      {languageError && <p role="alert" className="px-4 py-2 text-sm text-rose-800 print:hidden">
        {language === 'or' ? 'ଭାଷା ପସନ୍ଦ ସଂରକ୍ଷିତ ହେଲା ନାହିଁ। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।' : 'Could not save the language preference. Try again.'}
      </p>}

      {/* RI Profile Settings Modal */}
      {showRIProfileModal && !loading && <div key={user?.uid || 'guest'}><RIProfileModal
        isOpen
        onClose={() => setShowRIProfileModal(false)}
        language={language}
        currentProfile={riProfile}
        onProfileUpdated={handleRIProfileUpdated}
      /></div>}

      {/* System Footer */}
      {activeModule !== 'HOME' && <footer className="h-8 bg-slate-800 text-slate-400 text-[10px] flex items-center justify-between px-4 sm:px-6 mt-auto border-t border-slate-700 print:hidden">
        <div className="flex gap-4">
          <span>System Date: {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
          <span className="hidden sm:inline">•</span>
          <span className="hidden sm:inline">Module: {activeModule} (Odisha Revenue Suite)</span>
        </div>
        <div className="flex gap-3 uppercase tracking-tight">
          <span className="truncate">Revenue Field Operations Suite</span>
          <span className="text-slate-600 hidden md:inline">|</span>
          <span className="hidden md:inline font-semibold text-amber-300">Created by Sarthak</span>
        </div>
      </footer>}
    </div>
  );
}
