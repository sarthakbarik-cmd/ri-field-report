/**
 * Types for Offline Khana-2 Correction Reporting System
 * Odisha Revenue & Disaster Management Department
 */

export type ModuleType =
  | 'HOME'
  | 'WORK_DESK'
  | 'LETTERS'
  | 'CERTIFICATE_FORWARDING'
  | 'LRMS_MUTATION'
  | 'KHANA_2'
  | 'FARMER_VERIFICATION'
  | 'LEGAL_HEIR_ENQUIRY'
  | 'DISASTER_MANAGEMENT'
  | 'COLUMN_2_CAMP'
  | 'DISPATCH'
  | 'ENCROACHMENT'
  | 'DEMARCATION'
  | 'LAND_SEARCH';

export interface RIJurisdiction {
  districtCode: string;
  tahasilCode: string;
  circleCode: string;
  villages: { code: string; name: string }[];
  verifiedAt: number;
}

export interface UserProfile {
  riNameOdia?: string;
  riCircleOdia?: string;
  tahasilOdia?: string;
  districtOdia?: string;
  interfaceLanguage?: 'or' | 'en';
  jurisdiction?: RIJurisdiction;
  uid: string;
  name: string;
  email: string;
  photoURL?: string;
  role: 'RI' | 'AMIN' | 'TAHASILDAR' | 'STAFF' | 'CITIZEN';
  tahasil: string;
  riCircle: string;
  district?: string;
  designation?: string;
  officeName?: string;
  letterNoPrefix?: string;
  phone?: string;
  /** Workspace ids in the order this RI chose for Home and the header menu; empty or missing means the default. */
  workspaceOrder?: string[];
  /** Heir details shown on each heir screen and its prints, where the RI changed the default (see utils/heirFields.ts). */
  heirFields?: Record<string, Record<string, boolean>>;
  updatedAt: string;
}

export interface RORDocument {
  bhulekhSource?: string;
  sourceTenantsText?: string;
  district: string;
  tahasil: string;
  mouza: string;
  village?: string;
  thana: string;
  khataNumber: string;
  totalRakba: string; // e.g. "Ac. 2.450" or "0.980 Hectares"
  sourceFileName: string;
  pageCount: number;
}

export type TenantVitalStatusValue = 'Alive' | 'Deceased';

export interface RecordedTenantDetails {
  relativeKind?: 'father' | 'husband';
  caste?: string;
  village?: string;
}

export interface RecordedTenant extends RecordedTenantDetails {
  id: string; // unique ID within app
  serialNo: number;
  name: string; // Odia or English name
  fatherOrHusbandName: string;
  status?: string;
  sourcePage: number;
  confidence: number; // 0.0 to 1.0 (or 0-100%)
  isManuallyEdited?: boolean;
  /** Column 2 partial update: this tenant is left out of the current update (kept in the record, needs no status). */
  excludedFromUpdate?: boolean;
}

export interface PlotDetail {
  id: string;
  plotNo: string;
  kisam: string; // Land classification e.g. Sarada, Gharabari, Jalasaya
  area: string; // Rakba e.g. Ac. 0.500
  sourcePage: number;
}

/** Fields every heir screen stores under the same name (see utils/person.ts). */
export interface PersonSharedFields {
  sex?: 'Male' | 'Female';
  /** Year of birth (4 digits). */
  birthYear?: string;
  /** True when the birth year was worked out from a typed age. */
  birthYearApprox?: boolean;
  /** For a deceased member: year of death (4 digits). */
  deathYear?: string;
  remarks?: string;
}

/** The one person record exchanged between modules and kept in the RT Vault. */
export interface PersonRecord extends PersonSharedFields {
  id: string;
  slNo?: number;
  name: string;
  relationship: string;
  fatherOrHusbandName?: string;
  parentHeirId?: string;
  proofReference?: string;
  statusVerified?: boolean;
  isDeceased: boolean;
  isApplicant?: boolean;
  isPrimaryContact?: boolean;
  maritalStatus?: string;
  /** The age on the date the record was saved; prints work it out from birthYear. */
  age?: number | string;
  phone?: string;
  /** The full Aadhaar number (prints show the last 4 digits only). */
  aadhaarNo?: string;
  address?: string;
}

