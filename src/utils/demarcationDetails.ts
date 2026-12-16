import { detectBlanks, inputValue } from './formatBlanks';

/**
 * Applicant, village, khata, plot and the fixed date and time, read from the Tahasildar's letter text (no AI).
 * Every value is shown for the RI to correct before the case starts.
 */
export function readDemarcationDetails(text: string, { villages = [] as string[], received = '' } = {}) {
  const blanks = detectBlanks(text, { villages });
  const first = (pattern: RegExp) => blanks.find(blank => pattern.test(blank.label))?.text ?? '';
  const dates = blanks.filter(blank => blank.kind === 'date').map(blank => ({ blank, value: inputValue('date', blank.text) }))
    .filter(item => item.value && (!received || item.value >= received));
  const date = (dates.find(item => item.blank.calendar === 'event') ?? dates.find(item => !item.blank.calendar) ?? dates[0])?.value ?? '';
  const time = toInputTime(first(/^Time/));
  const village = villages.find(name => name && text.includes(name)) ?? first(/^Village/);
  return { applicant: first(/^Name/), village, khata: first(/^Khata/), plot: first(/^Plot/), date, time };
}

const odiaDigits = (value: string) => value.replace(/[୦-୯]/gu, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit)));

/** "10 AM", "2:30 p.m.", "ସକାଳ ୧୦ ଘଟିକା" → "10:00", "14:30". */
export function toInputTime(value: string) {
  const plain = odiaDigits(value).toLowerCase();
  const match = plain.match(/(\d{1,2})(?:[:.](\d{2}))?/u);
  if (!match) return '';
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (/p\.?\s?m|ଅପରାହ୍ନ|ସନ୍ଧ୍ୟା/u.test(plain) && hour < 12) hour += 12;
  if (/a\.?\s?m|ସକାଳ|ପୂର୍ବାହ୍ନ/u.test(plain) && hour === 12) hour = 0;
  if (!/a\.?\s?m|p\.?\s?m|ସକାଳ|ପୂର୍ବାହ୍ନ|ଅପରାହ୍ନ|ସନ୍ଧ୍ୟା/u.test(plain) && hour >= 1 && hour <= 6) hour += 12;
  return hour < 24 && minute < 60 ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` : '';
}
