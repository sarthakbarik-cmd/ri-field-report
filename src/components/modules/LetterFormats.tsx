import { useMemo, useRef, useState } from 'react';
import type { LetterFormat } from '../../services/letterFormats';
import { suggestedFormatNames } from '../../services/letterFormats';
import { buildTemplate, detectBlanks, occurrences, placeholder, templateLabels, uniqueLabels } from '../../utils/formatBlanks';
import type { Blank, BlankCalendar, BlankKind, FormatField } from '../../utils/formatBlanks';

const field = 'mt-1 w-full rounded-lg border border-emerald-900/20 bg-white px-2 py-1.5 text-sm';
const strong = 'rounded-xl bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const outline = 'rounded-xl border border-emerald-900/20 px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-50 disabled:opacity-50';

/** The format text with its blanks highlighted. */
export function TemplateText({ text }: { text: string }) {
  const parts = text.split(/(\{\{[^{}\n]+\}\})/u);
  return <div className="max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border bg-white p-3 text-sm">
    {parts.map((part, index) => /^\{\{[^{}\n]+\}\}$/u.test(part)
      ? <mark key={index} className="rounded bg-amber-100 px-1 font-semibold text-amber-950">{part.slice(2, -2)}</mark> : part)}
  </div>;
}

/**
 * Save as format: the letter with its changing parts found and shown as blanks. The RI keeps or drops each
 * guess, renames it, marks dates for the calendar, and can turn any selected words into a blank.
 */