export interface LegalHeir extends PersonSharedFields {
  maritalStatus?: string;
  isApplicant?: boolean;
  isPrimaryContact?: boolean;
  id: string;
  slNo: number;
  name: string;
  firstName?: string;
  lastName?: string;
  fatherOrHusbandName: string;
  relationship:
    | 'Son'
    | 'Daughter'
    | 'Wife'
    | 'Widow'
    | 'Husband'
    | 'Daughter-in-law'
    | 'Son-in-law'
    | 'Grandson'
    | 'Granddaughter'
    | 'Granddaughter-in-law'
    | 'Great-Grandson'
    | 'Great-Granddaughter'
    | 'Great-Granddaughter-in-law'
    | 'Mother'
    | 'Father'
    | 'Brother'
    | 'Sister'
    | 'Other';
  relationshipOther?: string;
  parentHeirId?: string; // Optional parent/spouse heir ID for multi-generational lineage (e.g. ID of the deceased son)
  parentHeirName?: string; // Name of intermediate deceased parent for quick label formatting
  isDeceased?: boolean; // True if this node is an intermediate pre-deceased son/daughter (shown in genealogy tree as Late / ସ୍ୱର୍ଗତ)
  deathYearOrDetails?: string; // e.g. "Died in 2018" or "Pre-deceased"
  isClaimantLegalHeir?: boolean; // False if only an intermediate deceased node for genealogy tree; True if living heir to be substituted into Khana-2 (default true if not isDeceased)
  age?: number | string;
  phone?: string; // Mobile number of the legal heir
  aadhaarNo?: string; // Optional Aadhaar number of the legal heir
  address: string;
  remarks?: string;
}

// ==================== MASTER RT GENEALOGY VAULT / REGISTRY ====================
export interface CampFamilySource {
  caseId: string;
  tenantId: string;
}

export interface SavedRtGenealogy {
  sourceCampFamily?: CampFamilySource;
  sourceCaseId?: string;
  sourceTenantId?: string;
  id: string; // Unique identifier / slug
  matchKey: string; // Normalized key for searching (e.g. "rama_chandra_jena__late_balaram_jena")
  rtName: string;
  rtFatherOrHusbandName: string;
  mouza?: string;
  village?: string;
  tahasil?: string;
  district?: string;
  heirs: PersonRecord[];
  totalHeirsCount: number;
  livingHeirsCount: number;
  sourceModule: 'KHANA_2' | 'PPAS' | 'LEGAL_HEIR_ENQUIRY' | 'COLUMN_2_CAMP' | 'MANUAL';
  createdAt: string;
  updatedAt: string;
  /** Increases on every save; earlier versions are kept under rtGenealogies/{id}/versions. */
  revision?: number;
  /** Every case that has saved or reused this family. */
  sources?: VaultFamilySource[];
  /** Set when an officer merged this family into another. It is hidden, not deleted, and the merge can be undone. */
  mergedInto?: string;
  mergedAt?: string;
  /** Families merged into this one. */
  mergedFrom?: string[];
}

export interface VaultFamilySource {
  module: SavedRtGenealogy['sourceModule'];
  caseId: string;
  tenantId?: string;
  at: string;
}

export interface OfflineCorrection {
  sourceCampFamily?: CampFamilySource;
  /** The Vault family this correction's heirs were imported from, so saving updates it instead of duplicating it. */
  vaultFamilyId?: string;
  /** The Vault family's version this case last matched (imported or saved), for the "Vault has newer details" prompt. */
  vaultFamilyRevision?: number;
  recordedTenantId: string;
  recordedTenantName: string;
  recordedTenantFatherName: string;
  /** The deceased tenant's sex, for the wife / husband quick-add button. */
  deceasedSex?: 'Male' | 'Female';
  legalHeirs: LegalHeir[];
}

