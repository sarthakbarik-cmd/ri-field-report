import { caseAgeDate, personToCampHeir } from '../../utils/person';
import { mergeVaultPeople } from '../../utils/vaultUpdate';
import { VaultUpdatePrompt } from '../common/VaultUpdatePrompt';
import { PrintReportButton } from '../common/PrintReport';
import { dispatchDate } from '../../services/dispatchRegister';
import { ReportPreviewAction, useIssuedReport } from '../common/ReportPreviewAction';
import { TenantVitalStatus } from '../common/TenantVitalStatus';
import { buildCampTenantBranches, partialUpdateLabel, updateTenantsReviewed } from '../../utils/bhulekhCorrection';
import { linkNamedBranches, orderHeirCards } from '../../utils/heirLineage';
import { AadhaarText } from '../common/AadhaarInput';
import { isValidAadhaar } from '../../utils/aadhaar';
import { HEIR_RELATIONSHIPS, HeirEntryHeader, HeirMemberCard, HeirTreePreview, HeirVaultActions, heirMobileDigits, inferDeceasedSex, quickHeirPreset, type DeceasedSex, type QuickHeirKind } from '../common/HeirEntryControls';
import { saveFamiliesFromCompletedCase } from '../../services/saveCaseFamilies';
import { PpasCaseImport } from './PpasCaseImport';
import { BhulekhKhataLookup } from './BhulekhKhataLookup';
import { applyRtEntriesToRecord, buildCampCorrection, campReadiness, getNormalizedRtGroups, noLegalHeirNoteMissing, offlineCaseIdFor, recordFromOldCase, remarksReady } from '../../utils/campCorrection';
import { watchOfflineLetters } from '../../services/issuedReports';
import {
  column2Counts, column2Items, defaultColumn2View, filterColumn2, villagesOf,
  type Column2Item, type Column2Route, type Column2Stage, type Column2Sort, type Column2View, type IssuedLetter,
} from '../../utils/column2List';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Printer,
  Download,
  Save,
  Search,
  Check,
  Copy,
  GitBranch,
  FileText,
  Upload,
  Loader2,
  Database,
  FileDown,
  CheckCircle2,
  AlertCircle,
  ClipboardCheck,
  Smartphone,
  CreditCard,
  ArrowRight,
  X,
} from 'lucide-react';
import {
  Column2CampRecord,
  Column2CampHeir,
  Column2CampDeceasedRtGroup,
  CampSignatureEntry,
  CaseData,
  SavedRtGenealogy,
  RORExtractionResult,
} from '../../types';
import {
  setColumn2CampRecordsFromCloud,
  createNewEmptyColumn2CampRecord,
  getRIProfile,
  createNewEmptyCase,
} from '../../utils/storage';
import {
  saveCloudColumn2CampRecord,
  fetchCloudColumn2CampRecords,
  convertOfflineCaseToColumn2,
  deleteCloudColumn2CampRecord,
  openOrCreateCloudCorrection,
} from '../../services/cloudSyncService';
import {
  findMatchingGenealogy,
  saveRtGenealogyFromColumn2Camp,
  caseFamilyId,
  convertSavedToColumn2CampHeirs,
} from '../../services/rtGenealogyRegistryService';
import { useAuth } from '../../lib/AuthContext';
import { guardedLeave, useLeaveGuard, useNavKey } from '../../lib/navigation';
import { BackButton, Breadcrumbs, StepFooter, StepTabs } from '../common/Navigation';
import { RevenueLineGenealogyTree, GenericGenealogyNode } from '../common/RevenueLineGenealogyTree';
import { RtGenealogyVaultModal } from '../common/RtGenealogyVaultModal';

interface Column2CampModuleProps {
  initialReport?: Column2CampRecord;
  /** The tab to open initialReport on (default: the Annexure-II printout). */
  initialTab?: 'print' | 'annexure3';
  /** Offline correction (Khana-2) cases; those with no camp record are listed as old offline cases. */
  offlineCases?: CaseData[];
  onOpenOfflineCase?: (id: string) => void;
  onViewOfflineReport?: (id: string) => void;
  onDeleteOfflineCase?: (id: string) => Promise<void> | void;
  onBackToDashboard: () => void;
  onOpenInKhana2?: (correction: CaseData) => void;
  language: 'en' | 'or';
}

// Filters and sort stay while the RI moves around the app (kept in memory only, never stored).
let savedColumn2View: Column2View = defaultColumn2View;

const routeLabels: Record<Column2Route, string> = {
  portal: 'Official portal', offline: 'Offline correction', comma: 'Comma correction', none: 'Route not chosen',
};
const stageLabels: Record<Column2Stage, string> = {
  draft: 'Draft', collected: 'Info collected', 'offline-issued': 'Offline · Letter issued', 'offline-pending': 'Offline · Not issued',
  'portal-entered': 'Official portal · Entered', 'portal-pending': 'Official portal · Pending',
};
const sortLabels: Record<Column2Sort, string> = {
  village: 'Village, then khata', updated: 'Last updated', enquiry: 'Enquiry date', record: 'Record number',
};
const shortDate = (date?: string) => date && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10).split('-').reverse().join('.') : date ?? '';
const letterText = (letter: IssuedLetter) => `Letter No. ${letter.number}${letter.rev ? ` (Rev. ${letter.rev})` : ''} · ${shortDate(letter.date)}`;

