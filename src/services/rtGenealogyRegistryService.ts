import { canonicalHeirRelationship } from '../utils/heirLineage';
import {
  collection,
  doc,
  getDocs,
  runTransaction,
  deleteField,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { CampFamilySource, LegalHeir, FarmerHeirNode, SavedRtGenealogy, Column2CampHeir } from '../types';
export type { SavedRtGenealogy };

// The Vault is online-only (users/{uid}/rtGenealogies). This key only names the
// browser copy older versions kept, so families saved offline can be moved to the cloud.
const STORAGE_KEY = 'offline_rt_genealogies_vault_v2';
const vaultKey = (uid: string) => `${STORAGE_KEY}:${uid}`;
const currentUid = () => auth.currentUser?.uid ?? null;

function requireOnlineUser(action: string): string {
  const uid = currentUid();
  if (!uid) throw new Error(`Sign in to ${action}. The family Vault is kept only in the cloud.`);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(`You are offline. Reconnect to ${action}.`);
  }
  return uid;
}
const vaultCollection = (uid: string) => collection(db, 'users', uid, 'rtGenealogies');

/**
 * Normalizes name / text for fuzzy and exact composite key matching
 * Strips common honorifics (Late, Swargata, Sri, Shree, Smt, etc.) and punctuation
 */
export function normalizeRtName(text: string | undefined | null): string {
  if (!text) return '';
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\b(late|swargata|swargiya|shri|shree|sri|smt|smti|mr|mrs|ms|md|sk)\b/gi, '')
    .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generates a standard matching key for an RT
 */
export function generateRtMatchKey(
  rtName: string,
  fatherOrHusbandName?: string
): string {
  const normName = normalizeRtName(rtName);
  const normFather = normalizeRtName(fatherOrHusbandName);
  return `${normName}__${normFather}`.trim();
}

// ==================== ONE-TIME MOVE OF OLD BROWSER COPIES ====================

/**
 * Older versions kept Vault families in this account's browser slot and some
 * saved offline never reached the cloud. Upload them to the same account
 * (never overwriting a cloud family), then remove the browser copy.
 */
export async function moveBrowserVaultToCloud(uid: string): Promise<void> {
  let local: Record<string, SavedRtGenealogy>;
  try {
    const raw = localStorage.getItem(vaultKey(uid));
    if (!raw) return;
    local = JSON.parse(raw);
  } catch {
    return;
  }
  for (const record of Object.values(local)) {
    if (!record?.id || !record.rtName) continue;
    const ref = doc(vaultCollection(uid), record.id);
    await runTransaction(db, async transaction => {
      if (currentUid() !== uid) throw new Error('The signed-in account changed.');
      if (!(await transaction.get(ref)).exists()) transaction.set(ref, JSON.parse(JSON.stringify(record)));
    });
  }
  if (currentUid() === uid) localStorage.removeItem(vaultKey(uid));
}

// ==================== REPOSITORY SERVICE METHODS ====================

type FamilyDraft = Omit<SavedRtGenealogy, 'id' | 'matchKey' | 'createdAt' | 'updatedAt' | 'totalHeirsCount' | 'livingHeirsCount' | 'revision' | 'sources'> & {
  id?: string;
  /** The Vault family the case imported. When set and still in the Vault, that family is updated. */
  vaultFamilyId?: string;
};

function sourceFamilyId(module: SavedRtGenealogy['sourceModule'], caseId: string, tenantId = 'primary') {
  return `case_${encodeURIComponent(JSON.stringify([module, caseId, tenantId]))}`;
}

function familyId(entry: FamilyDraft) {
  if (entry.sourceCampFamily) {
    return sourceFamilyId('COLUMN_2_CAMP', entry.sourceCampFamily.caseId, entry.sourceCampFamily.tenantId);
  }
  return entry.id || (entry.sourceCaseId
    ? sourceFamilyId(entry.sourceModule, entry.sourceCaseId, entry.sourceTenantId)
    : crypto.randomUUID());
}

const versionsCollection = (uid: string, id: string) => collection(db, 'users', uid, 'rtGenealogies', id, 'versions');

/** The parts of a family that a save can change; used to skip saves that change nothing. */
function familyContent(record: Pick<SavedRtGenealogy, 'rtName' | 'rtFatherOrHusbandName' | 'mouza' | 'village' | 'tahasil' | 'district' | 'heirs'>) {
  return JSON.stringify(JSON.parse(JSON.stringify({
    rtName: record.rtName, rtFatherOrHusbandName: record.rtFatherOrHusbandName,
    mouza: record.mouza, village: record.village, tahasil: record.tahasil, district: record.district,
    heirs: record.heirs,
  })));
}

