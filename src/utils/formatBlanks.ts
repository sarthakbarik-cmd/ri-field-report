/**
 * Turns a finished letter into a reusable format: the parts that change from letter to letter (names, dates,
 * times, villages, khata/plot/case numbers, the incoming reference) become blanks like {{Village}}.
 * Runs on this device, no AI: the RI reviews every guess before saving.
 */
/** A blank holds text, a date, a time, or a family tree drawn from the RT Vault. */
export type BlankKind = 'text' | 'date' | 'time' | 'family';
export type BlankCalendar = '' | 'event' | 'reminder';
/** Where a blank's value comes from when a format is used; 'typed' (or none) is typed by hand. */
export type FieldSource = 'typed' | 'today'
  | 'profile.name' | 'profile.circle' | 'profile.tahasil' | 'profile.district'
  | 'inward.reference' | 'inward.date' | 'inward.sender' | 'inward.subject'
  | 'case.applicant' | 'case.father' | 'case.address' | 'case.village' | 'case.khata' | 'case.plot' | 'case.area' | 'case.kisam'
  | 'case.date' | 'case.time' | 'case.police' | 'case.tenants' | 'case.li' | 'case.reference' | 'case.sl'
  | 'vault.family';
export type Blank = { label: string; kind: BlankKind; calendar: BlankCalendar; text: string; spans: [number, number][]; keep: boolean; source?: FieldSource };
/** A blank of a saved format; sample is what stood there in the letter it was made from (used to refine it later). */
export type FormatField = { label: string; kind: BlankKind; calendar: BlankCalendar; source?: FieldSource; sample?: string };

const odiaDigit = '୦୧୨୩୪୫୬୭୮୯';
const toLatin = (value: string) => value.replace(/[୦-୯]/gu, digit => String(odiaDigit.indexOf(digit)));
const toOdia = (value: string) => value.replace(/[0-9]/g, digit => odiaDigit[Number(digit)]);
const digit = '[0-9୦-୯]';
const latinWord = "[A-Z][A-Za-z.'-]*";
const odiaWord = '[\\u0B00-\\u0B7F]+';

