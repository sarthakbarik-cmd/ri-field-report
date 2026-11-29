import {
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  runTransaction,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { LegalHeir, FarmerHeirNode, SavedRtGenealogy, Column2CampHeir } from '../types';
export type { SavedRtGenealogy };

const STORAGE_KEY = 'offline_rt_genealogies_vault_v2';
const vaultKey = (uid: string | null) => `${STORAGE_KEY}:${uid ?? 'guest'}`;
const currentUid = () => auth.currentUser?.uid ?? null;
const vaultCollection = (uid: string) => collection(db, 'users', uid, 'rtGenealogies');

const LEGACY_KEY = 'offline_rt_genealogies_vault_v1';
const LEGACY_CLAIM_KEY = `${LEGACY_KEY}:claim`;

function legacyFamilies(): SavedRtGenealogy[] {
  const raw = localStorage.getItem(LEGACY_KEY);
  if (!raw) return [];
  const byId = new Map<string, SavedRtGenealogy>();
  for (const entry of Object.values(JSON.parse(raw) as Record<string, SavedRtGenealogy>)) {
    if (entry && typeof entry.id === 'string' && entry.id && typeof entry.rtName === 'string' &&
      entry.rtName.trim() && Array.isArray(entry.heirs) && entry.heirs.length) byId.set(entry.id, entry);
  }
  return [...byId.values()];
}

export function legacyVaultImportCount(uid: string): number {
  if (currentUid() !== uid) return 0;
  try {
    const claim = JSON.parse(localStorage.getItem(LEGACY_CLAIM_KEY) || 'null');
    return claim && (claim.uid !== uid || claim.complete) ? 0 : legacyFamilies().length;
  } catch {
    return 0;
  }
}

export async function importLegacyVault(uid: string): Promise<number> {
  async function run() {
    if (currentUid() !== uid || !navigator.onLine) throw new Error('Sign in and connect before importing.');
    const entries = legacyFamilies();
    if (!legacyVaultImportCount(uid) || !entries.length) return 0;
    // Reserve ownership before sending any records. An interrupted import can be retried by this account.
    localStorage.setItem(LEGACY_CLAIM_KEY, JSON.stringify({ uid, complete: false }));
    for (const entry of entries) {
      if (currentUid() !== uid) throw new Error('The signed-in account changed. Reopen the Vault to retry.');
      const id = `legacy_${encodeURIComponent(entry.id)}`;
      const ref = doc(vaultCollection(uid), id);
      const saved = await runTransaction(db, async transaction => {
        const existing = await transaction.get(ref);
        if (existing.exists()) return existing.data() as SavedRtGenealogy;
        const record = { ...entry, id };
        transaction.set(ref, JSON.parse(JSON.stringify(record)));
        return record;
      });
      if (currentUid() !== uid) throw new Error('The signed-in account changed. Reopen the Vault to retry.');
      const vault = getLocalVault(uid);
      if (!vault[id] || saved.updatedAt > vault[id].updatedAt) vault[id] = saved;
      setLocalVault(uid, vault);
    }
    localStorage.setItem(LEGACY_CLAIM_KEY, JSON.stringify({ uid, complete: true }));
    return entries.length;
  }
  return navigator.locks ? navigator.locks.request(LEGACY_CLAIM_KEY, run) : run();
}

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

// ==================== LOCAL STORAGE HELPERS ====================

function getLocalVault(uid: string | null): Record<string, SavedRtGenealogy> {
  try {
    const raw = localStorage.getItem(vaultKey(uid));
    if (!raw) return {};
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading RT Genealogy Vault from localStorage:', err);
    return {};
  }
}

function setLocalVault(uid: string | null, vault: Record<string, SavedRtGenealogy>) {
  try {
    localStorage.setItem(vaultKey(uid), JSON.stringify(vault));
  } catch (err) {
    console.error('Error writing RT Genealogy Vault to localStorage:', err);
  }
}

// ==================== REPOSITORY SERVICE METHODS ====================

/**
 * Save or update an RT's genealogy profile into local storage and Cloud Firestore
 */
type FamilyDraft = Omit<SavedRtGenealogy, 'id' | 'matchKey' | 'createdAt' | 'updatedAt' | 'totalHeirsCount' | 'livingHeirsCount'> & { id?: string };

function familyId(entry: FamilyDraft) {
  return entry.id || (entry.sourceCaseId
    ? `case_${encodeURIComponent(JSON.stringify([entry.sourceModule, entry.sourceCaseId, entry.sourceTenantId ?? 'primary']))}`
    : crypto.randomUUID());
}

export async function recoverSavedFamily(uid: string, entry: FamilyDraft): Promise<boolean> {
  if (currentUid() !== uid) throw new Error('The signed-in account changed.');
  const id = familyId(entry);
  const vault = getLocalVault(uid);
  if (vault[id]) return false;
  const now = new Date().toISOString();
  const record: SavedRtGenealogy = {
    ...entry,
    id,
    matchKey: generateRtMatchKey(entry.rtName, entry.rtFatherOrHusbandName),
    totalHeirsCount: entry.heirs.length,
    livingHeirsCount: entry.heirs.filter(heir => !heir.isDeceased).length,
    createdAt: now,
    updatedAt: now,
  };
  const ref = doc(vaultCollection(uid), id);
  const result = await runTransaction(db, async transaction => {
    if (currentUid() !== uid) throw new Error('The signed-in account changed.');
    const existing = await transaction.get(ref);
    if (existing.exists()) return { created: false, family: existing.data() as SavedRtGenealogy };
    transaction.set(ref, JSON.parse(JSON.stringify(record)));
    return { created: true, family: record };
  });
  if (currentUid() === uid) {
    const current = getLocalVault(uid);
    if (!current[id]) setLocalVault(uid, { ...current, [id]: result.family });
  }
  return result.created;
}

export async function saveRtGenealogy(
  entry: Omit<SavedRtGenealogy, 'id' | 'matchKey' | 'createdAt' | 'updatedAt' | 'totalHeirsCount' | 'livingHeirsCount'> & {
    id?: string;
  }
): Promise<SavedRtGenealogy> {
  const matchKey = generateRtMatchKey(entry.rtName, entry.rtFatherOrHusbandName);
  const uid = currentUid();
  const vault = getLocalVault(uid);
  const id = familyId(entry);
  const now = new Date().toISOString();

  const totalHeirsCount = entry.heirs.length;
  const livingHeirsCount = entry.heirs.filter((h) => !h.isDeceased).length;

  const savedRecord: SavedRtGenealogy = {
    id,
    matchKey,
    rtName: entry.rtName.trim(),
    rtFatherOrHusbandName: (entry.rtFatherOrHusbandName || '').trim(),
    mouza: entry.mouza,
    village: entry.village,
    tahasil: entry.tahasil,
    district: entry.district,
    heirs: entry.heirs,
    totalHeirsCount,
    livingHeirsCount,
    sourceModule: entry.sourceModule,
    sourceCaseId: entry.sourceCaseId,
    sourceTenantId: entry.sourceTenantId,
    createdAt: vault[id]?.createdAt ?? now,
    updatedAt: now,
  };

  vault[id] = savedRecord;
  setLocalVault(uid, vault);

  if (uid && navigator.onLine) {
    try {
      await setDoc(doc(vaultCollection(uid), id), JSON.parse(JSON.stringify(savedRecord)));
    } catch (err) {
      console.warn('RT genealogy was saved on this device. Cloud sync failed:', err);
    }
  }

  return savedRecord;
}

/**
 * Save from Khana-2 LegalHeir array
 */
export async function saveRtGenealogyFromKhana2(
  rtName: string,
  rtFatherOrHusbandName: string,
  legalHeirs: LegalHeir[],
  meta?: { mouza?: string; village?: string; tahasil?: string; district?: string; sourceCaseId?: string; sourceTenantId?: string }
): Promise<SavedRtGenealogy | null> {
  if (!rtName || legalHeirs.length === 0) return null;

  const mappedHeirs = legalHeirs.map((lh, idx) => ({
    id: lh.id || `heir_${Date.now()}_${idx}`,
    slNo: lh.slNo || idx + 1,
    name: lh.name,
    relationship: lh.relationship,
    fatherOrHusbandName: lh.fatherOrHusbandName || lh.parentHeirName || rtName,
    parentHeirId: lh.parentHeirId,
    isDeceased: Boolean(lh.isDeceased),
    isApplicant: false,
    age: lh.age,
    phone: lh.phone,
    address: lh.address,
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
    sourceModule: 'KHANA_2',
  });
}

/**
 * Save from PPAS FarmerHeirNode array
 */
export async function saveRtGenealogyFromPpas(
  rtName: string,
  rtFatherOrHusbandName: string,
  farmerHeirs: FarmerHeirNode[],
  meta?: { mouza?: string; village?: string; tahasil?: string; district?: string; sourceCaseId?: string; sourceTenantId?: string }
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
  });
}

