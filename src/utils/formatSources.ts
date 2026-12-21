import { occurrences, optionalClose, optionalOpen, placeholder, repeatMark, writtenValue } from './formatBlanks';
import type { Blank, BlankKind, FieldSource, FormatField } from './formatBlanks';
import type { DemarcationValues } from './demarcationLetters';
import { directionEnglish, directionOdia } from '../services/demarcations';
import { applicationPlots } from './demarcationLandCheck';

/** The sources a blank can be filled from, with their names on screen. */
export const fieldSources: { value: FieldSource; en: string; or: string; kind?: BlankKind }[] = [
  { value: 'typed', en: 'Typed by hand', or: 'ହାତରେ ଲେଖିବେ' },
  { value: 'today', en: "Today's date", or: 'ଆଜିର ତାରିଖ', kind: 'date' },
  { value: 'inward.reference', en: 'Inward letter: its number', or: 'ପ୍ରାପ୍ତ ପତ୍ର: ସଂଖ୍ୟା' },
  { value: 'inward.date', en: 'Inward letter: its date', or: 'ପ୍ରାପ୍ତ ପତ୍ର: ତାରିଖ', kind: 'date' },
  { value: 'inward.sender', en: 'Inward letter: sender', or: 'ପ୍ରାପ୍ତ ପତ୍ର: ପ୍ରେରକ' },
  { value: 'inward.subject', en: 'Inward letter: subject', or: 'ପ୍ରାପ୍ତ ପତ୍ର: ବିଷୟ' },
  { value: 'case.applicant', en: 'Case: applicant', or: 'ମାମଲା: ଆବେଦକ' },
  { value: 'case.father', en: "Case: applicant's father/husband", or: 'ମାମଲା: ପିତା/ସ୍ୱାମୀ' },
  { value: 'case.address', en: 'Case: address', or: 'ମାମଲା: ଠିକଣା' },
  { value: 'case.village', en: 'Case: village', or: 'ମାମଲା: ଗ୍ରାମ' },
  { value: 'case.khata', en: 'Case: khata', or: 'ମାମଲା: ଖାତା' },
  { value: 'case.plot', en: 'Case: plot(s)', or: 'ମାମଲା: ପ୍ଲଟ' },
  { value: 'case.area', en: 'Case: area', or: 'ମାମଲା: ରକବା' },
  { value: 'case.kisam', en: 'Case: kisam', or: 'ମାମଲା: କିସମ' },
  { value: 'case.date', en: 'Case: demarcation date', or: 'ମାମଲା: ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ', kind: 'date' },
  { value: 'case.time', en: 'Case: time', or: 'ମାମଲା: ସମୟ', kind: 'time' },
  { value: 'case.police', en: 'Case: police station', or: 'ମାମଲା: ଥାନା' },
  { value: 'case.tenants', en: 'Case: boundary tenants', or: 'ମାମଲା: ଚୌହଦୀ ପ୍ରଜା' },
  { value: 'case.li', en: 'Case: LI case number', or: 'ମାମଲା: LI ନଂ' },
  { value: 'case.sl', en: 'Case: our SL number', or: 'ମାମଲା: ଆମ କ୍ର.ନଂ' },
  { value: 'case.reference', en: "Case: Tahasildar's letter", or: 'ମାମଲା: ତହସିଲଦାରଙ୍କ ପତ୍ର' },
  { value: 'profile.name', en: 'Your name', or: 'ଆପଣଙ୍କ ନାମ' },
  { value: 'profile.circle', en: 'Your RI circle', or: 'ଆପଣଙ୍କ RI ସର୍କଲ' },
  { value: 'profile.tahasil', en: 'Your tahasil', or: 'ଆପଣଙ୍କ ତହସିଲ' },
  { value: 'profile.district', en: 'Your district', or: 'ଆପଣଙ୍କ ଜିଲ୍ଲା' },
  { value: 'vault.family', en: 'Family tree (RT Vault)', or: 'ବଂଶାବଳୀ (RT Vault)', kind: 'family' },
];
export const sourceName = (source: FieldSource | undefined, odia: boolean) =>
  fieldSources.find(item => item.value === (source ?? 'typed'))?.[odia ? 'or' : 'en'] ?? '';