const eventKinds: [RegExp, string, string][] = [
  [/demarcat|ସୀମା\s*ନିର୍ଦ୍ଧାରଣ|ସୀମାଙ୍କନ|ମାପଜୋଖ/iu, 'Demarcation date', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ'],
  [/hearing|ଶୁଣାଣି/iu, 'Hearing date', 'ଶୁଣାଣି ତାରିଖ'],
  [/meeting|ବୈଠକ|ସଭା/iu, 'Meeting date', 'ବୈଠକ ତାରିଖ'],
  [/camp|ଶିବିର/iu, 'Camp date', 'ଶିବିର ତାରିଖ'],
  [/eviction|ଉଚ୍ଛେଦ/iu, 'Eviction date', 'ଉଚ୍ଛେଦ ତାରିଖ'],
  [/spot|field (?:enquiry|inquiry|verification)|ସରଜମିନ|କ୍ଷେତ୍ର ତଦନ୍ତ/iu, 'Field enquiry date', 'ସରଜମିନ ତଦନ୍ତ ତାରିଖ'],
];
const deadline = /submi|furnish|on or before|ଦାଖଲ/iu;

// Words that follow a name in Odia letters, not part of it.
const afterName = new Set(['ଉପସ୍ଥିତ', 'ଜମି', 'ଜମିର', 'ଗ୍ରାମ', 'ମୌଜା', 'ଓ', 'ଏବଂ', 'ପିତା', 'ସ୍ୱାମୀ', 'ସାଙ୍ଗକୁ', 'ଦ୍ୱାରା', 'ନିମନ୍ତେ', 'ପାଇଁ', 'ରହିବେ', 'ଆବେଦନ', 'ଆବେଦନକାରୀ', 'ବାସିନ୍ଦା', 'ସାଂ', 'ଗାଁ']);

/** An Odia name ends before a case ending (ସାହୁଙ୍କ → ସାହୁ) or a word that follows names. */
function odiaName(value: string) {
  const kept: string[] = [];
  for (const word of value.trim().split(/\s+/u)) {
    if (afterName.has(word)) break;
    const ending = word.search(/ଙ୍କ|ଙ୍କୁ|ଙ୍କର/u);
    if (ending === 0) break;
    if (ending > 0) { kept.push(word.slice(0, ending)); break; }
    kept.push(word);
  }
  return kept.join(' ');
}

/** Where each line starts, to look at the sentence around a match. */
function lineAt(text: string, index: number) {
  const start = text.lastIndexOf('\n', index - 1) + 1;
  const end = text.indexOf('\n', index);
  return { start, line: text.slice(start, end < 0 ? text.length : end) };
}

/** The letter number and date lines at the top are filled in on issue: never blanks. */
function inIssueLine(text: string, index: number) {
  const { start, line } = lineAt(text, index);
  return text.slice(0, start).split('\n').length <= 8 && line.length < 60
    && /^\s*(?:letter\s*(?:no\.?|number)|memo\s*no\.?|ପତ୍ର\s*ସଂଖ୍ୟା|date|dated|ତାରିଖ)(?![\p{L}\p{M}])/iu.test(line);
}

export function detectBlanks(text: string, { villages = [] as string[], odia = false } = {}): Blank[] {
  const found: { start: number; end: number; label: string; kind: BlankKind; calendar: BlankCalendar }[] = [];
  const add = (start: number, end: number, label: string, kind: BlankKind = 'text', calendar: BlankCalendar = '') => {
    const value = text.slice(start, end);
    const trimmed = value.trim();
    if (!trimmed) return;
    start += value.indexOf(trimmed);
    end = start + trimmed.length;
    // "at 10 a.m." at the end of a sentence: the full stop stays in the letter.
    if (kind === 'time' && text[end - 1] === '.' && /^\s|^$/u.test(text.slice(end, end + 1))) end -= 1;
    if (found.some(item => start < item.end && end > item.start)) return;
    found.push({ start, end, label, kind, calendar });
  };
  const each = (pattern: RegExp, group: number, label: (match: RegExpMatchArray) => string | undefined, kind?: BlankKind, calendar?: (match: RegExpMatchArray) => BlankCalendar, trim?: (value: string) => string) => {
    // The d flag gives where the captured part starts.
    for (const match of text.matchAll(new RegExp(pattern.source, pattern.flags.includes('d') ? pattern.flags : pattern.flags + 'd'))) {
      const span = match.indices?.[group];
      if (!span) continue;
      if (inIssueLine(text, span[0])) continue;
      const name = label(match);
      const end = trim ? span[0] + trim(text.slice(span[0], span[1])).length : span[1];
      if (name) add(span[0], end, name, kind, calendar?.(match) ?? '');
    }
  };
  const t = (en: string, or: string) => odia ? or : en;

  // The incoming reference: the whole value after "Ref:".
  each(/^[ \t]*(?:\*\*)?(?:ref(?:erence)?\.?|ସୂତ୍ର|ସନ୍ଦର୍ଭ)(?:\*\*)?\s*[:：–-]\s*(.+)$/gimu, 1, () => t('Reference', 'ସୂତ୍ର'));
  // Dates, named by what happens on them.
  for (const match of text.matchAll(new RegExp(`(?<![0-9୦-୯])${digit}{1,2}[./-]${digit}{1,2}[./-]${digit}{4}(?![0-9୦-୯])`, 'gu'))) {
    const start = match.index ?? 0;
    if (inIssueLine(text, start)) continue;
    const { line } = lineAt(text, start);
    const due = deadline.test(line);
    const kind = due ? undefined : eventKinds.find(([pattern]) => pattern.test(line));
    add(start, start + match[0].length, due ? t('Report due date', 'ପ୍ରତିବେଦନ ଦାଖଲ ତାରିଖ') : kind ? kind[odia ? 2 : 1] : t('Date', 'ତାରିଖ'), 'date',
      due ? 'reminder' : kind ? 'event' : '');
  }
  // Times: "10 AM", "10:30 a.m.", "ସକାଳ ୧୦ ଘଟିକା".
  each(new RegExp(`\\b(${digit}{1,2}(?:[:.]${digit}{2})?\\s*(?:a\\.?\\s?m\\.?|p\\.?\\s?m\\.?))`, 'giu'), 1, () => t('Time', 'ସମୟ'), 'time');
  each(new RegExp(`((?:ସକାଳ|ପୂର୍ବାହ୍ନ|ଅପରାହ୍ନ|ଦିନ|ସନ୍ଧ୍ୟା)?\\s*${digit}{1,2}(?:[:.]${digit}{2})?\\s*ଘଟିକା)`, 'gu'), 1, () => t('Time', 'ସମୟ'), 'time');
  // People: after Sri/Smt, and their father or husband after S/o, D/o, W/o.
  each(new RegExp(`(?:S\\/o|D\\/o|W\\/o|C\\/o|son of|daughter of|wife of)\\.?\\s*[-:]?\\s*(?:(?:Sri|Shri|Late)\\.?\\s+)?((?:${latinWord}\\s?){1,3})`, 'gu'), 1,
    match => /W\/o|wife/iu.test(match[0]) ? t('Husband’s name', 'ସ୍ୱାମୀଙ୍କ ନାମ') : t('Father’s name', 'ପିତାଙ୍କ ନାମ'));
  each(new RegExp(`(?:ପିତା|ସ୍ୱାମୀ)\\s*[-:–]?\\s*(?:ସ୍ୱର୍ଗତ\\s*)?((?:${odiaWord}\\s?){1,3})`, 'gu'), 1,
    match => match[0].startsWith('ସ୍ୱାମୀ') ? t('Husband’s name', 'ସ୍ୱାମୀଙ୍କ ନାମ') : t('Father’s name', 'ପିତାଙ୍କ ନାମ'), undefined, undefined, odiaName);
  each(new RegExp(`\\b(?:Sri|Shri|Smt|Srimati|Kumari|Mr|Mrs|Ms)\\.?\\s+((?:${latinWord}\\s?){1,3})`, 'gu'), 1, () => t('Name', 'ନାମ'));
  each(new RegExp(`(?:ଶ୍ରୀମତୀ|ଶ୍ରୀ|କୁମାରୀ)\\s*((?:${odiaWord}\\s?){1,3})`, 'gu'), 1, () => t('Name', 'ନାମ'), undefined, undefined, odiaName);
  // Land: khata, plot, area, case and memo numbers in the body.
  each(new RegExp(`(?:khata|ଖାତା)\\s*(?:no\\.?|number|ନଂ|ନମ୍ବର)?\\s*[:.–-]?\\s*(${digit}+(?:[/-]${digit}+)*)`, 'giu'), 1, () => t('Khata no.', 'ଖାତା ନଂ'));
  each(new RegExp(`(?:plot|ପ୍ଲଟ)\\s*(?:no\\.?|number|ନଂ|ନମ୍ବର)?\\s*[:.–-]?\\s*(${digit}+(?:[/-]${digit}+)*(?:\\s*(?:,|and|ଓ)\\s*${digit}+)*)`, 'giu'), 1, () => t('Plot no.', 'ପ୍ଲଟ ନଂ'));
  each(new RegExp(`(${digit}+[.]${digit}+)\\s*(?:acres?|ac\\.?|ଏକର|ଡେସିମିଲ|decimals?)`, 'giu'), 1, () => t('Area', 'ରକବା'));
  each(new RegExp(`(?:case|ମାମଲା|କେସ)\\s*(?:no\\.?|number|ନଂ|ନମ୍ବର)\\s*[:.–-]?\\s*(${digit}+(?:[/-]${digit}+)*)`, 'giu'), 1, () => t('Case no.', 'ମାମଲା ନଂ'));
  each(new RegExp(`(?:memo|letter)\\s*no\\.?\\s*[:.–-]?\\s*(${digit}+(?:[/-]${digit}+)*)`, 'giu'), 1, () => t('Memo no.', 'ପତ୍ର ସଂଖ୍ୟା'));
  // Villages: the circle's villages, and words next to "village", "mouza", "ଗ୍ରାମ".
  each(new RegExp(`(?:village|mouza|ମୌଜା)\\s*[:–-]?\\s*(${latinWord})`, 'giu'), 1, () => t('Village', 'ଗ୍ରାମ'));
  each(new RegExp(`(${odiaWord})\\s*(?:ଗ୍ରାମ|ମୌଜା)`, 'gu'), 1, () => t('Village', 'ଗ୍ରାମ'));
  for (const village of villages.filter(name => name.trim().length > 2)) {
    for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])${village.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\p{L}\\p{M}])`, 'gu'))) {
      add(match.index ?? 0, (match.index ?? 0) + match[0].length, t('Village', 'ଗ୍ରାମ'));
    }
  }

  // One blank per distinct text; the same name or village elsewhere in the letter becomes the same blank.
  const blanks: Blank[] = [];
  for (const item of found.sort((a, b) => a.start - b.start)) {
    const value = text.slice(item.start, item.end);
    const same = blanks.find(blank => blank.text === value);
    if (same) { same.spans.push([item.start, item.end]); continue; }
    blanks.push({ label: item.label, kind: item.kind, calendar: item.calendar, text: value, spans: [[item.start, item.end]], keep: true });
  }
  for (const blank of blanks) {
    if (blank.text.length < 4) continue;
    for (const [start, end] of occurrences(text, blank.text)) {
      if (!found.some(item => start < item.end && end > item.start)) blank.spans.push([start, end]);
    }
  }
  return uniqueLabels(blanks);
}

/** Every other place the same text stands as a whole word. */
export function occurrences(text: string, value: string): [number, number][] {
  const result: [number, number][] = [];
  for (let index = text.indexOf(value); index >= 0; index = text.indexOf(value, index + value.length)) {
    const before = text[index - 1] ?? ' ';
    const after = text[index + value.length] ?? ' ';
    if (!/[\p{L}\p{M}\p{N}]/u.test(before) && !/[\p{L}\p{M}\p{N}]/u.test(after)) result.push([index, index + value.length]);
  }
  return result;
}

/** Two different names both guessed as "Name" become "Name" and "Name 2". */
export function uniqueLabels(blanks: Blank[]) {
  const seen = new Map<string, number>();
  return blanks.map(blank => {
    const count = (seen.get(blank.label) ?? 0) + 1;
    seen.set(blank.label, count);
    return count > 1 ? { ...blank, label: `${blank.label} ${count}` } : blank;
  });
}

/** The format text: each kept blank's places replaced by {{label}}. */
export function buildTemplate(text: string, blanks: Blank[]) {
  const spans = blanks.filter(blank => blank.keep && blank.label.trim())
    .flatMap(blank => blank.spans.map(([start, end]) => ({ start, end, label: blank.label.trim() })))
    .sort((a, b) => a.start - b.start)
    .filter((span, index, all) => !all.slice(0, index).some(other => span.start < other.end));
  let result = '';
  let at = 0;
  for (const span of spans) {
    result += text.slice(at, span.start) + `{{${span.label}}}`;
    at = span.end;
  }
  return result + text.slice(at);
}

export const placeholder = /\{\{([^{}\n]+)\}\}/gu;

/** A value as it is written in the letter: dates as 20.12.2026, times as 10:30 AM or ସକାଳ ୧୦.୩୦ ଘଟିକା. */
export function writtenValue(field: FormatField | undefined, value: string, odia: boolean) {
  if (!value) return '';
  if (field?.kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const text = value.split('-').reverse().join('.');
    return odia ? toOdia(text) : text;
  }
  if (field?.kind === 'time' && /^\d{2}:\d{2}$/.test(value)) {
    const [hour, minute] = value.split(':').map(Number);
    if (odia) {
      const period = hour < 12 ? 'ସକାଳ' : hour < 17 ? 'ଅପରାହ୍ନ' : 'ସନ୍ଧ୍ୟା';
      const twelve = hour % 12 || 12;
      return `${period} ${toOdia(String(twelve))}${minute ? `.${toOdia(String(minute).padStart(2, '0'))}` : ''} ଘଟିକା`;
    }
    return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${hour < 12 ? 'AM' : 'PM'}`;
  }
  return value;
}

