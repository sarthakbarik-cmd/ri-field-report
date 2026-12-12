import {
  CaseData,
  CaseStatus,
  RIProfile,
  FarmerVerificationCase,
  LegalHeirEnquiryCase,
  LegalHeirMember,
  LegalHeirWitness,
  DisasterDamageRecord,
  DisasterEventConfig,
  Column2CampRecord,
} from '../types';
import { auth } from '../lib/firebase';
import { generateNextDispatchForModule } from './dispatchNumberService';

const STORAGE_KEY = 'khana2_correction_cases_v1';
const RI_PROFILE_KEY = 'khana2_ri_profile_v1';
const FARMER_STORAGE_KEY = 'farmer_verification_cases_v1';
const LEGAL_HEIR_STORAGE_KEY = 'legal_heir_enquiry_cases_v1';
// Kept only so leftover browser data from the removed OLR module is cleared.
const OLR_STORAGE_KEY = 'olr_19_1c_cases_v1';
// Disaster keys are kept only so old browser copies are cleared on startup and logout.
const DISASTER_STORAGE_KEY = 'disaster_relief_cases_v1';
const DISASTER_DELETED_IDS_KEY = 'disaster_relief_deleted_ids_v1';
const DISASTER_EVENT_CONFIG_KEY = 'disaster_event_config_v1';
const COLUMN_2_CAMP_STORAGE_KEY = 'column_2_camp_annexure2_records_v1';
const RI_SAVED_SIGNATURE_KEY = 'ri_saved_pencil_signature_v1';
const RT_VAULT_KEY = 'offline_rt_genealogies_vault_v2';

// Browser copies of case data belong to one account. Keys carry the signed-in
// uid (or "guest" when signed out) so one officer's cases never appear in, or
// get uploaded to, another account on a shared device.
const USER_SCOPED_KEYS = [
  STORAGE_KEY,
  FARMER_STORAGE_KEY,
  LEGAL_HEIR_STORAGE_KEY,
  OLR_STORAGE_KEY,
  DISASTER_STORAGE_KEY,
  DISASTER_DELETED_IDS_KEY,
  DISASTER_EVENT_CONFIG_KEY,
  COLUMN_2_CAMP_STORAGE_KEY,
  RI_SAVED_SIGNATURE_KEY,
] as const;

function userKey(base: string, uid: string | null = auth.currentUser?.uid ?? null) {
  return `${base}:${uid ?? 'guest'}`;
}

/** Removes the browser copies of one account's case data (cloud data is untouched). */
export function clearUserLocalData(uid: string): void {
  try {
    for (const base of USER_SCOPED_KEYS) localStorage.removeItem(userKey(base, uid));
    localStorage.removeItem(riProfileKey(uid));
    localStorage.removeItem(`${RT_VAULT_KEY}:${uid}`);
  } catch (err) {
    console.error('Failed to clear local case data:', err);
  }
}

/**
 * Removes the old device-wide case stores. They were shared by every account on
 * the browser, and earlier versions uploaded them into whichever account signed in.
 */
export function removeLegacySharedLocalData(): void {
  try {
    for (const base of USER_SCOPED_KEYS) localStorage.removeItem(base);
  } catch (err) {
    console.error('Failed to remove legacy local case data:', err);
  }
}

function riProfileKey(uid: string | null) {
  return uid ? `${RI_PROFILE_KEY}:${uid}` : RI_PROFILE_KEY;
}

export function getRIProfile(uid: string | null = auth.currentUser?.uid ?? null): RIProfile {
  try {
    const raw = localStorage.getItem(riProfileKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...parsed,
        tahasil: parsed.tahasil?.trim() || '',
        district: parsed.district?.trim() ? parsed.district : 'Kendujhar',
      };
    }
  } catch (err) {
    console.error('Failed to load RI profile:', err);
  }
  return {
    riName: '',
    riCircle: '',
    tahasil: '',
    district: 'Kendujhar',
    designation: 'Revenue Inspector',
    officeName: '',
    letterNoPrefix: '',
    phone: '',
  };
}

export function saveRIProfile(profile: RIProfile, uid: string | null = auth.currentUser?.uid ?? null): RIProfile {
  try {
    localStorage.setItem(riProfileKey(uid), JSON.stringify(profile));
  } catch (err) {
    console.error('Failed to save RI profile:', err);
  }
  return profile;
}

