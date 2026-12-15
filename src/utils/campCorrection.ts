import type {
  CampSignatureEntry, CaseData, Column2CampDeceasedRtGroup, Column2CampHeir, Column2CampRecord, LegalHeir, Witness,
} from '../types';
import { updateTenantsReviewed } from './bhulekhCorrection';

/**
 * A Column 2 record is the only place a khata is entered. Its offline correction (the Khana-2 report set with
 * Annexure-II, Annexure-III, field report, self-declaration and forwarding letter) is rebuilt from the record
 * until it is issued. These helpers convert between the two.
 */

export const getNormalizedRtGroups = (rec: Column2CampRecord): Column2CampDeceasedRtGroup[] => {
  if (rec.deceasedRtEntries?.length || rec.bhulekhTenants) {
    return (rec.deceasedRtEntries ?? []).map((g, idx) => ({ ...g, slNo: idx + 1, heirs: g.heirs || [] }));
  }
  return [{
    id: 'rtg-legacy-1', slNo: 1,
    deceasedRtName: rec.deceasedRtName || '', deceasedRtFatherName: rec.deceasedRtFatherName || '', heirs: rec.heirs || [],
  }];
};

export const applyRtEntriesToRecord = (prev: Column2CampRecord, nextEntries: Column2CampDeceasedRtGroup[]): Column2CampRecord => {
  const normalized = (nextEntries.length > 0 || prev.bhulekhTenants
    ? nextEntries
    : [{ id: `rtg-${Date.now()}`, slNo: 1, deceasedRtName: '', deceasedRtFatherName: '', heirs: [] }]
  ).map((g, idx) => ({ ...g, slNo: idx + 1 }));
  const combinedNames = normalized.map((g) => g.deceasedRtName.trim()).filter(Boolean).join(', ');
  return {
    ...prev,
    deceasedRtEntries: normalized,
    deceasedRtName: combinedNames || normalized[0]?.deceasedRtName || '',
    deceasedRtFatherName: normalized[0]?.deceasedRtFatherName || '',
    heirs: normalized.flatMap((g) => g.heirs),
  };
};

/** The offline case that belongs to a Column 2 record. */
export const offlineCaseIdFor = (record: Pick<Column2CampRecord, 'id' | 'offlineCaseId'>) => record.offlineCaseId || `camp-correction-${record.id}`;

/** RI remarks are asked only for an offline correction and print in its field enquiry report. */
export const remarksReady = (record: Pick<Column2CampRecord, 'remarks'>) => (record.remarks ?? '').trim().length > 5;

/** Why the offline correction reports cannot be prepared yet (empty when ready). */
export const noLegalHeirNoteMissing = 'Write how the enquiry found no legal heir, for each deceased tenant marked as died without legal heirs.';

export function campReadiness(record: Column2CampRecord) {
  const groups = getNormalizedRtGroups(record);
  const living = groups.flatMap(group => group.heirs).filter(heir => !heir.isDeceased && heir.name.trim());
  const problems: string[] = [];
  if (record.bhulekhTenants && !updateTenantsReviewed(record.bhulekhTenants)) problems.push('Mark each Bhulekh tenant in this update as alive or deceased first.');
  if (groups.some(group => group.noLegalHeir && !group.noLegalHeirNote?.trim())) problems.push(noLegalHeirNoteMissing);
  if (!living.some(heir => heir.isApplicant)) problems.push('Select at least one applicant in Annexure II.');
  if (!record.mouza.trim() || !record.khataNo.trim() || !groups.some(group => group.deceasedRtName.trim())) problems.push('Enter the mouza, khata and deceased recorded tenant.');
  if (!remarksReady(record)) problems.push('Enter the RI remarks (more than 5 characters) for the field enquiry report.');
  return problems;
}

const toLegalHeir = (h: Column2CampHeir, i: number, mouza: string): LegalHeir => ({
  id: h.id, slNo: i + 1, name: h.name, fatherOrHusbandName: h.fatherOrHusbandName, relationship: h.relationship,
  parentHeirId: h.parentHeirId || undefined, isDeceased: h.isDeceased, isClaimantLegalHeir: !h.isDeceased,
  isApplicant: h.isApplicant, isPrimaryContact: h.isPrimaryContact, maritalStatus: h.maritalStatus,
  phone: h.mobileNumber, aadhaarNo: h.aadhaarNumber, address: h.address || mouza || '', age: h.age,
} as LegalHeir);

const toCampHeir = (h: LegalHeir, i: number, rtName: string): Column2CampHeir => ({
  id: h.id || `cheir_${i}`, slNo: i + 1, name: h.name, fatherOrHusbandName: h.fatherOrHusbandName || rtName,
  relationship: h.relationship as Column2CampHeir['relationship'], parentHeirId: h.parentHeirId || null,
  isDeceased: Boolean(h.isDeceased), isApplicant: h.isApplicant ?? false, isPrimaryContact: h.isPrimaryContact,
  maritalStatus: h.maritalStatus, mobileNumber: h.phone || '', aadhaarNumber: h.aadhaarNo || '', address: h.address || '', age: h.age || '',
} as Column2CampHeir);

