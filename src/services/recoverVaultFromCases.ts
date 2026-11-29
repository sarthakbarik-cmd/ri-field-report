import { collection, getDocsFromServer } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { CaseData, Column2CampRecord, FarmerVerificationCase, LegalHeirEnquiryCase, SavedRtGenealogy } from '../types';
import { getAllCases, getAllColumn2CampRecords, getAllFarmerCases, getAllLegalHeirCases } from '../utils/storage';
import { recoverSavedFamily } from './rtGenealogyRegistryService';

type Family = Parameters<typeof recoverSavedFamily>[1];
type CaseKind = Exclude<Family['sourceModule'], 'MANUAL'>;
type Source = { kind: CaseKind; data: CaseData | Column2CampRecord | FarmerVerificationCase | LegalHeirEnquiryCase };

type Heir = Omit<Partial<SavedRtGenealogy['heirs'][number]>, 'parentHeirId'> & {
  parentHeirId?: string | null; mobileNumber?: string; parentHeirName?: string;
};

export function collectSavedFamilies(source: Source): Family[] {
  const { kind, data } = source;
  if (!data.id) return [];
  function family(rtName: string | undefined, relative: string | undefined, heirs: Heir[] = [], tenantId?: string) {
    const name = rtName?.trim();
    if (!name) return [];
    const people = heirs.flatMap((heir, index) => heir?.name?.trim() ? [{
      id: heir.id || `recovered-heir-${index + 1}`,
      slNo: heir.slNo ?? index + 1,
      name: heir.name.trim(),
      relationship: heir.relationship ?? '',
      fatherOrHusbandName: heir.fatherOrHusbandName || heir.parentHeirName,
      parentHeirId: heir.parentHeirId || undefined,
      isDeceased: Boolean(heir.isDeceased),
      isApplicant: heir.isApplicant,
      age: heir.age,
      phone: heir.phone || heir.mobileNumber,
      address: heir.address,
    }] : []);
    if (!people.length) return [];
    const land = kind === 'KHANA_2' ? (data as CaseData).rorDocument : data as Column2CampRecord;
    return [{
      rtName: name, rtFatherOrHusbandName: relative?.trim() ?? '',
      sourceModule: kind, sourceCaseId: data.id, sourceTenantId: tenantId,
      mouza: land?.mouza, district: land?.district, tahasil: land?.tahasil,
      heirs: people,
    }];
  }
  switch (kind) {
    case 'KHANA_2':
      return ((data as CaseData).offlineCorrections ?? []).flatMap(correction =>
        family(correction.recordedTenantName, correction.recordedTenantFatherName, correction.legalHeirs, correction.recordedTenantId));
    case 'PPAS': {
      const entry = data as FarmerVerificationCase;
      return family(entry.recordedTenantName, entry.recordedTenantFather, entry.heirs, entry.selectedRtId);
    }
    case 'LEGAL_HEIR_ENQUIRY': {
      const entry = data as LegalHeirEnquiryCase;
      return family(entry.deceasedName || entry.recordedTenantName, entry.deceasedFatherHusband,
        entry.genealogyTree?.some(heir => heir.name?.trim()) ? entry.genealogyTree : entry.legalHeirs);
    }
    case 'COLUMN_2_CAMP': {
      const entry = data as Column2CampRecord;
      if (entry.deceasedRtEntries?.length) {
        return entry.deceasedRtEntries.flatMap(group => family(group.deceasedRtName, group.deceasedRtFatherName, group.heirs, group.id));
      }
      return family(entry.deceasedRtName, entry.deceasedRtFatherName, entry.heirs);
    }
  }
}

export async function importFamiliesFromSavedCases(uid: string, includeUnassigned: boolean) {
  if (auth.currentUser?.uid !== uid || !navigator.onLine) throw new Error('Sign in and connect before importing.');
  const snapshot = await getDocsFromServer(collection(db, 'users', uid, 'cases'));
  if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
  const cases = new Map<string, Source>();
  function add(source: Source) {
    if (!source.data.id || (source.data.userId && source.data.userId !== uid)) return;
    const key = JSON.stringify([source.kind, source.data.id]);
    const previous = cases.get(key);
    if (!previous || (source.data.updatedAt || '') > (previous.data.updatedAt || '')) cases.set(key, source);
  }
  for (const document of snapshot.docs) {
    const raw = document.data();
    const kind = raw.moduleType === 'FARMER_VERIFICATION' ? 'PPAS' : raw.moduleType || 'KHANA_2';
    if (['PPAS', 'KHANA_2', 'COLUMN_2_CAMP', 'LEGAL_HEIR_ENQUIRY'].includes(kind)) {
      add({ kind, data: { ...raw, id: raw.id || document.id } } as Source);
    }
  }
  const local: Source[] = [
    ...getAllCases().map(data => ({ kind: 'KHANA_2' as const, data })),
    ...getAllFarmerCases().map(data => ({ kind: 'PPAS' as const, data })),
    ...getAllLegalHeirCases().map(data => ({ kind: 'LEGAL_HEIR_ENQUIRY' as const, data })),
    ...getAllColumn2CampRecords().map(data => ({ kind: 'COLUMN_2_CAMP' as const, data })),
  ];
  for (const source of local) {
    if (source.data.userId === uid || (includeUnassigned && !source.data.userId)) add(source);
  }
  const families = [...cases.values()].flatMap(collectSavedFamilies);
  let added = 0;
  for (const family of families) if (await recoverSavedFamily(uid, family)) added++;
  return { cases: cases.size, families: families.length, added };
}