export interface Witness {
  id: string;
  slNo: number;
  name: string;
  fatherName: string;
  phone?: string; // Optional mobile number of witness
  address?: string;
  signatureStatus?: 'Signed' | 'Thumb Impression' | 'Pending';
}

export interface RIProfile {
  riNameOdia?: string;
  riCircleOdia?: string;
  tahasilOdia?: string;
  districtOdia?: string;
  jurisdiction?: RIJurisdiction;
  riName: string;
  riCircle: string;
  tahasil?: string;
  district?: string;
  designation?: string;
  officeName?: string;
  letterNoPrefix?: string;
  phone?: string;
}

export interface FieldVerification {
  place: string; // Mouza/Village
  date: string; // YYYY-MM-DD
  time: string; // HH:MM AM/PM
  caseCreatedAt: string; // ISO string
  verificationCompletedAt?: string; // ISO string
  witnesses: Witness[];
  riRemarks: string;
  riName?: string; // Revenue Inspector Name
  riCircle?: string; // RI Circle / Office Name
  letterNo?: string; // Official Ref Letter No (e.g. 124/RI)
}

export type CaseStatus = 'Draft' | 'Verification Pending' | 'Completed';

export interface CaseData {
  /** When the RI settled differences between this case and its Column 2 record (cases made before reports were built from Column 2). */
  campSyncedAt?: string;
  completedAt?: string;
  sourceCampRecordId?: string;
  sourceAnnexureII?: Pick<Column2CampRecord, 'enquiryPlace' | 'enquiryDate' | 'recordedTenantsText' | 'heirSignatures' | 'witnessSignatures' | 'riSignatureDataUrl'>;
  id: string; // Case ID: K2-YYYY-TAHASIL-MOUZA-KHATA-RANDOM
  caseNo?: string; // Standardized case no: e.g. COL2/2026/01
  userId?: string;
  status: CaseStatus;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  
  // PDF Data
  pdfBase64?: string; // Original uploaded PDF base64 or blob URL
  pdfFileName?: string;
  
  // ROR Data
  rorDocument: RORDocument;
  recordedTenants: RecordedTenant[];
  plots: PlotDetail[];
  remarks: string;
  uncertainFields: string[];
  
  // Selected RTs for offline Khana-2 update
  selectedRTIds: string[]; // RT ids requiring offline correction
  
  // Applicant & Contact Details (for reaching applicant / deceased person's representative)
  applicantName?: string;
  applicantFather?: string;
  applicantRelation?: string; // Relationship with deceased RT, e.g. Son, Daughter, Wife, Grandson
  applicantPhone?: string; // Primary mobile number of applicant / family representative
  alternatePhone?: string; // Alternate / WhatsApp contact number
  applicantAddress?: string;

  // Corrections per selected RT
  offlineCorrections: OfflineCorrection[];
  
  // Verification details
  verification: FieldVerification;
  
  // Raw AI log
  aiExtractionLog?: {
    timestamp: string;
    modelUsed: string;
    rawResponseJson: string;
    promptTokenCount?: number;
    uncertainFieldsCount: number;
  };
}

export interface RORExtractionResult {
  document: {
    district: string;
    tahasil: string;
    mouza: string;
    village: string;
    thana: string;
    khataNumber: string;
    totalRakba: string;
    sourceFileName: string;
    pageCount: number;
  };
  recordedTenants: {
    serialNo: number;
    name: string;
    fatherOrHusbandName: string;
    status: string;
    sourcePage: number;
    confidence: number;
  }[];
  plots: {
    plotNo: string;
    kisam: string;
    area: string;
    sourcePage: number;
  }[];
  remarks: string;
  uncertainFields: string[];
}