const toWitnessEntry = (w: Witness): CampSignatureEntry => ({
  id: w.id, role: 'WITNESS', signerName: w.name, fatherOrHusbandName: w.fatherName || '', address: w.address || '',
  mobileNumber: w.phone || '', signatureDataUrl: '',
});

/** The offline case built from a Column 2 record. `base` is the saved case (kept: id, status, dates) or a new empty case. */
export function buildCampCorrection(record: Column2CampRecord, base: CaseData): CaseData {
  const groups = getNormalizedRtGroups(record);
  const heirs = groups.flatMap(group => group.heirs).filter(heir => !heir.isDeceased && heir.name.trim());
  const applicant = heirs.find(heir => heir.isApplicant);
  // Names only: signatures are taken in ink on the printed sheets.
  const withoutImage = (rows: CampSignatureEntry[]) => (rows ?? []).map(row => ({ ...row, signatureDataUrl: '' }));
  const deceased = groups.map((g, idx) => ({
    id: g.id, serialNo: idx + 1,
    name: g.deceasedRtName || record.recordedTenantsText || `Deceased RT ${idx + 1}`,
    fatherOrHusbandName: g.deceasedRtFatherName || '', status: 'Deceased', sourcePage: 1, confidence: 1,
  }));
  const previous = (tenantId: string) => base.offlineCorrections?.find(item => item.sourceCampFamily?.tenantId === tenantId || item.recordedTenantId === tenantId);
  return {
    ...base,
    sourceCampRecordId: record.id,
    sourceAnnexureII: {
      enquiryPlace: record.enquiryPlace, enquiryDate: record.enquiryDate, recordedTenantsText: record.recordedTenantsText,
      heirSignatures: withoutImage(record.heirSignatures), witnessSignatures: withoutImage(record.witnessSignatures), riSignatureDataUrl: '',
    },
    rorDocument: {
      ...base.rorDocument,
      district: record.district, tahasil: record.tahasil, mouza: record.mouza, village: record.mouza, khataNumber: record.khataNo,
      totalRakba: record.areaAcres ? `Ac. ${record.areaAcres}` : '', bhulekhSource: record.bhulekhSource, sourceTenantsText: record.recordedTenantsText,
    },
    recordedTenants: record.bhulekhTenants?.map(tenant => {
      const match = deceased.find(row => row.id === tenant.id);
      return match ? { ...tenant, name: match.name, fatherOrHusbandName: match.fatherOrHusbandName, status: match.status } : tenant;
    }) ?? deceased,
    plots: record.bhulekhPlots ?? base.plots ?? [],
    selectedRTIds: deceased.map(rt => rt.id),
    applicantName: applicant?.name || '',
    applicantFather: applicant?.fatherOrHusbandName || '',
    applicantRelation: applicant?.relationship || 'Son',
    applicantPhone: heirs.find(heir => heir.isPrimaryContact)?.mobileNumber || applicant?.mobileNumber || '',
    applicantAddress: applicant?.address || record.mouza,
    offlineCorrections: groups.map((g, idx) => {
      const vaultFamilyId = g.vaultFamilyId || previous(g.id)?.vaultFamilyId;
      return {
        sourceCampFamily: { caseId: record.id, tenantId: g.id },
        ...(g.deceasedSex ? { deceasedSex: g.deceasedSex } : {}),
        ...(vaultFamilyId ? { vaultFamilyId } : {}),
        recordedTenantId: deceased[idx].id, recordedTenantName: deceased[idx].name, recordedTenantFatherName: deceased[idx].fatherOrHusbandName,
        legalHeirs: g.heirs.map((h, i) => toLegalHeir(h, i, record.mouza)),
      };
    }),
    verification: {
      ...base.verification,
      place: record.enquiryPlace || record.mouza, date: record.enquiryDate,
      riName: record.riName, riCircle: record.riCircle, riRemarks: record.remarks || '',
      witnesses: (record.witnessSignatures ?? []).filter(w => w.signerName.trim()).map((w, idx) => ({
        id: w.id, slNo: idx + 1, name: w.signerName, fatherName: w.fatherOrHusbandName || '', phone: w.mobileNumber, address: w.address, signatureStatus: 'Pending',
      })) as Witness[],
    },
  } as CaseData;
}

