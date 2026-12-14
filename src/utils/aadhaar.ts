import type { LegalHeirEnquiryCase } from '../types';

/**
 * Aadhaar in the Legal Heir report: the RI may type the full 12-digit number to check it, but only the last
 * 4 digits are kept, saved and printed (as "XXXX XXXX 1234"). The full number never reaches the cloud or paper.
 */

const ODIA_DIGITS = '୦୧୨୩୪୫୬୭୮୯';

/** Digits only, with Odia digits read as their Latin values. */
export function aadhaarDigits(value: string) {
  return value.replace(/[୦-୯]/g, digit => String(ODIA_DIGITS.indexOf(digit))).replace(/\D/g, '');
}

// Verhoeff check digit tables (UIDAI uses the Verhoeff scheme for the 12th digit).
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

/** A real Aadhaar number: 12 digits, not starting with 0 or 1, with a valid Verhoeff check digit. */
export function isValidAadhaar(value: string) {
  const digits = aadhaarDigits(value);
  if (!/^[2-9]\d{11}$/.test(digits)) return false;
  let check = 0;
  digits.split('').reverse().forEach((digit, index) => { check = D[check][P[index % 8][Number(digit)]]; });
  return check === 0;
}

/** The last 4 digits of any stored value (a legacy full number or already 4 digits); '' when there are none. */
export function aadhaarLast4(value?: string | null) {
  const digits = aadhaarDigits(value ?? '');
  return digits.length >= 4 ? digits.slice(-4) : '';
}

/** How the number appears on screen and in print. */
export function maskedAadhaar(last4?: string | null) {
  const digits = aadhaarLast4(last4);
  return digits ? `XXXX XXXX ${digits}` : '';
}

/**
 * Removes full Aadhaar numbers from a Legal Heir case, keeping the last 4 digits. Run on every case read from or
 * written to the cloud, so older cases that held full numbers are cut down too.
 */
function maskMember<T extends { aadhaarNo?: string; aadhaarLast4?: string }>({ aadhaarNo, ...member }: T): Omit<T, 'aadhaarNo'> & { aadhaarLast4?: string } {
  const last4 = member.aadhaarLast4 || aadhaarLast4(aadhaarNo);
  return { ...member, ...(last4 ? { aadhaarLast4: last4 } : {}) };
}

export function withMaskedAadhaar(record: LegalHeirEnquiryCase): LegalHeirEnquiryCase {
  const { applicantAadhaar, ...rest } = record;
  const applicantLast4 = record.applicantAadhaarLast4 || aadhaarLast4(applicantAadhaar);
  return {
    ...rest,
    ...(applicantLast4 ? { applicantAadhaarLast4: applicantLast4 } : {}),
    legalHeirs: (record.legalHeirs ?? []).map(maskMember),
    // The family tree holds its own copy of each person.
    ...(record.genealogyTree ? { genealogyTree: record.genealogyTree.map(node => {
      const { aadhaarNo: _full, aadhaarNumber: _number, ...rest } = node as typeof node & { aadhaarNo?: string; aadhaarNumber?: string };
      return rest;
    }) } : {}),
    witnesses: (record.witnesses ?? []).map(({ aadhaarNo, ...witness }) => {
      const last4 = witness.aadhaarLast4 || aadhaarLast4(aadhaarNo);
      return { ...witness, ...(last4 ? { aadhaarLast4: last4 } : {}) };
    }),
  };
}