// ==================== FARMER VERIFICATION & LAND SHARE (PPAS) TYPES ====================
export interface FarmerHeirNode extends PersonSharedFields {
  maritalStatus?: string;
  isPrimaryContact?: boolean;
  id: string;
  name: string;
  relationship:
    | 'Son'
    | 'Daughter'
    | 'Wife'
    | 'Widow'
    | 'Husband'
    | 'Daughter-in-law'
    | 'Son-in-law'
    | 'Grandson'
    | 'Granddaughter'
    | 'Granddaughter-in-law'
    | 'Great-Grandson'
    | 'Great-Granddaughter'
    | 'Great-Granddaughter-in-law'
    | 'Mother'
    | 'Father'
    | 'Brother'
    | 'Sister'
    | 'Other';
  fatherOrHusbandName?: string;
  parentHeirId?: string; // Links to parent node in genealogy tree (e.g. deceased son)
  isDeceased: boolean;
  isApplicant: boolean;
  calculatedFraction?: string; // e.g. "1/2", "1/4", "1/6"
  calculatedAreaAcres?: number; // e.g. 0.500
  calculatedAreaDecimals?: number; // e.g. 50.0
  age?: number | string;
  phone?: string; // Mobile number of the co-sharer / heir
  /** Full Aadhaar number, carried from the RT Vault (prints mask it). */
  aadhaarNo?: string;
  address?: string;
}

export interface RecordedTenantBranch extends RecordedTenantDetails {
  vitalStatus?: TenantVitalStatusValue;
  id: string;
  name: string;
  fatherOrHusbandName?: string;
  shareFraction?: string; // e.g. "1/3", "1/2", "1/4"
  customFractionNumerator?: number;
  customFractionDenominator?: number;
  shareAcres: number;
  shareDecimals: number;
  isSubjectRT: boolean; // Indicates if this branch is the active one under verification in the current case
}

export interface FarmerVerificationCase {
  /** The Vault family imported into this case, so saving updates it instead of duplicating it. */
  vaultFamilyId?: string;
  /** The Vault family's version this case last matched (imported or saved), for the "Vault has newer details" prompt. */
  vaultFamilyRevision?: number;
  bhulekhSource?: string;
  bhulekhTenantsText?: string;
  id: string;
  caseNo?: string; // Standardized case no: e.g. PPAS/2026/01
  userId?: string;
  status: 'Draft' | 'Enquiry Completed' | 'Report Generated';
  createdAt: string;
  updatedAt: string;

  // Applicant Particulars
  applicantName: string;
  applicantFatherHusband: string;
  applicantPhone?: string;
  applicantAadhaar?: string;
  applicantAddress: string;

  // Land / Khata Particulars
  district: string;
  tahasil: string;
  riCircle: string;
  mouza: string;
  village?: string;
  khataNo: string;
  plotNos: string;
  totalLandAreaAcres: number; // e.g. 3.600 (Khata total area)
  totalLandAreaDecimals?: number; // e.g. 360.00
  
  // Multi-RT Support & Area Division
  isMultiRtKhata?: boolean; // When true, multiple RTs exist on this Khata
  totalKhataAreaAcres?: number; // Total Khata Area (e.g. 3.60) before RT division
  totalKhataAreaDecimals?: number; // e.g. 360.0
  coTenants?: RecordedTenantBranch[]; // List of all RTs on this Khata
  selectedRtId?: string; // ID of the specific RT branch being verified
  selectedRtShareFraction?: string; // e.g. "1/3"
  
  // Active Recorded Tenant (RT) info for this case's branch
  recordedTenantName: string;
  recordedTenantFather: string;
  /** The deceased tenant's sex as set by the RI, for the wife / husband quick-add button (for the RT it was set on). */
  recordedTenantSex?: { rtId: string; sex: 'Male' | 'Female' };

  // Co-Sharers & Genealogy Tree (under the Active RT branch)
  heirs: FarmerHeirNode[];

  // Field Verification & RI Details
  enquiryPlace: string;
  enquiryDate: string;
  riName: string;
  riCircleOffice: string;
  riRemarks: string;
  letterNo?: string;
}

// ==================== LEGAL HEIR CERTIFICATE ENQUIRY MODULE TYPES ====================