const norm = (value?: string | null) => (value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

function summaries(item: CaseData) {
  const selected = new Set(item.selectedRTIds ?? []);
  const corrections = (item.offlineCorrections ?? []).filter(correction => !selected.size || selected.has(correction.recordedTenantId));
  const heirOf = (h: LegalHeir) => [h.name, h.relationship, h.isDeceased ? 'dead' : 'alive', h.fatherOrHusbandName, h.phone, h.aadhaarNo, h.age].map(norm).join('|');
  return {
    'Deceased tenants': corrections.map(c => norm(c.recordedTenantName)).sort().join(';'),
    'Heirs': corrections.map(c => norm(c.recordedTenantName) + ':' + (c.legalHeirs ?? []).filter(h => h.name?.trim()).map(heirOf).sort().join(',')).sort().join(';'),
    'Witnesses': (item.verification?.witnesses ?? []).filter(w => w.name?.trim()).map(w => [w.name, w.fatherName, w.address, w.phone].map(norm).join('|')).sort().join(';'),
    'Enquiry place': norm(item.verification?.place),
    'Enquiry date': norm(item.verification?.date),
    'RI remarks': norm(item.verification?.riRemarks),
  };
}

/** What the saved offline case says differently from the Column 2 record (labels; empty when they agree). */
export function campDifferences(record: Column2CampRecord, saved: CaseData) {
  const fromRecord = summaries(buildCampCorrection(record, saved));
  const fromCase = summaries(saved);
  return (Object.keys(fromRecord) as (keyof typeof fromRecord)[]).filter(key => fromRecord[key] !== fromCase[key]);
}

/** The offline case's heirs, witnesses, place, date and remarks written into the Column 2 record. */
export function caseIntoRecord(saved: CaseData, record: Column2CampRecord): Column2CampRecord {
  const selected = new Set(saved.selectedRTIds ?? []);
  const groups = getNormalizedRtGroups(record);
  const corrections = (saved.offlineCorrections ?? []).filter(correction => !selected.size || selected.has(correction.recordedTenantId));
  const entries: Column2CampDeceasedRtGroup[] = corrections.map((correction, idx) => {
    const id = correction.sourceCampFamily?.tenantId || correction.recordedTenantId;
    const existing = groups.find(group => group.id === id);
    const name = correction.recordedTenantName;
    return {
      ...(existing ?? {}), id, slNo: idx + 1,
      deceasedRtName: name, deceasedRtFatherName: correction.recordedTenantFatherName || existing?.deceasedRtFatherName || '',
      heirs: (correction.legalHeirs ?? []).map((h, i) => toCampHeir(h, i, name)),
      ...(correction.vaultFamilyId ? { vaultFamilyId: correction.vaultFamilyId } : {}),
    };
  });
  return applyRtEntriesToRecord({
    ...record,
    enquiryPlace: saved.verification?.place || record.enquiryPlace,
    enquiryDate: saved.verification?.date || record.enquiryDate,
    remarks: saved.verification?.riRemarks ?? record.remarks,
    witnessSignatures: (saved.verification?.witnesses ?? []).filter(w => w.name?.trim()).map(toWitnessEntry),
  }, entries.length ? entries : groups);
}

/** A new Column 2 record made from an old offline case (Convert to Column 2). `base` is a new empty record. */
export function recordFromOldCase(saved: CaseData, base: Column2CampRecord): Column2CampRecord {
  const ror = saved.rorDocument ?? ({} as CaseData['rorDocument']);
  const selected = new Set(saved.selectedRTIds ?? []);
  // "Ac. 0.80" → "0.80" (the dot after Ac is not part of the number).
  const acres = /\d+(?:\.\d+)?|\.\d+/.exec(ror.totalRakba || '')?.[0] ?? '';
  const tenants = saved.recordedTenants ?? [];
  const fromBhulekh = Boolean(ror.bhulekhSource);
  const record: Column2CampRecord = {
    ...base,
    status: 'Info Collected',
    correctionRoute: 'offline',
    offlineCaseId: saved.id,
    district: ror.district || base.district, tahasil: ror.tahasil || base.tahasil,
    mouza: ror.mouza || ror.village || '', khataNo: ror.khataNumber || '',
    areaAcres: acres || ror.totalRakba || '', areaHectares: acres && !Number.isNaN(Number(acres)) ? (Number(acres) * 0.404686).toFixed(4) : '',
    recordedTenantsText: ror.sourceTenantsText || tenants.map(r => `${r.name}${r.fatherOrHusbandName ? ` (${r.fatherOrHusbandName})` : ''}`).join(', '),
    ...(fromBhulekh ? {
      bhulekhSource: ror.bhulekhSource,
      bhulekhTenants: tenants.map(tenant => ({ ...tenant, status: selected.has(tenant.id) ? 'Deceased' : tenant.status })),
      bhulekhPlots: saved.plots ?? [],
    } : {}),
    riName: saved.verification?.riName || base.riName,
    riCircle: saved.verification?.riCircle || base.riCircle,
  };
  const groups: Column2CampDeceasedRtGroup[] = (saved.offlineCorrections ?? [])
    .filter(correction => !selected.size || selected.has(correction.recordedTenantId))
    .map((correction, idx) => ({
      id: correction.recordedTenantId, slNo: idx + 1,
      deceasedRtName: correction.recordedTenantName, deceasedRtFatherName: correction.recordedTenantFatherName || '', heirs: [],
    }));
  return caseIntoRecord(saved, applyRtEntriesToRecord(record, groups));
}