export function generateCaseId(tahasil: string, mouza: string, khataNo: string): string {
  const year = new Date().getFullYear();
  const cleanTahasil = (tahasil || 'TAHASIL').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
  const cleanMouza = (mouza || 'MOUZA').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
  const cleanKhata = (khataNo || '0').replace(/[^a-zA-Z0-9]/g, '').slice(0, 6);
  const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();

  return `K2-${year}-${cleanTahasil}-${cleanMouza}-${cleanKhata}-${randomHex}`;
}

// Khana-2 cases live only in Firestore. App.tsx feeds the live Firestore list
// into this in-memory copy so other modules (import lists, dispatch numbering)
// can read it. Nothing is written to browser storage.
let khana2Cases: CaseData[] = [];

export function setKhana2CasesFromCloud(cases: CaseData[]): void {
  khana2Cases = cases;
}

export function getAllCases(): CaseData[] {
  return khana2Cases;
}

export function getCaseById(id: string): CaseData | null {
  return khana2Cases.find((c) => c.id === id) || null;
}

export function createNewEmptyCase(): CaseData {
  const now = new Date().toISOString();
  const riProfile = getRIProfile();
  const dispatch = generateNextDispatchForModule('COL');
  return {
    id: `K2-${dispatch.year}-${dispatch.caseNo.replace(/\//g, '-')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
    caseNo: dispatch.caseNo,
    status: 'Draft',
    createdAt: now,
    updatedAt: now,
    rorDocument: {
      district: riProfile.district || 'Kendujhar',
      tahasil: riProfile.tahasil || 'Champua',
      mouza: '',
      village: '',
      thana: '',
      khataNumber: '',
      totalRakba: '',
      sourceFileName: '',
      pageCount: 1,
    },
    recordedTenants: [],
    plots: [],
    remarks: '',
    uncertainFields: [],
    selectedRTIds: [],
    applicantName: '',
    applicantFather: '',
    applicantRelation: 'Son',
    applicantPhone: '',
    alternatePhone: '',
    applicantAddress: '',
    offlineCorrections: [],
    verification: {
      place: '',
      date: new Date().toISOString().split('T')[0],
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      caseCreatedAt: now,
      witnesses: [],
      riRemarks: '',
      riName: riProfile.riName || '',
      riCircle: riProfile.riCircle || '',
      letterNo: dispatch.letterNo,
    },
  };
}

// ==================== FARMER VERIFICATION STORAGE HELPERS ====================
// PPAS cases live only in Firestore. Screens that load them from the cloud put
// the list here so dispatch numbering can read it. Nothing is written to the browser.
let farmerCases: FarmerVerificationCase[] = [];

export function setFarmerCasesFromCloud(cases: FarmerVerificationCase[]): void {
  farmerCases = cases;
}

export function getAllFarmerCases(): FarmerVerificationCase[] {
  return farmerCases;
}

export function createNewEmptyFarmerCase(): FarmerVerificationCase {
  const now = new Date().toISOString();
  const riProfile = getRIProfile();
  const dispatch = generateNextDispatchForModule('FR');
  return {
    id: `FARMER-${dispatch.year}-${dispatch.caseNo.replace(/\//g, '-')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
    caseNo: dispatch.caseNo,
    status: 'Draft',
    createdAt: now,
    updatedAt: now,
    applicantName: '',
    applicantFatherHusband: '',
    applicantPhone: '',
    applicantAadhaar: '',
    applicantAddress: '',
    district: riProfile.district || 'Kendujhar',
    tahasil: riProfile.tahasil || 'Champua',
    riCircle: riProfile.riCircle || '',
    mouza: '',
    village: '',
    khataNo: '',
    plotNos: '',
    totalLandAreaAcres: 0,
    totalLandAreaDecimals: 0,
    isMultiRtKhata: false,
    totalKhataAreaAcres: 0,
    totalKhataAreaDecimals: 0,
    coTenants: [],
    selectedRtId: '',
    selectedRtShareFraction: '',
    recordedTenantName: '',
    recordedTenantFather: '',
    heirs: [],
    enquiryPlace: '',
    enquiryDate: new Date().toISOString().split('T')[0],
    riName: riProfile.riName || '',
    riCircleOffice: riProfile.officeName || (riProfile.riCircle ? `Office of the Revenue Inspector, ${riProfile.riCircle}` : ''),
    riRemarks: '',
    letterNo: dispatch.letterNo,
  };
}

// ==================== LEGAL HEIR CERTIFICATE ENQUIRY HELPERS ====================

// Legal Heir cases live only in Firestore. Screens that load them from the cloud
// put the list here so dispatch numbering can read it. Nothing is written to the browser.
let legalHeirCases: LegalHeirEnquiryCase[] = [];

export function setLegalHeirCasesFromCloud(cases: LegalHeirEnquiryCase[]): void {
  legalHeirCases = cases;
}

export function getAllLegalHeirCases(): LegalHeirEnquiryCase[] {
  return legalHeirCases;
}

export function createNewEmptyLegalHeirCase(): LegalHeirEnquiryCase {
  const profile = getRIProfile();
  const now = new Date().toISOString();
  const dispatch = generateNextDispatchForModule('LHC');

  return {
    id: `LH-${dispatch.year}-${dispatch.caseNo.replace(/\//g, '-')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
    caseNo: dispatch.caseNo,
    caseYear: dispatch.year.toString(),
    letterNo: dispatch.letterNo,
    status: 'Draft',
    createdAt: now,
    updatedAt: now,

    // Jurisdiction
    district: profile.district || 'କେନ୍ଦୁଝର (Kendujhar)',
    tahasil: profile.tahasil || 'ଚମ୍ପୁଆ (Champua)',
    riCircle: profile.riCircle || 'ଚିମିଳା (Chimila)',
    officeName: profile.officeName || 'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ କାର୍ଯ୍ୟାଳୟ',

    // 1. Details of Applicant
    applicantName: '',
    applicantFatherHusband: '',
    applicantRelationshipToDeceased: 'ପୁଅ',
    applicantAddress: '',
    applicantVillage: '',
    applicantPhone: '',
    applicantAadhaar: '',

    // 2. Death Certificate Verification
    deceasedName: '',
    deceasedFatherHusband: '',
    deathCertRegdNo: '',
    dateOfDeath: '',
    placeOfDeath: '',

    // 3. ROR Verification
    isRorApplicable: true,
    mouza: '',
    khataNo: '',
    plotNo: '',
    totalArea: '',
    recordedTenantName: '',

    // 4. Genealogy Tree
    genealogyTree: [],

    // 5. Legal Heirs Table
    legalHeirs: [],

    // 6. Remark
    statutoryRemark: '',

    // 7. Local Witnesses (default 3 empty rows)
    witnesses: [
      { id: 'w-1', slNo: 1, name: '', fatherName: '', aadhaarNo: '' },
      { id: 'w-2', slNo: 2, name: '', fatherName: '', aadhaarNo: '' },
      { id: 'w-3', slNo: 3, name: '', fatherName: '', aadhaarNo: '' },
    ],

    // 8. Sign-off
    riName: profile.riName || '',
    riCircleName: profile.riCircle || 'CHIMILA',
    enquiryDate: new Date().toISOString().split('T')[0],
    enquiryPlace: profile.riCircle || '',
  };
}

// ==================== DISASTER RELIEF & HOUSE DAMAGE STORAGE ====================

// Disaster damage records live only in Firestore (users/{uid}/disaster_records).

export function createNewEmptyDisasterRecord(slNo: number = 1): DisasterDamageRecord {
  const now = new Date().toISOString();
  return {
    id: `dis-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
    slNo,
    village: '',
    gp: '',
    name: '',
    fathersName: '',
    useOfHouse: 'LIVING ROOM',
    typeOfHouse: 'KUTCHA',
    damagePercentage: '50%',
    mobileNumber: '',
    acNo: '',
    ifscCode: '',
    bankName: '',
    polythene: 'NO',
    polytheneCount: 0,
    financialAssistance: 'NO',
    status: 'Pending Verification',
    sourceOfInfo: 'WHATSAPP',
    images: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Report header for the house-damage register, taken from the RI Profile. */
export function getDisasterEventConfig(): DisasterEventConfig {
  const profile = getRIProfile();
  return {
    id: 'event-current',
    eventName: 'House Damage & Relief Verification Register',
    district: profile.district || 'Kendujhar',
    tahasil: profile.tahasil || 'Champua',
    riCircle: profile.riCircle || '',
    reportDate: new Date().toISOString().split('T')[0],
    officerName: profile.riName || '',
    officerDesignation: profile.designation || 'Revenue Inspector',
  };
}

// ==================== COLUMN 2 CAMP (ANNEXURE-II) STORAGE HELPERS ====================

export function getAllColumn2CampRecords(): Column2CampRecord[] {
  try {
    const raw = localStorage.getItem(userKey(COLUMN_2_CAMP_STORAGE_KEY));
    if (!raw) return [];
    const parsed: Column2CampRecord[] = JSON.parse(raw);
    return parsed.sort(
      (a, b) => new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
    );
  } catch (err) {
    console.error('Failed to load Column 2 Camp records from localStorage:', err);
    return [];
  }
}

export function getColumn2CampRecordById(id: string): Column2CampRecord | null {
  return getAllColumn2CampRecords().find((r) => r.id === id) || null;
}

export function saveColumn2CampRecord(record: Column2CampRecord): Column2CampRecord {
  const records = getAllColumn2CampRecords();
  const updated: Column2CampRecord = {
    ...record,
    updatedAt: new Date().toISOString(),
  };

  const idx = records.findIndex((r) => r.id === record.id);
  if (idx >= 0) {
    records[idx] = updated;
  } else {
    records.unshift(updated);
  }

  try {
    localStorage.setItem(userKey(COLUMN_2_CAMP_STORAGE_KEY), JSON.stringify(records));
  } catch (err) {
    console.error('Failed to save Column 2 Camp record:', err);
  }
  return updated;
}

export function deleteColumn2CampRecord(id: string): void {
  try {
    const filtered = getAllColumn2CampRecords().filter((r) => r.id !== id);
    localStorage.setItem(userKey(COLUMN_2_CAMP_STORAGE_KEY), JSON.stringify(filtered));
  } catch (err) {
    console.error('Failed to delete Column 2 Camp record:', err);
  }
}

export function getSavedRISignature(): string {
  try {
    return localStorage.getItem(userKey(RI_SAVED_SIGNATURE_KEY)) || '';
  } catch {
    return '';
  }
}

export function saveRISignature(dataUrl: string): void {
  try {
    if (dataUrl) {
      localStorage.setItem(userKey(RI_SAVED_SIGNATURE_KEY), dataUrl);
    } else {
      localStorage.removeItem(userKey(RI_SAVED_SIGNATURE_KEY));
    }
  } catch (err) {
    console.error('Failed to save RI signature:', err);
  }
}

export function createNewEmptyColumn2CampRecord(): Column2CampRecord {
  const profile = getRIProfile();
  const now = new Date().toISOString();
  const dispatch = generateNextDispatchForModule('CAMP');

  return {
    id: `CAMP-${dispatch.year}-${dispatch.caseNo.replace(/\//g, '-')}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
    recordNo: dispatch.caseNo,
    status: 'Draft',
    createdAt: now,
    updatedAt: now,

    enquiryPlace: profile.riCircle || '',
    enquiryDate: new Date().toISOString().split('T')[0],
    district: profile.district || 'Kendujhar',
    tahasil: profile.tahasil || 'Champua',
    riCircle: profile.riCircle || '',
    mouza: '',
    khataNo: '',
    areaAcres: '',
    areaHectares: '',
    recordedTenantsText: '',
    deceasedRtName: '',
    deceasedRtFatherName: '',
    rtResidence: '',
    deceasedRtEntries: [
      {
        id: `rtg-${Date.now()}`,
        slNo: 1,
        deceasedRtName: '',
        deceasedRtFatherName: '',
        heirs: [],
      },
    ],

    heirs: [],

    heirSignatures: [
      {
        id: `hsig-${Date.now()}`,
        role: 'HEIR_APPLICANT',
        signerName: '',
        fatherOrHusbandName: '',
        address: '',
        mobileNumber: '',
        signatureDataUrl: '',
      },
    ],
    witnessSignatures: [
      {
        id: `wsig-1-${Date.now()}`,
        role: 'WITNESS',
        signerName: '',
        fatherOrHusbandName: '',
        address: '',
        mobileNumber: '',
        signatureDataUrl: '',
      },
      {
        id: `wsig-2-${Date.now() + 1}`,
        role: 'WITNESS',
        signerName: '',
        fatherOrHusbandName: '',
        address: '',
        mobileNumber: '',
        signatureDataUrl: '',
      },
    ],
    riSignatureDataUrl: '',
    riName: profile.riName || '',
    riDesignation: profile.designation || 'Revenue Inspector',
    riSignedAt: undefined,

    annexure3Entered: false,
    remarks: '',
  };
}