export interface LegalHeirMember extends PersonSharedFields {
  address?: string;
  isPrimaryContact?: boolean;
  id: string;
  name: string;
  age: string | number;
  relationship: string; // e.g. 'ପୁଅ' | 'ଝିଅ' | 'ସ୍ତ୍ରୀ' | 'ସ୍ୱାମୀ' | 'ବୋହୂ' | 'ନାତି' | 'ନାତୁଣୀ' | 'ମା'
  maritalStatus: string; // e.g. 'ବିବାହିତ' | 'ଅବିବାହିତ' | 'ବିଧବା' | 'ବିପତ୍ନୀକ'
  livingStatus?: 'Living' | 'Deceased';
  isDeceased?: boolean;
  parentHeirId?: string | null;
  fatherOrHusbandName?: string;
  isApplicant?: boolean;
  /** The full Aadhaar number (shared between modules; prints show the last 4 digits only). */
  aadhaarNo?: string;
  /** Legacy: cases saved 14–15 Dec 2026 kept only the last 4 digits. Cleared once the full number is typed. */
  aadhaarLast4?: string;
  /** Set by the quick-add buttons and used for Hindu Succession Act classes; editable. */
  sex?: 'Male' | 'Female';
  /** For a relative the relationship list does not cover: the class the RI chose (agnate, cognate, ...). */
  successionClass?: string;
  phone?: string;
  remarks?: string;
}

export interface LegalHeirWitness {
  id: string;
  slNo: number;
  name: string;
  fatherName: string;
  /** The full Aadhaar number (prints show the last 4 digits only). */
  aadhaarNo?: string;
  /** Legacy: cases saved 14–15 Dec 2026 kept only the last 4 digits. Cleared once the full number is typed. */
  aadhaarLast4?: string;
  address?: string;
}

/** Personal law the heirs are arranged by. */
export type DeceasedReligion = 'Hindu' | 'ScheduledTribe' | 'Muslim' | 'Christian' | 'Parsi' | 'Other';

/** How the RI checked the death certificate against the official Civil Registration System. */
export interface DeathCertificateCheck {
  method: 'crs-qr' | 'manual';
  /** The official CRS link read from the certificate's QR code. */
  crsUrl?: string;
  nameMatches?: boolean;
  dateMatches?: boolean;
  regdNoMatches?: boolean;
  /** For a manual check: how it was done (old certificate without a QR, registrar's register, ...). */
  note?: string;
  checkedOn: string;
}

export interface LegalHeirEnquiryCase {
  /** The Vault family imported into this case, so saving updates it instead of duplicating it. */
  vaultFamilyId?: string;
  /** The Vault family's version this case last matched (imported or saved), for the "Vault has newer details" prompt. */
  vaultFamilyRevision?: number;
  onlineApplicationReference?: string;
  id: string;
  userId?: string;
  caseNo: string; // Misc Case / Application No. (e.g. 1233/2025)
  caseYear: string;
  status: 'Draft' | 'Report Generated' | 'Submitted';
  createdAt: string;
  updatedAt: string;
  reportCompletedAt?: string;

  // Jurisdiction & Office
  district: string;
  tahasil: string;
  riCircle: string;
  officeName?: string;

  // 1. Details of Applicant
  applicantName: string;
  applicantFatherHusband: string;
  applicantRelationshipToDeceased: string; // e.g. ପୁଅ, ଝିଅ, ସ୍ତ୍ରୀ
  applicantAddress: string;
  applicantVillage: string;
  applicantPhone: string; // Required / requested mobile number
  /** The applicant's full Aadhaar number (prints show the last 4 digits only). */
  applicantAadhaar?: string;
  /** Legacy: cases saved 14–15 Dec 2026 kept only the last 4 digits of applicantAadhaar. */
  applicantAadhaarLast4?: string;

