/**
 * The one person record shared by every heir screen and the RT Vault.
 *
 * Modules keep their own stored field names (Column 2 saves `mobileNumber` / `aadhaarNumber`, the rest
 * `phone` / `aadhaarNo`), so saved cases need no conversion. Every copy between a module and the Vault,
 * or between Column 2 and the offline Khana-2 case, goes through `toPerson` and one of the `personTo…`
 * functions, so no detail is lost on the way.
 *
 * Age: the RI types an age or a birth year; the other is worked out. A birth year worked out from an
 * age is marked approximate. Prints work out the age on the case's enquiry date, so a report shows the
 * age on the day of enquiry however late it is printed. `age` is still saved (the age on that date) for
 * older readers.
 */
import type { Column2CampHeir, FarmerHeirNode, LegalHeir, LegalHeirMember, PersonRecord, PersonSharedFields } from '../types';
import { canonicalHeirRelationship } from './heirLineage';
import { aadhaarDigits } from './aadhaar';

export type { PersonRecord };

type AgeFields = { age?: string | number | null; birthYear?: string; birthYearApprox?: boolean; deathYear?: string; isDeceased?: boolean };

const latinDigits = (value: string) => value.replace(/[୦-୯]/g, digit => String(digit.charCodeAt(0) - 0x0B66));

/** The four-digit year in a date written any way the app stores it (2025-07-03, 03-07-2025, ୦୩/୦୭/୨୦୨୫, ISO time). */
export function yearOf(date?: string | null): number | undefined {
  const match = latinDigits(String(date ?? '')).match(/(?:^|\D)(1[89]\d\d|20\d\d)(?!\d)/);
  return match ? Number(match[1]) : undefined;
}

const currentYear = () => new Date().getFullYear();

/** The first whole number in a value (Odia digits accepted): "45", "45 yrs" and "45-50" give 45. */
function wholeNumber(value: unknown): number | undefined {
  const digits = latinDigits(String(value ?? '')).match(/\d+/)?.[0];
  return digits ? Number(digits) : undefined;
}

/** Year text the RI typed, kept to 4 digits. */
export const yearDigits = (value: string) => latinDigits(value).replace(/\D/g, '').slice(0, 4);

const plausibleYear = (year: number | undefined) => year !== undefined && year >= 1850 && year <= currentYear() + 1;

/** The birth year for an age on a date ('' when the age is empty or impossible). */
export function birthYearFromAge(age: unknown, asOf?: string): string {
  const years = wholeNumber(age);
  if (years === undefined || years > 130) return '';
  return String((yearOf(asOf) ?? currentYear()) - years);
}

/**
 * The age on a date: from the birth year when known, otherwise the typed age. For a deceased member
 * with a year of death, the age stops at death.
 */
export function ageOn(person: AgeFields, asOf?: string): string {
  const born = wholeNumber(person.birthYear);
  if (plausibleYear(born)) {
    const died = person.isDeceased ? wholeNumber(person.deathYear) : undefined;
    const on = Math.min(yearOf(asOf) ?? currentYear(), plausibleYear(died) ? died! : Infinity);
    return on >= born! ? String(on - born!) : '';
  }
  const age = wholeNumber(person.age);
  return age === undefined ? '' : String(age);
}

/** Age at death, when both years are known ('' otherwise). */
export function ageAtDeath(person: AgeFields): string {
  const born = wholeNumber(person.birthYear);
  const died = wholeNumber(person.deathYear);
  return plausibleYear(born) && plausibleYear(died) && died! >= born! ? String(died! - born!) : '';
}

/**
 * Old cases kept only a typed age. Give such a member a birth year (approximate) from the age on the
 * case's own date; members that already have one are returned unchanged.
 */
export function withBirthYear<T extends AgeFields>(person: T, asOf?: string): T {
  if (person.birthYear || wholeNumber(person.age) === undefined) return person;
  const birthYear = birthYearFromAge(person.age, asOf);
  return birthYear ? { ...person, birthYear, birthYearApprox: true } : person;
}

/** The age fields after the RI typed an age. */
export function fromTypedAge(age: string, asOf?: string) {
  const birthYear = birthYearFromAge(age, asOf);
  return { age, birthYear, birthYearApprox: Boolean(birthYear) };
}

/** The age fields after the RI typed a birth year. */
export function fromTypedBirthYear(birthYear: string, asOf?: string, person: AgeFields = {}) {
  return { birthYear, birthYearApprox: false, age: birthYear.length === 4 ? ageOn({ ...person, birthYear }, asOf) : '' };
}

// ==================== ONE WAY IN, ONE WAY OUT ====================