/** A sensible source for a blank from its name and kind; the RI can change it. */
export function guessSource(label: string, kind: BlankKind): FieldSource {
  if (kind === 'family') return 'vault.family';
  if (kind === 'date') return /demarc|ସୀମା|field|ସରଜମିନ/iu.test(label) ? 'case.date' : /letter|ପତ୍ର|ref|ସୂତ୍ର/iu.test(label) ? 'inward.date' : 'typed';
  if (kind === 'time') return 'case.time';
  if (/father|husband|ପିତା|ସ୍ୱାମୀ/iu.test(label)) return 'case.father';
  if (/tenant|boundary|adjoin|chak|ଚକ|ଚୌହଦ|ପାର୍ଶ୍ୱ/iu.test(label)) return 'case.tenants';
  if (/\bli\b|land identification|case no|ମାମଲା/iu.test(label)) return 'case.li';
  if (/police|thana|ଥାନା|ପୋଲିସ/iu.test(label)) return 'case.police';
  if (/address|ଠିକଣା/iu.test(label)) return 'case.address';
  if (/village|mouza|ଗ୍ରାମ|ମୌଜା/iu.test(label)) return 'case.village';
  if (/khata|ଖାତା/iu.test(label)) return 'case.khata';
  if (/plot|ପ୍ଲଟ/iu.test(label)) return 'case.plot';
  if (/area|ରକବା|ପରିମାଣ/iu.test(label)) return 'case.area';
  if (/kisam|କିସମ/iu.test(label)) return 'case.kisam';
  if (/ref|ସୂତ୍ର|memo|ପତ୍ର ସଂଖ୍ୟା/iu.test(label)) return 'inward.reference';
  if (/applicant|ଆବେଦ|^name\b|^ନାମ/iu.test(label)) return 'case.applicant';
  return 'typed';
}

