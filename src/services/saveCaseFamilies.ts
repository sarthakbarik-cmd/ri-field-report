import type { CaseData, Column2CampRecord, FarmerVerificationCase, LegalHeirEnquiryCase } from '../types';
import { saveFamily } from './rtGenealogyRegistryService';
import { toPerson } from '../utils/person';

type Family = Parameters<typeof saveFamily>[1];
type CaseKind = Exclude<Family['sourceModule'], 'MANUAL'>;
type Source = { kind: CaseKind; data: CaseData | Column2CampRecord | FarmerVerificationCase | LegalHeirEnquiryCase };

type Heir = Parameters<typeof toPerson>[0];

export function collectSavedFamilies(source: Source): Family[] {
  const { kind, data } = source;
  if (!data.id) return [];
  // The date the typed ages were true on, for members with no birth year yet.
  const asOf = kind === 'KHANA_2' ? ((data as CaseData).verification?.date || (data as CaseData).sourceAnnexureII?.enquiryDate || data.createdAt)
    : (data as Column2CampRecord | FarmerVerificationCase | LegalHeirEnquiryCase).enquiryDate || data.createdAt;
  function family(rtName: string | undefined, relative: string | undefined, heirs: Heir[] = [], tenantId?: string,
    sourceCampFamily?: Family['sourceCampFamily'], vaultFamilyId?: string, knownRevision?: number) {
    const name = rtName?.trim();
    if (!name) return [];
    // The shared person record: sex, birth year, year of death and remarks reach the Vault too.
    const people = heirs.flatMap((heir, index) => heir?.name?.trim()
      ? [{ ...toPerson(heir, index, asOf), id: heir.id || `recovered-heir-${index + 1}` }] : []);
    if (!people.length) return [];
    const land = kind === 'KHANA_2' ? (data as CaseData).rorDocument : data as Column2CampRecord;
    return [{
      rtName: name, rtFatherOrHusbandName: relative?.trim() ?? '',
      sourceModule: kind, sourceCaseId: data.id, sourceTenantId: tenantId, sourceCampFamily,
      ...(vaultFamilyId ? { vaultFamilyId } : {}),
      ...(knownRevision !== undefined ? { knownRevision } : {}),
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
          correction.legalHeirs, correction.recordedTenantId, correction.sourceCampFamily, correction.vaultFamilyId, correction.vaultFamilyRevision));
    }
    case 'PPAS': {
      const entry = data as FarmerVerificationCase;
      return family(entry.recordedTenantName, entry.recordedTenantFather, entry.heirs, entry.selectedRtId, undefined, entry.vaultFamilyId, entry.vaultFamilyRevision);
    }
    case 'LEGAL_HEIR_ENQUIRY': {
      const entry = data as LegalHeirEnquiryCase;
      return family(entry.deceasedName || entry.recordedTenantName, entry.deceasedFatherHusband,
        entry.legalHeirs?.some(heir => heir.name?.trim()) ? entry.legalHeirs : entry.genealogyTree, undefined, undefined, entry.vaultFamilyId, entry.vaultFamilyRevision);
    }
    case 'COLUMN_2_CAMP': {
      const entry = data as Column2CampRecord;
      if (entry.deceasedRtEntries?.length) {
        return entry.deceasedRtEntries.flatMap(group => family(group.deceasedRtName, group.deceasedRtFatherName, group.heirs, group.id, undefined, group.vaultFamilyId, group.vaultFamilyRevision));
      }
      return family(entry.deceasedRtName, entry.deceasedRtFatherName, entry.heirs);
    }
  }
}

/** Which Vault family (and version) one family in a case now matches. `behind`: the Vault was left alone. */
export type FamilyLink = { tenantId?: string; vaultFamilyId: string; vaultFamilyRevision: number; behind: boolean };

/** Saves every family in a case to the Vault: used each time a case is saved. */
export async function saveCaseFamilies(uid: string, source: Source): Promise<FamilyLink[]> {
  const links: FamilyLink[] = [];
  for (const family of collectSavedFamilies(source)) {
    const saved = await saveFamily(uid, family);
    links.push({ tenantId: family.sourceTenantId, vaultFamilyId: saved.id, vaultFamilyRevision: saved.record.revision ?? 1,
      behind: saved.outcome === 'behind' });
  }
  return links;
}

/** The link fields to store on the case; families the Vault moved past keep their old version, so the update notice shows. */
export function linkFields(link: FamilyLink | undefined) {
  return link && !link.behind ? { vaultFamilyId: link.vaultFamilyId, vaultFamilyRevision: link.vaultFamilyRevision } : {};
}

export const vaultBehindMessage = 'Case saved. The RT Vault has newer details for this family from another case, so the Vault was not changed. Use "Update this case" on the Vault notice to bring them in.';

export async function saveFamiliesFromCompletedCase(uid: string, source: Source) {
  await saveCaseFamilies(uid, source);
}