/** A letter from a format: filled blanks, and a line for each blank still empty. */
/**
 * A letter from a format: filled blanks, and a line for each blank still empty. Also:
 * - a table row ending in ⟦repeat⟧ is written once per line of its blanks' values (a first cell that is a serial number counts up);
 * - lines between ⟦if: Name⟧ and ⟦/if⟧ are kept only when the paragraph is ticked (values['?Name'] === 'yes');
 * - a family-tree blank becomes a ⟦family:id⟧ line, drawn as the tree in the letter.
 */
export function fillTemplate(template: string, fields: FormatField[], values: Record<string, string>, odia: boolean) {
  const fieldOf = (label: string) => fields.find(field => field.label === label);
  const one = (label: string, value: string) => {
    const field = fieldOf(label);
    if (field?.kind === 'family') return value.trim() ? familyLine(value.trim()) : '__________';
    return writtenValue(field, value.trim(), odia) || '__________';
  };
  const out: string[] = [];
  let skipping = 0;
  for (const line of template.split('\n')) {
    const open = line.match(optionalOpen);
    if (open) { if (skipping || values[`?${open[1].trim()}`] !== 'yes') skipping++; continue; }
    if (optionalClose.test(line)) { if (skipping) skipping--; continue; }
    if (skipping) continue;
    // Outside a repeating row, a blank that also fills table rows reads as its rows' values in a list ("Testgaon, Otherpur").
    const all = (label: string) => {
      const rows = [...new Set((values[label] ?? '').split('\n').map(value => value.trim()).filter(Boolean))];
      return rows.length > 1 && fieldOf(label)?.kind !== 'family' ? rows.map(value => one(label, value)).join(', ') : one(label, rows[0] ?? '');
    };
    if (!line.trimEnd().endsWith(repeatMark)) { out.push(line.replace(placeholder, (_, label: string) => all(label))); continue; }
    const row = line.trimEnd().slice(0, -repeatMark.length).trimEnd();
    const labels = templateLabels(row);
    const count = Math.max(1, ...labels.map(label => (values[label] ?? '').split('\n').length));
    for (let index = 0; index < count; index++) {
      let filled = row.replace(placeholder, (_, label: string) => one(label, (values[label] ?? '').split('\n')[index] ?? ''));
      // "| 1 | …" or "| ୧ | …": the serial number counts up.
      filled = filled.replace(/^(\s*\|\s*)([0-9୦-୯]+)(\s*\|)/u, (_, before: string, number: string, after: string) =>
        before + (/[୦-୯]/u.test(number) ? toOdia(String(index + 1)) : String(index + 1)) + after);
      out.push(filled);
    }
  }
  // A left-out paragraph leaves no extra gap.
  return out.join('\n').replace(/\n{3,}/gu, '\n\n');
}