export type FamilySaveResult = { id: string; outcome: 'created' | 'updated' | 'unchanged'; record: SavedRtGenealogy };

/**
 * The single way families are written to the Vault.
 * - A case linked to a Vault family (vaultFamilyId) updates that family instead of adding a copy.
 * - Otherwise the family ID comes from the case, so saving the same case again updates its own family.
 * - Before a family changes, its current version is kept under rtGenealogies/{id}/versions.
 * - Every case that saved the family is listed in `sources`.
 */
export async function saveFamily(uid: string, entry: FamilyDraft): Promise<FamilySaveResult> {
  if (requireOnlineUser('save families to the Vault') !== uid) throw new Error('The signed-in account changed.');
  const { vaultFamilyId, ...draft } = entry;
  const now = new Date().toISOString();
  const rtName = draft.rtName.trim();
  const rtFatherOrHusbandName = (draft.rtFatherOrHusbandName || '').trim();
  const source = draft.sourceCaseId
    ? { module: draft.sourceModule, caseId: draft.sourceCaseId, ...(draft.sourceTenantId ? { tenantId: draft.sourceTenantId } : {}), at: now }
    : undefined;
  const linkedRef = vaultFamilyId ? doc(vaultCollection(uid), vaultFamilyId) : undefined;

  return runTransaction(db, async transaction => {
    if (currentUid() !== uid) throw new Error('The signed-in account changed.');
    const linked = linkedRef ? await transaction.get(linkedRef) : undefined;
    // A link to a family that was deleted from the Vault falls back to the case's own family.
    let ref = linked?.exists() ? linkedRef! : doc(vaultCollection(uid), familyId(draft));
    let existingSnap = linked?.exists() ? linked : await transaction.get(ref);
    // A family merged into another one forwards its saves to the family that was kept.
    for (let hops = 0; existingSnap.exists() && (existingSnap.data() as SavedRtGenealogy).mergedInto && hops < 5; hops++) {
      const target = doc(vaultCollection(uid), (existingSnap.data() as SavedRtGenealogy).mergedInto!);
      const targetSnap = await transaction.get(target);
      if (!targetSnap.exists()) break;
      ref = target;
      existingSnap = targetSnap;
    }
    const existing = existingSnap.exists() ? existingSnap.data() as SavedRtGenealogy : undefined;

    const sources = [...(existing?.sources ?? [])];
    if (existing && !existing.sources?.length && existing.sourceCaseId) {
      sources.push({ module: existing.sourceModule, caseId: existing.sourceCaseId,
        ...(existing.sourceTenantId ? { tenantId: existing.sourceTenantId } : {}), at: existing.createdAt });
    }
    const sourceIsNew = source && !sources.some(item =>
      item.module === source.module && item.caseId === source.caseId && (item.tenantId ?? '') === (source.tenantId ?? ''));
    if (source && sourceIsNew) sources.push(source);

    const content = {
      rtName, rtFatherOrHusbandName,
      mouza: draft.mouza, village: draft.village, tahasil: draft.tahasil, district: draft.district,
      heirs: draft.heirs,
    };
    if (existing && familyContent(existing) === familyContent(content)) {
      if (sourceIsNew) transaction.update(ref, { sources: JSON.parse(JSON.stringify(sources)) });
      return { id: ref.id, outcome: 'unchanged' as const, record: { ...existing, sources } };
    }

    const revision = (existing?.revision ?? (existing ? 1 : 0)) + 1;
    if (existing) {
      // Keep the version being replaced, so nothing a case or an officer saved is lost.
      const previous = existing.revision ?? 1;
      transaction.set(doc(versionsCollection(uid, ref.id), String(previous).padStart(6, '0')),
        JSON.parse(JSON.stringify({ ...existing, revision: previous, replacedAt: now })));
    }
    const record: SavedRtGenealogy = {
      ...content,
      id: ref.id,
      matchKey: generateRtMatchKey(rtName, rtFatherOrHusbandName),
      totalHeirsCount: draft.heirs.length,
      livingHeirsCount: draft.heirs.filter(heir => !heir.isDeceased).length,
      // The family keeps the case it was first saved from; later cases are listed in `sources`.
      sourceModule: existing?.sourceModule ?? draft.sourceModule,
      sourceCaseId: existing ? existing.sourceCaseId : draft.sourceCaseId,
      sourceTenantId: existing ? existing.sourceTenantId : draft.sourceTenantId,
      sourceCampFamily: existing ? existing.sourceCampFamily : draft.sourceCampFamily,
      ...(existing?.mergedFrom?.length ? { mergedFrom: existing.mergedFrom } : {}),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      revision,
      sources,
    };
    transaction.set(ref, JSON.parse(JSON.stringify(record)));
    return { id: ref.id, outcome: existing ? 'updated' as const : 'created' as const, record };
  });
}

