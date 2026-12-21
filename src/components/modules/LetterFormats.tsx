import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { LetterFormat } from '../../services/letterFormats';
import { buildTemplate, detectBlanks, familyMarker, fillTemplate, inputValue, occurrences, optionalLabels, optionalOpen, optionalClose, repeatLabels, repeatMark,
  templateLabels, uniqueLabels } from '../../utils/formatBlanks';
import type { Blank, BlankCalendar, BlankKind, FieldSource, FormatField } from '../../utils/formatBlanks';
import { fieldSources, fixedSuspects, formatToMaker, guessSource, makerToTemplate, sourceLabel, sourceName } from '../../utils/formatSources';
import type { MakerState } from '../../utils/formatSources';
import { dispatchTable, fullLetterParts } from '../../utils/dispatchBlocks';
import { familyName } from '../common/FamilyTreeBlock';

const field = 'mt-1 w-full rounded-lg border border-emerald-900/20 bg-white px-2 py-1.5 text-sm';
const strong = 'rounded-xl bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const outline = 'rounded-xl border border-emerald-900/20 px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-50 disabled:opacity-50';
const small = 'rounded-lg border border-emerald-900/20 px-2 py-1 text-xs font-semibold text-emerald-950 hover:bg-emerald-50 disabled:opacity-50';

/** The format text with its blanks highlighted (repeat and optional marks shown in words). */
export function TemplateText({ text, odia }: { text: string; odia?: boolean }) {
  return <div className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border bg-white p-3 text-sm">
    {text.split('\n').map((line, index) => {
      const open = line.match(optionalOpen);
      if (open) return <div key={index} className="text-xs font-semibold text-slate-600">{odia ? `ଆବଶ୍ୟକ ହେଲେ: ${open[1]}` : `Include if needed: ${open[1]}`} ⌄</div>;
      if (optionalClose.test(line)) return <div key={index} className="text-xs text-slate-500">⌃</div>;
      const repeats = line.trimEnd().endsWith(repeatMark);
      const shown = repeats ? line.trimEnd().slice(0, -repeatMark.length) : line;
      return <div key={index}>{shown.split(/(\{\{[^{}\n]+\}\})/u).map((part, at) => /^\{\{[^{}\n]+\}\}$/u.test(part)
        ? <mark key={at} className="rounded bg-sky-100 px-1 font-semibold text-sky-950">{part.slice(2, -2)}</mark> : part)}
        {repeats && <span className="ml-1 text-xs font-semibold text-slate-600">↻ {odia ? 'ପୁନରାବୃତ୍ତି' : 'repeats'}</span>}{'\u200b'}</div>;
    })}
  </div>;
}

/** A letter in plain view, tables drawn as tables: the maker's test fill. */
function PlainLetter({ text }: { text: string }) {
  return <div className="space-y-2 rounded-lg border bg-white p-3 text-sm" data-test-fill-letter>
    {fullLetterParts(text).map((part, index) => {
      if (part.kind === 'text') return <div key={index} className="whitespace-pre-wrap break-words">{part.text}</div>;
      const table = dispatchTable(part);
      return <table key={index} className="w-full border-collapse text-xs"><thead><tr>{table.headings.map((heading, at) => <th key={at} className="border p-1">{heading}</th>)}</tr></thead>
        <tbody>{table.rows.map((row, rowAt) => <tr key={rowAt}>{row.map((cell, at) => <td key={at} className="border p-1">{cell}</td>)}</tr>)}</tbody></table>;
    })}
  </div>;
}

/** What the maker opens with: a letter to turn into a format, or a saved format to refine. */
export type MakerRequest = { text: string; language: 'en' | 'or'; madeFrom?: string; editing?: LetterFormat };

const isTableRow = (line: string) => line.trim().startsWith('|') && !/^\s*\|?\s*:?-{3,}/u.test(line);
const isHeaderRow = (lines: string[], index: number) => isTableRow(lines[index]) && /^\s*\|?\s*:?-{3,}/u.test(lines[index + 1] ?? '');
const cellsOf = (line: string) => line.trim().replace(/^\||\|$/gu, '').split('|').map(cell => cell.trim());
const genericName = /^(?:name|ନାମ|date|ତାରିଖ|blank|ଖାଲି)(?:\s*\d+)?$/iu;