export function FormatMaker({ text, language, villages, existing, t, busy, onSave, onClose }: {
  text: string;
  language: 'en' | 'or';
  villages: string[];
  existing: LetterFormat[];
  t: (en: string, or: string) => string;
  busy: boolean;
  onSave: (format: Omit<LetterFormat, 'id' | 'savedAt'>, replaces?: LetterFormat) => void;
  onClose: () => void;
}) {
  const odia = language === 'or';
  const [name, setName] = useState('');
  const [blanks, setBlanks] = useState<Blank[]>(() => detectBlanks(text, { villages, odia }));
  const [hint, setHint] = useState('');
  const source = useRef<HTMLTextAreaElement>(null);
  const template = useMemo(() => buildTemplate(text, blanks), [text, blanks]);
  const replaces = existing.find(format => format.name.trim().toLowerCase() === name.trim().toLowerCase());
  const change = (index: number, patch: Partial<Blank>) => setBlanks(current => current.map((blank, at) => at === index ? { ...blank, ...patch } : blank));

  function blankFromSelection() {
    const box = source.current;
    if (!box || box.selectionStart === box.selectionEnd) return setHint(t('Select some words in the letter first.', 'ପ୍ରଥମେ ପତ୍ରରେ କିଛି ଶବ୍ଦ ବାଛନ୍ତୁ।'));
    const raw = text.slice(box.selectionStart, box.selectionEnd);
    const value = raw.trim();
    const start = box.selectionStart + raw.indexOf(value);
    const spans: [number, number][] = value.length >= 4 ? occurrences(text, value) : [];
    if (!spans.some(([from]) => from === start)) spans.unshift([start, start + value.length]);
    setBlanks(current => {
      const others = current.map(blank => ({ ...blank, spans: blank.spans.filter(([from, to]) => !spans.some(([a, b]) => from < b && to > a)) }))
        .filter(blank => blank.spans.length);
      return uniqueLabels([...others, { label: t('Blank', 'ଖାଲି'), kind: 'text', calendar: '', text: value, spans, keep: true }]);
    });
    setHint(t('Added. Give the new blank a name below.', 'ଯୋଡ଼ାଗଲା। ତଳେ ନୂଆ ଖାଲି ସ୍ଥାନର ନାମ ଦିଅନ୍ତୁ।'));
  }

  const labels = blanks.filter(blank => blank.keep).map(blank => blank.label.trim());
  const problem = !name.trim() ? t('Name the letter type.', 'ପତ୍ରର ପ୍ରକାର ଲେଖନ୍ତୁ।')
    : labels.some(label => !label) ? t('Every kept blank needs a name.', 'ପ୍ରତ୍ୟେକ ଖାଲି ସ୍ଥାନର ନାମ ଦରକାର।')
    : new Set(labels).size !== labels.length ? t('Two blanks have the same name: rename one.', 'ଦୁଇଟି ଖାଲି ସ୍ଥାନର ନାମ ସମାନ।') : '';

  function save() {
    if (problem) return setHint(problem);
    const fields: FormatField[] = blanks.filter(blank => blank.keep)
      .map(blank => ({ label: blank.label.trim(), kind: blank.kind, calendar: blank.kind === 'date' ? blank.calendar : '' }));
    onSave({ name: name.trim(), language, text: template, fields }, replaces);
  }

  return <section aria-labelledby="format-maker" className="space-y-4 rounded-2xl border-2 border-amber-300 bg-amber-50/40 p-4">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 id="format-maker" className="text-lg font-bold">{t('Save this letter as a format', 'ଏହି ପତ୍ରକୁ ନମୁନା ଭାବେ ରଖନ୍ତୁ')}</h2>
        <p className="text-sm text-slate-700">{t('The highlighted parts become blanks you fill next time. Check each guess.', 'ହାଇଲାଇଟ୍ ଅଂଶ ପରବର୍ତ୍ତୀ ଥର ପୂରଣ ପାଇଁ ଖାଲି ରହିବ। ପ୍ରତ୍ୟେକ ଅନୁମାନ ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>
      </div>
      <button type="button" className={outline} onClick={onClose}>{t('Close', 'ବନ୍ଦ')}</button>
    </div>
    <label className="block font-semibold">{t('Letter type', 'ପତ୍ରର ପ୍ରକାର')}
      <input className={field} list="format-names" value={name} maxLength={60} placeholder={suggestedFormatNames[language][1]} onChange={event => setName(event.target.value)} />
      <datalist id="format-names">{[...new Set([...existing.map(format => format.name), ...suggestedFormatNames[language]])].map(option => <option key={option} value={option} />)}</datalist>
      {replaces && <span className="block text-sm font-normal text-amber-900">{t(`A format named "${replaces.name}" exists: saving replaces it.`, `"${replaces.name}" ନାମରେ ନମୁନା ଅଛି: ସଂରକ୍ଷଣ କଲେ ବଦଳିବ।`)}</span>}
    </label>
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-2">
        <h3 className="font-semibold">{t(`Blanks (${labels.length})`, `ଖାଲି ସ୍ଥାନ (${labels.length})`)}</h3>
        {!blanks.length && <p className="text-sm text-slate-600">{t('No blanks found. Select words in the letter below to add one.', 'କୌଣସି ଖାଲି ସ୍ଥାନ ମିଳିଲା ନାହିଁ। ତଳେ ଶବ୍ଦ ବାଛି ଯୋଡ଼ନ୍ତୁ।')}</p>}
        <ul className="space-y-2">{blanks.map((blank, index) => <li key={`${blank.text}-${index}`} className={`grid gap-2 rounded-lg border bg-white p-2 sm:grid-cols-[auto_minmax(0,1fr)] ${blank.keep ? 'border-amber-300' : 'border-slate-200 opacity-60'}`}>
          <input type="checkbox" aria-label={t(`Keep "${blank.text}" as a blank`, `"${blank.text}" ଖାଲି ରଖନ୍ତୁ`)} checked={blank.keep} onChange={event => change(index, { keep: event.target.checked })} className="mt-2 h-4 w-4" />
          <div className="grid gap-2 sm:grid-cols-3">
            <p className="break-words text-sm sm:col-span-3"><span className="text-slate-600">{t('In the letter:', 'ପତ୍ରରେ:')}</span> <strong>{blank.text}</strong>
              {blank.spans.length > 1 && <span className="text-slate-600"> · {t(`${blank.spans.length} places`, `${blank.spans.length} ସ୍ଥାନ`)}</span>}</p>
            <label className="text-xs">{t('Blank name', 'ଖାଲି ସ୍ଥାନର ନାମ')}<input className={field} value={blank.label} maxLength={40} disabled={!blank.keep} onChange={event => change(index, { label: event.target.value })} /></label>
            <label className="text-xs">{t('Kind', 'ପ୍ରକାର')}<select className={field} value={blank.kind} disabled={!blank.keep} onChange={event => change(index, { kind: event.target.value as BlankKind })}>
              <option value="text">{t('Text', 'ଲେଖା')}</option><option value="date">{t('Date', 'ତାରିଖ')}</option><option value="time">{t('Time', 'ସମୟ')}</option>
            </select></label>
            {blank.kind === 'date' && <label className="text-xs">{t('In the calendar', 'କ୍ୟାଲେଣ୍ଡରରେ')}<select className={field} value={blank.calendar} disabled={!blank.keep} onChange={event => change(index, { calendar: event.target.value as BlankCalendar })}>
              <option value="">{t('No', 'ନାହିଁ')}</option><option value="event">{t('As an event', 'କାର୍ଯ୍ୟକ୍ରମ ଭାବେ')}</option><option value="reminder">{t('As a reminder', 'ସ୍ମାରକ ଭାବେ')}</option>
            </select></label>}
          </div>
        </li>)}</ul>
      </div>
      <div className="space-y-2">
        <h3 className="font-semibold">{t('The format', 'ନମୁନା')}</h3>
        <TemplateText text={template} />
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-emerald-900">{t('Add a blank: select words in the letter', 'ଖାଲି ଯୋଡ଼ନ୍ତୁ: ପତ୍ରରେ ଶବ୍ଦ ବାଛନ୍ତୁ')}</summary>
          <textarea ref={source} readOnly className={field + ' mt-2'} rows={8} value={text} aria-label={t('The original letter', 'ମୂଳ ପତ୍ର')} />
          <button type="button" className={outline + ' mt-2'} onClick={blankFromSelection}>{t('Make the selected words a blank', 'ବଛା ଶବ୍ଦକୁ ଖାଲି କରନ୍ତୁ')}</button>
        </details>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={strong} disabled={busy} onClick={save}>{replaces ? t('Replace format', 'ନମୁନା ବଦଳାନ୍ତୁ') : t('Save format', 'ନମୁନା ସଂରକ୍ଷଣ')}</button>
      {(hint || problem) && <p role="status" className="text-sm text-amber-900">{hint || problem}</p>}
    </div>
  </section>;
}

/** The short form for a format: one box per blank. */
export function FormatFill({ format, values, villages, t, onChange, noCalendar }: {
  format: LetterFormat;
  values: Record<string, string>;
  villages: string[];
  t: (en: string, or: string) => string;
  onChange: (values: Record<string, string>) => void;
  /** A demarcation letter: its date is the case's, already in the calendar. */
  noCalendar?: boolean;
}) {
  const labels = templateLabels(format.text);
  const fieldOf = (label: string): FormatField => format.fields.find(item => item.label === label) ?? { label, kind: 'text', calendar: '' };
  const isVillage = (label: string) => /village|mouza|ଗ୍ରାମ|ମୌଜା/iu.test(label);
  const empty = labels.filter(label => !values[label]?.trim()).length;
  return <section aria-labelledby="format-fill" className="space-y-3 rounded-xl border border-emerald-900/15 bg-white p-3">
    <h3 id="format-fill" className="font-semibold">{format.name}
      <span className="block text-sm font-normal text-slate-600">{empty ? t(`${empty} of ${labels.length} blanks to fill`, `${labels.length}ଟିରୁ ${empty}ଟି ଖାଲି ବାକି`) : t('All blanks filled', 'ସବୁ ଖାଲି ପୂରଣ ହେଲା')}</span></h3>
    <div className="grid gap-3 sm:grid-cols-2">
      {labels.map(label => {
        const item = fieldOf(label);
        return <label key={label} className="text-sm">{label}
          {item.calendar && !noCalendar && <span className="ml-1 text-xs text-emerald-800">({item.calendar === 'event' ? t('goes in the calendar', 'କ୍ୟାଲେଣ୍ଡରକୁ ଯିବ') : t('reminder in the calendar', 'କ୍ୟାଲେଣ୍ଡରରେ ସ୍ମାରକ')})</span>}
          <input className={field} type={item.kind === 'date' ? 'date' : item.kind === 'time' ? 'time' : 'text'} value={values[label] ?? ''}
            list={isVillage(label) ? 'format-villages' : undefined} onChange={event => onChange({ ...values, [label]: event.target.value })} />
        </label>;
      })}
    </div>
    <datalist id="format-villages">{villages.map(village => <option key={village} value={village} />)}</datalist>
  </section>;
}

export const hasBlanks = (text: string) => new RegExp(placeholder.source, 'u').test(text);