/** Families from completed cases. Returns true when a new family was added. */
export async function saveCompletedFamily(uid: string, entry: FamilyDraft): Promise<boolean> {
  return (await saveFamily(uid, entry)).outcome === 'created';
}

/** Manual "Save to Vault" buttons. */
export async function saveRtGenealogy(entry: FamilyDraft): Promise<SavedRtGenealogy> {
  const uid = requireOnlineUser('save families to the Vault');
  try {
    return (await saveFamily(uid, entry)).record;
  } catch (err) {
    console.error('Saving family to the Vault failed:', err);
    throw new Error('The family was not saved to the Vault. Check your connection and try again.');
  }
}

/**
 * Save from Khana-2 LegalHeir array
 */
export async function saveRtGenealogyFromKhana2(
  rtName: string,
  rtFatherOrHusbandName: string,
  legalHeirs: LegalHeir[],
  meta?: { mouza?: string; village?: string; tahasil?: string; district?: string; sourceCaseId?: string; sourceTenantId?: string; sourceCampFamily?: CampFamilySource; vaultFamilyId?: string }
): Promise<FamilySaveResult | null> {
  if (!rtName || legalHeirs.length === 0) return null;

  const mappedHeirs = legalHeirs.map((lh, idx) => ({
    id: lh.id || `heir_${Date.now()}_${idx}`,
    slNo: lh.slNo || idx + 1,
    name: lh.name,
    relationship: lh.relationship,
    fatherOrHusbandName: lh.fatherOrHusbandName || lh.parentHeirName || rtName,
    parentHeirId: lh.parentHeirId,
    isDeceased: Boolean(lh.isDeceased),
    isApplicant: lh.isApplicant,
    isPrimaryContact: lh.isPrimaryContact,
    maritalStatus: lh.maritalStatus,
    age: lh.age,
    phone: lh.phone,
    address: lh.address,
  }));

  const entry: FamilyDraft = {
    rtName,
    rtFatherOrHusbandName,
    mouza: meta?.mouza,
    village: meta?.village,
    tahasil: meta?.tahasil,
    district: meta?.district,
    heirs: mappedHeirs,
    sourceCaseId: meta?.sourceCaseId,
    sourceTenantId: meta?.sourceTenantId,
    sourceModule: 'KHANA_2',
    sourceCampFamily: meta?.sourceCampFamily,
    vaultFamilyId: meta?.vaultFamilyId,
  };
  return saveFamily(requireOnlineUser('save families to the Vault'), entry);
}

/**
 * Save from PPAS FarmerHeirNode array
 */
export async function saveRtGenealogyFromPpas(
  rtName: string,
  rtFatherOrHusbandName: string,
  farmerHeirs: FarmerHeirNode[],
  meta?: { mouza?: string; village?: string; tahasil?: string; district?: string; sourceCaseId?: string; sourceTenantId?: string; vaultFamilyId?: string }
): Promise<SavedRtGenealogy | null> {
  if (!rtName || farmerHeirs.length === 0) return null;

  const mappedHeirs = farmerHeirs.map((fh, idx) => ({
    id: fh.id || `fheir_${Date.now()}_${idx}`,
    slNo: idx + 1,
    name: fh.name,
    relationship: fh.relationship,
    fatherOrHusbandName: fh.fatherOrHusbandName || rtName,
    parentHeirId: fh.parentHeirId,
    isDeceased: Boolean(fh.isDeceased),
    isApplicant: Boolean(fh.isApplicant),
    isPrimaryContact: fh.isPrimaryContact,
    maritalStatus: fh.maritalStatus,
    age: fh.age,
    phone: fh.phone,
    address: fh.address,
  }));

  return await saveRtGenealogy({
    rtName,
    rtFatherOrHusbandName,
    mouza: meta?.mouza,
    village: meta?.village,
    tahasil: meta?.tahasil,
    district: meta?.district,
    heirs: mappedHeirs,
    sourceCaseId: meta?.sourceCaseId,
    sourceTenantId: meta?.sourceTenantId,
    sourceModule: 'PPAS',
    vaultFamilyId: meta?.vaultFamilyId,
  });
}