/** The blanks of a format, in the order they first appear. */
export function templateLabels(template: string) {
  return [...new Set([...template.matchAll(placeholder)].map(match => match[1]))];
}

/** Marks a table row that repeats, written at the end of the row's line in a format. */
export const repeatMark = '⟦repeat⟧';
export const optionalOpen = /^\s*⟦if:\s*([^⟧]+)⟧\s*$/u;
export const optionalClose = /^\s*⟦\/if⟧\s*$/u;
/** A family tree from the RT Vault, on a line of its own in a letter. */
export const familyMarker = /^\s*⟦family:([A-Za-z0-9_-]+)⟧\s*$/u;
export const familyLine = (id: string) => `⟦family:${id}⟧`;
/** The Vault families a letter draws. */
export const familyIds = (text: string) => text.split('\n').flatMap(line => line.match(familyMarker)?.[1] ?? []);
/** Optional paragraphs of a format, by name. */
export const optionalLabels = (template: string) => [...new Set(template.split('\n').flatMap(line => line.match(optionalOpen)?.[1].trim() ?? []))];
/** Blanks in a repeating table row. */
export const repeatLabels = (template: string) =>
  new Set(template.split('\n').filter(line => line.trimEnd().endsWith(repeatMark)).flatMap(line => templateLabels(line)));

/** What a filled value of a detected date or time was, for the fill-in form (20.12.2026 → 2026-12-20). */
export function inputValue(kind: BlankKind, text: string) {
  const plain = toLatin(text);
  if (kind === 'date') {
    const match = plain.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/u);
    return match ? `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}` : '';
  }
  if (kind === 'time') {
    // "10:30 AM", "2.15 pm", "14:00" → "HH:MM" for a time box.
    const match = plain.match(/(\d{1,2})[:.](\d{2})\s*([AaPp])?\.?\s*[Mm]?/u);
    if (!match) return '';
    let hours = Number(match[1]) % 24;
    if (match[3]?.toLowerCase() === 'p' && hours < 12) hours += 12;
    if (match[3]?.toLowerCase() === 'a' && hours === 12) hours = 0;
    return `${String(hours).padStart(2, '0')}:${match[2]}`;
  }
  return plain;
}
