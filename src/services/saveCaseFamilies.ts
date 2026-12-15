import type { CaseData, Column2CampRecord, FarmerVerificationCase, LegalHeirEnquiryCase, SavedRtGenealogy } from '../types';
import { saveCompletedFamily } from './rtGenealogyRegistryService';

type Family = Parameters<typeof saveCompletedFamily>[1];
type CaseKind = Exclude<Family['sourceModule'], 'MANUAL'>;
type Source = { kind: CaseKind; data: CaseData | Column2CampRecord | FarmerVerificationCase | LegalHeirEnquiryCase };

type Heir = Omit<Partial<SavedRtGenealogy['heirs'][number]>, 'parentHeirId'> & {
  parentHeirId?: string | null; mobileNumber?: string; aadhaarNumber?: string; parentHeirName?: string; livingStatus?: string;
};

export function collectSavedFamilies(source: Source): Family[] {
  const { kind, data } = source;
  if (!data.id) return [];
  function family(rtName: string | undefined, relative: string | undefined, heirs: Heir[] = [], tenantId?: string,
    sourceCampFamily?: Family['sourceCampFamily'], vaultFamilyId?: string) {
    const name = rtName?.trim();
    if (!name) return [];
    const people = heirs.flatMap((heir, index) => heir?.name?.trim() ? [{
      id: heir.id || `recovered-heir-${index + 1}`,
      slNo: heir.slNo ?? index + 1,
      name: heir.name.trim(),
      relationship: heir.relationship ?? '',
      fatherOrHusbandName: heir.fatherOrHusbandName || heir.parentHeirName,
      parentHeirId: heir.parentHeirId || undefined,
      isDeceased: Boolean(heir.isDeceased || heir.livingStatus === 'Deceased'),
      isApplicant: heir.isApplicant,
      isPrimaryContact: heir.isPrimaryContact,
      maritalStatus: heir.maritalStatus,
      age: heir.age,
      phone: heir.phone || heir.mobileNumber,
      // The full Aadhaar is shared through the Vault (prints mask it).
      ...((heir.aadhaarNo || heir.aadhaarNumber) ? { aadhaarNo: heir.aadhaarNo || heir.aadhaarNumber } : {}),
      address: heir.address,
    }] : []);
    if (!people.length) return [];
    const land = kind === 'KHANA_2' ? (data as CaseData).rorDocument : data as Column2CampRecord;
    return [{
      rtName: name, rtFatherOrHusbandName: relative?.trim() ?? '',
      sourceModule: kind, sourceCaseId: data.id, sourceTenantId: tenantId, sourceCampFamily,
      ...(vaultFamilyId ? { vaultFamilyId } : {}),
      mouza: land?.mouza, district: land?.district, tahasil: land?.tahasil,
      heirs: people,
    }];
  }
  switch (kind) {
    case 'KHANA_2': {
      const entry = data as CaseData;
      return (entry.offlineCorrections ?? [])
        .filter(correction => !entry.selectedRTIds?.length || entry.selectedRTIds.includes(correction.recordedTenantId))
        .flatMap(correction => family(correction.recordedTenantName, correction.recordedTenantFatherName,
          correction.legalHeirs, correction.recordedTenantId, correction.sourceCampFamily, correction.vaultFamilyId));
    }
    case 'PPAS': {
      const entry = data as FarmerVerificationCase;
      return family(entry.recordedTenantName, entry.recordedTenantFather, entry.heirs, entry.selectedRtId, undefined, entry.vaultFamilyId);
    }
    case 'LEGAL_HEIR_ENQUIRY': {
      const entry = data as LegalHeirEnquiryCase;
      return family(entry.deceasedName || entry.recordedTenantName, entry.deceasedFatherHusband,
        entry.legalHeirs?.some(heir => heir.name?.trim()) ? entry.legalHeirs : entry.genealogyTree, undefined, undefined, entry.vaultFamilyId);
    }
    case 'COLUMN_2_CAMP': {
      const entry = data as Column2CampRecord;
      if (entry.deceasedRtEntries?.length) {
        return entry.deceasedRtEntries.flatMap(group => family(group.deceasedRtName, group.deceasedRtFatherName, group.heirs, group.id, undefined, group.vaultFamilyId));
      }
      return family(entry.deceasedRtName, entry.deceasedRtFatherName, entry.heirs);
    }
  }
}

export async function saveFamiliesFromCompletedCase(uid: string, source: Source) {
  for (const family of collectSavedFamilies(source)) await saveCompletedFamily(uid, family);
}