  // 2. Death Certificate Verification
  deceasedName: string;
  deceasedGender?: 'Male' | 'Female';
  deceasedReligion?: DeceasedReligion;
  deathCertCheck?: DeathCertificateCheck;
  deceasedFatherHusband: string;
  deathCertRegdNo: string; // e.g. ୧୨୩୩/୨୦୨୫
  dateOfDeath: string; // e.g. ୦୩-୦୭-୨୦୨୫ or 2025-07-03
  placeOfDeath?: string; // e.g. ଶ୍ରୀଧରପୁର (ନିଜ ଗୃହ) / ଡାକ୍ତରଖାନା

  // 3. ROR (Land) Verification
  isRorApplicable: boolean;
  bhulekhRorSource?: string;
  bhulekhTenantsText?: string;
  bhulekhReportTenants?: { name: string; relativeName?: string; relativeKind?: 'father' | 'husband' }[];
  selectedRorTenantIndex?: number | null;
  mouza: string;
  khataNo: string;
  plotNo?: string;
  totalArea: string; // e.g. ୦.୬୨ ଏକର
  recordedTenantName: string;

  // 4. Genealogy Tree representation (FarmerHeirNode[] hierarchy)
  genealogyTree: FarmerHeirNode[];

  // 5. Field Enquiry Legal Heirs Table
  legalHeirs: LegalHeirMember[];

  // 6. R.I. Statutory Remark / Recommendation
  statutoryRemark: string;

  // 7. Local Village Witnesses
  witnesses: LegalHeirWitness[];

  // 8. Sign-off / Officer details
  riName: string;
  riCircleName: string;
  enquiryDate: string;
  enquiryPlace?: string;
  letterNo?: string;
}

// ==================== DISASTER MANAGEMENT & HOUSE DAMAGE REPORTING TYPES ====================

export type HouseUseType = 'LIVING ROOM' | 'KITCHEN' | 'COW SHED' | 'STORE ROOM' | 'OTHER';
export type HouseStructureType = 'KUTCHA' | 'PUCCA' | 'ASBESTOS' | 'THATCHED' | 'SEMI-PUCCA';
export type DisasterImageCategory =
  | 'HOUSE_DAMAGE'
  | 'POLYTHENE_DISTRIBUTION'
  | 'AADHAAR_CARD'
  | 'BANK_PASSBOOK'
  | 'OTHER';

export interface DisasterImageAttachment {
  id: string;
  category: DisasterImageCategory;
  originalDataUrl: string;
  watermarkedDataUrl: string;
  caption?: string;
  timestamp: string; // ISO or formatted date
  watermarkText?: string;
  fileName?: string;
}

export interface DisasterDamageRecord {
  id: string;
  userId?: string;
  slNo: number;
  village: string;
  gp?: string;
  name: string;
  fathersName: string;
  useOfHouse: HouseUseType;
  typeOfHouse: HouseStructureType;
  damagePercentage: string; // e.g. "60%", "50%", "70%"
  mobileNumber: string;
  acNo: string;
  ifscCode: string;
  bankName?: string;
  polythene: 'YES' | 'NO';
  polytheneCount?: number;
  financialAssistance: 'YES' | 'NO';
  estimatedLossAmount?: string;
  sourceOfInfo?: 'WHATSAPP' | 'VOICE_CALL' | 'PHYSICAL_VERIFICATION' | 'SARPANCH_LIST' | 'OTHER';
  rawMessageText?: string;
  aadhaarNo?: string;
  status: 'Pending Verification' | 'Verified' | 'Polythene Distributed' | 'Assistance Recommended' | 'Completed';
  images: DisasterImageAttachment[];
  riRemarks?: string;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  verifiedBy?: string;
  completedAt?: string;
}

export interface DisasterEventConfig {
  id: string;
  eventName: string; // e.g. "Heavy Rain Disaster August 2026", "Cyclone Relief 2026"
  district: string;
  tahasil: string;
  riCircle: string;
  reportDate: string;
  officerName: string;
  officerDesignation: string;
  remarks?: string;
}

// ==================== COLUMN 2 CAMP (ANNEXURE-II FIELD COLLECTION) TYPES ====================