/** A new letter's blanks: the rules' guesses, each with a source and a clear name; a family tree in the letter is a blank too. */
function freshState(text: string, villages: string[], odia: boolean): MakerState {
  const found = detectBlanks(text, { villages, odia });
  const trees: Blank[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    if (familyMarker.test(line)) {
      const start = offset + line.indexOf(line.trim());
      trees.push({ label: odia ? 'ବଂଶାବଳୀ' : 'Family tree', kind: 'family', calendar: '', source: 'vault.family', keep: true,
        text: line.trim(), spans: [[start, start + line.trim().length]] });
    }
    offset += line.length + 1;
  }
  const blanks = uniqueLabels([...found, ...trees].map(blank => {
    const source = blank.source ?? guessSource(blank.label, blank.kind);
    return { ...blank, source, label: genericName.test(blank.label) && source !== 'typed' ? sourceLabel(source, odia) || blank.label : blank.label };
  }));
  return { text, blanks, repeat: [], optional: [] };
}

/**
 * Make or refine a format. The rules suggest the blanks; the RI confirms each, names it and says where its value comes
 * from. Words that look like they change (numbers, places, names) but are not blanks are flagged until the RI makes them
 * blanks or keeps them fixed. Table rows can repeat and paragraphs can be optional. A test fill comes before saving.
 */