function RouteTag({ item }: { item: Column2Item }) {
  const tone = item.route === 'portal' ? (item.portalEntered ? 'bg-blue-50 text-blue-800 border-blue-200' : 'bg-slate-50 text-slate-700 border-slate-200')
    : item.route === 'offline' ? (item.letter ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-900 border-amber-200')
    : item.route === 'comma' ? 'bg-violet-50 text-violet-800 border-violet-200' : 'bg-slate-50 text-slate-600 border-slate-200';
  const detail = item.route === 'portal' ? (item.portalEntered ? `Entered${item.portalDate ? ' ' + shortDate(item.portalDate) : ''}` : 'Not entered yet')
    : item.route === 'offline' ? (item.letter ? letterText(item.letter) : 'Not issued yet')
    : item.route === 'comma' ? (item.commaIntimation ? `Intimation ${item.commaIntimation}` : 'Intimation pending') : '';
  return <p data-route={item.route} className={`rounded-md border px-2 py-1 text-xs ${tone}`}>
    <strong>{item.kind === 'old-offline' ? 'Offline correction (old)' : routeLabels[item.route]}</strong>{detail && ` · ${detail}`}
  </p>;
}

const getGenerationLevel = (heir: Column2CampHeir, allHeirs: Column2CampHeir[], depth = 1): number => {
  if (!heir.parentHeirId || depth > 5) return depth;
  const parent = allHeirs.find((h) => h.id === heir.parentHeirId);
  if (!parent) return depth;
  return getGenerationLevel(parent, allHeirs, depth + 1);
};


export const Column2CampModule: React.FC<Column2CampModuleProps> = ({
  initialReport,
  initialTab = 'print',
  onBackToDashboard,
  onOpenInKhana2,
  offlineCases = [],
  onOpenOfflineCase,
  onViewOfflineReport,
  onDeleteOfflineCase,
  language,
}) => {
  const { user } = useAuth();
  const riProfile = getRIProfile();

  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [activeTab, setActiveTab] = useState<'collect' | 'print' | 'annexure3'>('collect');
  const [records, setRecords] = useState<Column2CampRecord[]>([]);
  const [listView, setListViewState] = useState<Column2View>(savedColumn2View);
  const setListView = (change: Partial<Column2View>) => setListViewState(current => (savedColumn2View = { ...current, ...change }));
  const [letters, setLetters] = useState<Map<string, IssuedLetter>>(new Map());
  const [offlineToDelete, setOfflineToDelete] = useState<Column2Item | null>(null);

  const [record, setRecord] = useState<Column2CampRecord>(() => createNewEmptyColumn2CampRecord());
  // The record as last opened or saved: anything different is unsaved.
  const [savedRecord, setSavedRecord] = useState<Column2CampRecord>(record);
  const [pendingRecordId, setPendingRecordId] = useState<string>();
  const [recordToDelete, setRecordToDelete] = useState<Column2CampRecord | null>(null);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modals & helpers
  const [vaultTargetRtId, setVaultTargetRtId] = useState<string | null>(null);
  const [convertTarget, setConvertTarget] = useState<Column2Item | null>(null);
  const [converting, setConverting] = useState(false);
  const [foundVaultMatches, setFoundVaultMatches] = useState<Record<string, SavedRtGenealogy>>({});
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [copiedFieldKey, setCopiedFieldKey] = useState<string | null>(null);

  const rorPdfInputRef = useRef<HTMLInputElement | null>(null);
  const annexureIssue = useIssuedReport('column-2-camp', user && viewMode === 'editor' && record.completedAt ? record.id : undefined);

  const showNotice = (type: 'success' | 'error', message: string) => {
    setActionNotice({ type, message });
    setTimeout(() => setActionNotice(null), 4000);
  };

  const rtGroups = useMemo(() => getNormalizedRtGroups(record), [record]);
  // Heirs are entered one deceased RT at a time, in tabs (like Annexure-III entry).
  const [activeRtGroupId, setActiveRtGroupId] = useState('');
  const activeRtGroup = rtGroups.find(group => group.id === activeRtGroupId) ?? rtGroups[0];
  const rtGroupCount = useRef({ recordId: record.id, count: rtGroups.length });
  useEffect(() => {
    const seen = rtGroupCount.current;
    // A deceased RT added to the same record opens its own tab.
    if (seen.recordId === record.id && rtGroups.length > seen.count) setActiveRtGroupId(rtGroups[rtGroups.length - 1].id);
    if (seen.recordId !== record.id) setActiveRtGroupId('');
    rtGroupCount.current = { recordId: record.id, count: rtGroups.length };
  }, [record.id, rtGroups]);
  const campTenantsReviewed = !record.bhulekhTenants || updateTenantsReviewed(record.bhulekhTenants);
  const partialTag = partialUpdateLabel(record.bhulekhTenants);
  const hasExistingGenealogy = rtGroups.some(group => group.deceasedRtName.trim() || group.heirs.length);


  // Column 2 is online-only: records come from Firestore alone.
  const loadRecords = async () => {
    if (!user) {
      setRecords([]);
      setColumn2CampRecordsFromCloud([]);
      return;
    }
    try {
      const cloud = await fetchCloudColumn2CampRecords(user.uid);
      setRecords(cloud);
      setRecordsLoaded(true);
      setColumn2CampRecordsFromCloud(cloud);
    } catch (err) {
      console.warn('Could not load Column 2 Camp records from cloud:', err);
      showNotice('error', 'Could not load your Column 2 records from the cloud. Check your connection and reload.');
    }
  };

  const notSavedMessage = (err: unknown, what: string) =>
    err instanceof Error && err.message.startsWith('You are offline')
      ? err.message
      : `${what} Check your connection and try again.`;

  useEffect(() => {
    loadRecords();
  }, [user]);

  // Back history: list or record, which record, and which step.
  useNavKey('c2.view', viewMode, setViewMode);
  useNavKey('c2.tab', activeTab, setActiveTab);
  useNavKey<string | null>('c2.record', viewMode === 'editor' ? record.id : null, id => {
    if (!id || id === record.id) return;
    const found = records.find(item => item.id === id);
    if (found) openForHistory(found);
    else setPendingRecordId(id);
  });
  /** Shows a record again after Back or Forward, keeping the step being restored. */
  const openForHistory = (rec: Column2CampRecord) => {
    const hydrated = applyRtEntriesToRecord(rec, getNormalizedRtGroups(rec));
    setRecord(hydrated);
    setSavedRecord(hydrated);
  };
  const [recordsLoaded, setRecordsLoaded] = useState(false);
  useEffect(() => {
    if (!pendingRecordId) return;
    const found = records.find(item => item.id === pendingRecordId);
    if (found) { openForHistory(found); setPendingRecordId(undefined); }
    else if (recordsLoaded) { setPendingRecordId(undefined); setViewMode('list'); }
  }, [pendingRecordId, records, recordsLoaded]);

  const unsaved = viewMode === 'editor' && JSON.stringify({ ...record, updatedAt: '' }) !== JSON.stringify({ ...savedRecord, updatedAt: '' });
  useLeaveGuard(unsaved, () => handleSaveRecord(), 'c2.record');

  // Auto-detect matching RT genealogies from Vault for each Deceased RT card
  const rtMatchSignature = useMemo(
    () =>
      rtGroups
        .map((g) => `${g.id}:${g.deceasedRtName}:${g.deceasedRtFatherName}:${g.heirs.length}`)
        .join('|'),
    [rtGroups]
  );

  useEffect(() => {
    if (viewMode !== 'editor') return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const nextMatches: Record<string, SavedRtGenealogy> = {};
      for (const g of rtGroups) {
        const hasNamedHeirs = g.heirs.some((h) => h.name.trim().length > 0);
        if (!hasNamedHeirs && g.deceasedRtName.trim().length >= 2) {
          const match = await findMatchingGenealogy(g.deceasedRtName, g.deceasedRtFatherName);
          if (match && match.heirs.length > 0) {
            nextMatches[g.id] = match;
          }
        }
      }
      if (!cancelled) {
        setFoundVaultMatches(nextMatches);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [rtMatchSignature, viewMode]);

  // The list: camp records and old offline cases, with their route and issued letter.
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) { setLetters(new Map()); return; }
    return watchOfflineLetters(uid, setLetters, error => console.warn('Could not load issued offline corrections:', error));
  }, [user?.uid]);
  const listItems = useMemo(() => column2Items(records, offlineCases, letters), [records, offlineCases, letters]);
  const counts = useMemo(() => column2Counts(listItems), [listItems]);
  const villages = useMemo(() => villagesOf(listItems), [listItems]);
  const filteredItems = useMemo(() => filterColumn2(listItems, listView), [listItems, listView]);
  const filtersOn = listView.search.trim() !== '' || listView.route !== 'all' || listView.stage !== 'all' || listView.village !== '';

  // Living heirs & contact coverage metrics across ALL Deceased RTs
  const livingHeirsWithBranch = useMemo(() => {
    return rtGroups.flatMap((g) =>
      g.heirs
        .filter((h) => !h.isDeceased && h.name.trim().length > 0)
        .map((h) => ({
          ...h,
          rtGroupId: g.id,
          rtName: g.deceasedRtName || `Deceased RT #${g.slNo}`,
        }))
    );
  }, [rtGroups]);

  const livingHeirs = livingHeirsWithBranch;

  const contactCoverage = useMemo(() => {
    const withMobile = livingHeirs.filter((h) => heirMobileDigits(h.mobileNumber || '').length === 10).length;
    const withAadhaar = livingHeirs.filter((h) => isValidAadhaar(h.aadhaarNumber || '')).length;
    const withBoth = livingHeirs.filter(
      (h) =>
        heirMobileDigits(h.mobileNumber || '').length === 10 &&
        isValidAadhaar(h.aadhaarNumber || '')
    ).length;
    const hasAtLeastOneContact = withBoth > 0 || (withMobile > 0 && withAadhaar > 0);
    return { withMobile, withAadhaar, withBoth, hasAtLeastOneContact };
  }, [livingHeirs]);

  const toTreeNodes = (heirs: Column2CampHeir[]): GenericGenealogyNode[] =>
    heirs
      .filter((h) => h.name.trim().length > 0)
      .map((h) => ({
        id: h.id,
        name: h.name,
        relationship: h.relationship,
        isDeceased: h.isDeceased,
        parentHeirId: h.parentHeirId || undefined,
        fatherOrHusbandName: h.fatherOrHusbandName,
        isApplicant: h.isApplicant,
      }));

  // ==================== CRUD & SYNC HANDLERS ====================

  const handleCreateNew = () => {
    const fresh = createNewEmptyColumn2CampRecord();
    setRecord(fresh);
    setSavedRecord(fresh);
    setActiveTab('collect');
    setViewMode('editor');
  };

  const handleOpenRecord = (rec: Column2CampRecord, tab: 'collect' | 'print' | 'annexure3' = 'collect') => {
    const profile = getRIProfile();
    const withDefaults: Column2CampRecord = {
      ...rec,
      tahasil: rec.tahasil || profile.tahasil || 'Champua',
      district: rec.district || profile.district || 'Kendujhar',
    };
    const hydrated = applyRtEntriesToRecord(withDefaults, getNormalizedRtGroups(withDefaults));
    setRecord(hydrated);
    setSavedRecord(hydrated);
    setActiveTab(hydrated.bhulekhTenants && !updateTenantsReviewed(hydrated.bhulekhTenants) ? 'collect' : tab);
    setViewMode('editor');
  };

  useEffect(() => {
    if (initialReport && user) handleOpenRecord(initialReport, initialTab === 'annexure3' ? 'annexure3' : 'print');
  }, [initialReport, user?.uid]);

  const handleSaveRecord = async (overrideStatus?: Column2CampRecord['status'], saveFamilies = false, markComplete = false,
    adjust: (record: Column2CampRecord) => Column2CampRecord = record => record): Promise<boolean> => {
    if (!user) {
      showNotice('error', 'Sign in to save Column 2 records. Records are kept only in the cloud.');
      return false;
    }
    if (rtGroups.some(group => group.noLegalHeir && !group.noLegalHeirNote?.trim())) {
      showNotice('error', noLegalHeirNoteMissing);
      return false;
    }
    const hasCoreInfo =
      Boolean(record.mouza.trim()) &&
      Boolean(record.khataNo.trim()) &&
      campTenantsReviewed && (Boolean(record.bhulekhTenants?.length) || livingHeirs.length > 0 || rtGroups.some((g) => g.deceasedRtName.trim().length > 0));

    const nextStatus: Column2CampRecord['status'] =
      overrideStatus ||
      (record.annexure3Entered
        ? 'Entered in Annexure-III'
        : hasCoreInfo
        ? 'Info Collected'
        : 'Draft');

    if (markComplete && !hasCoreInfo) {
      showNotice('error', 'Complete the village, khata and tenant details before closing this camp enquiry.');
      return false;
    }
    const syncedRecord = adjust(applyRtEntriesToRecord(record, rtGroups));
    const toSave: Column2CampRecord = {
      ...syncedRecord,
      status: nextStatus,
      completedAt: record.completedAt || (markComplete ? new Date().toISOString() : undefined),
      updatedAt: new Date().toISOString(),
    };

    try {
      await saveCloudColumn2CampRecord(user.uid, toSave);
    } catch (err) {
      console.warn('Cloud save failed:', err);
      showNotice('error', notSavedMessage(err, 'The camp record was not saved to the cloud.'));
      return false;
    }
    const saved = toSave;
    setRecord(saved);
    setSavedRecord(saved);

    if (saveFamilies && saved.status !== 'Draft') {
      try {
        await saveFamiliesFromCompletedCase(user.uid, { kind: 'COLUMN_2_CAMP', data: saved });
      } catch {
        showNotice('error', 'Camp record saved. The family Vault could not sync. Save & Preview again to retry.');
        return true;
      }
    }
    await loadRecords();
    showNotice('success', `Saved Annexure-II record (${saved.mouza || 'Draft'} · Khata ${saved.khataNo || '—'}).`);
    return true;
  };

  const handleDeleteRecord = async (rec: Column2CampRecord) => {
    if (!user) return;
    try {
      await deleteCloudColumn2CampRecord(user.uid, rec.id);
    } catch (err) {
      console.warn('Cloud delete failed:', err);
      setRecordToDelete(null);
      showNotice('error', notSavedMessage(err, 'The camp record was not deleted.'));
      return;
    }
    setRecordToDelete(null);
    await loadRecords();
    if (record.id === rec.id) {
      setViewMode('list');
    }
    showNotice('success', 'Column 2 Camp record deleted.');
  };

  // ==================== ROR PDF EXTRACTION & KHANA-2 IMPORT ====================

  const handleUploadRorPdf = async (file: File) => {
    if (isExtractingPdf) return;
    setIsExtractingPdf(true);
    try {
      const { extractRorPdf } = await import('../../utils/rorPdf');
      const extracted = await extractRorPdf(file);
      const docInfo = extracted.document;

      const fullTenantText = (extracted.recordedTenants || [])
        .map((rt) => `${rt.name}${rt.fatherOrHusbandName ? ` (${rt.fatherOrHusbandName})` : ''}`)
        .join(', ');

      const extractedTenants = extracted.recordedTenants || [];
      const explicitlyDeceased = extractedTenants.filter((rt) =>
        /dead|deceased|ମୃତ|ସ୍ୱର୍ଗତ/i.test(rt.status || '')
      );
      const rtsToUse = explicitlyDeceased.length > 0 ? explicitlyDeceased : extractedTenants;

      const numericAcres = (docInfo.totalRakba || '').replace(/[^0-9.]/g, '');
      const hectares = numericAcres && !isNaN(Number(numericAcres))
        ? (Number(numericAcres) * 0.404686).toFixed(4)
        : '';

      setRecord((prev) => {
        const existingGroups = getNormalizedRtGroups(prev);
        const hasExistingContent = existingGroups.some(
          (g) => g.deceasedRtName.trim().length > 0 || g.heirs.length > 0
        );

        const nextGroups: Column2CampDeceasedRtGroup[] =
          !hasExistingContent && rtsToUse.length > 0
            ? rtsToUse.map((rt, idx) => ({
                id: `rtg-${Date.now()}-${idx}`,
                slNo: idx + 1,
                deceasedRtName: rt.name,
                deceasedRtFatherName: rt.fatherOrHusbandName || '',
                heirs: [],
              }))
            : existingGroups;

        return applyRtEntriesToRecord(
          {
            ...prev,
            district: docInfo.district || prev.district || 'Kendujhar',
            tahasil: docInfo.tahasil || prev.tahasil || 'Champua',
            mouza: docInfo.mouza || prev.mouza,
            khataNo: docInfo.khataNumber || prev.khataNo,
            areaAcres: numericAcres || docInfo.totalRakba || prev.areaAcres,
            areaHectares: hectares || prev.areaHectares,
            recordedTenantsText: fullTenantText || prev.recordedTenantsText,
          },
          nextGroups
        );
      });

      showNotice(
        'success',
        `Extracted Khata ${docInfo.khataNumber} (${docInfo.mouza}) with ${rtsToUse.length} recognized tenant(s). Review all fields against the PDF.`
      );
    } catch (err: any) {
      showNotice('error', err.message || 'Unable to extract RoR PDF.');
    } finally {
      setIsExtractingPdf(false);
    }
  };

  /** Convert to Column 2: a new record made from an old offline case, linked to it. The case is kept. */
  const handleConvertOldCase = async (item: Column2Item) => {
    if (!user || !item.caseData || converting) return;
    setConverting(true);
    try {
      const fresh = recordFromOldCase(item.caseData, createNewEmptyColumn2CampRecord());
      const saved = await convertOfflineCaseToColumn2(user.uid, item.caseData.id, fresh);
      setConvertTarget(null);
      await loadRecords();
      showNotice('success', `Converted to Column 2 · ${saved.mouza || 'Unnamed Mouza'} · Khata ${saved.khataNo || '—'}. Check the details, then prepare the reports.`);
      handleOpenRecord(saved, 'collect');
    } catch (error) {
      showNotice('error', error instanceof Error ? error.message : 'Could not convert this case.');
    } finally {
      setConverting(false);
    }
  };

  const [continuingCorrection, setContinuingCorrection] = useState(false);
  const handleSendToKhana2 = async () => {
    if (continuingCorrection || record.correctionRoute !== 'offline') return;
    const problems = campReadiness(record);
    if (problems.length) {
      showNotice('error', problems[0]);
      return;
    }
    // The reports page rebuilds the case from this record each time until it is issued.
    const newCase = buildCampCorrection(record, { ...createNewEmptyCase(), id: offlineCaseIdFor(record) });
    setContinuingCorrection(true);
    try {
      if (!(await handleSaveRecord(record.status === 'Draft' ? undefined : record.status))) return;
      if (!user) throw new Error('Sign in to open the Khana-2 correction. Cases are kept only in the cloud.');
      const correction = await openOrCreateCloudCorrection(user.uid, newCase);
      if (onOpenInKhana2) onOpenInKhana2(correction);
      else showNotice('success', `Offline correction ready · Khata ${record.khataNo}.`);
    } catch (error) {
      showNotice('error', error instanceof Error ? error.message : 'Could not open the offline correction case.');
    } finally {
      setContinuingCorrection(false);
    }
  };

  // ==================== MULTI-RT & GENEALOGY TREE BUILDER HANDLERS ====================

  const handleAddDeceasedRtGroup = () => {
    setRecord((prev) => {
      const current = getNormalizedRtGroups(prev);
      const nextGroup: Column2CampDeceasedRtGroup = {
        id: `rtg-${Date.now()}-${current.length + 1}`,
        slNo: current.length + 1,
        deceasedRtName: '',
        deceasedRtFatherName: '',
        heirs: [],
      };
      return applyRtEntriesToRecord(prev, [...current, nextGroup]);
    });
  };

  const handleUpdateDeceasedRtGroup = (
    rtGroupId: string,
    updates: Partial<Pick<Column2CampDeceasedRtGroup, 'deceasedRtName' | 'deceasedRtFatherName'>>
  ) => {
    setRecord((prev) => {
      const next = getNormalizedRtGroups(prev).map((g) =>
        g.id === rtGroupId ? { ...g, ...updates } : g
      );
      return applyRtEntriesToRecord(prev, next);
    });
  };

  // A deceased tenant found to have died without legal heirs: zero heirs, with a note on how this was found.
  /** The deceased's sex: as set by the RI, else as Bhulekh suggests (a tenant recorded with a husband is a woman). */
  const groupSex = (g: Column2CampDeceasedRtGroup): DeceasedSex | undefined => g.deceasedSex
    ?? inferDeceasedSex(record.bhulekhTenants?.find(tenant => tenant.id === g.id || tenant.name === g.deceasedRtName)?.relativeKind);
  const handleDeceasedSex = (rtGroupId: string, sex: DeceasedSex) => {
    setRecord((prev) => applyRtEntriesToRecord(prev, getNormalizedRtGroups(prev).map((g) => g.id === rtGroupId ? { ...g, deceasedSex: sex } : g)));
  };
  const handleQuickAdd = (g: Column2CampDeceasedRtGroup, kind: QuickHeirKind) => {
    handleAddDirectHeir(g.id, false, quickHeirPreset(kind, { sex: groupSex(g), name: g.deceasedRtName, relative: g.deceasedRtFatherName }));
  };

  const handleSetNoLegalHeir = (rtGroupId: string, noLegalHeir: boolean, note?: string) => {
    setRecord((prev) => applyRtEntriesToRecord(prev, getNormalizedRtGroups(prev).map((g) => {
      if (g.id !== rtGroupId) return g;
      if (!noLegalHeir) { const { noLegalHeir: _flag, noLegalHeirNote: _note, ...rest } = g; return rest; }
      if (g.heirs.length > 0) return g;
      return { ...g, noLegalHeir: true, noLegalHeirNote: note ?? g.noLegalHeirNote ?? '' };
    })));
  };

  const handleRemoveDeceasedRtGroup = (rtGroupId: string) => {
    setRecord((prev) => {
      const current = getNormalizedRtGroups(prev);
      if (current.length <= 1) return prev;
      return applyRtEntriesToRecord(
        prev,
        current.filter((g) => g.id !== rtGroupId)
      );
    });
  };

  const handleAddDirectHeir = (rtGroupId: string, isDeceased: boolean, preset?: Partial<Column2CampHeir>) => {
    setRecord((prev) => {
      const groups = getNormalizedRtGroups(prev);
      const anyApplicantExists = groups.some((g) => g.heirs.some((h) => h.isApplicant));
      const nextGroups = groups.map((g) => {
        if (g.id !== rtGroupId) return g;
        const nextSl = g.heirs.length + 1;
        const newHeir: Column2CampHeir = {
          id: `cheir_${Date.now()}_${nextSl}`,
          slNo: nextSl,
          name: '',
          fatherOrHusbandName: g.deceasedRtName || '',
          relationship: 'Son',
          parentHeirId: null,
          isDeceased,
          isApplicant: !isDeceased && !anyApplicantExists,
          mobileNumber: '',
          aadhaarNumber: '',
          address: prev.mouza ? `${prev.mouza}` : '',
          ...preset,
        };
        return { ...g, heirs: [...g.heirs, newHeir] };
      });
      return applyRtEntriesToRecord(prev, nextGroups);
    });
  };

  const handleAddSubHeir = (
    rtGroupId: string,
    parentHeir: Column2CampHeir,
    preferredRel: Column2CampHeir['relationship']
  ) => {
    setRecord((prev) => {
      const nextGroups = getNormalizedRtGroups(prev).map((g) => {
        if (g.id !== rtGroupId) return g;
        const nextSl = g.heirs.length + 1;
        const cleanedParent = parentHeir.name.replace(/†|\(ସ୍ୱର୍ଗତ\)|Late/gi, '').trim();
        const fatherLabel = parentHeir.isDeceased
          ? cleanedParent.startsWith('ସ୍ୱର୍ଗତ')
            ? cleanedParent
            : `ସ୍ୱର୍ଗତ ${cleanedParent}`
          : cleanedParent;

        const newSub: Column2CampHeir = {
          id: `csub_${Date.now()}_${nextSl}`,
          slNo: nextSl,
          name: '',
          fatherOrHusbandName: fatherLabel,
          relationship: preferredRel,
          parentHeirId: parentHeir.id,
          isDeceased: false,
          isApplicant: false,
          mobileNumber: '',
          aadhaarNumber: '',
          address: parentHeir.address || prev.mouza || '',
        };
        return { ...g, heirs: [...g.heirs, newSub] };
      });
      return applyRtEntriesToRecord(prev, nextGroups);
    });
  };

  const handleUpdateHeir = (
    rtGroupId: string,
    heirId: string,
    updates: Partial<Column2CampHeir>,
    confirmBranch = false
  ) => {
    setRecord((prev) => {
      const nextGroups = getNormalizedRtGroups(prev).map((g) => {
        const updatedHeirs = g.heirs.map((h) => {
          if (g.id === rtGroupId && h.id === heirId) {
            return { ...h, ...updates };
          }
          if (updates.isPrimaryContact === true) return { ...h, isPrimaryContact: false };
          return h;
        });
        return { ...g, heirs: g.id === rtGroupId && (confirmBranch || updates.relationship !== undefined || updates.isDeceased !== undefined)
          ? linkNamedBranches(updatedHeirs, g.deceasedRtName) : updatedHeirs };
      });
      return applyRtEntriesToRecord(prev, nextGroups);
    });
  };

  const getDescendantIds = (parentId: string, list: Column2CampHeir[]): string[] => {
    const children = list.filter((h) => h.parentHeirId === parentId);
    let ids = children.map((c) => c.id);
    children.forEach((c) => {
      ids = ids.concat(getDescendantIds(c.id, list));
    });
    return ids;
  };

  const handleRemoveHeir = (rtGroupId: string, heirId: string) => {
    setRecord((prev) => {
      const nextGroups = getNormalizedRtGroups(prev).map((g) => {
        if (g.id !== rtGroupId) return g;
        const toRemove = new Set([heirId, ...getDescendantIds(heirId, g.heirs)]);
        return {
          ...g,
          heirs: g.heirs
            .filter((h) => !toRemove.has(h.id))
            .map((h, i) => ({ ...h, slNo: i + 1 })),
        };
      });
      return applyRtEntriesToRecord(prev, nextGroups);
    });
  };

  const handleApplyVaultGenealogy = (saved: SavedRtGenealogy, targetRtId?: string) => {
    const imported = convertSavedToColumn2CampHeirs(saved, record.mouza, caseAgeDate(record));
    const resolvedTargetId = targetRtId || vaultTargetRtId || rtGroups[0]?.id;

    setRecord((prev) => {
      const nextGroups = getNormalizedRtGroups(prev).map((g) => {
        if (g.id !== resolvedTargetId) return g;
        return {
          ...g,
          deceasedRtName: g.deceasedRtName || saved.rtName,
          deceasedRtFatherName: g.deceasedRtFatherName || saved.rtFatherOrHusbandName,
          heirs: imported,
          vaultFamilyId: saved.id,
          vaultFamilyRevision: saved.revision ?? 1,
        };
      });
      return applyRtEntriesToRecord(prev, nextGroups);
    });

    setFoundVaultMatches((prev) => {
      if (!resolvedTargetId) return prev;
      const copy = { ...prev };
      delete copy[resolvedTargetId];
      return copy;
    });
    setVaultTargetRtId(null);
    showNotice('success', `Applied ${imported.length} heirs from RT Vault for ${saved.rtName}.`);
  };

  const handleSaveToVault = async (rtGroup: Column2CampDeceasedRtGroup) => {
    const valid = rtGroup.heirs.filter((h) => h.name.trim().length > 0);
    if (!rtGroup.deceasedRtName.trim() || valid.length === 0) {
      showNotice('error', 'Enter Deceased RT name and at least one heir before saving to Vault.');
      return;
    }
    const saved = await saveRtGenealogyFromColumn2Camp(
      rtGroup.deceasedRtName,
      rtGroup.deceasedRtFatherName,
      valid,
      {
        sourceCaseId: record.id,
        sourceTenantId: rtGroup.id,
        vaultFamilyId: rtGroup.vaultFamilyId,
        asOf: caseAgeDate(record),
        mouza: record.mouza,
        village: record.mouza,
        tahasil: record.tahasil,
        district: record.district,
      }
    );
    if (saved && !(await saveVaultLink(rtGroup.id, saved.id, saved.revision))) return;
    showNotice('success', `Saved family tree for ${rtGroup.deceasedRtName} to Master RT Vault${saved ? ' and saved this record' : ''}.`);
  };

  /** Change one deceased tenant's section. */
  const patchGroup = (groupId: string, change: (group: Column2CampDeceasedRtGroup) => Column2CampDeceasedRtGroup) =>
    setRecord(prev => applyRtEntriesToRecord(prev, getNormalizedRtGroups(prev).map(group => group.id === groupId ? change(group) : group)));

  /** Record which Vault family version a tenant's section matches, and save the record so no false "Unsaved changes" shows. */
  const saveVaultLink = (groupId: string, vaultFamilyId: string, revision?: number): Promise<boolean> => {
    const withLink = (prev: Column2CampRecord) => applyRtEntriesToRecord(prev, getNormalizedRtGroups(prev)
      .map(group => group.id === groupId ? { ...group, vaultFamilyId, vaultFamilyRevision: revision ?? 1 } : group));
    setRecord(withLink);
    return handleSaveRecord(record.status === 'Draft' ? undefined : record.status, false, false, withLink);
  };

  // ==================== SIGNATURE HELPERS ====================

  const updateSignatureList = (
    listKey: 'heirSignatures' | 'witnessSignatures',
    id: string,
    updates: Partial<CampSignatureEntry>
  ) => {
    setRecord((prev) => ({
      ...prev,
      [listKey]: prev[listKey].map((item) => (item.id === id ? { ...item, ...updates } : item)),
    }));
  };

  const addSignatureSlot = (role: 'HEIR_APPLICANT' | 'WITNESS') => {
    const entry: CampSignatureEntry = {
      id: `${role === 'HEIR_APPLICANT' ? 'hsig' : 'wsig'}-${Date.now()}`,
      role,
      signerName: '',
      fatherOrHusbandName: '',
      address: record.mouza || '',
      mobileNumber: '',
      signatureDataUrl: '',
    };
    setRecord((prev) => ({
      ...prev,
      [role === 'HEIR_APPLICANT' ? 'heirSignatures' : 'witnessSignatures']: [
        ...prev[role === 'HEIR_APPLICANT' ? 'heirSignatures' : 'witnessSignatures'],
        entry,
      ],
    }));
  };

  const removeSignatureSlot = (listKey: 'heirSignatures' | 'witnessSignatures', id: string) => {
    setRecord((prev) => ({
      ...prev,
      [listKey]: prev[listKey].filter((item) => item.id !== id),
    }));
  };

  const handleCopyText = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFieldKey(key);
      setTimeout(() => setCopiedFieldKey(null), 1500);
    } catch {
      // Clipboard fallback ignored
    }
  };


  // Recursive Interactive Heir Card Renderer (matching app's other genealogy modules)
  const renderHeirEditorNode = (
    rtGroupId: string,
    allRtHeirs: Column2CampHeir[],
    heir: Column2CampHeir,
    level: number
  ): React.ReactNode => {
    const update = (patch: Partial<Column2CampHeir>, confirmBranch = false) => handleUpdateHeir(rtGroupId, heir.id, patch, confirmBranch);
    return <div key={heir.id}><HeirMemberCard screen="column2" member={{ ...heir, phone: heir.mobileNumber, aadhaarNo: heir.aadhaarNumber }} members={allRtHeirs} index={heir.slNo} asOf={caseAgeDate(record)}
      rootName={rtGroups.find(group => group.id === rtGroupId)?.deceasedRtName ?? ''} options={HEIR_RELATIONSHIPS}
      onName={name => update({ name })} onRelative={fatherOrHusbandName => update({ fatherOrHusbandName })}
      onRelationship={relationship => update({ relationship })}
      onDetails={({ phone, aadhaarNo, ...details }) => update({ ...details, ...(phone === undefined ? {} : { mobileNumber: phone }), ...(aadhaarNo === undefined ? {} : { aadhaarNumber: aadhaarNo }) })}
      onStatus={isDeceased => update(isDeceased ? { isDeceased, isApplicant: false, isPrimaryContact: false } : { isDeceased })}
      onApplicant={() => update({ isApplicant: !heir.isApplicant })}
      onContact={() => update({ isPrimaryContact: !heir.isPrimaryContact })}
      onBlur={() => update({}, true)} onParent={parentHeirId => update({ parentHeirId })}
      onRemove={() => handleRemoveHeir(rtGroupId, heir.id)}
      branch={{
        spouse: () => handleAddSubHeir(rtGroupId, heir, level === 1 ? 'Daughter-in-law' : level === 2 ? 'Granddaughter-in-law' : 'Wife'),
        son: () => handleAddSubHeir(rtGroupId, heir, level === 1 ? 'Grandson' : 'Great-Grandson'),
        daughter: () => handleAddSubHeir(rtGroupId, heir, level === 1 ? 'Granddaughter' : 'Great-Granddaughter'),
      }} /></div>;
  };

  const pendingComma = records.filter(row => row.correctionRoute === 'comma');
  const saveRoute = async (updates: Partial<Column2CampRecord>) => {
    if (!campTenantsReviewed || !record.mouza.trim() || !record.khataNo.trim()) {
      showNotice('error', 'Complete Annexure II and review the recorded tenants first.');
      return;
    }
    const updated = applyRtEntriesToRecord({ ...record, ...updates, updatedAt: new Date().toISOString() }, rtGroups);
    if (!user) {
      showNotice('error', 'Sign in to save Column 2 records. Records are kept only in the cloud.');
      return;
    }
    try {
      await saveCloudColumn2CampRecord(user.uid, updated);
      setRecord(updated);
      setSavedRecord(updated);
      await loadRecords();
      showNotice('success', 'Saved Column 2 Correction details.');
    } catch (error) {
      showNotice('error', notSavedMessage(error, 'The correction details were not saved.'));
    }
  };

  // ==================== LIST / REGISTER VIEW ====================
  if (viewMode === 'list') {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-800 p-4 sm:p-6 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex flex-wrap gap-3 print:hidden">
            {pendingComma.length > 0 && <PrintReportButton targetId="column2-comma-intimation" language={language} label={`Print comma-correction intimation (${pendingComma.length})`} />}
          </div>
          {pendingComma.length > 0 && <section id="column2-comma-intimation" data-report-source className="rounded border bg-white p-4">
            <h2 className="font-bold">Khatas pending comma correction</h2>
            <p>To the Tahasildar, {riProfile.tahasil}. Please arrange comma correction for the khatas listed below so they can be entered in the official Column-2 portal.</p>
            <table className="w-full border-collapse text-sm"><thead><tr>
              {['Village', 'Khata', 'Recorded tenants', 'Intimation'].map(label => <th key={label} className="border p-2">{label}</th>)}
            </tr></thead><tbody>{pendingComma.map(row => <tr key={row.id}>
              {[row.mouza, row.khataNo, row.recordedTenantsText || row.deceasedRtName,
                [row.commaIntimationNumber, row.commaIntimationDate].filter(Boolean).join(' · ') || 'Pending'].map((value, index) =>
                <td key={index} className="border p-2">{value}</td>)}
            </tr>)}</tbody></table>
          </section>}
          {/* Header Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <BackButton fallback={onBackToDashboard} language={language} label="Home" />
              <div>
                <Breadcrumbs crumbs={[{ label: language === 'or' ? 'ମୂଳ ପୃଷ୍ଠା' : 'Home', onClick: onBackToDashboard }, { label: 'Column 2' }]} />
                <h1 className="text-lg sm:text-xl font-bold text-slate-900">
                  {language === 'or'
                    ? 'ଖାନା-୨ ସଂଶୋଧନ'
                    : 'Column 2 Correction'}
                </h1>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCreateNew}
              className="px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>New Annexure-II Record</span>
            </button>
          </div>

          {actionNotice && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                actionNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              {actionNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{actionNotice.message}</span>
            </div>
          )}

          {/* Counts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {([
              ['Total', counts.total, 'text-slate-900'],
              ['Official portal entered', counts.portalEntered, 'text-blue-700'],
              ['Offline issued', counts.offlineIssued, 'text-emerald-700'],
              ['Pending', counts.pending, 'text-amber-700'],
            ] as const).map(([label, value, tone]) => <div key={label} className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-xs font-medium text-slate-500 block">{label}</span>
              <span className={`text-2xl font-bold tabular-nums mt-1 block ${tone}`}>{value}</span>
            </div>)}
          </div>

          {/* Search, filters & sort */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-end gap-3">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                aria-label="Search cases"
                value={listView.search}
                onChange={(e) => setListView({ search: e.target.value })}
                placeholder="Search village, khata, RT, heir, mobile or Aadhaar..."
                className="w-full pl-9 pr-4 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50 focus:bg-white"
              />
            </div>
            <label className="text-xs text-slate-600">Route
              <select className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs ml-1" value={listView.route} onChange={e => setListView({ route: e.target.value as Column2View['route'] })}>
                <option value="all">All</option>
                {(Object.keys(routeLabels) as Column2Route[]).map(route => <option key={route} value={route}>{route === 'none' ? 'Not chosen' : routeLabels[route]}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-600">Stage
              <select className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs ml-1" value={listView.stage} onChange={e => setListView({ stage: e.target.value as Column2View['stage'] })}>
                <option value="all">All</option>
                {(Object.keys(stageLabels) as Column2Stage[]).map(stage => <option key={stage} value={stage}>{stageLabels[stage]}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-600">Village
              <select className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs ml-1" value={listView.village} onChange={e => setListView({ village: e.target.value })}>
                <option value="">All villages</option>
                {villages.map(village => <option key={village} value={village}>{village}</option>)}
                {listView.village && !villages.includes(listView.village) && <option value={listView.village}>{listView.village}</option>}
              </select>
            </label>
            <label className="text-xs text-slate-600">Sort
              <select className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-2 text-xs ml-1" value={listView.sort} onChange={e => setListView({ sort: e.target.value as Column2Sort })}>
                {(Object.keys(sortLabels) as Column2Sort[]).map(sort => <option key={sort} value={sort}>{sortLabels[sort]}</option>)}
              </select>
            </label>
            {filtersOn && <button type="button" className="rounded-lg border px-3 py-2 text-xs" onClick={() => setListView({ ...defaultColumn2View, sort: listView.sort })}>Clear filters</button>}
            <p className="text-xs text-slate-500 w-full" role="status">Showing {filteredItems.length} of {listItems.length}</p>
          </div>

          {/* Records Grid or Empty State */}
          {filteredItems.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mx-auto">
                <FileText className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  {filtersOn
                    ? 'No matching Column 2 cases'
                    : 'No Annexure-II Camp records collected yet'}
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Capture readable genealogy trees and heir Mobile &amp; Aadhaar numbers in the field now, then take signatures later when preparing Annexure-III.
                </p>
              </div>
              {!filtersOn && (
                <button
                  type="button"
                  onClick={handleCreateNew}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Collect First Annexure-II Record</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredItems.map((item) => {
                if (item.kind === 'old-offline') return <div key={item.id} data-kind="old-offline"
                  className="bg-white rounded-xl border border-slate-200 hover:border-blue-400 transition flex flex-col justify-between overflow-hidden">
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-700">{item.recordNo || 'Offline case'}</span>
                      <span>{item.caseData?.status}</span>
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 truncate">{item.village || 'Unnamed Mouza'} · Khata {item.khata || '—'}</h3>
                      <p className="text-xs text-slate-600 truncate mt-0.5">RT: <strong className="text-slate-900">{item.tenants || '—'}</strong></p>
                    </div>
                    <RouteTag item={item} />
                    <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">Updated {shortDate(item.updatedAt)}</p>
                    <button type="button" onClick={() => setConvertTarget(item)}
                      className="w-full rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-900 hover:bg-indigo-100">
                      Convert to Column 2</button>
                  </div>
                  <div className="bg-slate-50 px-5 py-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button type="button" onClick={() => onViewOfflineReport?.(item.id)}
                      className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg transition flex items-center gap-1">
                      <Printer className="w-3.5 h-3.5" /><span>Report</span>
                    </button>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => setOfflineToDelete(item)} title="Delete case"
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"><Trash2 className="w-4 h-4" /></button>
                      <button type="button" onClick={() => onOpenOfflineCase?.(item.id)}
                        className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold transition">Open</button>
                    </div>
                  </div>
                </div>;
                const rec = item.record!;
                const groups = getNormalizedRtGroups(rec);
                const livingHeirRows = groups
                  .flatMap((g) => g.heirs)
                  .filter((h) => !h.isDeceased && h.name.trim());
                const livingCount = livingHeirRows.length;
                const contactCount = livingHeirRows.filter(
                  (h) => (h.mobileNumber || '').trim() || (h.aadhaarNumber || '').trim()
                ).length;
                const rtSummary =
                  groups
                    .map((g) => g.deceasedRtName.trim())
                    .filter(Boolean)
                    .join(', ') ||
                  rec.deceasedRtName ||
                  '—';

                return (
                  <div
                    key={rec.id}
                    className="bg-white rounded-xl border border-slate-200 hover:border-blue-400 transition flex flex-col justify-between overflow-hidden"
                  >
                    <div className="p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-700 tabular-nums">
                          {rec.recordNo}
                          {partialUpdateLabel(rec.bhulekhTenants) && <span data-partial-tag className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 font-sans text-[11px] text-amber-900">{partialUpdateLabel(rec.bhulekhTenants)}</span>}
                        </span>
                        <span
                          className={`font-semibold ${
                            rec.status === 'Entered in Annexure-III'
                              ? 'text-blue-700'
                              : rec.status === 'Info Collected' || rec.status === 'Signed & Verified'
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {rec.status === 'Signed & Verified' ? 'Info Collected' : rec.status}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-base font-bold text-slate-900 truncate">
                          {rec.mouza || 'Unnamed Mouza'} · Khata {rec.khataNo || '—'}
                        </h3>
                        <p className="text-xs text-slate-600 truncate mt-0.5">
                          Deceased RT{groups.length > 1 ? `s (${groups.length})` : ''}:{' '}
                          <strong className="text-slate-900">{rtSummary}</strong>
                        </p>
                      </div>

                      <RouteTag item={item} />
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 pt-2 border-t border-slate-100 tabular-nums">
                        <span>{livingCount} Living Heirs</span>
                        <span aria-hidden="true">·</span>
                        <span>{contactCount} Mobile/Aadhaar</span>
                        <span aria-hidden="true">·</span>
                        <span>{rec.enquiryDate}</span>
                      </div>
                    </div>

                    <div className="bg-slate-50 px-5 py-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenRecord(rec, 'print')}
                          className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 rounded-lg transition flex items-center gap-1"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Print</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenRecord(rec, 'annexure3')}
                          className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-lg transition flex items-center gap-1"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Annx-III</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRecordToDelete(rec)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                          title="Delete record"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenRecord(rec, 'collect')}
                          className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold transition"
                        >
                          Open / Edit
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {convertTarget && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
              <div role="dialog" aria-label="Convert to Column 2" className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-3 shadow-xl text-sm text-slate-700">
                <h4 className="text-base font-bold text-slate-900">Convert to Column 2?</h4>
                <p>{convertTarget.village || 'Unnamed Mouza'} · Khata {convertTarget.khata || '—'}</p>
                <p>A new Column 2 record is made from this case: land, tenants, deceased RTs and heirs, enquiry place and date, witnesses and remarks.
                  The case is linked to it and kept; nothing is deleted.</p>
                <p>{convertTarget.letter
                  ? `Its issued letter (${letterText(convertTarget.letter)}) and saved pages stay as issued. Later changes go through Revise.`
                  : 'From then on its reports are made from the Column 2 record.'}</p>
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" className="rounded-lg border px-3 py-2 text-xs" disabled={converting} onClick={() => setConvertTarget(null)}>Cancel</button>
                  <button type="button" className="rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50" disabled={converting}
                    onClick={() => void handleConvertOldCase(convertTarget)}>{converting ? 'Converting…' : 'Convert'}</button>
                </div>
              </div>
            </div>
          )}

          {offlineToDelete && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
              <div role="dialog" aria-label="Delete offline correction case" className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4 shadow-xl">
                <h4 className="text-base font-bold text-slate-900">Delete offline correction case?</h4>
                <p className="text-sm text-slate-600">{offlineToDelete.village || 'Unnamed Mouza'} · Khata {offlineToDelete.khata || '—'}. This removes the case from your cloud records.
                  {offlineToDelete.letter && ` Its issued letter (${letterText(offlineToDelete.letter)}) stays in the Dispatch register.`}</p>
                <div className="flex justify-end gap-2">
                  <button type="button" className="rounded-lg border px-3 py-2 text-xs" onClick={() => setOfflineToDelete(null)}>Cancel</button>
                  <button type="button" className="rounded-lg bg-rose-700 px-3 py-2 text-xs font-bold text-white" onClick={() => {
                    const target = offlineToDelete;
                    setOfflineToDelete(null);
                    void Promise.resolve(onDeleteOfflineCase?.(target.id)).catch(error => showNotice('error', error instanceof Error ? error.message : 'Could not delete the case.'));
                  }}>Delete</button>
                </div>
              </div>
            </div>
          )}

          {/* Delete Modal */}
          {recordToDelete && (
            <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4 shadow-xl">
                <h4 className="text-base font-bold text-slate-900">Delete Annexure-II Record?</h4>
                <p className="text-xs text-slate-600">
                  Remove <strong>{recordToDelete.mouza || 'Draft'}</strong> (Khata{' '}
                  <strong>{recordToDelete.khataNo || '—'}</strong>)? This cannot be undone.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRecordToDelete(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteRecord(recordToDelete)}
                    className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== EDITOR / PRINT / ANNEXURE-III VIEW ====================
  const formattedDateEn = record.enquiryDate
    ? new Date(record.enquiryDate + 'T00:00:00').toLocaleDateString('en-GB')
    : '';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-3 sm:p-6 print:p-0 print:bg-white">
      <div className="max-w-6xl mx-auto space-y-5 print:space-y-0 print:max-w-none">
        {/* Top Editor Toolbar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3">
            <BackButton fallback={() => setViewMode('list')} language={language} label="Column 2" />
            <div className="min-w-0">
              <Breadcrumbs crumbs={[{ label: language === 'or' ? 'ମୂଳ ପୃଷ୍ଠା' : 'Home', onClick: onBackToDashboard }, { label: 'Column 2', onClick: () => guardedLeave(() => setViewMode('list')) },
                { label: record.mouza ? `${record.mouza} · Khata ${record.khataNo || '—'}` : 'New Annexure-II record' }]} />
              <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                <span className="font-mono font-semibold text-slate-700">{record.recordNo}</span>
                <span aria-hidden="true">·</span>
                <span>{record.status}</span>
                {partialTag && <><span aria-hidden="true">·</span><span data-partial-tag className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">{partialTag}</span></>}
              </div>
              <h2 className="sr-only">
                {record.mouza ? `${record.mouza} · Khata ${record.khataNo || '—'}` : 'New Annexure-II Camp Enquiry'}
              </h2>
              {unsaved && <span className="text-xs font-semibold text-amber-800">{language === 'or' ? 'ସଂରକ୍ଷଣ ହୋଇନାହିଁ' : 'Unsaved changes'}</span>}
            </div>
          </div>

          {/* Steps */}
          <StepTabs label="Column 2 steps" active={activeTab} onChange={setActiveTab} steps={[
            { id: 'collect', label: 'Field Information', done: campTenantsReviewed && Boolean(record.mouza && record.khataNo) },
            { id: 'print', label: 'Annexure-II Printout', done: Boolean(record.completedAt), disabled: !campTenantsReviewed, reason: 'Mark each Bhulekh tenant as alive or deceased first.' },
            { id: 'annexure3', label: 'Route & Annexure-III', done: Boolean(record.correctionRoute), disabled: !campTenantsReviewed, reason: 'Mark each Bhulekh tenant as alive or deceased first.' },
          ]} />

          {/* Save Button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSaveRecord()}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>Save Record</span>
            </button>
          </div>
        </div>

        {actionNotice && (
          <div
            className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 print:hidden ${
              actionNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            {actionNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{actionNotice.message}</span>
          </div>
        )}

        {/* ==================== TAB 1: FIELD COLLECTION & APPLE PENCIL SIGNATURES ==================== */}
        {activeTab === 'collect' && (
          <div className="space-y-6">
              {user && !record.bhulekhTenants && !hasExistingGenealogy &&
                <div key={`khata:${user.uid}:${record.id}`}><BhulekhKhataLookup language={language} uid={user.uid} profile={getRIProfile(user.uid)} collapsePlots onCorrection={land => {
                  const tenants = land.tenants;
                  if (!tenants.length) {
                    showNotice('error', 'Bhulekh did not return readable tenant names. Check the official RoR and retry.');
                    return;
                  }
                  const profile = getRIProfile(user.uid);
                  setRecord(previous => applyRtEntriesToRecord({
                    ...previous,
                    district: profile.district ?? previous.district,
                    tahasil: profile.tahasil ?? previous.tahasil,
                    riCircle: profile.riCircle,
                    mouza: land.village,
                    khataNo: land.khata,
                    recordedTenantsText: land.recordedTenantsText,
                    areaAcres: land.area,
                    areaHectares: land.area ? (Number(land.area) * 0.404686).toFixed(4) : '',
                    bhulekhSource: land.source,
                    bhulekhTenants: tenants,
                    bhulekhPlots: land.plots.map((plot, index) => ({
                      id: `bhulekh-plot-${index + 1}`, plotNo: plot.plot, kisam: plot.kisam, area: `Ac. ${plot.area}`, sourcePage: 2,
                    })),
                  }, []));
                }} /></div>}
              {record.bhulekhTenants && <div className="space-y-2 rounded-lg border p-3 text-sm">
                <p className="font-semibold">ଖାତା ରୟତଙ୍କ ସ୍ଥିତି / Recorded tenant status</p>
                {record.bhulekhSource && <a href={record.bhulekhSource} target="_blank" rel="noopener" className="text-indigo-800 underline">Open official Bhulekh RoR</a>}
                {record.bhulekhTenants.length > 1 && <p className="text-xs text-slate-600">
                  Untick a tenant to leave them out of this update (partial update). They stay in the record and need no status.</p>}
                {record.bhulekhTenants.map(tenant => {
                  const hasHeirs = rtGroups.some(group => group.id === tenant.id && (group.heirs.length > 0 || group.noLegalHeir));
                  const updateTenants = (change: (row: typeof tenant) => typeof tenant) => setRecord(previous => {
                    const rows = (previous.bhulekhTenants ?? []).map(row => row.id === tenant.id ? change(row) : row);
                    return applyRtEntriesToRecord({ ...previous, bhulekhTenants: rows }, buildCampTenantBranches(rows, getNormalizedRtGroups(previous)));
                  });
                  return <div key={tenant.id} data-tenant-row className={`flex flex-wrap items-center justify-between gap-2 border-t pt-2 ${tenant.excludedFromUpdate ? 'text-slate-500' : ''}`}>
                    <span className="flex min-w-0 items-start gap-2">
                      {record.bhulekhTenants!.length > 1 && <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={!tenant.excludedFromUpdate}
                        disabled={hasHeirs && !tenant.excludedFromUpdate}
                        title={hasHeirs ? 'Remove this tenant’s heirs first to leave them out.' : undefined}
                        aria-label={`Include ${tenant.name} in this update`}
                        onChange={event => updateTenants(row => ({ ...row, excludedFromUpdate: event.target.checked ? undefined : true }))} />}
                      <span>{tenant.serialNo}. {tenant.name}{tenant.fatherOrHusbandName && ` · ${tenant.relativeKind === 'husband' ? 'ସ୍ୱାମୀ — ' : tenant.relativeKind === 'father' ? 'ପିତା — ' : ''}${tenant.fatherOrHusbandName}`}{tenant.caste && ` · ଜାତି — ${tenant.caste}`}{tenant.village && ` · ଗ୍ରାମ — ${tenant.village}`}</span>
                    </span>
                    {tenant.excludedFromUpdate
                      ? <span className="text-xs italic">Not in this update</span>
                      : <TenantVitalStatus name={tenant.name} value={tenant.status} disabled={hasHeirs}
                        onChange={status => updateTenants(row => ({ ...row, status }))} />}
                  </div>;
                })}
                {partialTag && <p data-partial-tag className="inline-block rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{partialTag}</p>}
                {!record.bhulekhTenants.some(tenant => !tenant.excludedFromUpdate) && <p>Tick at least one tenant for this update.</p>}
                {record.bhulekhTenants.some(tenant => !tenant.excludedFromUpdate) && !campTenantsReviewed && <p>Mark every tenant in this update before entering genealogy.</p>}
                {campTenantsReviewed && rtGroups.length === 0 && <p>All tenants in this update are alive. No genealogy is needed.</p>}
              </div>}

            {user && record.status !== 'Signed & Verified' && record.status !== 'Entered in Annexure-III' &&
              <div key={`ppas:${user.uid}:${record.id}`}><PpasCaseImport uid={user.uid} onImport={(fields, ppasSource) => {
              setRecord(previous => {
                if (!previous.bhulekhTenants) return { ...previous, ...fields, ppasSource };
                return { ...previous, ppasSource };
              });
              showNotice('success', record.bhulekhTenants ? 'PPAS reference linked to the Bhulekh case.' :
                'Selected PPAS particulars added. Review them against the official RoR before saving.');
            }} /></div>}
            {record.ppasSource && <p className="text-xs text-slate-600">
              PPAS reference: {record.ppasSource.caseId} · {record.ppasSource.updatedAt.slice(0, 10)}
              {record.ppasSource.plotNos && ` · Plots: ${record.ppasSource.plotNos}`}
              {record.ppasSource.share && ` · PPAS share: ${record.ppasSource.share}`}
            </p>}
            {/* Quick Import Toolbar */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                <strong className="text-slate-900">Quick Auto-Fill:</strong> Upload an Odisha RoR PDF, import from Khana-2, or load an existing RT family tree from Vault.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={rorPdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadRorPdf(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => rorPdfInputRef.current?.click()}
                  disabled={isExtractingPdf || Boolean(record.bhulekhTenants)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  {isExtractingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                  )}
                  <span>{isExtractingPdf ? 'Extracting RoR...' : 'Upload RoR PDF'}</span>
                </button>

                <button
                  type="button"
                  disabled={!campTenantsReviewed || !rtGroups.length}
                  onClick={() => setVaultTargetRtId(rtGroups[0]?.id || null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <Database className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Browse RT Vault</span>
                </button>
              </div>
            </div>

            {/* Section 1: Annexure-II Header & Land Particulars (Items 1 to 5) */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div className="border-b border-slate-200 pb-3">
                <h3 className="text-base font-bold text-slate-900">
                  01. Annexure-II Land & Enquiry Particulars (ତଦନ୍ତ ବିବରଣୀ ୧–୫)
                </h3>
                <p className="text-xs text-slate-500">
                  Matches items 1 to 5 of the official Column 2 Camp Annexure-II form.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ୧. ତଦନ୍ତ ସ୍ଥାନ (Camp / Enquiry Place) *
                  </label>
                  <input
                    type="text"
                    value={record.enquiryPlace}
                    onChange={(e) => setRecord({ ...record, enquiryPlace: e.target.value })}
                    placeholder="e.g. କୋଦଗଡ଼ିଆ କ୍ୟାମ୍ପ"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ତାରିଖ (Date of Camp Enquiry) *
                  </label>
                  <input
                    type="date"
                    value={record.enquiryDate}
                    onChange={(e) => setRecord({ ...record, enquiryDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ୨. ମୌଜାର ନାମ (Mouza) *
                  </label>
                  <input
                    type="text"
                    value={record.mouza}
                    readOnly={Boolean(record.bhulekhTenants)}
                    onChange={(e) => setRecord({ ...record, mouza: e.target.value })}
                    placeholder="e.g. କୋଦଗଡ଼ିଆ / Kodagadia"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ୩. ଖାତା ନଂ (Khata No) *
                  </label>
                  <input
                    type="text"
                    value={record.khataNo}
                    readOnly={Boolean(record.bhulekhTenants)}
                    onChange={(e) => setRecord({ ...record, khataNo: e.target.value })}
                    placeholder="e.g. 218"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    ୪. ଜମିର ପରିମାଣ (Area in Acre)
                  </label>
                  <input
                    type="text"
                    value={record.areaAcres}
                    onChange={(e) => {
                      const val = e.target.value;
                      const num = parseFloat(val);
                      const autoHec = !isNaN(num) && val.trim() !== '' ? (num * 0.404686).toFixed(4) : record.areaHectares;
                      setRecord({ ...record, areaAcres: val, areaHectares: autoHec });
                    }}
                    placeholder="e.g. 0.2200"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Area in Hectare (ହେକ୍ଟର)
                  </label>
                  <input
                    type="text"
                    value={record.areaHectares}
                    onChange={(e) => setRecord({ ...record, areaHectares: e.target.value })}
                    placeholder="e.g. 0.0890"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Tahasil (ତହସିଲ)
                  </label>
                  <input
                    type="text"
                    value={record.tahasil}
                    readOnly={Boolean(record.bhulekhTenants)}
                    onChange={(e) => setRecord({ ...record, tahasil: e.target.value })}
                    placeholder="Tahasil"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    District (ଜିଲ୍ଲା)
                  </label>
                  <input
                    type="text"
                    value={record.district}
                    readOnly={Boolean(record.bhulekhTenants)}
                    onChange={(e) => setRecord({ ...record, district: e.target.value })}
                    placeholder="District"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="block font-semibold text-slate-700 mb-1">
                    ୫. ଖାତା ରୟତଙ୍କର ନାମ (Full Recorded Tenants Text as per RoR)
                  </label>
                  <textarea
                    rows={2}
                    value={record.recordedTenantsText}
                    readOnly={Boolean(record.bhulekhTenants)}
                    onChange={(e) => setRecord({ ...record, recordedTenantsText: e.target.value })}
                    placeholder="e.g. ଶିବ କାରୁଆ, ଗୌରିଆ କାରୁଆ, ଗଙ୍ଗା କାରୁଆ ପି: ଦିବା କାରୁଆ, କୁନି କାରୁଆ ସ୍ୱା: ଦିବା କାରୁଆ ଜା: ଘାସି ବା: ନିଜଗାଁ"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Multiple Deceased RTs & Readable Genealogy Trees (with Mobile + Aadhaar) */}
            {campTenantsReviewed && (!record.bhulekhTenants || rtGroups.length > 0) && (
            <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    02. Deceased RTs, Genealogy Trees (ବଂଶାବଳୀ ବୃକ୍ଷ) &amp; Heirs Contact / Aadhaar
                  </h3>
                  <p className="text-xs text-slate-500">
                    Add one or more Deceased Recorded Tenants (ମୃତ ରୟତ) for this Khata. Each Deceased RT has an independent readable family tree, Mobile &amp; Aadhaar capture.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={Boolean(record.bhulekhTenants)}
                    onClick={handleAddDeceasedRtGroup}
                    className="px-3.5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Another Deceased RT (ଅନ୍ୟ ମୃତ ରୟତ)</span>
                  </button>
                </div>
              </div>

              {/* Overall Mobile & Aadhaar Coverage Indicator */}
              <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-4 rounded-lg bg-slate-50 border border-slate-200 text-xs tabular-nums">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="font-semibold text-slate-700">
                    Deceased RTs: <strong className="text-slate-900">{rtGroups.length}</strong>
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="font-semibold text-slate-700">
                    Total Living Heirs: <strong className="text-slate-900">{livingHeirs.length}</strong>
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="flex items-center gap-1 text-slate-700">
                    <Smartphone className="w-3.5 h-3.5 text-blue-600" />
                    Mobile Captured: <strong>{contactCoverage.withMobile}/{livingHeirs.length}</strong>
                  </span>
                  <span className="text-slate-300">|</span>
                  <span className="flex items-center gap-1 text-slate-700">
                    <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                    Aadhaar Captured: <strong>{contactCoverage.withAadhaar}/{livingHeirs.length}</strong>
                  </span>
                </div>

                {livingHeirs.length > 0 && (
                  <span
                    className={`font-semibold flex items-center gap-1 ${
                      contactCoverage.hasAtLeastOneContact ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {contactCoverage.hasAtLeastOneContact ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>At least 1 heir Mobile &amp; Aadhaar captured</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Capture Mobile (10d) &amp; Aadhaar (12d) for at least 1 heir</span>
                      </>
                    )}
                  </span>
                )}
              </div>

              {rtGroups.length > 1 && <div role="tablist" aria-label="Deceased recorded tenants" className="flex items-center gap-2 overflow-x-auto border-b border-slate-200 pb-1">
                {rtGroups.map((rtGroup, rtIdx) => {
                  const active = rtGroup.id === activeRtGroup?.id;
                  const living = rtGroup.heirs.filter(heir => !heir.isDeceased && heir.name.trim()).length;
                  return <button key={rtGroup.id} type="button" role="tab" aria-selected={active} onClick={() => setActiveRtGroupId(rtGroup.id)}
                    className={`flex items-center gap-2 whitespace-nowrap rounded-t-xl border-x border-t px-4 py-2.5 text-xs font-bold transition ${
                      active ? 'border-slate-300 border-b-2 border-b-blue-600 bg-white text-blue-900 shadow-sm' : 'border-transparent bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>
                    <span>RT {rtIdx + 1}: {rtGroup.deceasedRtName.trim() || 'Unnamed'}</span>
                    <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] text-blue-800">{rtGroup.noLegalHeir ? 'No legal heir' : `${living} Living Heir(s)`}</span>
                  </button>;
                })}
              </div>}

              {/* Per-Deceased RT Branch Cards (the chosen tab only) */}
              <div className="space-y-6">
                {rtGroups.map((rtGroup, rtIdx) => {
                  if (rtGroups.length > 1 && rtGroup.id !== activeRtGroup?.id) return null;

                  const groupMatch = foundVaultMatches[rtGroup.id];

                  return (
                    <div
                      key={rtGroup.id}
                      className="rounded-xl border-2 border-slate-200 bg-slate-50/40 p-4 sm:p-5 space-y-4"
                    >
                      {/* Deceased RT Header & Inputs */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-bold tabular-nums">
                            Deceased RT #{rtIdx + 1}
                          </span>
                          <span className="text-sm font-bold text-slate-900">
                            {rtGroup.deceasedRtName.trim() || 'Enter Deceased Recorded Tenant Name'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <HeirVaultActions onBrowse={() => setVaultTargetRtId(rtGroup.id)}
                            onSave={() => void handleSaveToVault(rtGroup)}
                            disabled={!rtGroup.deceasedRtName.trim() || !rtGroup.heirs.some(heir => heir.name.trim())} />

                          {!record.bhulekhTenants && rtGroups.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveDeceasedRtGroup(rtGroup.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold flex items-center gap-1"
                              title="Remove this Deceased RT branch"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove RT</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Deceased Recorded Tenant Name (ମୃତ ରୟତଙ୍କ ନାମ) *
                          </label>
                          <input
                            type="text"
                            value={rtGroup.deceasedRtName}
                            onChange={(e) =>
                              handleUpdateDeceasedRtGroup(rtGroup.id, { deceasedRtName: e.target.value })
                            }
                            placeholder="e.g. ସ୍ୱର୍ଗତ ଗୌରିଆ କାରୁଆ"
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Father / Husband / Spouse Details (ପିତା / ସ୍ତ୍ରୀ)
                          </label>
                          <input
                            type="text"
                            value={rtGroup.deceasedRtFatherName}
                            onChange={(e) =>
                              handleUpdateDeceasedRtGroup(rtGroup.id, {
                                deceasedRtFatherName: e.target.value,
                              })
                            }
                            placeholder="e.g. ପି: ଦିବା କାରୁଆ (ସ୍ତ୍ରୀ: ମଙ୍ଗଳୀ)"
                            className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                        </div>
                      </div>

                      {/* Auto-Match Vault Suggestion for this RT */}
                      {groupMatch && (
                        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="text-xs text-amber-950">
                            <strong className="block">
                              Saved Genealogy Found in Vault for {groupMatch.rtName}
                            </strong>
                            <span>
                              {groupMatch.totalHeirsCount} heirs ({groupMatch.livingHeirsCount} living) available from {groupMatch.sourceModule}.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleApplyVaultGenealogy(groupMatch, rtGroup.id)}
                            className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold whitespace-nowrap"
                          >
                            Apply Saved Family Tree
                          </button>
                        </div>
                      )}

                      <div data-no-heir className="space-y-2 rounded-lg border border-slate-300 bg-white p-3 text-xs">
                        <label className="flex items-start gap-2 font-semibold text-slate-900">
                          <input type="checkbox" className="mt-0.5 h-4 w-4" checked={Boolean(rtGroup.noLegalHeir)}
                            disabled={!rtGroup.noLegalHeir && rtGroup.heirs.length > 0}
                            onChange={event => handleSetNoLegalHeir(rtGroup.id, event.target.checked)} />
                          <span>Died without legal heirs (ଉତ୍ତରାଧିକାରୀ ନାହିଁ)
                            {!rtGroup.noLegalHeir && rtGroup.heirs.length > 0 &&
                              <span className="block font-normal text-slate-600">Available when no heir is entered for this tenant.</span>}
                          </span>
                        </label>
                        {rtGroup.noLegalHeir && <label className="block font-semibold text-slate-800">
                          How was this found? (required) · ତଦନ୍ତ ବିବରଣୀ
                          <textarea rows={2} value={rtGroup.noLegalHeirNote ?? ''}
                            onChange={event => handleSetNoLegalHeir(rtGroup.id, true, event.target.value)}
                            placeholder="e.g. Enquired with villagers and the ward member; no spouse, child or other relative is alive."
                            aria-invalid={!rtGroup.noLegalHeirNote?.trim() || undefined}
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 font-normal" />
                          {!rtGroup.noLegalHeirNote?.trim() && <span className="mt-1 block font-normal text-amber-800">Write a note before saving.</span>}
                        </label>}
                      </div>

                      {!rtGroup.noLegalHeir && <>
                      <HeirTreePreview rootName={rtGroup.deceasedRtName} members={rtGroup.heirs} />

                      {/* Interactive Heir Nodes for this RT */}
                      <div className="space-y-3">
                        <VaultUpdatePrompt caseId={record.id} familyId={rtGroup.vaultFamilyId}
                          fallbackFamilyId={caseFamilyId('COLUMN_2_CAMP', record.id, rtGroup.id)}
                          revision={rtGroup.vaultFamilyRevision} caseUpdatedAt={record.updatedAt}
                          heirs={rtGroup.heirs} asOf={caseAgeDate(record)}
                          onUpdate={saved => patchGroup(rtGroup.id, group => ({
                            ...group, vaultFamilyId: saved.id, vaultFamilyRevision: saved.revision ?? 1,
                            heirs: mergeVaultPeople(group.heirs, saved, caseAgeDate(record), (person, index) =>
                              personToCampHeir(person, { index, rtName: group.deceasedRtName, asOf: caseAgeDate(record) })),
                          }))}
                          onKeep={saved => void saveVaultLink(rtGroup.id, saved.id, saved.revision)} />
                        <HeirEntryHeader screen="column2" onAdd={deceased => handleAddDirectHeir(rtGroup.id, deceased)}
                          onQuickAdd={kind => handleQuickAdd(rtGroup, kind)} deceasedSex={groupSex(rtGroup)}
                          onDeceasedSex={sex => handleDeceasedSex(rtGroup.id, sex)} />
                        {orderHeirCards<Column2CampHeir>(rtGroup.heirs).map(({ member, level }) =>
                          renderHeirEditorNode(rtGroup.id, rtGroup.heirs, member, level))}
                      </div>
                      </>}
                    </div>
                  );
                })}
              </div>

              {/* Bottom Add Another RT shortcut */}
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  disabled={Boolean(record.bhulekhTenants)}
                    onClick={handleAddDeceasedRtGroup}
                  className="px-4 py-2 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/50 hover:bg-indigo-50 text-indigo-800 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Another Deceased RT to this Khata</span>
                </button>
              </div>
            </div>
            )}

            {/* Section 3: Witness & Enquiry Notes (Information Only — Signatures deferred to Annexure-III) */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-5">
              <div className="border-b border-slate-200 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    03. Witness &amp; Officer Information (Optional)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Signatures will be taken later during Annexure-III. Record witness names/villages or camp notes here if helpful.
                  </p>
                </div>
              </div>

              {/* Witnesses Info (No Signature Pads) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Witness Names &amp; Village (ସାକ୍ଷୀଙ୍କ ନାମ ଓ ଠିକଣା)
                  </h4>
                  <button
                    type="button"
                    onClick={() => addSignatureSlot('WITNESS')}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Witness</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {record.witnessSignatures.map((w, idx) => (
                    <div key={w.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">
                          Witness #{idx + 1} (ସାକ୍ଷୀ {idx + 1})
                        </span>
                        {record.witnessSignatures.length > 2 && (
                          <button
                            type="button"
                            onClick={() => removeSignatureSlot('witnessSignatures', w.id)}
                            className="p-1 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <input
                          type="text"
                          value={w.signerName}
                          onChange={(e) =>
                            updateSignatureList('witnessSignatures', w.id, { signerName: e.target.value })
                          }
                          placeholder="Witness Name"
                          className="px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold"
                        />
                        <input
                          type="text"
                          value={w.address || ''}
                          onChange={(e) =>
                            updateSignatureList('witnessSignatures', w.id, { address: e.target.value })
                          }
                          placeholder="Village / Address"
                          className="px-3 py-2 bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Revenue Inspector Info */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-slate-200 text-xs">
                <div className="space-y-2">
                  <label className="block font-bold text-slate-800 uppercase tracking-wider">
                    Revenue Inspector Details (ରାଜସ୍ୱ ନିରୀକ୍ଷକ)
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={record.riName}
                      onChange={(e) => setRecord({ ...record, riName: e.target.value })}
                      placeholder="Revenue Inspector Name"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg font-semibold text-sm"
                    />
                    <input
                      type="text"
                      value={record.riCircle}
                    readOnly={Boolean(record.bhulekhTenants)}
                      onChange={(e) => setRecord({ ...record, riCircle: e.target.value })}
                      placeholder="RI Circle"
                      className="px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <StepFooter language={language}
              middle={<button type="button" onClick={() => handleSaveRecord()}
                className="px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5">
                <Save className="w-4 h-4" /><span>Save Progress</span>
              </button>}
              next={{ label: 'Save & preview Annexure-II', disabled: !campTenantsReviewed, reason: 'Mark each Bhulekh tenant as alive or deceased first.',
                onClick: async () => { if (await handleSaveRecord(undefined, true)) setActiveTab('print'); } }} />
          </div>
        )}

        {/* ==================== TAB 2: OFFICIAL A4 ANNEXURE-II PRINT VIEW ==================== */}
        {activeTab === 'print' && (
          <div className="case-report space-y-5 print:space-y-0">
            {user && <div className="print:hidden">
              {record.completedAt ? <p className="text-sm text-emerald-800">{language === 'or' ? 'କ୍ୟାମ୍ପ ତଦନ୍ତ ସମ୍ପୂର୍ଣ୍ଣ' : 'Camp enquiry completed'}</p> :
                <button type="button" className="rounded-lg bg-emerald-900 px-3 py-2 text-sm text-white"
                  onClick={() => void handleSaveRecord(record.status === 'Draft' ? undefined : record.status, true, true)}>
                  {language === 'or' ? 'କ୍ୟାମ୍ପ ତଦନ୍ତ ସମ୍ପୂର୍ଣ୍ଣ କରନ୍ତୁ' : 'Mark camp enquiry complete'}
                </button>}
            </div>}
            {/* Annexure-II takes no issue number; one given earlier stays printable as issued. */}
            {annexureIssue.entry || annexureIssue.legacy
              ? <ReportPreviewAction targetId="column2-camp-annexure2-print" language={language} workspace="column-2-camp" caseId={record.id}
                subject={`Column 2 camp report · ${record.mouza ?? ''}`} />
              : <ReportPreviewAction targetId="column2-camp-annexure2-print" language={language} />}

            {livingHeirs.length > 0 && !contactCoverage.hasAtLeastOneContact && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 print:hidden">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Capture 10-digit Mobile &amp; 12-digit Aadhaar for at least one living heir in Tab 1 before Annexure-III entry.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('collect')}
                  className="px-2.5 py-1 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  Add Mobile / Aadhaar
                </button>
              </div>
            )}

            {/* A4 PRINTABLE ANNEXURE-II DOCUMENT */}
            <div
              id="column2-camp-annexure2-print" data-report-source
              className="bg-white text-slate-950 font-serif p-6 sm:p-10 mx-auto max-w-[210mm] border border-slate-200 print:border-none print:p-0 print:max-w-none space-y-4"
            >
              {/* Top Right Label */}
              <div className="flex items-baseline justify-between gap-3 font-sans text-sm">
                <span data-partial-tag className="text-xs font-semibold">{partialTag}</span>
                <span className="font-bold tracking-wide">Annexure-II</span>
              </div>

              {/* Main Odia Title */}
              <div className="text-center border-b-2 border-slate-900 pb-2">
                <h1 className="text-base sm:text-lg font-bold text-slate-950">
                  ମୌଜା : {record.mouza || '________'}, ଖାତା ନଂ : {record.khataNo || '____'} &nbsp;&nbsp; ମୃତ ରୟତଙ୍କ ବଂଶାବଳୀ ବୃକ୍ଷର ତଦନ୍ତ ବିବରଣୀ
                </h1>
              </div>

              {/* Items 1 to 5 Table (clean unboxed layout matching sample Annexure-II) */}
              <div className="space-y-1.5 text-xs sm:text-sm pt-1">
                <div className="grid grid-cols-12 gap-2 items-baseline">
                  <span className="col-span-4 font-bold">୧. ତଦନ୍ତ ସ୍ଥାନ ଓ ତାରିଖ</span>
                  <span className="col-span-8 font-sans">
                    : &nbsp;{record.enquiryPlace || '________________'} {formattedDateEn ? `, ତା- ${formattedDateEn}` : ''}
                  </span>
                </div>
                <div className="grid grid-cols-12 gap-2 items-baseline">
                  <span className="col-span-4 font-bold">୨. ମୌଜାର ନାମ</span>
                  <span className="col-span-8 font-semibold">
                    : &nbsp;{record.mouza || '________________'}
                  </span>
                </div>
                <div className="grid grid-cols-12 gap-2 items-baseline">
                  <span className="col-span-4 font-bold">୩. ଖାତା ନଂ</span>
                  <span className="col-span-8 font-sans font-bold tabular-nums">
                    : &nbsp;{record.khataNo || '________'}
                  </span>
                </div>
                <div className="grid grid-cols-12 gap-2 items-baseline">
                  <span className="col-span-4 font-bold">୪. ଜମିର ପରିମାଣ</span>
                  <span className="col-span-8 font-sans font-semibold tabular-nums">
                    : &nbsp;{record.areaAcres || '0.0000'} in acre &nbsp;&nbsp; {record.areaHectares || '0.0000'} in hectare
                  </span>
                </div>
                <div className="grid grid-cols-12 gap-2 items-baseline">
                  <span className="col-span-4 font-bold">୫. ଖାତା ରୟତଙ୍କର ନାମ</span>
                  <span className="col-span-8 leading-snug">
                    : &nbsp;{record.recordedTenantsText || record.deceasedRtName || '________________________________'}
                  </span>
                </div>
              </div>

              {/* Genealogy Tree Section (ବଂଶାବଳୀ ବୃକ୍ଷ) - Supports 1 or Multiple Deceased RTs */}
              <div className="pt-2 space-y-3">
                <div className="font-bold text-xs sm:text-sm underline underline-offset-4">
                  ବଂଶାବଳୀ ବୃକ୍ଷ {rtGroups.length > 1 ? `(${rtGroups.length} ଜଣ ମୃତ ରୟତ)` : ''}
                </div>

                {rtGroups.some((g) => g.noLegalHeir || toTreeNodes(g.heirs).length > 0) ? (
                  <div className="space-y-4">
                    {rtGroups.map((rtGroup, gIdx) => {
                      const nodes = toTreeNodes(rtGroup.heirs);
                      if (!rtGroup.noLegalHeir && nodes.length === 0 && rtGroups.length > 1) return null;
                      return (
                        <div key={rtGroup.id} className="keep-together py-1">
                          {(rtGroups.length > 1 || rtGroup.noLegalHeir) && (
                            <div className="text-xs font-bold text-slate-900 mb-1 border-l-2 border-slate-800 pl-2">
                              {rtGroups.length > 1 ? `${gIdx + 1}. ` : ''}ମୃତ ରୟତ : {rtGroup.deceasedRtName || `Deceased RT #${gIdx + 1}`}
                              {rtGroup.deceasedRtFatherName ? ` (${rtGroup.deceasedRtFatherName})` : ''}
                            </div>
                          )}
                          {rtGroup.noLegalHeir ? <div data-no-heir-print className="border border-slate-700 px-3 py-2 text-xs sm:text-sm">
                            <p className="font-bold">ତଦନ୍ତରେ କୌଣସି ଉତ୍ତରାଧିକାରୀ ମିଳିଲେ ନାହିଁ । (No legal heir found on enquiry.)</p>
                            {rtGroup.noLegalHeirNote?.trim() && <p className="mt-0.5">{rtGroup.noLegalHeirNote.trim()}</p>}
                          </div> : <RevenueLineGenealogyTree
                            rootName={rtGroup.deceasedRtName || 'ମୃତ ଖାତା ରୟତ'}
                            rootSubtitle={rtGroup.deceasedRtFatherName || '(ମୃତ ରୟତ / Deceased)'}
                            nodes={nodes}
                            isPrintVersion={true}
                            maxNodeWidth={175}
                            showGenerationLabels={true}
                          />}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="py-6 text-center text-xs text-slate-400 font-sans italic border border-dashed border-slate-300">
                    Genealogy tree not yet populated.
                  </div>
                )}
              </div>

              {/* Camp Declaration Statement (Exact wording from sample Annexure-II) */}
              <div className="pt-2 space-y-1 text-xs sm:text-sm leading-relaxed keep-together">
                <p>
                  ଖାନା ୨ ସଂଶୋଧନ କ୍ୟାମ୍ପ ରେ ଗ୍ରାମବାସୀ ମାନଙ୍କ ଉପସ୍ଥିତିରେ ତଦନ୍ତ ଅନୁସାରେ ମୃତ ରୟତଙ୍କ ଉପରୋକ୍ତ ବଂଶାବଳୀ ବୃକ୍ଷ ନିର୍ଣ୍ଣୟ କରାଗଲା ।
                </p>
                <p className="font-bold">
                  ( ତଦନ୍ତ ସମୟରେ ଉପସ୍ଥିତ ଉତ୍ତରାଧିକାରୀ ଓ ସାକ୍ଷୀଙ୍କ ସ୍ୱାକ୍ଷର ଓ ଠିକଣା ) । ଉପରୋକ୍ତ ତଥ୍ୟ ଆମ ଜ୍ଞାତ ସାରରେ ସଠିକ ଅଛି ।
                </p>
              </div>

              {/* Signatures Grid (Heirs + Witnesses 1 & 2) */}
              <div className="pt-2 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-sans">
                {/* Witnesses */}
                <div className="space-y-3">
                  <div className="font-bold text-slate-900 border-b border-slate-300 pb-0.5">
                    ସାକ୍ଷୀଙ୍କ ସ୍ୱାକ୍ଷର ଓ ଠିକଣା (Witnesses):
                  </div>
                  {record.witnessSignatures.map((w, idx) => (
                    <div key={w.id} className="keep-together flex items-end justify-between gap-3 border-b border-dotted border-slate-300 pb-1.5">
                      <div className="min-w-0">
                        <span className="font-bold">{idx === 0 ? '୧.' : idx === 1 ? '୨.' : `${idx + 1}.`}</span>{' '}
                        <span className="font-semibold text-slate-950">{w.signerName || '________________'}</span>
                        {w.address && <span className="block text-[11px] text-slate-700 pl-4">{w.address}</span>}
                      </div>
                      <div className="w-36 h-12 shrink-0 flex items-end justify-center">
                        <span className="text-[10px] text-slate-400 border-b border-slate-400 w-full text-center">
                            Signature
                          </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Present Heirs / Applicant */}
                <div className="space-y-3">
                  <div className="font-bold text-slate-900 border-b border-slate-300 pb-0.5">
                    ଉପସ୍ଥିତ ଉତ୍ତରାଧିକାରୀଙ୍କ ସ୍ୱାକ୍ଷର (Heir / Applicant):
                  </div>
                  {(livingHeirs.some(heir => heir.isApplicant)
                    ? livingHeirs.filter(heir => heir.isApplicant).map(applicant => {
                        return {
                          id: `print-applicant-${applicant.id}`,
                          role: 'HEIR_APPLICANT' as const,
                          signerName: applicant.name,
                          fatherOrHusbandName: applicant.fatherOrHusbandName,
                          address: applicant.address || record.mouza,
                          mobileNumber: applicant.mobileNumber || '',
                        };
                      })
                    : record.heirSignatures
                  ).map((hs, idx) => (
                    <div key={hs.id} className="keep-together flex items-end justify-between gap-3 border-b border-dotted border-slate-300 pb-1.5">
                      <div className="min-w-0">
                        <span className="font-bold">{idx + 1}.</span>{' '}
                        <span className="font-semibold text-slate-950">{hs.signerName || '________________'}</span>
                        <span className="block">{[hs.fatherOrHusbandName, hs.address].filter(Boolean).join(' · ')}</span>
                        {hs.mobileNumber && (
                          <span className="block text-[11px] text-slate-700 font-mono pl-4 tabular-nums">
                            Mob: {hs.mobileNumber}
                          </span>
                        )}
                      </div>
                      <div className="w-36 h-12 shrink-0 flex items-end justify-center">
                        <span className="text-[10px] text-slate-400 border-b border-slate-400 w-full text-center">
                            Signature
                          </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* RI Signature & Seal (Bottom Right) */}
              <div data-ri-signoff className="pt-6 flex justify-end signature-block">
                <div className="text-center w-64 space-y-1">
                  <div data-ri-signature-slot className="h-14 flex items-end justify-center">
                    <div className="w-44 border-b border-slate-400" />
                  </div>
                  {record.riName && (
                    <p className="text-xs font-sans font-bold text-slate-950">{record.riName}</p>
                  )}
                  <p className="text-xs sm:text-sm font-bold text-slate-950">
                    ରାଜସ୍ୱ ନିରୀକ୍ଷକ ଙ୍କ ସ୍ୱାକ୍ଷର ଓ ମୋହର
                  </p>
                  {record.riCircle && (
                    <p className="text-[11px] font-sans text-slate-700">RI Circle: {record.riCircle}</p>
                  )}
                </div>
              </div>
            </div>
            <StepFooter language={language} previous={{ label: 'Field Information', onClick: () => setActiveTab('collect') }}
              next={{ label: 'Route & Annexure-III', onClick: () => setActiveTab('annexure3') }} />
          </div>
        )}

        {/* ==================== TAB 3: ANNEXURE-III ONLINE ENTRY HELPER ==================== */}
        {activeTab === 'annexure3' && (
          <div className="space-y-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Column 2 Correction route
                  </h3>
                  <p className="text-xs text-slate-500">
                    Choose the next step for this Annexure II record.
                  </p>
                </div>

                <p className="text-sm"><strong>Applicants:</strong> {livingHeirs.filter(heir => heir.isApplicant).map(heir => heir.name).join(', ') || 'Select applicants in Annexure II'}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-sm">Khata status
                    <select className="ml-2 rounded border p-2" value={record.correctionRoute ?? (record.annexure3Entered ? 'portal' : '')}
                      onChange={event => { const route = event.target.value as Column2CampRecord['correctionRoute']; if (route) void saveRoute({ correctionRoute: route }); }}>
                      <option value="" disabled>Choose after Annexure II</option>
                      <option value="portal">Available in official portal</option>
                      <option value="offline">Already corrected · Offline Correction</option>
                      <option value="comma">Unavailable · Comma correction required</option>
                    </select>
                  </label>
                  {record.correctionRoute === 'offline' && <div className="w-full space-y-2">
                    {/* Asked only for an offline correction: printed in its field enquiry report. */}
                    <label htmlFor="column2-ri-remarks" className="block text-sm font-semibold text-slate-800">
                      RI remarks (field enquiry report) · ମନ୍ତବ୍ୟ</label>
                    <textarea id="column2-ri-remarks" rows={3} value={record.remarks || ''}
                      onChange={event => setRecord({ ...record, remarks: event.target.value })}
                      placeholder="Your finding and recommendation after the field enquiry."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    {!remarksReady(record) && <p className="text-xs text-amber-800">Enter the RI remarks (more than 5 characters) to prepare the reports.</p>}
                    <button type="button" onClick={handleSendToKhana2}
                      disabled={continuingCorrection || !remarksReady(record)} className="rounded border px-3 py-2 disabled:opacity-50">
                      {continuingCorrection ? 'Opening reports…' : 'Prepare offline correction reports'}
                    </button>
                  </div>}
                  {(record.correctionRoute === 'portal' || (!record.correctionRoute && record.annexure3Entered)) &&
                    <label>Official portal entry date
                      <input type="date" className="ml-2 rounded border p-2" max={dispatchDate()}
                        value={record.portalEntryDate || record.annexure3EnteredAt?.slice(0, 10) || ''}
                        onChange={event => { const date = event.target.value; if (date && date <= dispatchDate()) void saveRoute({
                          correctionRoute: 'portal', portalEntryDate: date, annexure3Entered: true, annexure3EnteredAt: date, status: 'Entered in Annexure-III',
                        }); }} />
                    </label>}
                  {record.correctionRoute === 'comma' && <>
                    <label>Intimation number<input className="ml-2 rounded border p-2" key={record.id}
                      defaultValue={record.commaIntimationNumber} onBlur={event => {
                        if (event.target.value !== (record.commaIntimationNumber ?? '')) void saveRoute({ commaIntimationNumber: event.target.value.trim() });
                      }} /></label>
                    <label>Intimation date<input type="date" className="ml-2 rounded border p-2" max={dispatchDate()}
                      value={record.commaIntimationDate ?? ''} onChange={event => { if (event.target.value <= dispatchDate()) void saveRoute({ commaIntimationDate: event.target.value }); }} /></label>
                    <button className="rounded border px-3 py-2" type="button" onClick={() => void saveRoute({ correctionRoute: 'portal' })}>Corrected and available in portal</button>
                  </>}
                </div>
              </div>

              {/* Quick Copy Metadata Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {[
                  { key: 'mouza', label: 'Mouza', value: record.mouza },
                  { key: 'khata', label: 'Khata No', value: record.khataNo },
                  { key: 'area', label: 'Area (Ac.)', value: record.areaAcres },
                  ...rtGroups.map((g, idx) => ({
                    key: `rt-${g.id}`,
                    label: rtGroups.length > 1 ? `Deceased RT #${idx + 1}` : 'Deceased RT',
                    value: g.deceasedRtName,
                  })),
                ].map((item) => (
                  <div
                    key={item.key}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-500 block">{item.label}</span>
                      <span className="font-bold text-slate-900 truncate block">{item.value || '—'}</span>
                    </div>
                    {item.value && (
                      <button
                        type="button"
                        onClick={() => handleCopyText(item.key, item.value)}
                        className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 shrink-0"
                        title={`Copy ${item.label}`}
                      >
                        {copiedFieldKey === item.key ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Living Heirs Copy Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 w-10">#</th>
                      {rtGroups.length > 1 && <th className="py-2.5 px-3">Deceased RT Branch</th>}
                      <th className="py-2.5 px-3">Heir Name</th>
                      <th className="py-2.5 px-3">Father / Husband</th>
                      <th className="py-2.5 px-3">Relationship</th>
                      <th className="py-2.5 px-3">Mobile No.</th>
                      <th className="py-2.5 px-3">Aadhaar No.</th>
                      <th className="py-2.5 px-3 text-right">Copy Row</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {livingHeirsWithBranch.length === 0 ? (
                      <tr>
                        <td colSpan={rtGroups.length > 1 ? 8 : 7} className="py-6 text-center text-slate-500">
                          No living heirs entered yet. Add heirs in Tab 1.
                        </td>
                      </tr>
                    ) : (
                      livingHeirsWithBranch.map((h, i) => (
                        <tr key={h.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-mono font-bold tabular-nums">{i + 1}</td>
                          {rtGroups.length > 1 && (
                            <td className="py-2.5 px-3 font-medium text-slate-700">{h.rtName}</td>
                          )}
                          <td className="py-2.5 px-3 font-bold text-slate-900">
                            <button
                              type="button"
                              onClick={() => handleCopyText(`name-${h.id}`, h.name)}
                              className="hover:text-blue-700 text-left flex items-center gap-1"
                              title="Click to copy Name"
                            >
                              <span>{h.name}</span>
                              {copiedFieldKey === `name-${h.id}` && (
                                <Check className="w-3 h-3 text-emerald-600" />
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">
                            <button
                              type="button"
                              onClick={() => handleCopyText(`fat-${h.id}`, h.fatherOrHusbandName)}
                              className="hover:text-blue-700 text-left flex items-center gap-1"
                              title="Click to copy Father/Husband Name"
                            >
                              <span>{h.fatherOrHusbandName || '—'}</span>
                              {copiedFieldKey === `fat-${h.id}` && (
                                <Check className="w-3 h-3 text-emerald-600" />
                              )}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{h.relationship}</td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">
                            {h.mobileNumber ? (
                              <button
                                type="button"
                                onClick={() => handleCopyText(`mob-${h.id}`, h.mobileNumber || '')}
                                className="hover:text-blue-700 flex items-center gap-1 font-semibold text-slate-900"
                                title="Click to copy Mobile"
                              >
                                <span>{h.mobileNumber}</span>
                                {copiedFieldKey === `mob-${h.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3 text-slate-400" />
                                )}
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">
                            <AadhaarText value={h.aadhaarNumber} />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  `row-${h.id}`,
                                  `${h.name} | ${h.relationship} | ${h.fatherOrHusbandName} | Mob: ${h.mobileNumber || '-'} | Aadhaar: ${h.aadhaarNumber || '-'}`
                                )
                              }
                              className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700"
                            >
                              {copiedFieldKey === `row-${h.id}` ? 'Copied ✓' : 'Copy All'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <StepFooter language={language} previous={{ label: 'Annexure-II Printout', onClick: () => setActiveTab('print') }} />
          </div>
        )}
      </div>

      {/* Master RT Genealogy Vault Modal */}
      <RtGenealogyVaultModal language={language}
        isOpen={Boolean(vaultTargetRtId)}
        onClose={() => setVaultTargetRtId(null)}
        currentRtName={rtGroups.find((g) => g.id === vaultTargetRtId)?.deceasedRtName || record.deceasedRtName}
        onSelectGenealogy={(saved) => handleApplyVaultGenealogy(saved, vaultTargetRtId || undefined)}
      />

    </div>
  );
};
