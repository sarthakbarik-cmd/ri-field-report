/**
 * "Vault has newer details — update?": what a newer Vault family says differently from a case, and the
 * case's heirs with those details filled in. Copy on request only, never a live link: nobody is removed,
 * case-only choices (applicant, primary contact, family branch) stay, and issued reports never change.
 */
import type { PersonRecord, SavedRtGenealogy } from '../types';
import { canonicalHeirRelationship } from './heirLineage';
import { toPerson } from './person';

type Heir = Parameters<typeof toPerson>[0];

/** The details a Vault update can fill in, with their labels. */
const fields = [
  ['name', 'Name (ନାମ)'],
  ['fatherOrHusbandName', 'Father / husband (ପିତା / ସ୍ୱାମୀ)'],
  ['relationship', 'Relationship (ସମ୍ପର୍କ)'],
  ['isDeceased', 'Living status (ସ୍ଥିତି)'],
  ['sex', 'Sex (ଲିଙ୍ଗ)'],
  ['birthYear', 'Birth year (ଜନ୍ମ ବର୍ଷ)'],
  ['deathYear', 'Year of death (ମୃତ୍ୟୁ ବର୍ଷ)'],
  ['maritalStatus', 'Marital status (ବୈବାହିକ ସ୍ଥିତି)'],
  ['phone', 'Mobile (ମୋବାଇଲ)'],
  ['aadhaarNo', 'Aadhaar (ଆଧାର)'],
  ['address', 'Address (ଠିକଣା)'],
  ['remarks', 'Remarks (ମନ୍ତବ୍ୟ)'],
] as const;
type Field = typeof fields[number][0];

const norm = (value: unknown) => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();

function comparable(person: PersonRecord, field: Field) {
  if (field === 'relationship') return canonicalHeirRelationship(person.relationship) || norm(person.relationship);
  if (field === 'isDeceased') return person.isDeceased ? 'deceased' : 'living';
  return norm(person[field]);
}

/** The Vault's value differs and is not empty (an empty Vault value never blanks the case). */
function changedFields(mine: PersonRecord, theirs: PersonRecord): Field[] {
  return fields.map(([field]) => field).filter(field => {
    if (field !== 'isDeceased' && !comparable(theirs, field)) return false;
    // A birth year worked out from an age does not replace one the RI typed.
    if (field === 'birthYear' && theirs.birthYearApprox && mine.birthYear && !mine.birthYearApprox) return false;
    return comparable(mine, field) !== comparable(theirs, field);
  });
}

function matchPeople(mine: PersonRecord[], theirs: PersonRecord[]) {
  const pairs = new Map<string, PersonRecord>(); // Vault id → case person
  const used = new Set<string>();
  for (const person of theirs) {
    const byId = mine.find(item => item.id === person.id && !used.has(item.id));
    const match = byId ?? mine.find(item => !used.has(item.id) && norm(item.name) && norm(item.name) === norm(person.name));
    if (match) { pairs.set(person.id, match); used.add(match.id); }
  }
  return { pairs, used };
}

export type VaultChange =
  | { kind: 'changed'; name: string; details: { label: string; from: string; to: string }[] }
  | { kind: 'new'; name: string }
  | { kind: 'missing'; name: string };

const shown = (person: PersonRecord, field: Field) => field === 'isDeceased'
  ? (person.isDeceased ? 'Deceased (ମୃତ)' : 'Living (ଜୀବିତ)')
  : field === 'aadhaarNo' && person.aadhaarNo ? `XXXX XXXX ${person.aadhaarNo.slice(-4)}`
  : String(person[field] ?? '');

/** What the Vault family says differently from the case's heirs. `asOf`: the case's enquiry date. */
export function vaultChanges(caseHeirs: Heir[], saved: SavedRtGenealogy, asOf?: string): VaultChange[] {
  const mine = caseHeirs.map((heir, index) => toPerson(heir, index, asOf)).filter(person => person.name);
  const theirs = saved.heirs.map((heir, index) => toPerson(heir, index, saved.updatedAt)).filter(person => person.name);
  const { pairs, used } = matchPeople(mine, theirs);
  const label = Object.fromEntries(fields) as Record<Field, string>;
  return [
    ...theirs.flatMap((person): VaultChange[] => {
      const match = pairs.get(person.id);
      if (!match) return [{ kind: 'new', name: person.name }];
      const changed = changedFields(match, person);
      return changed.length ? [{ kind: 'changed', name: match.name, details: changed.map(field => ({
        label: label[field], from: shown(match, field), to: shown(person, field),
      })) }] : [];
    }),
    ...mine.filter(person => !used.has(person.id)).map((person): VaultChange => ({ kind: 'missing', name: person.name })),
  ];
}

/** True when the Vault family has anything to fill in (people only in the case are not a reason to ask). */
export const hasVaultUpdate = (changes: VaultChange[]) => changes.some(change => change.kind !== 'missing');

/**
 * The case's heirs with the Vault's details filled in and the Vault's new people added.
 * `toModule` turns a shared person into the screen's own heir (personToCampHeir, ...).
 */
export function mergeVaultPeople<T extends Heir & { id: string }>(caseHeirs: T[], saved: SavedRtGenealogy, asOf: string | undefined,
  toModule: (person: PersonRecord, index: number) => T): T[] {
  const mine = caseHeirs.map((heir, index) => toPerson(heir, index, asOf));
  const theirs = saved.heirs.map((heir, index) => toPerson(heir, index, saved.updatedAt)).filter(person => person.name);
  const { pairs } = matchPeople(mine.filter(person => person.name), theirs);
  const caseIdOf = (vaultId?: string) => vaultId ? pairs.get(vaultId)?.id ?? vaultId : undefined;
  const byCaseId = new Map([...pairs].map(([vaultId, person]) => [person.id, theirs.find(item => item.id === vaultId)!]));

  const updated = caseHeirs.map((heir, index) => {
    const vault = byCaseId.get(heir.id);
    if (!vault) return heir;
    const own = mine[index];
    const merged: PersonRecord = { ...own };
    for (const field of changedFields(own, vault)) {
      (merged as unknown as Record<string, unknown>)[field] = vault[field];
      if (field === 'birthYear') merged.birthYearApprox = vault.birthYearApprox;
    }
    // The case keeps its own wording for a relationship that means the same (ପୁଅ and Son).
    if (comparable(own, 'relationship') === comparable(vault, 'relationship')) merged.relationship = own.relationship;
    const converted = toModule(merged, index);
    return { ...heir, ...converted, id: heir.id, ...('slNo' in heir ? { slNo: heir.slNo } : {}),
      isApplicant: heir.isApplicant, isPrimaryContact: heir.isPrimaryContact, parentHeirId: heir.parentHeirId } as T;
  });
  const added = theirs.filter(person => !pairs.has(person.id)).map((person, offset) => toModule({
    ...person, parentHeirId: caseIdOf(person.parentHeirId), isApplicant: false, isPrimaryContact: false,
    slNo: caseHeirs.length + offset + 1,
  }, caseHeirs.length + offset));
  return [...updated, ...added];
}
