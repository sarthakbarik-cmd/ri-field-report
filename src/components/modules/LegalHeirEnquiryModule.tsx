import { useHeirFields } from '../../lib/heirFields';
import { ageOn, caseAgeDate, personToMember, sharedPersonFields, toPerson } from '../../utils/person';
import { mergeVaultPeople } from '../../utils/vaultUpdate';
import { VaultUpdatePrompt } from '../common/VaultUpdatePrompt';
import { guardedLeave, useLeaveGuard, useNavKey, useUnsaved } from '../../lib/navigation';
import { BackButton, Breadcrumbs, StepFooter, StepTabs } from '../common/Navigation';
import { formatRecordedTenant, parseRecordedTenants } from '../../utils/recordedTenants';
import { saveRtGenealogy } from '../../services/rtGenealogyRegistryService';
import { BhulekhKhataLookup } from './BhulekhKhataLookup';
import type { CorrectionKhata } from './BhulekhKhataLookup';
import type { CaseReportPreview } from '../common/CaseDispatchPanel';
import { linkNamedBranches, orderHeirCards } from '../../utils/heirLineage';
import { HeirEntryHeader, HeirMemberCard, HeirTreePreview, HeirVaultActions, type QuickHeirKind } from '../common/HeirEntryControls';
import { collectSavedFamilies, saveFamiliesFromCompletedCase } from '../../services/saveCaseFamilies';
import React, { useState, useMemo, useEffect } from 'react';
import { maskedAadhaar, storedAadhaar } from '../../utils/aadhaar';
import { heirClassOf, heirSex, laterClassHeirs, noClassReason, religionChoices, sortHeirsByClass, successionClassChoices, usesSuccessionClasses } from '../../utils/heirClass';
import { AadhaarInput } from '../common/AadhaarInput';
import { DeathCertificateCheckPanel, checkSummary } from '../common/DeathCertificateCheckPanel';
import {
  FileText,
  Printer,
  Download,
  ArrowLeft,
  Plus,
  Trash2,
  CheckCircle2,
  Sparkles,
  TreeDeciduous,
  RotateCcw,
  Save,
  FolderOpen,
  X,
  Search,
  Check,
  Building2,
  ChevronRight,
  GitBranch,
  RefreshCw,
  Clock,
  Edit3,
  Database,
  UserCheck,
  Users,
  ShieldCheck,
  Share2,
} from 'lucide-react';
import {
  LegalHeirEnquiryCase,
  LegalHeirMember,
  LegalHeirWitness,
  FarmerHeirNode,
  SavedRtGenealogy,
} from '../../types';
import { AutoFitScaleContainer } from '../common/AutoFitScaleContainer';
import { RevenueLineGenealogyTree } from '../common/RevenueLineGenealogyTree';
import {
  setLegalHeirCasesFromCloud,
  createNewEmptyLegalHeirCase,
  getRIProfile,
} from '../../utils/storage';
import { CaseDispatchPanel } from '../common/CaseDispatchPanel';
import { useIssuedReport } from '../common/ReportPreviewAction';
import {
  saveCloudLegalHeirCase,
  fetchCloudLegalHeirCases,
  deleteCloudLegalHeirCase,
} from '../../services/cloudSyncService';
import {
  toOdiaNumber,
  generateLegalHeirStatutoryRemark,
  extractLivingLegalHeirsFromTree,
  convertLegalHeirsTableToTreeNodes,
} from '../../utils/successionCalculator';
import { useAuth } from '../../lib/AuthContext';
import { RtGenealogyVaultModal } from '../common/RtGenealogyVaultModal';
import {
  findMatchingGenealogy,
  caseFamilyId,
  convertSavedToFarmerHeirNodes,
} from '../../services/rtGenealogyRegistryService';

const ENQUIRY_HEIR_RELATIONSHIPS = [
  // Same order as the shared HEIR_RELATIONSHIPS; Legal Heir keeps saving Odia values.
  'ସ୍ତ୍ରୀ', 'ବିଧବା ପତ୍ନୀ', 'ସ୍ୱାମୀ', 'ପୁଅ', 'ଝିଅ', 'ବାପା', 'ମା', 'ବୋହୂ', 'ନାତି', 'ନାତୁଣୀ', 'ଭାଇ', 'ଭଉଣୀ', 'ଅନ୍ୟାନ୍ୟ',
] as const;

interface LegalHeirEnquiryModuleProps {
  initialReport?: LegalHeirEnquiryCase;
  onBackToDashboard: () => void;
  language: 'en' | 'or';
}