export interface Column2CampHeir extends PersonSharedFields {
  maritalStatus?: string;
  isPrimaryContact?: boolean;
  id: string;
  slNo: number;
  name: string;
  fatherOrHusbandName: string;
  relationship:
    | 'Son'
    | 'Daughter'
    | 'Wife'
    | 'Widow'
    | 'Husband'
    | 'Daughter-in-law'
    | 'Son-in-law'
    | 'Grandson'
    | 'Granddaughter'
    | 'Granddaughter-in-law'
    | 'Great-Grandson'
    | 'Great-Granddaughter'
    | 'Great-Granddaughter-in-law'
    | 'Mother'
    | 'Father'
    | 'Brother'
    | 'Sister'
    | 'Other';
  parentHeirId?: string | null;
  isDeceased: boolean;
  isApplicant?: boolean;
  mobileNumber?: string;
  aadhaarNumber?: string;
  address?: string;
  age?: string | number;
  remarks?: string;
}

export interface CampSignatureEntry {
  id: string;
  role: 'HEIR_APPLICANT' | 'WITNESS';
  signerName: string;
  fatherOrHusbandName?: string;
  address?: string;
  mobileNumber?: string;
  signatureDataUrl: string;
  signedAt?: string;
}

export interface Column2CampDeceasedRtGroup {
  id: string;
  slNo: number;
  deceasedRtName: string;
  deceasedRtFatherName: string;
  heirs: Column2CampHeir[];
  /** The Vault family imported into this RT group, so saving updates it instead of duplicating it. */
  vaultFamilyId?: string;
  /** The Vault family's version this case last matched (imported or saved), for the "Vault has newer details" prompt. */
  vaultFamilyRevision?: number;
  /** The deceased tenant's sex, for the wife / husband quick-add button. */
  deceasedSex?: 'Male' | 'Female';
  /** The enquiry found no legal heir of this deceased tenant; the note records how this was found. */
  noLegalHeir?: boolean;
  noLegalHeirNote?: string;
}

export interface Column2CampRecord {
  /** The offline correction case of this record when it is not camp-correction-<id> (a converted old case). */
  offlineCaseId?: string;
  correctionRoute?: 'portal' | 'offline' | 'comma';
  portalEntryDate?: string;
  commaIntimationDate?: string;
  commaIntimationNumber?: string;
  completedAt?: string;
  bhulekhTenants?: RecordedTenant[];
  bhulekhSource?: string;
  bhulekhPlots?: PlotDetail[];
  ppasSource?: { caseId: string; updatedAt: string; plotNos: string; share: string };
  id: string;
  userId?: string;
  recordNo: string; // e.g. CAMP/2026/01
  status: 'Draft' | 'Info Collected' | 'Signed & Verified' | 'Entered in Annexure-III';
  createdAt: string;
  updatedAt: string;

  // Annexure-II Header Details (Matches Items 1 to 5 on Annexure-II)
  enquiryPlace: string;
  enquiryDate: string; // YYYY-MM-DD
  district: string;
  tahasil: string;
  riCircle: string;
  mouza: string;
  khataNo: string;
  areaAcres: string;
  areaHectares: string;
  recordedTenantsText: string; // Full Khata Rayat list string from RoR
  deceasedRtName: string; // Primary / combined Deceased RT name(s) for search & display
  deceasedRtFatherName: string; // Primary RT Father / Husband name
  rtResidence?: string;

  // Multi-RT Provision: 1 or more Deceased Recorded Tenants, each with their own Genealogy Tree
  deceasedRtEntries?: Column2CampDeceasedRtGroup[];

  // Flattened / primary heirs list (kept synced for backward compatibility & summary stats)
  heirs: Column2CampHeir[];

  // Direct Apple Pencil / Touch Signatures
  heirSignatures: CampSignatureEntry[];
  witnessSignatures: CampSignatureEntry[];
  riSignatureDataUrl?: string;
  riName: string;
  riDesignation?: string;
  riSignedAt?: string;

  // Annexure-III Tracking
  annexure3Entered?: boolean;
  annexure3EnteredAt?: string;
  remarks?: string;
}