/** Any module's heir, as stored (field names differ by module). */
type AnyHeir = Partial<Omit<LegalHeir, 'parentHeirId' | 'relationship'>> & Partial<Omit<Column2CampHeir, 'parentHeirId' | 'relationship'>>
  & Partial<Omit<LegalHeirMember, 'parentHeirId' | 'relationship' | 'age'>> & {
    id?: string; name?: string; relationship?: string; parentHeirId?: string | null;
    proofReference?: string; statusVerified?: boolean;
  };

const text = (value: unknown) => (typeof value === 'string' ? value : value == null ? '' : String(value));

/** Optional fields are left out rather than saved empty, so Vault records stay small and comparable. */
function present<T extends object>(record: T): T {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== undefined && value !== '' && value !== null)) as T;
}

/**
 * The shared record for a heir of any module. `asOf` is the date the heir's typed age was true on (the
 * case's enquiry date), used only for members that have no birth year yet.
 */
export function toPerson(heir: AnyHeir, index: number, asOf?: string): PersonRecord {
  const aadhaar = aadhaarDigits(heir.aadhaarNo || heir.aadhaarNumber || '');
  const deceased = Boolean(heir.isDeceased || heir.livingStatus === 'Deceased');
  const aged = withBirthYear({ age: heir.age ?? undefined, birthYear: heir.birthYear, birthYearApprox: heir.birthYearApprox, deathYear: heir.deathYear, isDeceased: deceased }, asOf);
  return present({
    id: heir.id || `heir-${index + 1}`,
    slNo: heir.slNo ?? index + 1,
    name: text(heir.name).trim(),
    relationship: text(heir.relationship),
    fatherOrHusbandName: text(heir.fatherOrHusbandName || heir.parentHeirName),
    parentHeirId: heir.parentHeirId || undefined,
    proofReference: heir.proofReference,
    statusVerified: heir.statusVerified,
    isDeceased: deceased,
    isApplicant: heir.isApplicant,
    isPrimaryContact: heir.isPrimaryContact,
    maritalStatus: heir.maritalStatus,
    sex: heir.sex,
    birthYear: aged.birthYear,
    birthYearApprox: aged.birthYear ? Boolean(aged.birthYearApprox) : undefined,
    deathYear: deceased ? text(heir.deathYear) : undefined,
    age: ageOn(aged, asOf) || undefined,
    phone: text(heir.phone || heir.mobileNumber),
    // A legacy last-4 value (aadhaarLast4) is not read, so it stays in its own case.
    aadhaarNo: aadhaar || undefined,
    address: text(heir.address),
    remarks: text(heir.remarks),
  }) as PersonRecord;
}

/** The fields every module stores under the same name. `asOf` is the receiving case's enquiry date. */
function common(person: PersonRecord, asOf?: string) {
  return {
    ...(person.sex ? { sex: person.sex } : {}),
    ...(person.birthYear ? { birthYear: person.birthYear, birthYearApprox: Boolean(person.birthYearApprox) } : {}),
    ...(person.isDeceased && person.deathYear ? { deathYear: person.deathYear } : {}),
    ...(person.remarks ? { remarks: person.remarks } : {}),
    ...(person.aadhaarNo ? { aadhaarNo: person.aadhaarNo } : {}),
    age: ageOn(person, asOf),
  };
}

type Target = { index: number; rtName?: string; defaultAddress?: string; asOf?: string };

const relation = <R extends string>(value: string, fallback: R) => (canonicalHeirRelationship(value) || fallback) as R;

/** Offline Khana-2 (and LRMS) heir. */
export function personToLegalHeir(person: PersonRecord, { index, rtName = '', defaultAddress = '', asOf }: Target): LegalHeir {
  return {
    ...common(person, asOf),
    id: person.id || `heir_${Date.now()}_${index}`,
    slNo: person.slNo || index + 1,
    name: person.name,
    fatherOrHusbandName: person.fatherOrHusbandName || rtName,
    relationship: relation<LegalHeir['relationship']>(person.relationship, 'Son'),
    parentHeirId: person.parentHeirId || undefined,
    isDeceased: Boolean(person.isDeceased),
    isClaimantLegalHeir: !person.isDeceased,
    isApplicant: person.isApplicant,
    isPrimaryContact: person.isPrimaryContact,
    maritalStatus: person.maritalStatus,
    phone: person.phone || '',
    address: person.address || defaultAddress,
  };
}

/** PPAS heir (Legal Heir uses it for its family tree). */
export function personToFarmerNode(person: PersonRecord, { index, rtName = '', defaultAddress = '', asOf }: Target,
  noApplicantYet = false): FarmerHeirNode {
  return {
    ...common(person, asOf),
    id: person.id || `fheir_${Date.now()}_${index}`,
    name: person.name,
    relationship: relation<FarmerHeirNode['relationship']>(person.relationship, 'Son'),
    fatherOrHusbandName: person.fatherOrHusbandName || rtName,
    parentHeirId: person.parentHeirId || undefined,
    isDeceased: Boolean(person.isDeceased),
    isApplicant: !person.isDeceased && (person.isApplicant ?? (noApplicantYet && index === 0)),
    isPrimaryContact: person.isPrimaryContact,
    maritalStatus: person.maritalStatus,
    phone: person.phone || '',
    address: person.address || defaultAddress,
  };
}