/**
 * Save from Column 2 Camp Annexure-II heirs array
 */
export async function saveRtGenealogyFromColumn2Camp(
  rtName: string,
  rtFatherOrHusbandName: string,
  campHeirs: Column2CampHeir[],
  meta?: { mouza?: string; village?: string; tahasil?: string; district?: string; sourceCaseId?: string; sourceTenantId?: string; vaultFamilyId?: string }
): Promise<SavedRtGenealogy | null> {
  if (!rtName || campHeirs.length === 0) return null;

  const mappedHeirs = campHeirs.map((ch, idx) => ({
    id: ch.id || `cheir_${Date.now()}_${idx}`,
    slNo: ch.slNo || idx + 1,
    name: ch.name,
    relationship: ch.relationship,
    fatherOrHusbandName: ch.fatherOrHusbandName || rtName,
    parentHeirId: ch.parentHeirId || undefined,
    isDeceased: Boolean(ch.isDeceased),
    isApplicant: Boolean(ch.isApplicant),
    isPrimaryContact: ch.isPrimaryContact,
    maritalStatus: ch.maritalStatus,
    age: ch.age,
    phone: ch.mobileNumber,
    aadhaarNo: ch.aadhaarNumber,
    address: ch.address,
  }));

  return await saveRtGenealogy({
    rtName,
    rtFatherOrHusbandName,
    mouza: meta?.mouza,
    village: meta?.village,
    tahasil: meta?.tahasil,
    district: meta?.district,
    heirs: mappedHeirs,
    sourceCaseId: meta?.sourceCaseId,
    sourceTenantId: meta?.sourceTenantId,
    sourceModule: 'COLUMN_2_CAMP',
    vaultFamilyId: meta?.vaultFamilyId,
  });
}

/**
 * Search for a matching genealogy by RT name and optional father/husband name
 */
export async function findMatchingGenealogy(
  rtName: string,
  fatherOrHusbandName?: string,
  sourceCampFamily?: CampFamilySource
): Promise<SavedRtGenealogy | null> {
  const name = normalizeRtName(rtName);
  if (!name) return null;
  const relative = normalizeRtName(fatherOrHusbandName);
  const uid = currentUid();
  if (!uid) return null;
  const all = await readVault(uid);
  const records = all.filter(entry => !entry.mergedInto);
  if (sourceCampFamily) {
    let found = all.find(entry => entry.id === sourceFamilyId('COLUMN_2_CAMP', sourceCampFamily.caseId, sourceCampFamily.tenantId));
    for (let hops = 0; found?.mergedInto && hops < 5; hops++) found = all.find(entry => entry.id === found!.mergedInto);
    return found && !found.mergedInto ? found : null;
  }
  const matches = records.filter(entry => {
    const entryRelative = normalizeRtName(entry.rtFatherOrHusbandName);
    return normalizeRtName(entry.rtName) === name &&
      (!relative || !entryRelative || relative === entryRelative);
  });
  return matches.length === 1 ? matches[0] : null;
}

export function getVaultReviewIds(records: readonly SavedRtGenealogy[]) {
  const byName = new Map<string, { id: string; relative: string }[]>();
  for (const record of records) {
    const name = normalizeRtName(record.rtName);
    if (!name) continue;
    const group = byName.get(name) ?? [];
    group.push({ id: record.id, relative: normalizeRtName(record.rtFatherOrHusbandName) });
    byName.set(name, group);
  }
  const review = new Set<string>();
  for (const group of byName.values()) {
    const counts = new Map<string, number>();
    for (const { relative } of group) counts.set(relative, (counts.get(relative) ?? 0) + 1);
    for (const { id, relative } of group) {
      if (group.length > 1 && (counts.has('') || (counts.get(relative) ?? 0) > 1)) review.add(id);
    }
  }
  return review;
}