export const LegalHeirEnquiryModule: React.FC<LegalHeirEnquiryModuleProps> = ({
  initialReport,
  onBackToDashboard,
  language,
}) => {
  const { user } = useAuth();
  const heirFields = useHeirFields('legalHeir');
  const riProfile = getRIProfile();

  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [htmlPreview, setHtmlPreview] = useState<CaseReportPreview>({});
  const [activeTab, setActiveTab] = useState<'form' | 'report'>('form');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [savedCasesList, setSavedCasesList] = useState<LegalHeirEnquiryCase[]>([]);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Report Generated' | 'Draft'>('All');

  // Modals & Search
  const [showSavedModal, setShowSavedModal] = useState(false);
  const [isVaultModalOpen, setIsVaultModalOpen] = useState(false);
  const [foundSavedGenealogy, setFoundSavedGenealogy] = useState<SavedRtGenealogy | null>(null);
  const [savedSearchQuery, setSavedSearchQuery] = useState('');

  // Delete & Notice States
  const [caseToDelete, setCaseToDelete] = useState<LegalHeirEnquiryCase | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Active Case Data
  const [caseData, setCaseData] = useState<LegalHeirEnquiryCase>(() => {
    return createNewEmptyLegalHeirCase();
  });

  const reportData = htmlPreview.report ?? caseData;
  // After issue the case is locked until a revision is opened on the report.
  const { locked: legalLocked, entry: issuedEntry } = useIssuedReport('legal-heir', user ? caseData.id : undefined);
  const unsaved = useUnsaved(caseData, caseData.id, viewMode === 'editor' && !legalLocked);
  useLeaveGuard(unsaved.dirty, () => handleSaveCase(), 'heir.case');
  // Back history: list or case, which case, and which step.
  useNavKey('heir.view', viewMode, setViewMode);
  useNavKey('heir.tab', activeTab, setActiveTab);
  const [pendingCaseId, setPendingCaseId] = useState<string>();
  const [casesLoaded, setCasesLoaded] = useState(false);
  useNavKey<string | null>('heir.case', viewMode === 'editor' ? caseData.id : null, id => {
    if (!id || id === caseData.id) return;
    const found = savedCasesList.find(item => item.id === id);
    if (found) setCaseData(found); else setPendingCaseId(id);
  });
  useEffect(() => {
    if (!pendingCaseId) return;
    const found = savedCasesList.find(item => item.id === pendingCaseId);
    if (found) { setCaseData(found); setPendingCaseId(undefined); }
    else if (casesLoaded) { setPendingCaseId(undefined); setViewMode('list'); }
  }, [pendingCaseId, savedCasesList, casesLoaded]);
  function reportTenantOptions(data: LegalHeirEnquiryCase) {
    if (!data.bhulekhRorSource) return [];
    return data.bhulekhReportTenants ?? parseRecordedTenants(data.bhulekhTenantsText || '', data.mouza)
      .map(tenant => ({ name: tenant.name, relativeName: tenant.relative?.name, relativeKind: tenant.relative?.kind }));
  }
  function reportTenantLabel(tenant: NonNullable<LegalHeirEnquiryCase['bhulekhReportTenants']>[number]) {
    if (!tenant.relativeKind) return [tenant.name, tenant.relativeName].filter(Boolean).join(' · ');
    return formatRecordedTenant({ name: tenant.name, relative: tenant.relativeName
      ? { kind: tenant.relativeKind, name: tenant.relativeName } : undefined }, language);
  }
  const tenantOptions = reportTenantOptions(caseData);
  const selectedTenantIndex = tenantOptions.length === 1 ? 0 : caseData.selectedRorTenantIndex ?? undefined;
  const missingTenant = caseData.isRorApplicable && tenantOptions.length > 1 &&
    (selectedTenantIndex === undefined || !tenantOptions[selectedTenantIndex]);
  const reportOptions = reportTenantOptions(reportData);
  const reportIndex = reportOptions.length === 1 ? 0 : reportData.selectedRorTenantIndex ?? undefined;
  const selectedReportTenant = reportIndex === undefined ? undefined : reportOptions[reportIndex];
  const reportTenantName = htmlPreview.report && !reportData.bhulekhReportTenants && reportData.selectedRorTenantIndex === undefined
    ? reportData.recordedTenantName
    : selectedReportTenant ? reportTenantLabel(selectedReportTenant) : reportOptions.length ? '' : reportData.recordedTenantName;
  // Auto-detect matching RT / Deceased genealogy from Vault
  useEffect(() => {
    const lookupName = caseData.deceasedName || caseData.recordedTenantName;
    if (!lookupName || lookupName.trim().length === 0) {
      setFoundSavedGenealogy(null);
      return;
    }

    const timer = setTimeout(async () => {
      const match = await findMatchingGenealogy(lookupName);
      if (match && match.heirs && match.heirs.length > 0) {
        setFoundSavedGenealogy(match);
      } else {
        setFoundSavedGenealogy(null);
      }
    }, 400);

    return () => clearTimeout(timer);
  }, [caseData.deceasedName, caseData.recordedTenantName]);

  // Load Saved Cases on mount and when viewMode changes
  useEffect(() => {
    loadAllSavedCases();
  }, [user]);

  // Legal Heir is online-only: saved cases come from Firestore alone.
  const loadAllSavedCases = async () => {
    if (!user) {
      setSavedCasesList([]);
      setLegalHeirCasesFromCloud([]);
      return;
    }
    try {
      const cloudCases = await fetchCloudLegalHeirCases(user.uid);
      setSavedCasesList(cloudCases);
      setCasesLoaded(true);
      setLegalHeirCasesFromCloud(cloudCases);
    } catch {
      setActionNotice({ type: 'error', message: 'Could not load your Legal Heir cases from the cloud. Check your connection and reload.' });
    }
  };

  // Extract surname helper
  const extractSurname = (fullName: string): string => {
    if (!fullName) return '';
    const parts = fullName.trim().split(/\s+/);
    return parts.length > 1 ? parts[parts.length - 1] : '';
  };

  // Helper to re-generate the visual tree nodes directly whenever the legal heirs table changes
  const autoSyncTableToTreeNodes = (heirs: LegalHeirMember[], decName: string, decFather: string): FarmerHeirNode[] => {
    return heirs.map((heir, idx) => {
      const relStr = (heir.relationship || '').trim();
      let mappedRel: FarmerHeirNode['relationship'] = 'Son';

      if (relStr.includes('ଝିଅ') || relStr.toLowerCase().includes('daughter')) {
        mappedRel = 'Daughter';
      } else if (relStr.includes('ସ୍ତ୍ରୀ') || relStr.toLowerCase().includes('wife') || relStr.includes('ବିଧବା') || relStr.toLowerCase().includes('widow')) {
        mappedRel = 'Wife';
      } else if (relStr.includes('ସ୍ୱାମୀ') || relStr.toLowerCase().includes('husband')) {
        mappedRel = 'Husband';
      } else if (relStr.includes('ମା') || relStr.toLowerCase().includes('mother')) {
        mappedRel = 'Mother';
      } else if (relStr.includes('ବାପା') || relStr.includes('ପିତା') || relStr.toLowerCase().includes('father')) {
        mappedRel = 'Father';
      } else if (relStr.includes('ବୋହୂ') || relStr.toLowerCase().includes('daughter-in-law')) {
        mappedRel = 'Daughter-in-law';
      } else if (relStr.includes('ନାତି') || relStr.toLowerCase().includes('grandson')) {
        mappedRel = 'Grandson';
      } else if (relStr.includes('ନାତୁଣୀ') || relStr.toLowerCase().includes('granddaughter')) {
        mappedRel = 'Granddaughter';
      } else if (relStr.includes('ଭାଇ') || relStr.toLowerCase().includes('brother')) {
        mappedRel = 'Brother';
      } else if (relStr.includes('ଭଉଣୀ') || relStr.toLowerCase().includes('sister')) {
        mappedRel = 'Sister';
      } else if (relStr.includes('ପୁଅ') || relStr.toLowerCase().includes('son')) {
        mappedRel = 'Son';
      } else {
        mappedRel = 'Other';
      }

      const isDeceased = heir.isDeceased || heir.livingStatus === 'Deceased';

      // Find parent heir name if linked
      const parentHeir = heir.parentHeirId ? heirs.find((h) => h.id === heir.parentHeirId) : null;
      const fatherOrHusband = heir.fatherOrHusbandName || (parentHeir ? parentHeir.name : (decName || decFather || ''));

      return {
        id: heir.id || `node-${idx + 1}`,
        name: heir.name,
        relationship: mappedRel,
        fatherOrHusbandName: fatherOrHusband,
        parentHeirId: heir.parentHeirId || undefined,
        isDeceased: Boolean(isDeceased),
        isApplicant: Boolean(heir.isApplicant),
        age: heir.age || '',
        ...sharedPersonFields(heir),
        phone: heir.phone || '',
      };
    });
  };

  // Add Direct Member (Living Son/Daughter/Spouse or Pre-deceased Child)
  const handleAddDirectMember = (isPreDeceased: boolean = false, preset?: Partial<LegalHeirMember>) => {
    const surname = extractSurname(caseData.deceasedName);
    const nextIdx = caseData.legalHeirs.length + 1;
    const newHeir: LegalHeirMember = {
      id: `heir_${Date.now()}_${nextIdx}`,
      name: surname ? ` ${surname}`.trim() : '',
      age: '',
      relationship: isPreDeceased ? 'ପୁଅ' : 'ପୁଅ',
      maritalStatus: 'ବିବାହିତ',
      livingStatus: isPreDeceased ? 'Deceased' : 'Living',
      isDeceased: isPreDeceased,
      fatherOrHusbandName: caseData.deceasedName,
      isApplicant: false,
      phone: '',
      remarks: isPreDeceased ? 'Pre-deceased' : '',
      ...preset,
    };

    const updatedHeirs = [...caseData.legalHeirs, newHeir];
    const updatedTree = autoSyncTableToTreeNodes(updatedHeirs, caseData.deceasedName, caseData.deceasedFatherHusband);
    const livingCount = updatedHeirs.filter((h) => !h.isDeceased && h.livingStatus !== 'Deceased').length;

    setCaseData((prev) => ({
      ...prev,
      legalHeirs: updatedHeirs,
      genealogyTree: updatedTree,
      statutoryRemark: generateLegalHeirStatutoryRemark(prev.deceasedName, livingCount),
    }));
  };

  // Quick-add buttons: each fills in the relationship and sex, the way the deceased-branch buttons do.
  const quickAddHeir = (kind: QuickHeirKind) => {
    const female = caseData.deceasedGender === 'Female';
    const presets: Record<typeof kind, Partial<LegalHeirMember>> = {
      father: { relationship: 'ବାପା', sex: 'Male', maritalStatus: 'ବିବାହିତ', name: '', fatherOrHusbandName: '' },
      mother: { relationship: 'ମା', sex: 'Female', maritalStatus: 'ବିବାହିତ', name: '',
        fatherOrHusbandName: female ? '' : caseData.deceasedFatherHusband },
      spouse: female
        ? { relationship: 'ସ୍ୱାମୀ', sex: 'Male', maritalStatus: 'ବିପତ୍ନୀକ', name: '', fatherOrHusbandName: '' }
        : { relationship: 'ସ୍ତ୍ରୀ', sex: 'Female', maritalStatus: 'ବିଧବା', fatherOrHusbandName: caseData.deceasedName },
      son: { relationship: 'ପୁଅ', sex: 'Male' },
      daughter: { relationship: 'ଝିଅ', sex: 'Female', maritalStatus: 'ଅବିବାହିତ' },
    };
    handleAddDirectMember(false, presets[kind]);
  };

  // Add Sub-Heir (Grandson / Granddaughter / Daughter-in-law) under a specific parent node
  const handleAddSubHeirUnderBranch = (parentHeir: LegalHeirMember, defaultRelationship: string = 'ନାତି') => {
    const surname = extractSurname(parentHeir.name) || extractSurname(caseData.deceasedName);
    const nextIdx = caseData.legalHeirs.length + 1;
    
    const cleanedParent = parentHeir.name.replace(/†|\(ସ୍ୱର୍ଗତ\)|Late/gi, '').trim();
    const fatherOrHusband = parentHeir.isDeceased
      ? (cleanedParent.startsWith('ସ୍ୱର୍ଗତ') ? cleanedParent : `ସ୍ୱର୍ଗତ ${cleanedParent}`)
      : cleanedParent;

    const newSubHeir: LegalHeirMember = {
      id: `heir_${Date.now()}_${nextIdx}`,
      name: surname ? ` ${surname}`.trim() : '',
      age: '',
      relationship: defaultRelationship,
      ...(heirSex({ relationship: defaultRelationship }) ? { sex: heirSex({ relationship: defaultRelationship }) } : {}),
      maritalStatus: 'ଅବିବାହିତ',
      livingStatus: 'Living',
      isDeceased: false,
      parentHeirId: parentHeir.id,
      fatherOrHusbandName: fatherOrHusband,
      isApplicant: false,
      phone: '',
      remarks: `Descendant through ${parentHeir.name} (${parentHeir.relationship})`,
    };

    const updatedHeirs = [...caseData.legalHeirs, newSubHeir];
    const updatedTree = autoSyncTableToTreeNodes(updatedHeirs, caseData.deceasedName, caseData.deceasedFatherHusband);
    const livingCount = updatedHeirs.filter((h) => !h.isDeceased && h.livingStatus !== 'Deceased').length;

    setCaseData((prev) => ({
      ...prev,
      legalHeirs: updatedHeirs,
      genealogyTree: updatedTree,
      statutoryRemark: generateLegalHeirStatutoryRemark(prev.deceasedName, livingCount),
    }));
  };

  // Keep statutory remark updated automatically unless manually customized
  const handleAutoUpdateRemark = (deceasedName: string, heirs: LegalHeirMember[]) => {
    const livingCount = heirs.filter((h) => !h.isDeceased && h.livingStatus !== 'Deceased').length;
    const remark = generateLegalHeirStatutoryRemark(deceasedName, livingCount);
    setCaseData((prev) => ({
      ...prev,
      statutoryRemark: remark,
    }));
  };

  // Sync genealogy tree nodes directly into legalHeirs table
  const handleSyncTreeToTable = () => {
    const extracted = extractLivingLegalHeirsFromTree(caseData.genealogyTree, caseData.deceasedName);
    
    // Map with existing heirs to preserve any custom entered aadhaar / phone if present
    const updatedHeirs: LegalHeirMember[] = extracted.map((ext, idx) => {
      const existing = caseData.legalHeirs.find((h) => h.id === ext.id || h.name === ext.name);
      return {
        id: ext.id || `heir-${idx + 1}`,
        name: ext.name,
        age: ext.age || (existing?.age || ''),
        relationship: ext.relationship || (existing?.relationship || 'ପୁଅ'),
        maritalStatus: ext.maritalStatus || (existing?.maritalStatus || 'ବିବାହିତ'),
        livingStatus: ext.livingStatus,
        isDeceased: false,
        parentHeirId: existing?.parentHeirId,
        fatherOrHusbandName: existing?.fatherOrHusbandName,
        isApplicant: ext.isApplicant,
        ...(existing?.aadhaarNo ? { aadhaarNo: existing.aadhaarNo } : {}),
        ...(existing?.aadhaarLast4 ? { aadhaarLast4: existing.aadhaarLast4 } : {}),
        ...(existing ? sharedPersonFields(existing) : {}),
        ...(existing?.sex ? { sex: existing.sex } : {}),
        phone: existing?.phone || '',
        remarks: existing?.remarks || '',
      };
    });

    setCaseData((prev) => {
      const newRemark = generateLegalHeirStatutoryRemark(prev.deceasedName, updatedHeirs.length);
      return {
        ...prev,
        legalHeirs: updatedHeirs,
        statutoryRemark: prev.statutoryRemark ? prev.statutoryRemark : newRemark,
      };
    });

    setActionNotice({
      type: 'success',
      message: `Successfully synchronized ${updatedHeirs.length} legal heirs from the genealogy tree!`,
    });
    setTimeout(() => setActionNotice(null), 3500);
  };

  // Convert Legal Heir Table entries into interactive Genealogy Tree Canvas nodes
  const handleSyncTableToTree = () => {
    if (!caseData.legalHeirs || caseData.legalHeirs.length === 0) {
      setActionNotice({
        type: 'error',
        message: 'No legal heirs found in the table to populate the genealogy tree.',
      });
      setTimeout(() => setActionNotice(null), 3000);
      return;
    }

    const convertedNodes = autoSyncTableToTreeNodes(
      caseData.legalHeirs,
      caseData.deceasedName,
      caseData.deceasedFatherHusband
    );

    setCaseData((prev) => ({
      ...prev,
      genealogyTree: convertedNodes,
    }));

    setActionNotice({
      type: 'success',
      message: `Successfully populated family genealogy tree with ${convertedNodes.length} members from Legal Heir table!`,
    });
    setTimeout(() => setActionNotice(null), 3500);
  };

  // Apply imported genealogy from Vault
  const handleApplySavedGenealogy = (saved: SavedRtGenealogy) => {
    const ageDate = caseAgeDate(caseData);
    const treeNodes = convertSavedToFarmerHeirNodes(saved, caseData.applicantAddress, ageDate);
    const extractedHeirs: LegalHeirMember[] = saved.heirs.map((heir, index) => {
      const person = toPerson(heir, index, saved.updatedAt);
      return {
        ...person,
        parentHeirId: person.parentHeirId ?? null,
        id: treeNodes[index].id,
        age: ageOn(person, ageDate),
        maritalStatus: person.maritalStatus ?? '',
        livingStatus: person.isDeceased ? 'Deceased' : 'Living',
      };
    });
    const remark = generateLegalHeirStatutoryRemark(saved.rtName, extractedHeirs.filter(heir => !heir.isDeceased).length);

    setCaseData((prev) => ({
      ...prev,
      deceasedName: prev.deceasedName || saved.rtName,
      deceasedFatherHusband: prev.deceasedFatherHusband || saved.rtFatherOrHusbandName || '',
      recordedTenantName: prev.recordedTenantName || saved.rtName,
      mouza: prev.mouza || saved.mouza || saved.village || '',
      tahasil: prev.tahasil || saved.tahasil || prev.tahasil,
      district: prev.district || saved.district || prev.district,
      genealogyTree: treeNodes,
      legalHeirs: extractedHeirs,
      statutoryRemark: remark,
      vaultFamilyId: saved.id,
      vaultFamilyRevision: saved.revision ?? 1,
    }));

    setFoundSavedGenealogy(null);
    setIsVaultModalOpen(false);
    setActionNotice({
      type: 'success',
      message: `Imported family tree for "${saved.rtName}" from RT Vault with ${treeNodes.length} members!`,
    });
    setTimeout(() => setActionNotice(null), 3500);
  };

  function applyBhulekhRoR(record: CorrectionKhata) {
    const details = {
      mouza: record.village,
      khataNo: record.khata,
      totalArea: record.area,
      recordedTenantName: record.tenants.length ? record.tenants.map(tenant => formatRecordedTenant({
        name: tenant.name,
        relative: tenant.relativeKind && tenant.fatherOrHusbandName ? { kind: tenant.relativeKind, name: tenant.fatherOrHusbandName } : undefined,
        caste: tenant.caste,
        village: tenant.village,
      }, language)).join(', ') : record.recordedTenantsText,
    };
    const fields = Object.keys(details) as Array<keyof typeof details>;
    if (fields.some(field => caseData[field].trim() && caseData[field].trim() !== details[field].trim()) &&
        !window.confirm(language === 'or'
          ? 'ବର୍ତ୍ତମାନର ଖତିୟାନ ବିବରଣୀକୁ ଭୂଲେଖ ବିବରଣୀରେ ବଦଳାଇବେ କି?'
          : 'Replace the current RoR details with this Bhulekh result?')) return;
    const bhulekhReportTenants = record.tenants.length ? record.tenants.map(tenant => ({
      name: tenant.name,
      ...(tenant.fatherOrHusbandName ? { relativeName: tenant.fatherOrHusbandName } : {}),
      ...(tenant.relativeKind ? { relativeKind: tenant.relativeKind } : {}),
    })) : parseRecordedTenants(record.recordedTenantsText, record.village)
      .map(tenant => ({ name: tenant.name, ...(tenant.relative ? { relativeName: tenant.relative.name, relativeKind: tenant.relative.kind } : {}) }));
    setCaseData(previous => {
      const unchanged = previous.bhulekhRorSource === record.source &&
        JSON.stringify(reportTenantOptions(previous)) === JSON.stringify(bhulekhReportTenants);
      return { ...previous, ...details, bhulekhRorSource: record.source, bhulekhTenantsText: record.recordedTenantsText,
        bhulekhReportTenants, selectedRorTenantIndex: bhulekhReportTenants.length === 1 ? 0 : unchanged ? previous.selectedRorTenantIndex ?? null : null };
    });
  }

  // Save active case (Local + Cloud + RT Vault update)
  const handleSaveCase = async (extra: Partial<LegalHeirEnquiryCase> = {}): Promise<boolean> => {
    if (legalLocked) {
      setActionNotice({ type: 'error', message: 'This case was issued and is locked. Use Revise on the report to change it.' });
      return false;
    }
    if (!user) {
      setActionNotice({ type: 'error', message: 'Sign in to save Legal Heir cases. Cases are kept only in the cloud.' });
      return false;
    }
    const wasCompleted = caseData.status !== 'Draft';
    const isReportGenerated = activeTab === 'report' || wasCompleted;
    const savedAt = new Date().toISOString();
    const updated: LegalHeirEnquiryCase = {
      ...caseData,
      ...extra,
      status: wasCompleted ? caseData.status : isReportGenerated ? 'Report Generated' : 'Draft',
      ...(isReportGenerated ? { reportCompletedAt: caseData.reportCompletedAt || (wasCompleted && caseData.updatedAt) || savedAt } : {}),
      updatedAt: savedAt,
      statutoryRemark:
        caseData.statutoryRemark ||
        generateLegalHeirStatutoryRemark(caseData.deceasedName, caseData.legalHeirs.length),
    };

    try {
      await saveCloudLegalHeirCase(user.uid, updated);
    } catch (err) {
      console.error('Failed to save to cloud:', err);
      setActionNotice({ type: 'error', message: err instanceof Error && err.message.startsWith('You are offline')
        ? err.message
        : 'The case was not saved to the cloud. Check your connection and try again.' });
      return false;
    }
    setCaseData(updated);
    unsaved.markSaved(updated);

    if (isReportGenerated) {
      try {
        await saveFamiliesFromCompletedCase(user.uid, { kind: 'LEGAL_HEIR_ENQUIRY', data: updated });
      } catch {
        setActionNotice({ type: 'error', message: 'Case saved. The family Vault could not sync. Save the report again to retry.' });
        return false;
      }
    }

    loadAllSavedCases();
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
    return true;
  };

  /** Record which Vault family version this case matches, and save the case so no false "Unsaved changes" shows. */
  const saveVaultLink = async (vaultFamilyId: string, revision?: number): Promise<boolean> => {
    const link = { vaultFamilyId, vaultFamilyRevision: revision ?? 1 };
    setCaseData(previous => ({ ...previous, ...link }));
    return legalLocked ? true : handleSaveCase(link);
  };

  // Start a fresh new case
  const handleNewCase = () => {
    const emptyCase = createNewEmptyLegalHeirCase();
    setCaseData(emptyCase);
    setViewMode('editor');
    setActiveTab('form');
  };

  // Open an existing case
  const handleOpenCase = (opened: LegalHeirEnquiryCase) => {
    const c = opened;
    const tree = c.genealogyTree ?? [];
    const rows = c.legalHeirs ?? [];
    const byId = new Map(tree.map(node => [node.id, node]));
    const legacyBranches: LegalHeirMember[] = tree.filter(node => node.isDeceased && !rows.some(row => row.id === node.id))
      .map(node => ({ ...node, age: node.age ?? '', maritalStatus: node.maritalStatus ?? '', livingStatus: 'Deceased' }));
    const legalHeirs = [...rows.map(row => {
      const node = byId.get(row.id);
      return node && !row.parentHeirId ? { ...row, parentHeirId: node.parentHeirId, fatherOrHusbandName: row.fatherOrHusbandName || node.fatherOrHusbandName } : row;
    }), ...legacyBranches];
    setCaseData({ ...c, legalHeirs });
    setViewMode('editor');
    setActiveTab('form');
  };

  useEffect(() => {
    if (initialReport && user) {
      handleOpenCase(initialReport);
      setActiveTab('report');
    }
  }, [initialReport, user?.uid]);

  // Delete case
  const handleConfirmDelete = async () => {
    if (!caseToDelete) return;
    setIsDeleting(true);
    try {
      if (!user) throw new Error('Sign in to delete Legal Heir cases.');
      await deleteCloudLegalHeirCase(user.uid, caseToDelete.id);
      const remaining = savedCasesList.filter((c) => c.id !== caseToDelete.id);
      setSavedCasesList(remaining);
      setLegalHeirCasesFromCloud(remaining);
      if (caseData.id === caseToDelete.id) {
        setCaseData(createNewEmptyLegalHeirCase());
        setViewMode('list');
      }
      setCaseToDelete(null);
    } catch (err) {
      console.error('Delete error:', err);
      setActionNotice({ type: 'error', message: err instanceof Error && /^(You are offline|Sign in)/.test(err.message)
        ? err.message
        : 'The case was not deleted. Check your connection and try again.' });
      setCaseToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  // Filtered cases in list view
  const filteredCases = useMemo(() => {
    return savedCasesList.filter((c) => {
      const matchFilter = statusFilter === 'All' ? true : c.status === statusFilter;
      const q = savedSearchQuery.toLowerCase();
      const matchSearch =
        !savedSearchQuery ||
        c.caseNo.toLowerCase().includes(q) ||
        c.applicantName.toLowerCase().includes(q) ||
        c.deceasedName.toLowerCase().includes(q) ||
        c.mouza.toLowerCase().includes(q) ||
        c.khataNo.toLowerCase().includes(q) ||
        (c.applicantPhone && c.applicantPhone.includes(q));
      return matchFilter && matchSearch;
    });
  }, [savedCasesList, statusFilter, savedSearchQuery]);

  // Tree manipulation helpers
  const handleAddTreeNode = (parentNodeId?: string) => {
    const parent = parentNodeId
      ? caseData.genealogyTree.find((n) => n.id === parentNodeId)
      : null;

    const newNode: FarmerHeirNode = {
      id: `node-${Date.now()}`,
      name: '',
      relationship: parent ? 'Son' : 'Son',
      fatherOrHusbandName: parent ? parent.name : caseData.deceasedName,
      parentHeirId: parentNodeId,
      isDeceased: false,
      isApplicant: false,
      age: '',
      phone: '',
    };

    const updatedTree = [...caseData.genealogyTree, newNode];
    setCaseData((prev) => ({
      ...prev,
      genealogyTree: updatedTree,
    }));
  };

  const handleUpdateTreeNode = (id: string, updates: Partial<FarmerHeirNode>) => {
    const updatedTree = caseData.genealogyTree.map((node) =>
      node.id === id ? { ...node, ...updates } : node
    );
    setCaseData((prev) => ({
      ...prev,
      genealogyTree: updatedTree,
    }));
  };

  const handleDeleteTreeNode = (id: string) => {
    // Delete node and its sub-children
    const idsToDelete = new Set<string>([id]);
    let added = true;
    while (added) {
      added = false;
      caseData.genealogyTree.forEach((node) => {
        if (node.parentHeirId && idsToDelete.has(node.parentHeirId) && !idsToDelete.has(node.id)) {
          idsToDelete.add(node.id);
          added = true;
        }
      });
    }

    const updatedTree = caseData.genealogyTree.filter((n) => !idsToDelete.has(n.id));
    setCaseData((prev) => ({
      ...prev,
      genealogyTree: updatedTree,
    }));
  };

  // Legal Heirs Table inline edit helpers
  const handleAddLegalHeirRow = () => {
    handleAddDirectMember(false);
  };

  const handleUpdateLegalHeirRow = (id: string, updates: Partial<LegalHeirMember>, confirmBranch = false) => {
    const editedHeirs = caseData.legalHeirs.map((h) => {
      if (h.id === id) {
        const merged = { ...h, ...updates };
        if (updates.isDeceased !== undefined) {
          merged.livingStatus = updates.isDeceased ? 'Deceased' : 'Living';
          if (updates.isDeceased) { merged.isApplicant = false; merged.isPrimaryContact = false; }
        } else if (updates.livingStatus !== undefined) {
          merged.isDeceased = updates.livingStatus === 'Deceased';
        }
        return merged;
      }
      if (updates.isApplicant) return { ...h, isApplicant: false };
      if (updates.isPrimaryContact) return { ...h, isPrimaryContact: false };
      return h;
    });

    const updatedHeirs = confirmBranch || updates.relationship !== undefined ||
      updates.isDeceased !== undefined || updates.livingStatus !== undefined
      ? linkNamedBranches(editedHeirs, caseData.deceasedName) : editedHeirs;
    const updatedTree = autoSyncTableToTreeNodes(updatedHeirs, caseData.deceasedName, caseData.deceasedFatherHusband);
    const livingCount = updatedHeirs.filter((h) => !h.isDeceased && h.livingStatus !== 'Deceased').length;

    setCaseData((prev) => ({
      ...prev,
      legalHeirs: updatedHeirs,
      genealogyTree: updatedTree,
      statutoryRemark: generateLegalHeirStatutoryRemark(prev.deceasedName, livingCount),
    }));
  };

  const handleDeleteLegalHeirRow = (id: string) => {
    // Delete node and its sub-children
    const idsToDelete = new Set<string>([id]);
    let added = true;
    while (added) {
      added = false;
      caseData.legalHeirs.forEach((heir) => {
        if (heir.parentHeirId && idsToDelete.has(heir.parentHeirId) && !idsToDelete.has(heir.id)) {
          idsToDelete.add(heir.id);
          added = true;
        }
      });
    }

    const updatedHeirs = caseData.legalHeirs.filter((h) => !idsToDelete.has(h.id));
    const updatedTree = autoSyncTableToTreeNodes(updatedHeirs, caseData.deceasedName, caseData.deceasedFatherHusband);
    const livingCount = updatedHeirs.filter((h) => !h.isDeceased && h.livingStatus !== 'Deceased').length;

    setCaseData((prev) => ({
      ...prev,
      legalHeirs: updatedHeirs,
      genealogyTree: updatedTree,
      statutoryRemark: generateLegalHeirStatutoryRemark(prev.deceasedName, livingCount),
    }));
  };

  // Witness edit helpers
  const handleUpdateWitness = (id: string, updates: Partial<LegalHeirWitness>) => {
    const updated = caseData.witnesses.map((w) => (w.id === id ? { ...w, ...updates } : w));
    setCaseData((prev) => ({
      ...prev,
      witnesses: updated,
    }));
  };

  const handleAddWitnessRow = () => {
    const nextSl = caseData.witnesses.length + 1;
    const newW: LegalHeirWitness = {
      id: `w-${Date.now()}`,
      slNo: nextSl,
      name: '',
      fatherName: '',
    };
    setCaseData((prev) => ({
      ...prev,
      witnesses: [...prev.witnesses, newW],
    }));
  };

  // Hindu Succession Act classes: a badge on each heir card, and advice when an earlier class has a living heir.
  const livingHeirs = caseData.legalHeirs.filter(heir => !heir.isDeceased && heir.livingStatus !== 'Deceased');
  const classAdvice = (() => {
    const { first, excluded } = laterClassHeirs<LegalHeirMember>(livingHeirs, caseData.deceasedGender, caseData.deceasedReligion);
    if (!first || !excluded.length) return '';
    const names = excluded.map(heir => `${heir.name.trim() || '—'} (${heir.relationship})`).join(', ');
    return language === 'or'
      ? `“${first.odia}”ରେ ଜୀବିତ ଉତ୍ତରାଧିକାରୀ ଅଛନ୍ତି, ତେଣୁ ହିନ୍ଦୁ ଉତ୍ତରାଧିକାର ଆଇନ ଅନୁସାରେ ଏମାନେ ଉତ୍ତରାଧିକାରୀ ହେବେ ନାହିଁ: ${names}। ଯାଞ୍ଚ କରି ନିଷ୍ପତ୍ତି ନିଅନ୍ତୁ; ଆପ୍ କାହାକୁ ହଟାଏ ନାହିଁ।`
      : `There are living heirs under “${first.english}”, so under the Hindu Succession Act these would not inherit: ${names}. Check and decide; the app removes no one.`;
  })();
  const reportClasses = usesSuccessionClasses(reportData.deceasedReligion) && Boolean(reportData.deceasedGender);
  const heirClassBadge = (heir: LegalHeirMember) => {
    if (!usesSuccessionClasses(caseData.deceasedReligion) || !caseData.deceasedGender) return null;
    const heirClass = heirClassOf(heir, caseData.deceasedGender, caseData.deceasedReligion);
    const parent = heir.parentHeirId ? caseData.legalHeirs.find(member => member.id === heir.parentHeirId) : undefined;
    const parentAlive = parent && !parent.isDeceased && parent.livingStatus !== 'Deceased';
    return <div data-heir-class className="flex flex-wrap items-center gap-2 text-xs">
      {heirClass
        ? <span className="rounded-full bg-sky-100 px-2.5 py-1 font-semibold text-sky-900">{language === 'or' ? heirClass.odia : heirClass.english}</span>
        : <label className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-amber-950">
          {language === 'or' ? 'ଶ୍ରେଣୀ ବାଛନ୍ତୁ' : 'Choose the class'}
          <select value={heir.successionClass ?? ''} className="rounded border border-slate-300 bg-white p-1"
            onChange={event => handleUpdateLegalHeirRow(heir.id, { successionClass: event.target.value || undefined })}>
            <option value="">—</option>
            {successionClassChoices(caseData.deceasedGender).map(choice => <option key={choice.key} value={choice.key}>{language === 'or' ? choice.odia : choice.english}</option>)}
          </select>
        </label>}
      {parentAlive && <span className="text-amber-900">{language === 'or' ? `ପିତାମାତା (${parent.name}) ଜୀବିତ ଥିବାରୁ ସାଧାରଣତଃ ଉତ୍ତରାଧିକାରୀ ନୁହଁନ୍ତି।` : `Usually not an heir while the parent (${parent.name}) is alive.`}</span>}
    </div>;
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8 print:max-w-none print:p-0">
      {/* ==================== 1. TOP MODULE NAVIGATION HEADER ==================== */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 print:hidden">
        <div className="flex items-center space-x-3">
          <BackButton language={language} label={viewMode === 'editor' ? 'Legal Heir cases' : 'Home'}
            fallback={viewMode === 'editor' ? () => setViewMode('list') : onBackToDashboard} />
          <div>
            <Breadcrumbs crumbs={[{ label: language === 'or' ? 'ମୂଳ ପୃଷ୍ଠା' : 'Home', onClick: onBackToDashboard },
              { label: 'Legal Heir', onClick: viewMode === 'editor' ? () => guardedLeave(() => setViewMode('list')) : undefined },
              ...(viewMode === 'editor' ? [{ label: caseData.deceasedName || 'New case' }] : [])]} />
            {unsaved.dirty && <span className="text-xs font-semibold text-amber-800">{language === 'or' ? 'ସଂରକ୍ଷଣ ହୋଇନାହିଁ' : 'Unsaved changes'}</span>}
            <div className="flex items-center space-x-2">
              <span className="text-xs text-slate-500 font-medium">Odisha Revenue Standards</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
              <span>ଉତ୍ତରାଧିକାରୀ ପ୍ରମାଣପତ୍ର ତଦନ୍ତ ରିପୋର୍ଟ</span>
              <span className="text-xs font-normal text-slate-500 hidden sm:inline">
                (Enquiry Report of R.I. for Legal Heir Certificate)
              </span>
            </h1>
          </div>
        </div>

        {/* View Mode & Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'editor' && <StepTabs label="Legal Heir steps" active={activeTab} onChange={setActiveTab} steps={[
            { id: 'form', label: 'Data Entry & Tree', done: caseData.status !== 'Draft' },
            { id: 'report', label: 'Official Print Preview' },
          ]} />}

          <button
            type="button"
            onClick={() => setIsVaultModalOpen(true)}
            className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs transition"
            title="Open Master RT Genealogy Vault"
          >
            <Database className="w-3.5 h-3.5 text-emerald-700" />
            <span>RT Vault</span>
          </button>

          {viewMode === 'list' ? (
            <button
              type="button"
              onClick={handleNewCase}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>New Legal Heir Inquiry</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition"
              >
                <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
                <span>All Cases ({savedCasesList.length})</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSaveCase()}
                className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs transition shadow-sm"
              >
                <Save className="w-4 h-4" />
                <span>{savedSuccess ? 'Saved!' : 'Save Case'}</span>
              </button>

            </>
          )}
        </div>
      </div>

      {/* Action Notification banner */}
      {actionNotice && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between text-xs font-semibold ${
            actionNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          }`}
        >
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{actionNotice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Vault matching alert banner */}
      {foundSavedGenealogy && viewMode === 'editor' && (
        <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-emerald-950">
          <div className="flex items-center space-x-2.5">
            <Sparkles className="w-5 h-5 text-emerald-700 shrink-0" />
            <div>
              <p className="font-bold text-sm">
                Master RT Genealogy Record Found in Vault: "{foundSavedGenealogy.rtName}"
              </p>
              <p className="text-emerald-800">
                Contains {foundSavedGenealogy.totalHeirsCount} heirs ({foundSavedGenealogy.livingHeirsCount} living) from{' '}
                {foundSavedGenealogy.mouza || foundSavedGenealogy.village || 'previous enquiry'}.
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={() => handleApplySavedGenealogy(foundSavedGenealogy)}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold transition shadow-xs"
            >
              Auto-Fill Family Tree
            </button>
            <button
              type="button"
              onClick={() => setFoundSavedGenealogy(null)}
              className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 transition"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* ==================== 2. CASE LIST VIEW ==================== */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative w-full sm:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="text"
                placeholder="Search by Case No, Applicant, Deceased, Village..."
                value={savedSearchQuery}
                onChange={(e) => setSavedSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
              <span className="text-xs text-slate-500 font-medium">Filter Status:</span>
              {(['All', 'Report Generated', 'Draft'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    statusFilter === st
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {filteredCases.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-700 mx-auto flex items-center justify-center">
                <FileText className="w-8 h-8" />
              </div>
              <div className="max-w-md mx-auto space-y-1">
                <h3 className="text-base font-bold text-slate-900">No Legal Heir Inquiry Cases Found</h3>
                <p className="text-xs text-slate-500">
                  Create your first R.I. field enquiry report for legal heir certification with interactive genealogy tree and auto-computed succession table.
                </p>
              </div>
              <button
                type="button"
                onClick={handleNewCase}
                className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Create New Legal Heir Report</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredCases.map((c) => (
                <div
                  key={c.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-blue-300 hover:shadow-md transition flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between">
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                        Case: {c.caseNo}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase ${
                          c.status === 'Report Generated'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>

                    <div>
                      <h4 className="text-sm font-bold text-slate-900 truncate">
                        {c.applicantName || 'ଅଜ୍ଞାତ ଆବେଦନକାରୀ'}
                      </h4>
                      <p className="text-xs text-slate-500">
                        ମୃତ ବ୍ୟକ୍ତି: <strong className="text-slate-800">{c.deceasedName || 'N/A'}</strong>
                      </p>
                    </div>

                    <div className="p-2.5 bg-slate-50 rounded-xl space-y-1 text-xs text-slate-600">
                      <div className="flex justify-between">
                        <span>ମୌଜା / ଗ୍ରାମ:</span>
                        <span className="font-semibold text-slate-800">{c.mouza || c.applicantVillage || 'N/A'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>ଖାତା ନଂ:</span>
                        <span className="font-semibold text-slate-800">{c.khataNo || 'N/A'}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>ଉତ୍ତରାଧିକାରୀ:</span>
                        <span className="font-bold text-blue-700">{c.legalHeirs.length} ଜଣ</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setCaseToDelete(c)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                      title="Delete Case"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCaseData(c);
                          setViewMode('editor');
                          setActiveTab('report');
                        }}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs transition"
                      >
                        View Report
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenCase(c)}
                        className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition"
                      >
                        Open Editor
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== 3. ACTIVE EDITOR VIEW ==================== */}
      {viewMode === 'editor' && (
        <div className="space-y-6">
          {issuedEntry && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 print:hidden">
              {legalLocked
                ? `Issued as Dispatch No. ${issuedEntry.number}. This case is locked; use Revise on the report to change it.`
                : `Revision open for Dispatch No. ${issuedEntry.number}. Edit the case, then save the revision on the report.`}
            </div>
          )}
          {activeTab === 'form' ? (
            <fieldset disabled={legalLocked} className="m-0 min-w-0 space-y-6 border-0 p-0">
              
              {/* Top Case Meta Grid */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div className="flex items-center space-x-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        ତଦନ୍ତ ମାମଲା ବିବରଣୀ (Case & Office Particulars)
                      </h3>
                      <p className="text-xs text-slate-500">Case ID: {caseData.id}</p>
                    </div>
                  </div>

                  <div className="flex items-center space-x-3 text-xs">
                    <span className="font-semibold text-slate-600">R.I. Circle:</span>
                    <span className="font-bold text-slate-900 bg-slate-100 px-3 py-1 rounded-lg border border-slate-200">
                      {caseData.riCircle || riProfile.riCircle || 'Chimila'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ମାମଲା ନମ୍ବର (Misc Case / Regd No) *
                    </label>
                    <input
                      type="text"
                      value={caseData.caseNo}
                      onChange={(e) => setCaseData({ ...caseData, caseNo: e.target.value })}
                      placeholder="e.g. ୧୨୩୩/୨୦୨୫"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <label className="block font-semibold text-slate-700">
                    {language === 'or' ? 'ଅନଲାଇନ୍ ପ୍ରମାଣପତ୍ର ଆବେଦନ ସନ୍ଦର୍ଭ ସଂଖ୍ୟା (ଇଚ୍ଛାଧୀନ)' : 'Online Certificate Application Ref. (optional)'}
                    <input type="text" maxLength={120} value={caseData.onlineApplicationReference ?? ''}
                      onChange={event => setCaseData({ ...caseData, onlineApplicationReference: event.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2" />
                  </label>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">ବର୍ଷ (Case Year)</label>
                    <input
                      type="text"
                      value={caseData.caseYear}
                      onChange={(e) => setCaseData({ ...caseData, caseYear: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">ତହସିଲ (Tahasil)</label>
                    <input
                      type="text"
                      value={caseData.tahasil}
                      onChange={(e) => setCaseData({ ...caseData, tahasil: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">ଜିଲ୍ଲା (District)</label>
                    <input
                      type="text"
                      value={caseData.district}
                      onChange={(e) => setCaseData({ ...caseData, district: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 1: Details of Applicant */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex items-center space-x-2 text-slate-900 font-bold text-sm pb-3 border-b border-slate-100">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                  <span>୧. ଆବେଦନକାରୀଙ୍କ ବିବରଣୀ (Details of Applicant)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ଆବେଦନକାରୀଙ୍କ ନାମ (Applicant Name) *
                    </label>
                    <input
                      type="text"
                      value={caseData.applicantName}
                      onChange={(e) => setCaseData({ ...caseData, applicantName: e.target.value })}
                      placeholder="e.g. ସତ୍ୟଭାମା ମହାନ୍ତ"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ପିତା / ସ୍ୱାମୀଙ୍କ ନାମ (Father/Husband's Name) *
                    </label>
                    <input
                      type="text"
                      value={caseData.applicantFatherHusband}
                      onChange={(e) => setCaseData({ ...caseData, applicantFatherHusband: e.target.value })}
                      placeholder="e.g. ଅନାମ ଚରଣ ମହାନ୍ତ"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ମୃତକଙ୍କ ସହ ସମ୍ପର୍କ (Relationship to Deceased)
                    </label>
                    <select
                      value={caseData.applicantRelationshipToDeceased}
                      onChange={(e) =>
                        setCaseData({ ...caseData, applicantRelationshipToDeceased: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="ପୁଅ">ପୁଅ (Son)</option>
                      <option value="ଝିଅ">ଝିଅ (Daughter)</option>
                      <option value="ସ୍ତ୍ରୀ">ସ୍ତ୍ରୀ (Wife)</option>
                      <option value="ସ୍ୱାମୀ">ସ୍ୱାମୀ (Husband)</option>
                      <option value="ବୋହୂ">ବୋହୂ (Daughter-in-law)</option>
                      <option value="ନାତି">ନାତି (Grandson)</option>
                      <option value="ନାତୁଣୀ">ନାତୁଣୀ (Granddaughter)</option>
                      <option value="ମା">ମା (Mother)</option>
                      <option value="ଭାଇ">ଭାଇ (Brother)</option>
                      <option value="ଅନ୍ୟାନ୍ୟ">ଅନ୍ୟାନ୍ୟ (Other)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      ଠିକଣା (Address / Village, Tahasil, District) *
                    </label>
                    <input
                      type="text"
                      value={caseData.applicantAddress}
                      onChange={(e) => setCaseData({ ...caseData, applicantAddress: e.target.value })}
                      placeholder="e.g. ଶ୍ରୀଧରପୁର, ଚମ୍ପୁଆ, କେନ୍ଦୁଝର"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ମୋବାଇଲ୍ ନମ୍ବର (Mobile Number of Applicant) *
                    </label>
                    <input
                      type="text"
                      value={caseData.applicantPhone}
                      onChange={(e) => setCaseData({ ...caseData, applicantPhone: e.target.value })}
                      placeholder="e.g. 9876543210"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="font-semibold text-slate-700">
                    <AadhaarInput language={language} label={language === 'or' ? 'ଆବେଦନକାରୀଙ୍କ ଆଧାର ନମ୍ବର (ଇଚ୍ଛାଧୀନ)' : 'Applicant Aadhaar (optional)'}
                      value={caseData.applicantAadhaar || caseData.applicantAadhaarLast4}
                      onChange={digits => setCaseData(previous => ({ ...previous, applicantAadhaar: digits, applicantAadhaarLast4: '' }))} />
                  </div>
                </div>
              </div>

              {/* Section 2: Death Certificate Verification */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex items-center space-x-2 text-slate-900 font-bold text-sm pb-3 border-b border-slate-100">
                  <ShieldCheck className="w-4 h-4 text-rose-600" />
                  <span>୨. ମୃତ୍ୟୁ ପ୍ରମାଣପତ୍ର ଯାଞ୍ଚ (Death Certificate Verification)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ମୃତ ବ୍ୟକ୍ତିଙ୍କ ନାମ (Name of Deceased Person) *
                    </label>
                    <input
                      type="text"
                      value={caseData.deceasedName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCaseData((prev) => ({
                          ...prev,
                          deceasedName: val,
                          statutoryRemark: generateLegalHeirStatutoryRemark(val, prev.legalHeirs.length),
                        }));
                      }}
                      placeholder="e.g. ସତ୍ୟଭାମା ମହାନ୍ତ"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ମୃତକଙ୍କ ପିତା / ସ୍ୱାମୀଙ୍କ ନାମ (Father/Husband's Name)
                    </label>
                    <input
                      type="text"
                      value={caseData.deceasedFatherHusband}
                      onChange={(e) => setCaseData({ ...caseData, deceasedFatherHusband: e.target.value })}
                      placeholder="e.g. ଅନାମ ଚରଣ ମହାନ୍ତ"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ମୃତ୍ୟୁ ପଞ୍ଜୀକରଣ ନମ୍ବର (Certificate Regd. No) *
                    </label>
                    <input
                      type="text"
                      value={caseData.deathCertRegdNo}
                      onChange={(e) => setCaseData({ ...caseData, deathCertRegdNo: e.target.value })}
                      placeholder="e.g. ୧୨୩୩/୨୦୨୫"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      ମୃତ୍ୟୁ ତାରିଖ (Date of Death) *
                    </label>
                    <input
                      type="text"
                      value={caseData.dateOfDeath}
                      onChange={(e) => setCaseData({ ...caseData, dateOfDeath: e.target.value })}
                      placeholder="e.g. ୦୩-୦୭-୨୦୨୫"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      ମୃତ୍ୟୁ ସ୍ଥାନ (Place of Death)
                    </label>
                    <input
                      type="text"
                      value={caseData.placeOfDeath || ''}
                      onChange={(e) => setCaseData({ ...caseData, placeOfDeath: e.target.value })}
                      placeholder="e.g. ଶ୍ରୀଧରପୁର (ନିଜ ବାସଭବନ) / ସରକାରୀ ଡାକ୍ତରଖାନା"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <DeathCertificateCheckPanel language={language} value={caseData.deathCertCheck}
                    onChange={deathCertCheck => setCaseData(previous => ({ ...previous, deathCertCheck }))}
                    deceasedName={caseData.deceasedName} dateOfDeath={caseData.dateOfDeath} regdNo={caseData.deathCertRegdNo} />
                </div>
              </div>

              {/* Section 3: ROR (Land) Verification */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center space-x-2 text-slate-900 font-bold text-sm">
                    <Building2 className="w-4 h-4 text-emerald-600" />
                    <span>୩. ସ୍ୱତ୍ତ୍ୱଲିପି / ଜମି ଯାଞ୍ଚ (ROR Verification)</span>
                  </div>
                  <label className="inline-flex items-center space-x-2 cursor-pointer text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={caseData.isRorApplicable}
                      onChange={(e) => setCaseData({ ...caseData, isRorApplicable: e.target.checked })}
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    <span>Include ROR Land in Report</span>
                  </label>
                </div>

                {caseData.isRorApplicable && (
                  <div className="space-y-3">
                    {user && riProfile.jurisdiction && <div key={JSON.stringify([user.uid, caseData.id, riProfile.jurisdiction])}>
                      <BhulekhKhataLookup uid={user.uid} profile={riProfile} language={language} onCorrection={applyBhulekhRoR} />
                    </div>}
                    {caseData.bhulekhRorSource && <a href={caseData.bhulekhRorSource} target="_blank" rel="noopener"
                      className="text-sm text-indigo-800 underline">
                      {language === 'or' ? 'ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ' : 'Open the official RoR'}
                    </a>}
                    {caseData.bhulekhRorSource && caseData.bhulekhTenantsText && <details className="text-sm">
                      <summary>{language === 'or' ? 'ଭୂଲେଖର ମୂଳ ରୟତ ତଥ୍ୟ' : 'Original Bhulekh tenant text'}</summary>
                      <p className="whitespace-pre-wrap">{caseData.bhulekhTenantsText}</p>
                    </details>}
                    {tenantOptions.length > 0 && <label className="block text-sm font-semibold">
                      {language === 'or' ? 'ପ୍ରତିବେଦନ ପାଇଁ ରୟତ ବାଛନ୍ତୁ' : 'Select recorded tenant for this report'}
                      <select className="mt-1 block w-full rounded-xl border border-slate-300 p-2"
                        value={selectedTenantIndex ?? ''}
                        onChange={event => {
                          const index = event.target.value;
                          setCaseData(previous => ({ ...previous, bhulekhReportTenants: tenantOptions,
                            selectedRorTenantIndex: index === '' ? null : Number(index) }));
                        }}>
                        <option value="">{language === 'or' ? 'ରୟତ ବାଛନ୍ତୁ' : 'Choose one tenant'}</option>
                        {tenantOptions.map((tenant, index) => <option key={index} value={index}>{reportTenantLabel(tenant)}</option>)}
                      </select>
                    </label>}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">ମୌଜା (Mouza) *</label>
                        <input
                          type="text"
                          value={caseData.mouza}
                          onChange={(e) => setCaseData({ ...caseData, mouza: e.target.value, bhulekhRorSource: '', bhulekhTenantsText: '', bhulekhReportTenants: [], selectedRorTenantIndex: null, recordedTenantName: caseData.bhulekhRorSource ? '' : caseData.recordedTenantName })}
                          placeholder="e.g. ଶ୍ରୀଧରପୁର"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">ଖାତା ନଂ (Khata No) *</label>
                        <input
                          type="text"
                          value={caseData.khataNo}
                          onChange={(e) => setCaseData({ ...caseData, khataNo: e.target.value, bhulekhRorSource: '', bhulekhTenantsText: '', bhulekhReportTenants: [], selectedRorTenantIndex: null, recordedTenantName: caseData.bhulekhRorSource ? '' : caseData.recordedTenantName })}
                          placeholder="e.g. ୫"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          କ୍ଷେତ୍ରଫଳ / ରକବା (Total Area) *
                        </label>
                        <input
                          type="text"
                          value={caseData.totalArea}
                          onChange={(e) => setCaseData({ ...caseData, totalArea: e.target.value })}
                          placeholder="e.g. ୦.୬୨ ଏକର"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      {!tenantOptions.length && <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          ସ୍ୱତ୍ତ୍ୱାଧିକାରୀ (Recorded Tenant - RT) *
                        </label>
                        <input
                          type="text"
                          value={caseData.recordedTenantName}
                          onChange={(e) => setCaseData({ ...caseData, recordedTenantName: e.target.value })}
                          placeholder="e.g. କୁଳମଣି ମହାନ୍ତ"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl font-medium focus:ring-2 focus:ring-blue-500"
                        />
                      </div>}
                    </div>
                  </div>
                )}
              </div>

              {/* Section 4: Live Interactive Genealogy Tree & Table-First Data Entry */}
              <div className="space-y-6">
                
                {user && <HeirVaultActions onBrowse={() => setIsVaultModalOpen(true)}
                  disabled={!caseData.deceasedName.trim() || !caseData.legalHeirs.some(heir => heir.name.trim())}
                  onSave={() => {
                    const [family] = collectSavedFamilies({ kind: 'LEGAL_HEIR_ENQUIRY', data: caseData });
                    if (!family) return;
                    void saveRtGenealogy(family).then(async record => {
                      if (await saveVaultLink(record.id, record.revision)) {
                        setActionNotice({ type: 'success', message: 'Saved family to the RT Vault and saved this case.' });
                      }
                    })
                      .catch((error: unknown) => setActionNotice({ type: 'error', message: error instanceof Error ? error.message : 'Could not save family to the RT Vault.' }));
                  }} />}
                <HeirTreePreview rootName={caseData.deceasedName} members={caseData.legalHeirs} />
                <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div data-deceased-law className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs sm:grid-cols-2">
                    <p className="font-semibold text-amber-950 sm:col-span-2">
                      {language === 'or' ? 'ଉତ୍ତରାଧିକାରୀ ଯୋଡ଼ିବା ପୂର୍ବରୁ ମୃତ ବ୍ୟକ୍ତିଙ୍କ ଲିଙ୍ଗ ଓ ଧର୍ମ ବାଛନ୍ତୁ। ଏହା ଅନୁସାରେ ଶ୍ରେଣୀ କ୍ରମ ଦେଖାଯିବ।'
                        : 'Before adding heirs, choose the deceased’s gender and religion. The heirs are arranged by class from these.'}
                    </p>
                    <fieldset>
                      <legend className="mb-1 font-semibold text-slate-800">{language === 'or' ? 'ମୃତ ବ୍ୟକ୍ତିଙ୍କ ଲିଙ୍ଗ' : 'Deceased’s gender'}</legend>
                      <div className="flex flex-wrap gap-2">
                        {([['Male', 'ପୁରୁଷ (Male)'], ['Female', 'ମହିଳା (Female)']] as const).map(([value, text]) =>
                          <label key={value} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2">
                            <input type="radio" name="deceased-gender" checked={caseData.deceasedGender === value}
                              onChange={() => setCaseData(previous => ({ ...previous, deceasedGender: value }))} />{text}
                          </label>)}
                      </div>
                    </fieldset>
                    <label className="font-semibold text-slate-800">{language === 'or' ? 'ଧର୍ମ / ସମ୍ପ୍ରଦାୟ' : 'Religion / community'}
                      <select value={caseData.deceasedReligion ?? ''} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        onChange={event => {
                          const religion = religionChoices.find(choice => choice.value === event.target.value)?.value;
                          setCaseData(previous => ({ ...previous, deceasedReligion: religion }));
                        }}>
                        <option value="">{language === 'or' ? 'ବାଛନ୍ତୁ' : 'Choose'}</option>
                        {religionChoices.map(choice => <option key={choice.value} value={choice.value}>{language === 'or' ? `${choice.odia} (${choice.english})` : choice.english}</option>)}
                      </select>
                    </label>
                    {caseData.deceasedReligion && noClassReason(caseData.deceasedReligion) &&
                      <p role="note" className="rounded bg-white p-2 text-slate-800 sm:col-span-2">{language === 'or' ? noClassReason(caseData.deceasedReligion)!.odia : noClassReason(caseData.deceasedReligion)!.english}</p>}
                    {caseData.deceasedGender === 'Female' && usesSuccessionClasses(caseData.deceasedReligion) &&
                      <p role="note" className="rounded bg-white p-2 text-slate-800 sm:col-span-2">
                        {language === 'or' ? 'ଧାରା ୧୫(୨): ବାପା/ମାଙ୍କଠାରୁ ପାଇଥିବା ସମ୍ପତ୍ତି, ପୁଅ ଝିଅ ନଥିଲେ, ବାପାଙ୍କ ଉତ୍ତରାଧିକାରୀଙ୍କୁ ଯାଏ; ସ୍ୱାମୀ/ଶ୍ୱଶୁରଙ୍କଠାରୁ ପାଇଥିବା ସମ୍ପତ୍ତି ସ୍ୱାମୀଙ୍କ ଉତ୍ତରାଧିକାରୀଙ୍କୁ ଯାଏ।'
                          : 'Section 15(2): with no son or daughter, property she inherited from her father or mother goes to her father’s heirs, and property from her husband or father-in-law goes to her husband’s heirs.'}
                      </p>}
                  </div>
                  <VaultUpdatePrompt caseId={caseData.id} familyId={caseData.vaultFamilyId}
                    fallbackFamilyId={caseFamilyId('LEGAL_HEIR_ENQUIRY', caseData.id)}
                    revision={caseData.vaultFamilyRevision} caseUpdatedAt={caseData.updatedAt}
                    heirs={caseData.legalHeirs} asOf={caseAgeDate(caseData)}
                    onUpdate={saved => setCaseData(previous => {
                      const legalHeirs = mergeVaultPeople(previous.legalHeirs, saved, caseAgeDate(previous),
                        person => personToMember(person, { asOf: caseAgeDate(previous) }));
                      return { ...previous, vaultFamilyId: saved.id, vaultFamilyRevision: saved.revision ?? 1, legalHeirs,
                        genealogyTree: autoSyncTableToTreeNodes(legalHeirs, previous.deceasedName, previous.deceasedFatherHusband) };
                    })}
                    onKeep={saved => void saveVaultLink(saved.id, saved.revision)} />
                  <HeirEntryHeader screen="legalHeir" onAdd={deceased => handleAddDirectMember(deceased)} onQuickAdd={quickAddHeir}
                    deceasedSex={caseData.deceasedGender} disabled={!caseData.deceasedGender || !caseData.deceasedReligion} />
                  {(!caseData.deceasedGender || !caseData.deceasedReligion) &&
                    <p className="text-xs text-slate-600">{language === 'or' ? 'ଉପରେ ଲିଙ୍ଗ ଓ ଧର୍ମ ବାଛିଲେ ଯୋଡ଼ିବା ବଟନ ଖୋଲିବ।' : 'Choose the gender and religion above to add heirs.'}</p>}
                  {classAdvice && <p role="note" data-class-advice className="rounded-lg border border-sky-200 bg-sky-50 p-2 text-xs text-sky-950">{classAdvice}</p>}
                  <div className="space-y-3">
                    {orderHeirCards<LegalHeirMember>(caseData.legalHeirs).map(({ member: heir }, index) => (
                      <div key={heir.id}><HeirMemberCard screen="legalHeir" language={language} member={heir} members={caseData.legalHeirs} index={index + 1}
                        rootName={caseData.deceasedName} asOf={caseAgeDate(caseData)} options={ENQUIRY_HEIR_RELATIONSHIPS}
                        onName={name => handleUpdateLegalHeirRow(heir.id, { name })}
                        onRelative={fatherOrHusbandName => handleUpdateLegalHeirRow(heir.id, { fatherOrHusbandName })}
                        onRelationship={relationship => handleUpdateLegalHeirRow(heir.id, { relationship })}
                        onDetails={details => handleUpdateLegalHeirRow(heir.id, details)}
                        onStatus={isDeceased => handleUpdateLegalHeirRow(heir.id, { isDeceased })}
                        onApplicant={() => handleUpdateLegalHeirRow(heir.id, { isApplicant: !heir.isApplicant })}
                        onContact={() => handleUpdateLegalHeirRow(heir.id, { isPrimaryContact: !heir.isPrimaryContact })}
                        onBlur={() => handleUpdateLegalHeirRow(heir.id, {}, true)}
                        onParent={parentHeirId => handleUpdateLegalHeirRow(heir.id, { parentHeirId })}
                        onRemove={() => handleDeleteLegalHeirRow(heir.id)}
                        branch={{
                          spouse: () => handleAddSubHeirUnderBranch(heir, 'ବୋହୂ'),
                          son: () => handleAddSubHeirUnderBranch(heir, 'ନାତି'),
                          daughter: () => handleAddSubHeirUnderBranch(heir, 'ନାତୁଣୀ'),
                        }}
                        extra={<>
                          <label>Sex (ଲିଙ୍ଗ)
                            <select value={heirSex(heir) ?? ''} className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                              onChange={event => handleUpdateLegalHeirRow(heir.id, { sex: event.target.value === 'Male' || event.target.value === 'Female' ? event.target.value : undefined })}>
                              <option value="">—</option>
                              <option value="Male">ପୁରୁଷ (Male)</option>
                              <option value="Female">ମହିଳା (Female)</option>
                            </select>
                          </label>
                        </>}>
                          {heirClassBadge(heir)}
                        </HeirMemberCard></div>
                    ))}
                  </div>
                </div>

                {/* 4C: Field Enquiry Output Preview Table (Filtered Living Legal Heirs) */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div>
                      <div className="flex items-center space-x-2 text-slate-900 font-bold text-sm">
                        <UserCheck className="w-4 h-4 text-emerald-600" />
                        <span>ତଦନ୍ତ ରିପୋର୍ଟ ସାରଣୀ (Field Enquiry Report Table Preview)</span>
                      </div>
                      <p className="text-xs text-slate-500 italic mt-0.5">
                        "Form Field enquiry it is found that the following {caseData.legalHeirs.filter((h) => !h.isDeceased && h.livingStatus !== 'Deceased').length} members may considered as the legal heir of the deceased."
                      </p>
                    </div>

                    <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      {caseData.legalHeirs.filter((h) => !h.isDeceased && h.livingStatus !== 'Deceased').length} Living Legal Heirs
                    </span>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200 uppercase text-[11px]">
                        <tr>
                          <th className="px-3 py-2 text-center w-16">SL NO</th>
                          <th className="px-3 py-2">NAME (ନାମ)</th>
                          <th className="px-3 py-2 w-24 text-center">AGE (ବୟସ)</th>
                          <th className="px-3 py-2 w-36">RELATIONSHIP (ସମ୍ପର୍କ)</th>
                          <th className="px-3 py-2 w-36">MARITAL STATUS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {sortHeirsByClass<LegalHeirMember>(livingHeirs, caseData.deceasedGender, caseData.deceasedReligion)
                          .map((heir, idx) => (
                            <tr key={heir.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 text-center font-bold text-slate-700">
                                {toOdiaNumber(idx + 1)}-
                              </td>
                              <td className="px-3 py-2 font-semibold text-slate-900">
                                {heir.name || '—'}
                              </td>
                              <td className="px-3 py-2 text-center font-mono">
                                {toOdiaNumber(ageOn(heir, caseAgeDate(caseData))) || '—'}
                              </td>
                              <td className="px-3 py-2">
                                {heir.relationship || '—'}
                              </td>
                              <td className="px-3 py-2 text-slate-700">
                                {heir.maritalStatus || 'ବିବାହିତ'}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>

              {/* Section 6: R.I. Statutory Remark */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Edit3 className="w-4 h-4 text-emerald-700" />
                    <span>୬. ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମନ୍ତବ୍ୟ (R.I. Statutory Remark)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAutoUpdateRemark(caseData.deceasedName, caseData.legalHeirs)}
                    className="text-xs text-blue-700 hover:text-blue-900 font-bold"
                  >
                    Reset to Standard Odia Format
                  </button>
                </div>

                <div>
                  <textarea
                    rows={3}
                    value={
                      caseData.statutoryRemark ||
                      generateLegalHeirStatutoryRemark(caseData.deceasedName, caseData.legalHeirs.length)
                    }
                    onChange={(e) => setCaseData({ ...caseData, statutoryRemark: e.target.value })}
                    placeholder="ମନ୍ତବ୍ୟ ଲେଖନ୍ତୁ..."
                    className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-xs leading-relaxed font-medium focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Standard Odisha Revenue wording auto-calculates total heirs ({caseData.legalHeirs.length}) and deceased person's name.
                  </p>
                </div>
              </div>

              {/* Section 7: Local Witnesses */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center space-x-2 text-slate-900 font-bold text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>୭. ସ୍ଥାନୀୟ ସାକ୍ଷୀ ବିବରଣୀ (Local Witnesses)</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddWitnessRow}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs transition"
                  >
                    + Add Witness
                  </button>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-100 text-slate-800 font-bold border-b border-slate-200 uppercase text-[11px]">
                      <tr>
                        <th className="px-3 py-2.5 w-16 text-center">SL NO</th>
                        <th className="px-3 py-2.5">NAME (ନାମ)</th>
                        <th className="px-3 py-2.5">FATHERS NAME (ପିତାଙ୍କ ନାମ)</th>
                        <th className="px-3 py-2.5">AADHAAR (ଆଧାର)</th>
                        <th className="px-3 py-2.5 w-28 text-center">SIGNATURE</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {caseData.witnesses.map((w, idx) => (
                        <tr key={w.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-center font-bold text-slate-700">
                            {String(idx + 1).padStart(2, '0')}
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={w.name}
                              onChange={(e) => handleUpdateWitness(w.id, { name: e.target.value })}
                              placeholder="Witness Name"
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={w.fatherName}
                              onChange={(e) => handleUpdateWitness(w.id, { fatherName: e.target.value })}
                              placeholder="Father's Name"
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium focus:ring-1 focus:ring-blue-500"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <AadhaarInput compact language={language} label={`Aadhaar · ${w.name || `witness ${idx + 1}`}`}
                              value={storedAadhaar(w)} onChange={digits => handleUpdateWitness(w.id, { aadhaarNo: digits, aadhaarLast4: '' })} />
                          </td>
                          <td className="px-3 py-2 text-center text-slate-400 italic">
                            [ Sign On Print ]
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Bottom Action Footer */}
              <StepFooter language={language}
                middle={<button type="button" onClick={() => void handleSaveCase()}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition shadow-sm flex items-center gap-1.5">
                  <Save className="w-4 h-4" /><span>{savedSuccess ? 'Saved Successfully!' : 'Save Enquiry Case'}</span>
                </button>}
                next={{ label: 'Official print preview', onClick: () => setActiveTab('report') }} />

            </fieldset>
          ) : (
            /* ==================== 4. OFFICIAL A4 PRINT PREVIEW ==================== */
            <div className="case-report space-y-4">
              <div className="flex items-center justify-between bg-blue-50 border border-blue-200 p-4 rounded-2xl print:hidden">
                <div className="flex items-center space-x-2">
                  <Printer className="w-5 h-5 text-blue-700" />
                  <div>
                    <h4 className="text-xs font-bold text-blue-900">
                      Official A4 Legal Heir Enquiry Report Ready
                    </h4>
                    <p className="text-[11px] text-blue-700">
                      Formatted according to standard Odisha Revenue Inspector Certificate Enquiry guidelines.
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('form')}
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs transition"
                  >
                    Edit Data
                  </button>
                </div>
              </div>

              <CaseDispatchPanel kind="legal-heir" caseId={caseData.id} targetId="legal-heir-issue-report" language={language} beforeIssue={async () => { await handleSaveCase(); }} onHtmlPreview={setHtmlPreview}
                legalReport={{ ...caseData, riCircleName: caseData.riCircleName || caseData.riCircle || riProfile.riCircle }}
                blocked={missingTenant ? (language === 'or' ? 'ପ୍ରତିବେଦନ ପାଇଁ ଜଣେ ରୟତ ବାଛନ୍ତୁ ।' : 'Select the recorded tenant for this report before saving the numbered draft.') : !caseData.deceasedName?.trim() ? (language === 'or' ? 'ଜାରି କରିବା ପୂର୍ବରୁ ମୃତ ବ୍ୟକ୍ତିଙ୍କ ନାମ ଲେଖନ୍ତୁ।' : 'Enter the deceased person’s name before issuing.') : undefined}
                draft={{ type: 'Legal Heir Enquiry', language: 'en',
                  recipient: caseData.tahasil ? `Tahasildar, ${caseData.tahasil}` : 'Tahasildar',
                  subject: `Legal Heir Enquiry · ${caseData.deceasedName}`,
                  reference: caseData.onlineApplicationReference?.trim() ?? '', deadline: '', body: '', enclosure: '' }} />

              {/* Exact 1:1 Official Document Paper Page */}
              <div id="legal-heir-issue-report" data-report-source data-legal-heir-layout className="mx-auto max-w-[210mm] rounded-lg border border-slate-300 bg-white p-4 text-slate-900 shadow-lg sm:p-7">
                
                {/* Header Title */}
                {(() => {
                  const profile = getRIProfile();
                  const effectiveCaseNo = reportData.caseNo || `LHC/${reportData.caseYear || new Date().getFullYear()}/01`;
                  return (
                    <div className="space-y-1 border-b-2 border-slate-900 pb-2 text-center">
                      <h2 className="text-lg sm:text-xl font-bold uppercase underline underline-offset-4">
                        ENQUIRY REPORT OF R.I. FOR LEGAL HEIR CERTIFICATE
                      </h2>
                      <p className="text-xs sm:text-sm font-semibold uppercase tracking-wide">
                        REVENUE INSPECTOR, {reportData.riCircleName || reportData.riCircle || profile.riCircle || 'CHIMILA'}
                      </p>
                      <div data-report-columns className="legal-report-columns grid-cols-3 border-t border-slate-300 pt-1 text-xs">
                        <p data-dispatch-number className="text-left">{htmlPreview.issued ? `Letter No.: ${htmlPreview.issued.number}` : 'Letter No.: pending issue'}</p>
                        <p className="text-center">Case Regd. No: <strong>{effectiveCaseNo}</strong></p>
                        <p data-dispatch-date className="text-right">{htmlPreview.issued ? `Date: ${htmlPreview.issued.date}` : `Enquiry date: ${reportData.enquiryDate || '—'}`}</p>
                      </div>
                      {reportData.onlineApplicationReference?.trim() && (
                        <p className="break-words text-xs">Online Certificate Application Ref. {reportData.onlineApplicationReference.trim()}</p>
                      )}
                    </div>
                  );
                })()}

                <div className="space-y-2.5 pt-2.5 text-xs sm:text-sm">
                  
                  {/* Details of Applicant */}
                  <div className="space-y-1.5">
                    <h3 className="font-bold underline text-sm sm:text-base">Details of Applicant:</h3>
                    <div data-report-columns className="legal-report-columns grid-cols-2">
                      <p>
                        <span className="font-semibold">Name: </span>
                        <span className="font-normal">{reportData.applicantName || '—'}</span>
                      </p>
                      <p>
                        <span className="font-semibold">Father/Husband's Name: </span>
                        <span className="font-normal">{reportData.applicantFatherHusband || '—'}</span>
                      </p>
                      <p>
                        <span className="font-semibold">Address: </span>
                        <span className="font-normal">{reportData.applicantAddress || '—'}</span>
                      </p>
                      {reportData.applicantPhone && (
                        <p>
                          <span className="font-semibold">Mobile Number: </span>
                          <span className="font-normal font-mono">{reportData.applicantPhone}</span>
                        </p>
                      )}
                      {(reportData.applicantAadhaar || reportData.applicantAadhaarLast4) && (
                        <p>
                          <span className="font-semibold">Aadhaar: </span>
                          <span className="font-normal font-mono">{maskedAadhaar(reportData.applicantAadhaar || reportData.applicantAadhaarLast4)}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Death Certificate Verification */}
                  <div className="space-y-1.5 pt-2">
                    <h3 className="font-bold underline text-sm sm:text-base">Death Certificate Verification:</h3>
                    <div className="space-y-1 pl-1">
                      <p>
                        <span className="font-semibold">Name of deceased Person: </span>
                        <span className="font-normal">{reportData.deceasedName || '—'}</span>
                      </p>
                      <div data-report-columns className="legal-report-columns grid-cols-2">
                        <p>
                          <span className="font-semibold">Certificate Regd. No: </span>
                          <span className="font-normal font-mono">{reportData.deathCertRegdNo || '—'}</span>
                        </p>
                        <p>
                          <span className="font-semibold">Date of Death: </span>
                          <span className="font-normal">{reportData.dateOfDeath || '—'}</span>
                        </p>
                      </div>
                      {reportData.deathCertCheck && (
                        <p data-death-cert-summary>
                          <span className="font-semibold">Verification: </span>
                          <span className="font-normal">{checkSummary(reportData.deathCertCheck)}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* ROR Verification */}
                  {reportData.isRorApplicable && (
                    <div className="space-y-1.5 pt-2">
                      <h3 className="font-bold underline text-sm sm:text-base">ROR Verification:</h3>
                      <div data-report-columns className="legal-report-columns grid-cols-4">
                        <p>
                          <span className="font-semibold">Mouza:</span> {reportData.mouza || '—'}
                        </p>
                        <p>
                          <span className="font-semibold">Khata No: </span> {reportData.khataNo || '—'}
                        </p>
                        <p>
                          <span className="font-semibold">Area:</span> {reportData.totalArea ? (/^\d+(?:\.\d+)?$/.test(reportData.totalArea) ? `${reportData.totalArea} acres` : reportData.totalArea) : '—'}
                        </p>
                        <p>
                          <span className="font-semibold">RT:</span> {reportTenantName || '—'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Genealogy Representation */}
                  <div className="space-y-1.5 pt-1">
                    <h3 className="font-bold underline text-sm sm:text-base">Genealogy:-</h3>
                    
                    {/* Visual Revenue Line Tree for Print */}
                    <div className="legal-report-tree break-inside-avoid rounded border border-slate-400 p-2">
                      {reportData.genealogyTree && reportData.genealogyTree.length > 0 ? (
                        <RevenueLineGenealogyTree
                          rootName={reportData.deceasedName || 'Deceased Person'}
                          rootSubtitle="(ଦେହାନ୍ତ / Deceased)"
                          nodes={reportData.genealogyTree.map((g) => ({
                            id: g.id,
                            name: g.name,
                            relationship: g.relationship === 'Son' ? 'ପୁଅ' : g.relationship === 'Daughter' ? 'ଝିଅ' : g.relationship,
                            isDeceased: g.isDeceased,
                            parentHeirId: g.parentHeirId,
                            fatherOrHusbandName: g.fatherOrHusbandName,
                            isApplicant: g.isApplicant,
                            age: g.age,
                          }))}
                          compact
                          isPrintVersion={true}
                          enableStagger={true}
                        />
                      ) : (
                        <p className="text-center text-xs text-slate-500 italic py-1">
                          (Genealogy tree mapped with direct legal descendants)
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Field Enquiry Table */}
                  <div className="space-y-2 pt-2">
                    <h3 className="font-bold underline text-sm sm:text-base">Field Enquiry:</h3>
                    <p className="italic text-xs">
                      The field enquiry found that the following persons may be considered the legal heirs of the deceased.
                      {reportClasses && ` Arranged by class under the Hindu Succession Act, 1956 (section ${reportData.deceasedGender === 'Female' ? '15' : '8'}).`}
                    </p>

                    <table data-heir-table className="w-full border-collapse border border-slate-900 text-xs sm:text-sm mt-1">
                      <thead>
                        <tr className="border-b border-slate-900 bg-slate-50">
                          <th className="border-r border-slate-900 px-3 py-1.5 text-center font-bold w-16">
                            SL NO
                          </th>
                          <th className="border-r border-slate-900 px-3 py-1.5 text-left font-bold">
                            NAME
                          </th>
                          <th className="border-r border-slate-900 px-3 py-1.5 text-center font-bold w-20">
                            AGE
                          </th>
                          <th className="border-r border-slate-900 px-3 py-1.5 text-left font-bold w-36">
                            RELATIONSHIP
                          </th>
                          <th className={`${reportClasses ? 'border-r border-slate-900 ' : ''}px-3 py-1.5 text-left font-bold w-36`}>
                            MARITAL STATUS
                          </th>
                          {reportClasses && <th className="px-2 py-1.5 text-center font-bold w-16">CLASS</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {sortHeirsByClass<LegalHeirMember>(reportData.legalHeirs
                          .filter((h) => !h.isDeceased && h.livingStatus !== 'Deceased'), reportData.deceasedGender, reportData.deceasedReligion)
                          .map((heir, idx) => (
                            <tr key={heir.id} className="border-b border-slate-900">
                              <td className="border-r border-slate-900 px-3 py-1.5 text-center font-bold">
                                {toOdiaNumber(idx + 1)}
                              </td>
                              <td className="border-r border-slate-900 px-3 py-1.5 font-semibold">
                                {heir.name}
                                {heirFields.on('printAadhaar') && storedAadhaar(heir) && <span className="block font-mono text-[0.85em] font-normal">Aadhaar {maskedAadhaar(storedAadhaar(heir))}</span>}
                              </td>
                              <td className="border-r border-slate-900 px-3 py-1.5 text-center">
                                {toOdiaNumber(ageOn(heir, caseAgeDate(caseData)))}
                              </td>
                              <td className="border-r border-slate-900 px-3 py-1.5">
                                {heir.relationship}
                              </td>
                              <td className={`${reportClasses ? 'border-r border-slate-900 ' : ''}px-3 py-1.5`}>
                                {heir.maritalStatus}
                              </td>
                              {reportClasses && <td className="px-2 py-1.5 text-center">{heirClassOf(heir, reportData.deceasedGender, reportData.deceasedReligion)?.short ?? '—'}</td>}
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Remark */}
                  <div className="space-y-1.5 pt-2">
                    <h3 className="font-bold underline text-sm sm:text-base">Remark:</h3>
                    <p className="leading-relaxed pl-1">
                      {reportData.statutoryRemark ||
                        generateLegalHeirStatutoryRemark(reportData.deceasedName, reportData.legalHeirs.length)}
                    </p>
                  </div>

                  <div data-witness-signoff={reportData.witnesses.length <= 3 ? '' : undefined}>
                    {/* Witnesses Table */}
                    <div className="space-y-2 pt-2">
                      <h3 className="font-bold underline text-sm sm:text-base">Witnesses:</h3>
                    
                      <table data-witness-table className="w-full table-fixed border-collapse border border-slate-900 text-xs sm:text-sm">
                        <colgroup>
                          {[7, 29, 29, 19, 16].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}
                        </colgroup>
                        <thead>
                          <tr className="border-b border-slate-900 bg-slate-50">
                            <th className="border-r border-slate-900 px-3 py-1.5 text-center font-bold">
                              SL NO
                            </th>
                            <th className="border-r border-slate-900 px-3 py-1.5 text-left font-bold">
                              NAME
                            </th>
                            <th className="border-r border-slate-900 px-3 py-1.5 text-left font-bold">
                              FATHER’S NAME
                            </th>
                            <th className="border-r border-slate-900 px-3 py-1.5 text-left font-bold">
                              AADHAAR NO
                            </th>
                            <th className="px-3 py-1.5 text-center font-bold">
                              SIGNATURE
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {reportData.witnesses.map((w, idx) => (
                            <tr key={w.id} className="border-b border-slate-900 h-9">
                              <td className="border-r border-slate-900 px-3 py-1 text-center font-bold font-mono">
                                {String(idx + 1).padStart(2, '0')}
                              </td>
                              <td className="border-r border-slate-900 px-3 py-1">
                                {w.name}
                              </td>
                              <td className="border-r border-slate-900 px-3 py-1">
                                {w.fatherName}
                              </td>
                              <td className="border-r border-slate-900 px-3 py-1 font-mono">
                                {maskedAadhaar(storedAadhaar(w))}
                              </td>
                              <td className="px-3 py-1 text-center">
                                {/* Signature line space */}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Footer Sign-off */}
                    <div data-ri-signoff className="pt-2 text-right break-inside-avoid">
                      <div data-ri-signature-slot className="ml-auto flex h-10 w-36 items-end justify-end">
                        <span className="w-28 border-b border-slate-500" />
                      </div>
                      <p className="font-bold uppercase tracking-wider text-xs sm:text-sm">
                        REVENUE INSPECTOR,{reportData.riCircleName || reportData.riCircle || 'CHIMILA'}
                      </p>
                      {reportData.enquiryDate && (
                        <p className="text-xs text-slate-600 font-sans mt-0.5">
                          Date: {reportData.enquiryDate}
                        </p>
                      )}
                    </div>
                  </div>

                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* RT Genealogy Vault Modal */}
      <RtGenealogyVaultModal language={language}
        isOpen={isVaultModalOpen}
        onClose={() => setIsVaultModalOpen(false)}
        onSelectGenealogy={handleApplySavedGenealogy}
        currentRtName={caseData.deceasedName || caseData.recordedTenantName}
      />

      {/* Delete Confirmation Modal */}
      {caseToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full shadow-2xl border border-slate-200 space-y-4">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div className="text-center space-y-1">
              <h3 className="text-base font-bold text-slate-900">Delete Enquiry Case?</h3>
              <p className="text-xs text-slate-500">
                Are you sure you want to delete Case <strong>{caseToDelete.caseNo}</strong> for{' '}
                <strong>{caseToDelete.applicantName || 'this applicant'}</strong>? This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setCaseToDelete(null)}
                className="flex-1 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-50 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="flex-1 py-2 rounded-xl bg-rose-600 text-white font-bold text-xs hover:bg-rose-700 transition shadow-sm disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