/**
 * Save from Column 2 Camp Annexure-II heirs array
 */
export async function saveRtGenealogyFromColumn2Camp(
  rtName: string,
  rtFatherOrHusbandName: string,
  campHeirs: Column2CampHeir[],
  meta?: { mouza?: string; village?: string; tahasil?: string; district?: string; sourceCaseId?: string; sourceTenantId?: string }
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
  });
}

/**
 * Search for a matching genealogy by RT name and optional father/husband name
 */
export async function findMatchingGenealogy(
  rtName: string,
  fatherOrHusbandName?: string
): Promise<SavedRtGenealogy | null> {
  const name = normalizeRtName(rtName);
  if (!name) return null;
  const relative = normalizeRtName(fatherOrHusbandName);
  const records = await getAllSavedGenealogies();
  const matches = records.filter(entry => {
    const entryRelative = normalizeRtName(entry.rtFatherOrHusbandName);
    return normalizeRtName(entry.rtName) === name &&
      (!relative || !entryRelative || relative === entryRelative);
  });
  return matches.length === 1 ? matches[0] : null;
}

export async function getAllSavedGenealogies(): Promise<SavedRtGenealogy[]> {
  const uid = currentUid();
  let vault = getLocalVault(uid);
  if (uid && navigator.onLine) {
    try {
      const snapshot = await getDocs(vaultCollection(uid));
      if (currentUid() !== uid) return [];
      // Keep any newer local save made while the read was in flight.
      vault = getLocalVault(uid);
      for (const document of snapshot.docs) {
        const record = document.data() as SavedRtGenealogy;
        if (!record.id || !record.rtName) continue;
        if (!vault[record.id] || record.updatedAt > vault[record.id].updatedAt) vault[record.id] = record;
      }
      setLocalVault(uid, vault);
    } catch (err) {
      console.warn('Could not fetch cloud RT genealogies:', err);
    }
  }
  if (currentUid() !== uid) return [];
  return Object.values(vault).filter(record => record.id && record.rtName)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export async function deleteSavedGenealogy(id: string): Promise<void> {
  const uid = currentUid();
  if (uid && !navigator.onLine) throw new Error('Reconnect to remove this family.');
  if (uid) await deleteDoc(doc(vaultCollection(uid), id));
  const vault = getLocalVault(uid);
  delete vault[id];
  setLocalVault(uid, vault);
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
    relationship: (h.relationship as any) || 'Son',
    parentHeirId: h.parentHeirId,
    isDeceased: Boolean(h.isDeceased),
    isClaimantLegalHeir: !h.isDeceased,
    age: h.age || '',
    phone: h.phone || '',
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
    relationship: (h.relationship as any) || 'Son',
    fatherOrHusbandName: h.fatherOrHusbandName || saved.rtName,
    parentHeirId: h.parentHeirId,
    isDeceased: Boolean(h.isDeceased),
    isApplicant: Boolean(h.isApplicant) || (idx === 0 && !h.isDeceased),
    age: h.age || '',
    phone: h.phone || '',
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
    relationship: (h.relationship as any) || 'Son',
    fatherOrHusbandName: h.fatherOrHusbandName || saved.rtName,
    parentHeirId: h.parentHeirId || null,
    isDeceased: Boolean(h.isDeceased),
    isApplicant: Boolean(h.isApplicant) || (idx === 0 && !h.isDeceased),
    age: h.age || '',
    mobileNumber: h.phone || '',
    aadhaarNumber: h.aadhaarNo || '',
    address: h.address || defaultAddress || '',
  }));
}