/** Every family document in the account's Vault, merged ones included. */
async function readVault(uid: string): Promise<SavedRtGenealogy[]> {
  try {
    await moveBrowserVaultToCloud(uid);
  } catch (err) {
    // Keep the browser copy for the next try; the cloud Vault still opens.
    console.warn('Could not move offline Vault families to the cloud yet:', err);
  }
  const snapshot = await getDocs(vaultCollection(uid));
  if (currentUid() !== uid) return [];
  return snapshot.docs.map(document => document.data() as SavedRtGenealogy)
    .filter(record => record.id && record.rtName)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

/** The Vault as officers see it: families merged into another are hidden. */
export async function getAllSavedGenealogies(): Promise<SavedRtGenealogy[]> {
  const uid = currentUid();
  if (!uid) return [];
  return (await readVault(uid)).filter(record => !record.mergedInto);
}

/** Families hidden by a merge, so the merge can be undone. */
export async function getMergedGenealogies(): Promise<SavedRtGenealogy[]> {
  const uid = currentUid();
  if (!uid) return [];
  return (await readVault(uid)).filter(record => record.mergedInto)
    .sort((a, b) => (b.mergedAt || '').localeCompare(a.mergedAt || ''));
}

/**
 * Groups of families that look like the same real family: same RT name,
 * father/husband name and mouza (village when no mouza). Only suggestions;
 * nothing is merged until an officer chooses.
 */
export function getPossibleDuplicateGroups(records: readonly SavedRtGenealogy[]): SavedRtGenealogy[][] {
  const groups = new Map<string, SavedRtGenealogy[]>();
  for (const record of records) {
    if (record.mergedInto) continue;
    const name = normalizeRtName(record.rtName);
    if (!name) continue;
    const key = [name, normalizeRtName(record.rtFatherOrHusbandName), normalizeRtName(record.mouza || record.village)].join('|');
    groups.set(key, [...(groups.get(key) ?? []), record]);
  }
  return [...groups.values()].filter(group => group.length > 1);
}

/**
 * Keeps one family and hides the others. Hidden families are marked as merged,
 * never deleted; cases linked to them save into the kept family from then on.
 */
export async function mergeGenealogies(keepId: string, mergeIds: string[]): Promise<void> {
  const uid = requireOnlineUser('merge Vault families');
  const ids = [...new Set(mergeIds)].filter(id => id !== keepId);
  if (!ids.length) throw new Error('Choose at least one other family to merge.');
  const keepRef = doc(vaultCollection(uid), keepId);
  const refs = ids.map(id => doc(vaultCollection(uid), id));
  await runTransaction(db, async transaction => {
    if (currentUid() !== uid) throw new Error('The signed-in account changed.');
    const keep = await transaction.get(keepRef);
    const others = await Promise.all(refs.map(ref => transaction.get(ref)));
    const kept = keep.data() as SavedRtGenealogy | undefined;
    if (!kept || kept.mergedInto) throw new Error('The family to keep is no longer in the Vault. Reload and try again.');
    if (others.some(snap => !snap.exists() || (snap.data() as SavedRtGenealogy).mergedInto)) {
      throw new Error('One of these families has changed. Reload the Vault and try again.');
    }
    const now = new Date().toISOString();
    transaction.update(keepRef, { mergedFrom: [...new Set([...(kept.mergedFrom ?? []), ...ids])], updatedAt: now });
    for (const ref of refs) transaction.update(ref, { mergedInto: keepId, mergedAt: now });
  });
}

/** Undoes a merge: the family appears in the Vault again and its cases save into it again. */
export async function undoGenealogyMerge(id: string): Promise<void> {
  const uid = requireOnlineUser('undo this merge');
  const ref = doc(vaultCollection(uid), id);
  await runTransaction(db, async transaction => {
    if (currentUid() !== uid) throw new Error('The signed-in account changed.');
    const snap = await transaction.get(ref);
    const record = snap.data() as SavedRtGenealogy | undefined;
    if (!record?.mergedInto) throw new Error('This family is not merged.');
    const keepRef = doc(vaultCollection(uid), record.mergedInto);
    const keep = await transaction.get(keepRef);
    if (keep.exists()) {
      transaction.update(keepRef, { mergedFrom: ((keep.data() as SavedRtGenealogy).mergedFrom ?? []).filter(item => item !== id) });
    }
    transaction.update(ref, { mergedInto: deleteField(), mergedAt: deleteField() });
  });
}

export async function deleteSavedGenealogy(id: string): Promise<void> {
  const uid = requireOnlineUser('remove this family');
  const ref = doc(vaultCollection(uid), id);
  await runTransaction(db, async transaction => {
    if (currentUid() !== uid) throw new Error('The signed-in account changed.');
    const record = (await transaction.get(ref)).data() as SavedRtGenealogy | undefined;
    const merged = (record?.mergedFrom ?? []).map(other => doc(vaultCollection(uid), other));
    const snaps = await Promise.all(merged.map(other => transaction.get(other)));
    // Families merged into this one come back into the Vault rather than staying hidden.
    snaps.forEach((snap, index) => {
      if (snap.exists() && (snap.data() as SavedRtGenealogy).mergedInto === id) {
        transaction.update(merged[index], { mergedInto: deleteField(), mergedAt: deleteField() });
      }
    });
    transaction.delete(ref);
  });
}

// ==================== CONVERSION ADAPTERS ====================

/**
 * Converts a SavedRtGenealogy into Khana-2 LegalHeir array
 */
export function convertSavedToLegalHeirs(
  saved: SavedRtGenealogy,
  defaultAddress?: string
): LegalHeir[] {
  return saved.heirs.map((h, idx) => ({
    id: h.id || `heir_${Date.now()}_${idx}`,
    slNo: h.slNo || idx + 1,
    name: h.name,
    fatherOrHusbandName: h.fatherOrHusbandName || saved.rtName,
    relationship: (canonicalHeirRelationship(h.relationship) || 'Son') as LegalHeir['relationship'],
    parentHeirId: h.parentHeirId,
    isDeceased: Boolean(h.isDeceased),
    isClaimantLegalHeir: !h.isDeceased,
    isApplicant: h.isApplicant,
    isPrimaryContact: h.isPrimaryContact,
    maritalStatus: h.maritalStatus,
    age: h.age ?? '',
    phone: h.phone || '',
    ...(h.aadhaarNo ? { aadhaarNo: h.aadhaarNo } : {}),
    address: h.address || defaultAddress || '',
  }));
}

/**
 * Converts a SavedRtGenealogy into PPAS FarmerHeirNode array
 */
export function convertSavedToFarmerHeirNodes(
  saved: SavedRtGenealogy,
  defaultAddress?: string
): FarmerHeirNode[] {
  return saved.heirs.map((h, idx) => ({
    id: h.id || `fheir_${Date.now()}_${idx}`,
    name: h.name,
    relationship: (canonicalHeirRelationship(h.relationship) || 'Son') as LegalHeir['relationship'],
    fatherOrHusbandName: h.fatherOrHusbandName || saved.rtName,
    parentHeirId: h.parentHeirId,
    isDeceased: Boolean(h.isDeceased),
    isApplicant: !h.isDeceased && (h.isApplicant ?? (!saved.heirs.some(heir => heir.isApplicant) && idx === 0)),
    isPrimaryContact: h.isPrimaryContact,
    maritalStatus: h.maritalStatus,
    age: h.age ?? '',
    phone: h.phone || '',
    ...(h.aadhaarNo ? { aadhaarNo: h.aadhaarNo } : {}),
    address: h.address || defaultAddress || '',
  }));
}

/**
 * Converts a SavedRtGenealogy into Column 2 Camp Annexure-II Column2CampHeir array
 */
export function convertSavedToColumn2CampHeirs(
  saved: SavedRtGenealogy,
  defaultAddress?: string
): Column2CampHeir[] {
  return saved.heirs.map((h, idx) => ({
    id: h.id || `cheir_${Date.now()}_${idx}`,
    slNo: h.slNo || idx + 1,
    name: h.name,
    relationship: ((canonicalHeirRelationship(h.relationship) === 'Widow' ? 'Wife' : canonicalHeirRelationship(h.relationship)) || 'Son') as Column2CampHeir['relationship'],
    fatherOrHusbandName: h.fatherOrHusbandName || saved.rtName,
    parentHeirId: h.parentHeirId || null,
    isDeceased: Boolean(h.isDeceased),
    isApplicant: !h.isDeceased && (h.isApplicant ?? (!saved.heirs.some(heir => heir.isApplicant) && idx === 0)),
    isPrimaryContact: h.isPrimaryContact,
    maritalStatus: h.maritalStatus,
    age: h.age ?? '',
    mobileNumber: h.phone || '',
    aadhaarNumber: h.aadhaarNo || '',
    address: h.address || defaultAddress || '',
  }));
}