export function FormatMaker({ request, villages, places, existing, categories, t, busy, onSave, onClose }: {
  request: MakerRequest;
  villages: string[];
  /** The RI's tahasil, circle and district names (both languages), checked like villages. */
  places: string[];
  existing: LetterFormat[];
  categories: string[];
  t: (en: string, or: string) => string;
  busy: boolean;
  onSave: (format: Omit<LetterFormat, 'id' | 'savedAt'>, replaces?: LetterFormat) => void;
  onClose: () => void;
}) {
  const editing = request.editing;
  const language = editing?.language ?? request.language;
  const odia = language === 'or';
  const [initial] = useState(() => editing ? formatToMaker(editing.text, editing.fields) : freshState(request.text, villages, odia));
  const text = initial.text;
  const lines = useMemo(() => text.split('\n'), [text]);
  const [name, setName] = useState(editing?.name ?? '');
  const [category, setCategory] = useState(editing?.category ?? '');
  const [blanks, setBlanks] = useState<Blank[]>(initial.blanks);
  const [repeat, setRepeat] = useState<number[]>(initial.repeat);
  const [optional, setOptional] = useState(initial.optional);
  const [lineTool, setLineTool] = useState<'' | 'repeat' | 'optional'>('');
  const [step, setStep] = useState<'blanks' | 'test'>('blanks');
  const [testValues, setTestValues] = useState<Record<string, string>>({});
  const [hint, setHint] = useState('');
  const letterView = useRef<HTMLDivElement>(null);
  // Gemini suggests more blanks for a new format; each is shown like the app's own and confirmed the same way.
  const [geminiNote, setGeminiNote] = useState(editing ? '' : t('Gemini is looking for more blanks…', 'Gemini ଅଧିକ ଖାଲି ଖୋଜୁଛି…'));
  useEffect(() => {
    if (editing) return;
    let live = true;
    void import('../../services/incomingLetters').then(({ suggestBlanksWithGemini }) => suggestBlanksWithGemini(text)).then(found => {
      if (!live) return;
      let added = 0;
      setBlanks(current => {
        const taken = current.flatMap(blank => blank.spans);
        const extra: Blank[] = [];
        for (const item of found) {
          const spans = occurrences(text, item.text).filter(([from, to]) => !taken.some(([a, b]) => from < b && to > a));
          if (!spans.length || /^\s*⟦/u.test(item.text)) continue;
          taken.push(...spans);
          extra.push({ label: item.label, kind: item.kind, calendar: '', text: item.text, spans, keep: true, source: guessSource(item.label, item.kind) });
        }
        added = extra.length;
        return extra.length ? uniqueLabels([...current, ...extra]) : current;
      });
      setTimeout(() => live && setGeminiNote(added ? t(`Gemini suggested ${added} more blank(s): check each one.`, `Gemini ଆଉ ${added}ଟି ଖାଲି ସୁପାରିଶ କଲା: ପ୍ରତ୍ୟେକ ଯାଞ୍ଚ କରନ୍ତୁ।`)
        : t('Gemini found nothing more to blank.', 'Gemini ଆଉ କିଛି ଖାଲି ପାଇଲା ନାହିଁ।')), 0);
    }, error => live && setGeminiNote(`${error instanceof Error ? error.message : String(error)} ${t('The app’s own suggestions are shown.', 'ଆପ୍‌ର ନିଜ ସୁପାରିଶ ଦେଖାଯାଉଛି।')}`));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const allPlaces = useMemo(() => [...villages, ...places], [villages, places]);
  const suspects = useMemo(() => fixedSuspects(text, blanks, allPlaces), [text, blanks, allPlaces]);
  // Words looked at and kept as they are; a refined format's were all decided when it was made.
  const [keptFixed, setKeptFixed] = useState<Set<string>>(() => new Set(editing ? fixedSuspects(initial.text, initial.blanks, allPlaces).map(item => item.text) : []));
  const open = suspects.filter(item => !keptFixed.has(item.text));
  const template = useMemo(() => makerToTemplate({ text, blanks, repeat, optional }, buildTemplate(text, blanks)), [text, blanks, repeat, optional]);
  const fields: FormatField[] = blanks.filter(blank => blank.keep && blank.label.trim()).map(blank => ({
    label: blank.label.trim(), kind: blank.kind, calendar: blank.kind === 'date' ? blank.calendar : '',
    source: blank.source ?? 'typed', sample: blank.text,
  }));
  const replaces = editing ?? existing.find(format => format.name.trim().toLowerCase() === name.trim().toLowerCase() && format.language === language
    && (format.category ?? '').trim().toLowerCase() === category.trim().toLowerCase());
  const change = (index: number, patch: Partial<Blank>) => setBlanks(current => current.map((blank, at) => at === index ? { ...blank, ...patch } : blank));

  /** Turns words into a blank (all their places), taking them out of any other blank. */
  function addBlank(value: string, spans: [number, number][], label: string) {
    setBlanks(current => {
      const others = current.map(blank => ({ ...blank, spans: blank.spans.filter(([from, to]) => !spans.some(([a, b]) => from < b && to > a)) }))
        .filter(blank => blank.spans.length);
      const kind: BlankKind = /^[0-9୦-୯]{1,2}[./-][0-9୦-୯]{1,2}[./-][0-9୦-୯]{4}$/u.test(value) ? 'date' : 'text';
      return uniqueLabels([...others, { label, kind, calendar: '', text: value, spans, keep: true, source: guessSource(label, kind) }]);
    });
  }
  /** A name for a new blank: the table column it sits in, if any. */
  function columnName(start: number) {
    const lineIndex = text.slice(0, start).split('\n').length - 1;
    if (!isTableRow(lines[lineIndex])) return t('Blank', 'ଖାଲି');
    let header = lineIndex;
    while (header > 0 && !isHeaderRow(lines, header)) header--;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const column = text.slice(lineStart, start).split('|').length - 2;
    return cellsOf(lines[header])[column] || t('Blank', 'ଖାଲି');
  }
  function blankFromSelection() {
    const selection = window.getSelection();
    const view = letterView.current;
    if (!selection || selection.isCollapsed || !view?.contains(selection.anchorNode) || !view.contains(selection.focusNode)) {
      return setHint(t('Select some words in the letter first.', 'ପ୍ରଥମେ ପତ୍ରରେ କିଛି ଶବ୍ଦ ବାଛନ୍ତୁ।'));
    }
    const at = (node: Node | null, offset: number) => {
      const span = (node instanceof Element ? node : node?.parentElement)?.closest('[data-start]');
      return span ? Number(span.getAttribute('data-start')) + offset : -1;
    };
    const ends = [at(selection.anchorNode, selection.anchorOffset), at(selection.focusNode, selection.focusOffset)].sort((a, b) => a - b);
    if (ends[0] < 0) return setHint(t('Select some words in the letter first.', 'ପ୍ରଥମେ ପତ୍ରରେ କିଛି ଶବ୍ଦ ବାଛନ୍ତୁ।'));
    const raw = text.slice(ends[0], ends[1]);
    const value = raw.trim();
    if (!value || value.includes('\n')) return setHint(t('Select words on one line.', 'ଗୋଟିଏ ଧାଡ଼ିର ଶବ୍ଦ ବାଛନ୍ତୁ।'));
    const start = ends[0] + raw.indexOf(value);
    const spans: [number, number][] = value.length >= 4 ? occurrences(text, value) : [];
    if (!spans.some(([from]) => from === start)) spans.unshift([start, start + value.length]);
    addBlank(value, spans, columnName(start));
    selection.removeAllRanges();
    setHint(t('Added. Name the new blank on the right.', 'ଯୋଡ଼ାଗଲା। ଡାହାଣରେ ନୂଆ ଖାଲିର ନାମ ଦିଅନ୍ତୁ।'));
  }
  function toggleLine(index: number) {
    if (lineTool === 'repeat') {
      if (!isTableRow(lines[index]) || isHeaderRow(lines, index)) return setHint(t('Only a table row (not its heading) can repeat.', 'କେବଳ ସାରଣୀର ଧାଡ଼ି ପୁନରାବୃତ୍ତି ହୋଇପାରେ।'));
      setRepeat(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index].sort((a, b) => a - b));
    } else if (lineTool === 'optional') {
      if (!lines[index].trim()) return;
      setOptional(current => {
        const inside = current.find(item => index >= item.from && index <= item.to);
        if (inside) {
          const rest = current.filter(item => item !== inside);
          if (index > inside.from) rest.push({ ...inside, to: index - 1 });
          if (index < inside.to) rest.push({ ...inside, from: index + 1 });
          return rest.sort((a, b) => a.from - b.from);
        }
        const before = current.find(item => item.to === index - 1);
        if (before) return current.map(item => item === before ? { ...item, to: index } : item);
        return [...current, { from: index, to: index, label: lines[index].trim().split(/\s+/u).slice(0, 4).join(' ') }].sort((a, b) => a.from - b.from);
      });
    }
  }

  const keptLabels = blanks.filter(blank => blank.keep).map(blank => blank.label.trim());
  const problem = !name.trim() ? t('Name the format.', 'ନମୁନାର ନାମ ଦିଅନ୍ତୁ।')
    : keptLabels.some(label => !label) ? t('Every kept blank needs a name.', 'ପ୍ରତ୍ୟେକ ଖାଲି ସ୍ଥାନର ନାମ ଦରକାର।')
    : new Set(keptLabels).size !== keptLabels.length ? t('Two blanks have the same name: rename one.', 'ଦୁଇଟି ଖାଲି ସ୍ଥାନର ନାମ ସମାନ।')
    : optional.some(item => !item.label.trim()) ? t('Name each optional paragraph.', 'ପ୍ରତ୍ୟେକ ଇଚ୍ଛାଧୀନ ଅନୁଚ୍ଛେଦର ନାମ ଦିଅନ୍ତୁ।')
    : open.length ? t(`Decide ${open.length} flagged word(s): make each a blank or keep it fixed.`, `${open.length}ଟି ଚିହ୍ନିତ ଶବ୍ଦ ପାଇଁ ସ୍ଥିର କରନ୍ତୁ: ଖାଲି କରନ୍ତୁ ବା ସ୍ଥିର ରଖନ୍ତୁ।`) : '';

  function startTest() {
    if (problem) return setHint(problem);
    // The test starts from what the letter itself said; change any value to see the letter follow.
    setTestValues(Object.fromEntries(fields.map(item => [item.label, item.kind === 'family' ? '' : item.kind === 'text' ? item.sample ?? '' : inputValue(item.kind, item.sample ?? '')])));
    setHint('');
    setStep('test');
  }
  function save() {
    if (problem) return setHint(problem);
    onSave({ name: name.trim(), language, text: template, fields, ...(category.trim() ? { category: category.trim() } : {}),
      ...(request.madeFrom ? { madeFrom: request.madeFrom } : editing?.madeFrom ? { madeFrom: editing.madeFrom } : {}) }, replaces);
  }

  // The letter, with blanks in blue, flagged words in yellow, repeating rows dashed and optional paragraphs marked.
  const marks = useMemo(() => {
    const all: { start: number; end: number; kind: 'blank' | 'fixed'; label: string }[] = [];
    for (const blank of blanks) if (blank.keep) for (const [start, end] of blank.spans) all.push({ start, end, kind: 'blank', label: blank.label });
    for (const item of open) for (const [start, end] of item.spans) all.push({ start, end, kind: 'fixed', label: item.text });
    return all.sort((a, b) => a.start - b.start);
  }, [blanks, open]);
  let offset = 0;
  const view = lines.map((line, index) => {
    const start = offset;
    offset += line.length + 1;
    const segments: ReactNode[] = [];
    let at = start;
    for (const mark of marks.filter(item => item.start >= start && item.end <= start + line.length)) {
      if (mark.start < at) continue;
      if (mark.start > at) segments.push(<span key={at} data-start={at}>{text.slice(at, mark.start)}</span>);
      segments.push(<mark key={mark.start} data-start={mark.start} title={mark.label}
        className={mark.kind === 'blank' ? 'rounded bg-sky-100 px-0.5 text-sky-950' : 'rounded bg-amber-100 px-0.5 text-amber-950'}>{text.slice(mark.start, mark.end)}</mark>);
      at = mark.end;
    }
    if (at < start + line.length) segments.push(<span key={at} data-start={at}>{text.slice(at, start + line.length)}</span>);
    const repeats = repeat.includes(index);
    const optionalPart = optional.find(item => index >= item.from && index <= item.to);
    return <div key={index} onClick={lineTool ? () => toggleLine(index) : undefined} data-line={index}
      className={`min-h-[1.25rem] whitespace-pre-wrap break-words ${lineTool ? 'cursor-pointer hover:bg-emerald-50' : ''} ${repeats ? 'rounded border border-dashed border-slate-500' : ''} ${optionalPart ? 'border-l-2 border-slate-500 pl-2' : ''}`}>
      {segments.length ? segments : <span data-start={start}>{'\u200b'}</span>}
      {repeats && <span className="ml-1 text-xs font-semibold text-slate-600">↻ {t('repeats', 'ପୁନରାବୃତ୍ତି')}</span>}
    </div>;
  });

  const sourcesFor = (kind: BlankKind) => kind === 'family' ? fieldSources.filter(item => item.value === 'vault.family')
    : fieldSources.filter(item => item.kind !== 'family' && (!item.kind || item.kind === kind || kind === 'text'));

  return <section aria-labelledby="format-maker" className="space-y-4 rounded-2xl border-2 border-sky-300 bg-sky-50/40 p-4" data-format-maker>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 id="format-maker" className="text-lg font-bold">{editing ? t(`Refine format: ${editing.name}`, `ନମୁନା ସଂଶୋଧନ: ${editing.name}`) : t('Make a format from this letter', 'ଏହି ପତ୍ରରୁ ନମୁନା ତିଆରି କରନ୍ତୁ')}</h2>
        <p className="text-sm text-slate-700">{step === 'blanks'
          ? t('Blue words become blanks you fill next time. Yellow words stay the same in every letter: decide each one.', 'ନୀଳ ଶବ୍ଦ ପରବର୍ତ୍ତୀ ଥର ପୂରଣ ପାଇଁ ଖାଲି ହେବ। ହଳଦିଆ ଶବ୍ଦ ପ୍ରତି ପତ୍ରରେ ସମାନ ରହିବ: ପ୍ରତ୍ୟେକ ସ୍ଥିର କରନ୍ତୁ।')
          : t('Test fill: change any value and read the letter. Save when it reads right.', 'ପରୀକ୍ଷା ପୂରଣ: କୌଣସି ମୂଲ୍ୟ ବଦଳାଇ ପତ୍ର ପଢ଼ନ୍ତୁ। ଠିକ ଲାଗିଲେ ସଂରକ୍ଷଣ କରନ୍ତୁ।')}</p>
      </div>
      <button type="button" className={outline} onClick={onClose}>{t('Close', 'ବନ୍ଦ')}</button>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="font-semibold sm:col-span-2">{t('Format name', 'ନମୁନାର ନାମ')}
        <input className={field} list="format-names" value={name} maxLength={60} placeholder={t('Police intimation', 'ପୋଲିସ ସୂଚନା')} onChange={event => setName(event.target.value)} />
        <datalist id="format-names">{[...new Set(existing.map(format => format.name))].map(option => <option key={option} value={option} />)}</datalist>
        {replaces && !editing && <span className="block text-sm font-normal text-amber-900">{t(`A format named "${replaces.name}" exists in this category and language: saving replaces it.`, 'ଏହି ନାମରେ ନମୁନା ଅଛି: ସଂରକ୍ଷଣ କଲେ ବଦଳିବ।')}</span>}
      </label>
      <label className="font-semibold">{t('Category', 'ବର୍ଗ')}
        <input className={field} list="format-categories" value={category} maxLength={40} placeholder={t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')} onChange={event => setCategory(event.target.value)} />
        <datalist id="format-categories">{categories.map(option => <option key={option} value={option} />)}</datalist>
      </label>
    </div>
    {step === 'blanks' ? <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={small} onClick={blankFromSelection}>{t('Make the selected words a blank', 'ବଛା ଶବ୍ଦକୁ ଖାଲି କରନ୍ତୁ')}</button>
          <button type="button" aria-pressed={lineTool === 'repeat'} className={lineTool === 'repeat' ? small + ' bg-emerald-900 text-white' : small}
            onClick={() => setLineTool(lineTool === 'repeat' ? '' : 'repeat')}>↻ {t('Mark repeating rows', 'ପୁନରାବୃତ୍ତି ଧାଡ଼ି ଚିହ୍ନଟ')}</button>
          <button type="button" aria-pressed={lineTool === 'optional'} className={lineTool === 'optional' ? small + ' bg-emerald-900 text-white' : small}
            onClick={() => setLineTool(lineTool === 'optional' ? '' : 'optional')}>◻ {t('Mark optional paragraphs', 'ଇଚ୍ଛାଧୀନ ଅନୁଚ୍ଛେଦ ଚିହ୍ନଟ')}</button>
        </div>
        {lineTool && <p className="text-xs text-slate-700">{lineTool === 'repeat' ? t('Click a table row to make it repeat (or stop repeating).', 'ପୁନରାବୃତ୍ତି ପାଇଁ ସାରଣୀ ଧାଡ଼ିରେ କ୍ଲିକ କରନ୍ତୁ।')
          : t('Click the lines of a paragraph to make it optional (click again to undo).', 'ଇଚ୍ଛାଧୀନ କରିବାକୁ ଅନୁଚ୍ଛେଦର ଧାଡ଼ିରେ କ୍ଲିକ କରନ୍ତୁ।')}</p>}
        <div ref={letterView} className="max-h-[28rem] overflow-y-auto rounded-lg border bg-white p-3 text-sm" data-maker-letter>{view}</div>
        <p className="text-xs text-slate-600"><mark className="rounded bg-sky-100 px-1">{t('blue', 'ନୀଳ')}</mark> = {t('blank', 'ଖାଲି')} · <mark className="rounded bg-amber-100 px-1">{t('yellow', 'ହଳଦିଆ')}</mark> = {t('stays the same in every letter (check it)', 'ପ୍ରତି ପତ୍ରରେ ସମାନ (ଯାଞ୍ଚ କରନ୍ତୁ)')}</p>
      </div>
      <div className="space-y-3">
        {open.length > 0 && <section className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-2" data-fixed-suspects>
          <h3 className="text-sm font-semibold text-amber-950">{t(`Left fixed: check ${open.length}`, `ସ୍ଥିର ରହିବ: ${open.length}ଟି ଯାଞ୍ଚ କରନ୍ତୁ`)}</h3>
          <ul>{open.map(item => <li key={item.text} className="flex flex-wrap items-center gap-2 border-t border-amber-200 py-1 text-sm" data-suspect={item.text}>
            <span className="min-w-0 flex-1 break-words"><strong>{item.text}</strong>{item.spans.length > 1 ? ` · ${t(`${item.spans.length} places`, `${item.spans.length} ସ୍ଥାନ`)}` : ''}</span>
            <button type="button" className={small} onClick={() => addBlank(item.text, item.spans, columnName(item.spans[0][0]))}>{t('Make blank', 'ଖାଲି କରନ୍ତୁ')}</button>
            <button type="button" className={small} onClick={() => setKeptFixed(current => new Set([...current, item.text]))}>{t('Keep fixed', 'ସ୍ଥିର ରଖନ୍ତୁ')}</button>
          </li>)}</ul>
        </section>}
        {geminiNote && <p role="status" className="text-xs text-slate-700" data-gemini-blanks>{geminiNote}</p>}
        <h3 className="font-semibold">{t(`Blanks (${fields.length}) · confirm each`, `ଖାଲି (${fields.length}) · ପ୍ରତ୍ୟେକ ଯାଞ୍ଚ କରନ୍ତୁ`)}</h3>
        {!blanks.length && <p className="text-sm text-slate-600">{t('No blanks yet. Select words in the letter to add one.', 'ଖାଲି ନାହିଁ। ପତ୍ରରେ ଶବ୍ଦ ବାଛି ଯୋଡ଼ନ୍ତୁ।')}</p>}
        <ul className="space-y-2">{blanks.map((blank, index) => <li key={`${blank.spans[0]?.[0]}-${index}`} data-blank={blank.label}
          className={`grid gap-2 rounded-lg border bg-white p-2 sm:grid-cols-[auto_minmax(0,1fr)] ${blank.keep ? 'border-sky-300' : 'border-slate-200 opacity-60'}`}>
          <input type="checkbox" aria-label={t(`Keep "${blank.text}" as a blank`, `"${blank.text}" ଖାଲି ରଖନ୍ତୁ`)} checked={blank.keep} onChange={event => change(index, { keep: event.target.checked })} className="mt-2 h-4 w-4" />
          <div className="grid gap-2 sm:grid-cols-2">
            <p className="break-words text-sm sm:col-span-2"><span className="text-slate-600">{t('In the letter:', 'ପତ୍ରରେ:')}</span> <strong>{blank.kind === 'family' ? t('family tree', 'ବଂଶାବଳୀ') : blank.text}</strong>
              {blank.spans.length > 1 && <span className="text-slate-600"> · {t(`${blank.spans.length} places`, `${blank.spans.length} ସ୍ଥାନ`)}</span>}</p>
            <label className="text-xs">{t('Blank name', 'ଖାଲିର ନାମ')}<input className={field} value={blank.label} maxLength={40} disabled={!blank.keep} onChange={event => change(index, { label: event.target.value })} /></label>
            <label className="text-xs">{t('Value comes from', 'ମୂଲ୍ୟ କେଉଁଠୁ')}<select className={field} value={blank.source ?? 'typed'} disabled={!blank.keep} onChange={event => {
              const source = event.target.value as FieldSource;
              const kind = fieldSources.find(item => item.value === source)?.kind;
              change(index, { source, ...(kind ? { kind } : {}), ...(genericName.test(blank.label) && sourceLabel(source, odia) ? { label: sourceLabel(source, odia) } : {}) });
            }}>{sourcesFor(blank.kind).map(item => <option key={item.value} value={item.value}>{odia ? item.or : item.en}</option>)}</select></label>
            {blank.kind !== 'family' && <label className="text-xs">{t('Kind', 'ପ୍ରକାର')}<select className={field} value={blank.kind} disabled={!blank.keep} onChange={event => change(index, { kind: event.target.value as BlankKind })}>
              <option value="text">{t('Text', 'ଲେଖା')}</option><option value="date">{t('Date', 'ତାରିଖ')}</option><option value="time">{t('Time', 'ସମୟ')}</option>
            </select></label>}
            {blank.kind === 'date' && <label className="text-xs">{t('In the calendar', 'କ୍ୟାଲେଣ୍ଡରରେ')}<select className={field} value={blank.calendar} disabled={!blank.keep} onChange={event => change(index, { calendar: event.target.value as BlankCalendar })}>
              <option value="">{t('No', 'ନାହିଁ')}</option><option value="event">{t('As an event', 'କାର୍ଯ୍ୟକ୍ରମ ଭାବେ')}</option><option value="reminder">{t('As a reminder', 'ସ୍ମାରକ ଭାବେ')}</option>
            </select></label>}
          </div>
        </li>)}</ul>
        {optional.length > 0 && <section className="space-y-1">
          <h3 className="font-semibold">{t('Optional paragraphs', 'ଇଚ୍ଛାଧୀନ ଅନୁଚ୍ଛେଦ')}</h3>
          {optional.map((item, index) => <label key={item.from} className="block text-xs">{t(`Lines ${item.from + 1}–${item.to + 1}: name`, `ଧାଡ଼ି ${item.from + 1}–${item.to + 1}: ନାମ`)}
            <input className={field} value={item.label} maxLength={40} onChange={event => setOptional(current => current.map((other, at) => at === index ? { ...other, label: event.target.value } : other))} />
          </label>)}
        </section>}
      </div>
    </div> : <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <FormatFill format={{ name: name.trim(), language, text: template, fields }} values={testValues} villages={villages} t={t} onChange={setTestValues} />
      <PlainLetter text={fillTemplate(template, fields, testValues, odia).replace(/^\s*⟦family:[^⟧]*⟧\s*$/gmu, t('[family tree]', '[ବଂଶାବଳୀ]'))} />
    </div>}
    <div className="flex flex-wrap items-center gap-3">
      {step === 'blanks' ? <button type="button" className={strong} disabled={busy} onClick={startTest}>{t('Test fill', 'ପରୀକ୍ଷା ପୂରଣ')}</button> : <>
        <button type="button" className={outline} disabled={busy} onClick={() => setStep('blanks')}>{t('Back to blanks', 'ଖାଲିକୁ ଫେରନ୍ତୁ')}</button>
        <button type="button" className={strong} disabled={busy} onClick={save}>{replaces ? t('Save changes to the format', 'ନମୁନା ପରିବର୍ତ୍ତନ ସଂରକ୍ଷଣ') : t('Save format', 'ନମୁନା ସଂରକ୍ଷଣ')}</button>
      </>}
      {(hint || (step === 'blanks' && problem)) && <p role="status" className="text-sm text-amber-900">{hint || problem}</p>}
    </div>
  </section>;
}

/**
 * The fill-in form for a format: one box per blank (sourced ones already filled), a small table for a repeating row,
 * a tick box per optional paragraph, and a family chooser for a family-tree blank.
 */
export function FormatFill({ format, values, villages, t, onChange, noCalendar, filledFrom, onPickFamily }: {
  format: Pick<LetterFormat, 'name' | 'language' | 'text' | 'fields'>;
  values: Record<string, string>;
  villages: string[];
  t: (en: string, or: string) => string;
  onChange: (values: Record<string, string>) => void;
  /** A demarcation letter: its date is the case's, already in the calendar. */
  noCalendar?: boolean;
  /** Blanks that were filled from the inward letter, case or profile. */
  filledFrom?: Set<string>;
  onPickFamily?: (label: string) => void;
}) {
  const odia = format.language === 'or';
  const labels = templateLabels(format.text);
  const repeating = repeatLabels(format.text);
  const optional = optionalLabels(format.text);
  const fieldOf = (label: string): FormatField => format.fields.find(item => item.label === label) ?? { label, kind: 'text', calendar: '' };
  const isVillage = (label: string) => /village|mouza|ଗ୍ରାମ|ମୌଜା/iu.test(label);
  const empty = labels.filter(label => !values[label]?.trim()).length;
  const single = labels.filter(label => !repeating.has(label));
  const rowLabels = labels.filter(label => repeating.has(label));
  const rowCount = Math.max(1, ...rowLabels.map(label => (values[label] ?? '').split('\n').length));
  const setRow = (label: string, row: number, value: string) => {
    const cells = (values[label] ?? '').split('\n');
    while (cells.length < rowCount) cells.push('');
    cells[row] = value.replace(/\n/gu, ' ');
    onChange({ ...values, [label]: cells.join('\n') });
  };
  const addRow = () => onChange({ ...values, ...Object.fromEntries(rowLabels.map(label => {
    const cells = (values[label] ?? '').split('\n');
    while (cells.length < rowCount + 1) cells.push('');
    return [label, cells.join('\n')];
  })) });
  const input = (label: string, value: string, set: (value: string) => void) => {
    const item = fieldOf(label);
    return <input className={field} type={item.kind === 'date' ? 'date' : item.kind === 'time' ? 'time' : 'text'} value={value}
      list={isVillage(label) ? 'format-villages' : undefined} aria-label={label} onChange={event => set(event.target.value)} />;
  };
  return <section aria-labelledby="format-fill" className="space-y-3 rounded-xl border border-emerald-900/15 bg-white p-3" data-format-fill>
    <h3 id="format-fill" className="font-semibold">{format.name}
      <span className="block text-sm font-normal text-slate-600">{empty ? t(`${empty} of ${labels.length} blanks to fill`, `${labels.length}ଟିରୁ ${empty}ଟି ଖାଲି ବାକି`) : t('All blanks filled', 'ସବୁ ଖାଲି ପୂରଣ ହେଲା')}</span></h3>
    <div className="grid gap-3 sm:grid-cols-2">
      {single.map(label => {
        const item = fieldOf(label);
        const from = filledFrom?.has(label) && values[label]?.trim();
        if (item.kind === 'family') return <div key={label} className="text-sm sm:col-span-2" data-family-blank={label}>{label}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span className="text-slate-700">{values[label] ? familyName(values[label]) ?? t('Family chosen', 'ପରିବାର ବଛାଗଲା') : t('No family chosen', 'ପରିବାର ବଛାଯାଇନାହିଁ')}</span>
            {onPickFamily && <button type="button" className={small} onClick={() => onPickFamily(label)}>{values[label] ? t('Change family', 'ପରିବାର ବଦଳାନ୍ତୁ') : t('Choose family', 'ପରିବାର ବାଛନ୍ତୁ')}</button>}
          </div></div>;
        return <label key={label} className="text-sm" data-fill-label={label}>{label}
          {from ? <span className="ml-1 text-xs text-emerald-800">✓ {sourceName(item.source, odia).replace(/:.*$/u, '')}</span>
            : item.calendar && !noCalendar && <span className="ml-1 text-xs text-emerald-800">({item.calendar === 'event' ? t('goes in the calendar', 'କ୍ୟାଲେଣ୍ଡରକୁ ଯିବ') : t('reminder in the calendar', 'କ୍ୟାଲେଣ୍ଡରରେ ସ୍ମାରକ')})</span>}
          {input(label, values[label] ?? '', value => onChange({ ...values, [label]: value }))}
        </label>;
      })}
    </div>
    {rowLabels.length > 0 && <div className="space-y-1" data-repeat-rows>
      <p className="text-sm font-semibold">↻ {t('Table rows', 'ସାରଣୀ ଧାଡ଼ି')}</p>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr>{rowLabels.map(label => <th key={label} className="p-1 text-left font-normal text-slate-600">{label}</th>)}<th /></tr></thead>
        <tbody>{Array.from({ length: rowCount }, (_, row) => <tr key={row}>{rowLabels.map(label => <td key={label} className="p-1">
          {input(label, (values[label] ?? '').split('\n')[row] ?? '', value => setRow(label, row, value))}</td>)}
          <td>{rowCount > 1 && <button type="button" className={small} aria-label={t(`Remove row ${row + 1}`, `ଧାଡ଼ି ${row + 1} ହଟାନ୍ତୁ`)} onClick={() => onChange({ ...values,
            ...Object.fromEntries(rowLabels.map(label => [label, (values[label] ?? '').split('\n').filter((_, at) => at !== row).join('\n')])) })}>×</button>}</td></tr>)}</tbody></table></div>
      <button type="button" className={small} onClick={addRow}>+ {t('Add row', 'ଧାଡ଼ି ଯୋଡ଼ନ୍ତୁ')}</button>
    </div>}
    {optional.length > 0 && <div className="space-y-1">{optional.map(label => <label key={label} className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={values[`?${label}`] === 'yes'} onChange={event => onChange({ ...values, [`?${label}`]: event.target.checked ? 'yes' : '' })} />
      {t(`Include: ${label}`, `ରଖନ୍ତୁ: ${label}`)}</label>)}</div>}
    <datalist id="format-villages">{villages.map(village => <option key={village} value={village} />)}</datalist>
  </section>;
}
