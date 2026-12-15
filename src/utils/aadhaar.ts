/**
 * Aadhaar across all modules: the full 12-digit number is kept and shared between modules; screens hide it
 * until asked, and prints show only the last 4 digits ("XXXX XXXX 1234"). Older Legal Heir cases saved
 * between 14 and 15 Dec 2026 hold only the last 4 digits (aadhaarLast4).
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

/** How the number appears in print, and on screen while hidden. */
export function maskedAadhaar(last4?: string | null) {
  const digits = aadhaarLast4(last4);
  return digits ? `XXXX XXXX ${digits}` : '';
}

/** Groups the digits typed so far as "1234 5678 9012". */
export function formatAadhaar(digits: string) {
  return aadhaarDigits(digits).slice(0, 12).replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** What is wrong with a typed number, or '' when it is a valid Aadhaar number (or still empty). */
export function aadhaarProblem(value: string, language: 'en' | 'or' = 'en') {
  const digits = aadhaarDigits(value);
  if (!digits) return '';
  const odia = language === 'or';
  if (digits.length < 12) return odia ? `${digits.length} ଅଙ୍କ ଲେଖାଯାଇଛି। ଆଧାରରେ ୧୨ ଅଙ୍କ ଥାଏ।` : `${digits.length} of 12 digits entered.`;
  if (!isValidAadhaar(digits)) return odia ? 'ଏହା ଠିକ୍ ଆଧାର ନମ୍ବର ନୁହେଁ। ପୁଣି ଯାଞ୍ଚ କରନ୍ତୁ।' : 'This is not a valid Aadhaar number. Check it again.';
  return '';
}

/** A person's stored Aadhaar: the full number, else the last 4 digits an older Legal Heir case kept. */
export function storedAadhaar(member?: { aadhaarNo?: string; aadhaarLast4?: string } | null) {
  return aadhaarDigits(member?.aadhaarNo || member?.aadhaarLast4 || '');
}