/** A clear name for a blank that comes from a source (when its name was only a guess like "Name" or "Blank"). */
export function sourceLabel(source: FieldSource, odia: boolean) {
  const names: Partial<Record<FieldSource, [string, string]>> = {
    'case.applicant': ['Applicant', 'ଆବେଦକ'], 'case.father': ["Applicant's father", 'ଆବେଦକଙ୍କ ପିତା'], 'case.address': ['Address', 'ଠିକଣା'],
    'case.village': ['Village', 'ଗ୍ରାମ'], 'case.khata': ['Khata no.', 'ଖାତା ନଂ'], 'case.plot': ['Plot no.', 'ପ୍ଲଟ ନଂ'], 'case.area': ['Area', 'ରକବା'],
    'case.kisam': ['Kisam', 'କିସମ'], 'case.date': ['Demarcation date', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ'], 'case.time': ['Time', 'ସମୟ'],
    'case.police': ['Police station', 'ଥାନା'], 'case.tenants': ['Boundary tenants', 'ଚୌହଦୀ ପ୍ରଜା'], 'case.li': ['LI case no.', 'LI ମାମଲା ନଂ'],
    'case.sl': ['Our SL no.', 'ଆମ କ୍ର.ନଂ'], 'case.reference': ["Tahasildar's letter", 'ତହସିଲଦାରଙ୍କ ପତ୍ର'],
    'inward.reference': ['Reference', 'ସୂତ୍ର'], 'inward.date': ['Reference date', 'ସୂତ୍ର ତାରିଖ'], 'inward.sender': ['Sender', 'ପ୍ରେରକ'],
    'inward.subject': ['Inward subject', 'ପ୍ରାପ୍ତ ପତ୍ରର ବିଷୟ'], today: ['Date', 'ତାରିଖ'], 'profile.name': ['Your name', 'ଆପଣଙ୍କ ନାମ'],
    'profile.circle': ['RI circle', 'RI ସର୍କଲ'], 'profile.tahasil': ['Tahasil', 'ତହସିଲ'], 'profile.district': ['District', 'ଜିଲ୍ଲା'],
    'vault.family': ['Family tree', 'ବଂଶାବଳୀ'],
  };
  return names[source]?.[odia ? 1 : 0] ?? '';
}

/** What Compose knows when a format is used: the inward letter it answers, a workspace case, the RI's profile. */
export type FormatContext = {
  today: string;
  inward?: { reference: string; letterDate?: string; sender?: string; subject?: string };
  demarcation?: DemarcationValues;
  profile?: { name?: string; circle?: string; tahasil?: string; district?: string };
};

/**
 * The value a source gives, as typed into the fill-in form (dates YYYY-MM-DD, times HH:MM). Tenants and plots give one
 * per line, so a repeating table row gets a row each. Empty when Compose does not know it.
 */
export function sourceValue(source: FieldSource | undefined, context: FormatContext, odia: boolean): string {
  const caseValues = context.demarcation;
  const tenants = (caseValues?.tenants ?? []).map(tenant => tenant.direction
    ? `${tenant.name} (${(odia ? directionOdia : directionEnglish)[tenant.direction]})` : tenant.name);
  switch (source) {
    case 'today': return context.today;
    case 'profile.name': return context.profile?.name ?? '';
    case 'profile.circle': return context.profile?.circle ?? '';
    case 'profile.tahasil': return context.profile?.tahasil ?? '';
    case 'profile.district': return context.profile?.district ?? '';
    case 'inward.reference': return context.inward?.reference ?? caseValues?.reference ?? '';
    case 'inward.date': return context.inward?.letterDate ?? caseValues?.referenceDate ?? '';
    case 'inward.sender': return context.inward?.sender ?? '';
    case 'inward.subject': return context.inward?.subject ?? '';
    case 'case.applicant': return caseValues?.applicant ?? '';
    case 'case.father': return caseValues?.applicantFather ?? '';
    case 'case.address': return caseValues?.address ?? '';
    case 'case.village': return caseValues?.village ?? '';
    case 'case.khata': return caseValues?.khata ?? '';
    case 'case.plot': return caseValues ? applicationPlots(caseValues.plot).join('\n') || caseValues.plot : '';
    case 'case.area': return caseValues?.area ?? '';
    case 'case.kisam': return caseValues?.kisam ?? '';
    case 'case.date': return caseValues?.date ?? '';
    case 'case.time': return caseValues?.time ?? '';
    case 'case.police': return caseValues?.policeStation ?? '';
    case 'case.tenants': return tenants.join('\n');
    case 'case.li': return caseValues?.liCaseNo ?? '';
    case 'case.sl': return caseValues?.sl ?? '';
    case 'case.reference': return caseValues ? caseValues.reference + (caseValues.referenceDate
      ? `${odia ? ' ତାରିଖ ' : ', dated '}${writtenValue({ label: '', kind: 'date', calendar: '' }, caseValues.referenceDate, odia)}` : '') : '';
    default: return '';
  }
}

/**
 * The fill-in values a format starts with: each sourced blank from what Compose knows. A blank outside a repeating
 * row takes one line only (tenants and plots joined with commas).
 */
export function startingValues(fields: FormatField[], labels: string[], repeating: Set<string>, context: FormatContext, odia: boolean) {
  const values: Record<string, string> = {};
  for (const label of labels) {
    const field = fields.find(item => item.label === label);
    if (!field?.source || field.source === 'typed' || field.source === 'vault.family') continue;
    const value = sourceValue(field.source, context, odia);
    if (value) values[label] = repeating.has(label) ? value : value.split('\n').join(', ');
  }
  return values;
}

/** The format maker's working state: the letter, its blanks, the repeating rows and the optional paragraphs (by line). */
export type MakerState = { text: string; blanks: Blank[]; repeat: number[]; optional: { from: number; to: number; label: string }[] };

/** A saved format (its text and markers) back into the maker, with each blank showing what stood there in the letter. */
export function formatToMaker(template: string, fields: FormatField[]): MakerState {
  const repeat: number[] = [];
  const optional: MakerState['optional'] = [];
  const lines: string[] = [];
  const open: { from: number; label: string }[] = [];
  for (const line of template.split('\n')) {
    const start = line.match(optionalOpen);
    if (start) { open.push({ from: lines.length, label: start[1].trim() }); continue; }
    if (optionalClose.test(line)) { const item = open.pop(); if (item && lines.length > item.from) optional.push({ ...item, to: lines.length - 1 }); continue; }
    if (line.trimEnd().endsWith(repeatMark)) { repeat.push(lines.length); lines.push(line.trimEnd().slice(0, -repeatMark.length).trimEnd()); continue; }
    lines.push(line);
  }
  let text = '';
  const spans = new Map<string, [number, number][]>();
  let at = 0;
  const body = lines.join('\n');
  for (const match of body.matchAll(placeholder)) {
    const label = match[1];
    const field = fields.find(item => item.label === label);
    const sample = field?.sample?.trim() || `[${label}]`;
    text += body.slice(at, match.index);
    spans.set(label, [...(spans.get(label) ?? []), [text.length, text.length + sample.length]]);
    text += sample;
    at = (match.index ?? 0) + match[0].length;
  }
  text += body.slice(at);
  const blanks: Blank[] = [...spans.entries()].map(([label, places]) => {
    const field = fields.find(item => item.label === label);
    return { label, kind: field?.kind ?? 'text', calendar: field?.calendar ?? '', source: field?.source, keep: true,
      text: text.slice(places[0][0], places[0][1]), spans: places };
  });
  return { text, blanks, repeat, optional };
}

/** The format text from the maker: blanks as {{name}}, ⟦repeat⟧ after repeating rows, ⟦if⟧…⟦/if⟧ around optional paragraphs. */
export function makerToTemplate(state: MakerState, withBlanks: string) {
  const lines = withBlanks.split('\n');
  for (const index of state.repeat) if (lines[index] !== undefined && !lines[index].trimEnd().endsWith(repeatMark)) lines[index] = `${lines[index].trimEnd()} ${repeatMark}`;
  for (const item of [...state.optional].sort((a, b) => b.from - a.from)) {
    lines.splice(item.to + 1, 0, '⟦/if⟧');
    lines.splice(item.from, 0, `⟦if: ${item.label}⟧`);
  }
  return lines.join('\n');
}

const stopWords = new Set(('to the sir madam sub subject ref reference yours faithfully sincerely revenue inspector tahasildar tahasil office letter no date dated memo ' +
  'copy government odisha police station officer in-charge charge collector district sub-collector respected dear with regards encl enclosure ri iic ps ' +
  'village mouza khata plot area kisam acre acres hence kindly please as this that it in on at for from by of and or is are was be will shall a an ' +
  'he she they you your his her their we our i am pm a.m p.m schedule lands sl mr mrs ms sri shri smt').split(' '));

/**
 * Words the format keeps as they are but which look like they change from letter to letter: numbers, places and
 * names. The RI makes each a blank or keeps it fixed, so nothing from the old letter slips into a new one unnoticed.
 */
export function fixedSuspects(text: string, blanks: Blank[], places: string[]) {
  const covered = (start: number, end: number) => blanks.some(blank => blank.keep && blank.spans.some(([a, b]) => start < b && end > a));
  const issueLine = (index: number) => {
    const lineStart = text.lastIndexOf('\n', index - 1) + 1;
    const line = text.slice(lineStart, text.indexOf('\n', index) < 0 ? undefined : text.indexOf('\n', index));
    return text.slice(0, lineStart).split('\n').length <= 8 && /^\s*(?:letter\s*(?:no\.?|number)|memo\s*no\.?|ପତ୍ର\s*ସଂଖ୍ୟା|date|dated|ତାରିଖ)/iu.test(line);
  };
  const found = new Map<string, [number, number][]>();
  const add = (start: number, end: number) => {
    const value = text.slice(start, end).trim();
    if (!value || covered(start, end) || issueLine(start)) return;
    found.set(value, [...(found.get(value) ?? []), [start, end]]);
  };
  // Numbers: khata, plot, letter numbers, dates, areas (table serial numbers 1, 2, 3 at the start of a row are left alone).
  for (const match of text.matchAll(/[0-9୦-୯]+(?:[./-][0-9୦-୯]+)*/gu)) {
    const start = match.index ?? 0;
    if (/^\s*\|\s*$/u.test(text.slice(text.lastIndexOf('\n', start - 1) + 1, start)) && match[0].length <= 2) continue;
    add(start, start + match[0].length);
  }
  // Places the RI works in (villages, tahasil, circle, district).
  for (const place of places.filter(name => name.trim().length > 2)) {
    for (const [start, end] of occurrences(text, place.trim())) add(start, end);
  }
  // Names in English: capitalised words that do not start a line or a sentence and are not ordinary letter words.
  for (const match of text.matchAll(/(?<![\p{L}\p{M}])[A-Z][a-z][A-Za-z'-]*(?:[ \t]+[A-Z][a-z][A-Za-z'-]*){0,2}/gu)) {
    const start = match.index ?? 0;
    const before = text.slice(Math.max(0, start - 3), start);
    if (/(?:^|[.!?:\n]\s*|\n)$/u.test(before) || start === 0) continue;
    const words = match[0].split(/[ \t]+/u).filter(word => !stopWords.has(word.toLowerCase().replace(/[.']/gu, '')));
    if (!words.length) continue;
    add(start, start + match[0].length);
  }
  return [...found.entries()].map(([value, spans]) => ({ text: value, spans }))
    .sort((a, b) => a.spans[0][0] - b.spans[0][0]);
}
