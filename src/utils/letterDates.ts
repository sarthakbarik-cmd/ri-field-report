/**
 * Finds the dates a letter fixes (for example "on 20.12.2026 at 10 AM"), to offer them for the calendar.
 * Only today or later: earlier dates in a letter are memo and letter dates. Runs on this device, no AI.
 */
export type SuggestedDate = { date: string; time: string; title: string; place: string; text: string; kind: 'event' | 'reminder' };

const odiaDigits = (value: string) => value.replace(/[୦-୯]/gu, digit => String(digit.charCodeAt(0) - '୦'.charCodeAt(0)));

// A date by which something is sent is a reminder, not an event.
const deadline = /submi|furnish|report (?:is |must be |should be )?(?:sent|due)|on or before|ଦାଖଲ/iu;

const kinds: [RegExp, string, string][] = [
  [/demarcat|ସୀମା\s*ନିର୍ଦ୍ଧାରଣ|ସୀମାଙ୍କନ|ମାପଜୋଖ/iu, 'Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ'],
  [/hearing|ଶୁଣାଣି/iu, 'Hearing', 'ଶୁଣାଣି'],
  [/meeting|ବୈଠକ|ସଭା/iu, 'Meeting', 'ବୈଠକ'],
  [/camp|ଶିବିର/iu, 'Camp', 'ଶିବିର'],
  [/eviction|ଉଚ୍ଛେଦ/iu, 'Eviction', 'ଉଚ୍ଛେଦ'],
  [/spot|field (?:enquiry|inquiry|verification)|ସରଜମିନ|କ୍ଷେତ୍ର ତଦନ୍ତ/iu, 'Field enquiry', 'ସରଜମିନ ତଦନ୍ତ'],
];

function validDate(day: number, month: number, year: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** "10 AM", "10:30 a.m.", "3 PM", "ସକାଳ ୧୦ ଘଟିକା", "ଅପରାହ୍ନ ୩ ଘଟିକା" near the date. */
function findTime(text: string) {
  const english = text.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)/iu);
  if (english) {
    let hour = Number(english[1]) % 12;
    if (/^p/iu.test(english[3])) hour += 12;
    return `${String(hour).padStart(2, '0')}:${english[2] ?? '00'}`;
  }
  const odia = text.match(/(ସକାଳ|ପୂର୍ବାହ୍ନ|ଅପରାହ୍ନ|ଦିନ|ସନ୍ଧ୍ୟା)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(?:ଘଟିକା|ଟା)/u);
  if (odia) {
    let hour = Number(odia[2]);
    if (/ଅପରାହ୍ନ|ସନ୍ଧ୍ୟା/u.test(odia[1] ?? '') && hour < 12) hour += 12;
    if (/ଦିନ/u.test(odia[1] ?? '') && hour < 7) hour += 12;
    if (hour > 23) return '';
    return `${String(hour).padStart(2, '0')}:${odia[3] ?? '00'}`;
  }
  return '';
}

export function suggestLetterDates(letter: string, today: string, { subject = '', villages = [] as string[], odia = false } = {}): SuggestedDate[] {
  const text = odiaDigits(letter);
  const found = new Map<string, SuggestedDate>();
  for (const match of text.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/gu)) {
    const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (!validDate(day, month, year)) continue;
    const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (date < today || found.has(date)) continue;
    const start = match.index ?? 0;
    // The sentence around the date says what happens and where.
    const before = text.slice(Math.max(0, text.lastIndexOf('\n', start - 1) + 1, start - 160), start);
    const after = text.slice(start + match[0].length, start + match[0].length + 80).split('\n')[0];
    const around = `${before}${match[0]}${after}`;
    const due = deadline.test(around);
    const kind = due ? undefined : kinds.find(([pattern]) => pattern.test(around)) ?? kinds.find(([pattern]) => pattern.test(subject));
    // A named office or hall next to the date is the place; otherwise a village of the circle.
    const venue = `${match[0]}${after}`.match(/\b(?:in|at)\s+(?:the\s+)?((?:[A-Z][\w.'-]*\s+){0,3}(?:office|Office|Collectorate|hall|Hall|Bhawan|Bhavan|premises))/u)?.[1]
      ?? around.match(/((?<![\u0B00-\u0B7F])(?![^\s]*ଘଟିକା)[\u0B00-\u0B7F]+\s+(?:କାର୍ଯ୍ୟାଳୟ|ଭବନ|ହଲ))/u)?.[1];
    const place = venue?.trim() ?? villages.filter(village => village && around.includes(village)).sort((a, b) => b.length - a.length)[0]
      ?? villages.filter(village => village && text.includes(village)).sort((a, b) => b.length - a.length)[0] ?? '';
    found.set(date, {
      date, time: findTime(after) || findTime(before.slice(-40)), place,
      title: due ? (odia ? 'ପ୍ରତିବେଦନ ଦାଖଲ' : 'Report due') : kind ? kind[odia ? 2 : 1] : subject.trim().slice(0, 60),
      kind: due ? 'reminder' : 'event',
      text: around.trim().slice(-140),
    });
  }
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date));
}