/** Column 2 heir: mobile and Aadhaar are stored as mobileNumber / aadhaarNumber. */
export function personToCampHeir(person: PersonRecord, { index, rtName = '', defaultAddress = '', asOf }: Target,
  noApplicantYet = false): Column2CampHeir {
  const { aadhaarNo, ...shared } = common(person, asOf);
  const canonical = relation<Column2CampHeir['relationship']>(person.relationship, 'Son');
  return {
    ...shared,
    id: person.id || `cheir_${Date.now()}_${index}`,
    slNo: person.slNo || index + 1,
    name: person.name,
    relationship: canonical === 'Widow' ? 'Wife' : canonical,
    fatherOrHusbandName: person.fatherOrHusbandName || rtName,
    parentHeirId: person.parentHeirId || null,
    isDeceased: Boolean(person.isDeceased),
    isApplicant: !person.isDeceased && (person.isApplicant ?? (noApplicantYet && index === 0)),
    isPrimaryContact: person.isPrimaryContact,
    maritalStatus: person.maritalStatus,
    mobileNumber: person.phone || '',
    aadhaarNumber: aadhaarNo || '',
    address: person.address || defaultAddress,
  };
}

/** Sex, birth year, year of death and remarks, to carry when a screen copies a heir into another list. */
export function sharedPersonFields(heir: PersonSharedFields): PersonSharedFields {
  return present({ sex: heir.sex, birthYear: heir.birthYear, birthYearApprox: heir.birthYear ? heir.birthYearApprox : undefined,
    deathYear: heir.deathYear, remarks: heir.remarks });
}

// ==================== OLD CASES ====================

const aged = <T extends AgeFields>(heirs: T[] | undefined, asOf?: string) => heirs?.map(heir => withBirthYear(heir, asOf));

/** The date a case's typed ages were true on. */
export const caseAgeDate = (item: { enquiryDate?: string; createdAt?: string; verification?: { date?: string }; sourceAnnexureII?: { enquiryDate?: string } }) =>
  item.enquiryDate || item.verification?.date || item.sourceAnnexureII?.enquiryDate || item.createdAt;

/**
 * Cases saved before birth years were kept: each member with only an age gets a birth year (approx.)
 * from the case's own date. Run on every save; members that have one are unchanged.
 */
export function withCaseBirthYears<T extends {
  enquiryDate?: string; createdAt?: string; verification?: { date?: string }; sourceAnnexureII?: { enquiryDate?: string };
  heirs?: AgeFields[]; legalHeirs?: AgeFields[]; genealogyTree?: AgeFields[];
  offlineCorrections?: { legalHeirs?: AgeFields[] }[]; deceasedRtEntries?: { heirs?: AgeFields[] }[];
}>(item: T): T {
  const asOf = caseAgeDate(item);
  return {
    ...item,
    ...(item.heirs ? { heirs: aged(item.heirs, asOf) } : {}),
    ...(item.legalHeirs ? { legalHeirs: aged(item.legalHeirs, asOf) } : {}),
    ...(item.genealogyTree ? { genealogyTree: aged(item.genealogyTree, asOf) } : {}),
    ...(item.offlineCorrections ? { offlineCorrections: item.offlineCorrections.map(c => ({ ...c, legalHeirs: aged(c.legalHeirs, asOf) })) } : {}),
    ...(item.deceasedRtEntries ? { deceasedRtEntries: item.deceasedRtEntries.map(g => ({ ...g, heirs: aged(g.heirs, asOf) })) } : {}),
  };
}

/** Legal Heir enquiry member (relationships may be in Odia; livingStatus mirrors isDeceased). */
export function personToMember(person: PersonRecord, { asOf }: { asOf?: string } = {}): LegalHeirMember {
  return {
    ...common(person, asOf),
    id: person.id,
    name: person.name,
    relationship: person.relationship,
    fatherOrHusbandName: person.fatherOrHusbandName || '',
    parentHeirId: person.parentHeirId ?? null,
    isDeceased: Boolean(person.isDeceased),
    livingStatus: person.isDeceased ? 'Deceased' : 'Living',
    isApplicant: person.isApplicant,
    isPrimaryContact: person.isPrimaryContact,
    maritalStatus: person.maritalStatus ?? '',
    phone: person.phone || '',
    address: person.address || '',
  };
}
