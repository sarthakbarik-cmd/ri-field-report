import type { WorkSource } from '../../services/workDeskHistory';
import { inwardLabel, matchIncomingReference, watchIncoming } from '../../services/incomingLetters';
import { IncomingLetterLink } from '../common/IncomingLetterLink';
import type { IncomingLetter } from '../../services/incomingLetters';
import { printReport, printReportPdf } from '../common/PrintReport';
import { odiaProfileLabels } from '../../utils/profileOdia';
import { EnquiryTemplate } from './EnquiryTemplate';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import type { RIProfile } from '../../types';
import { cancelDispatch, cleanLetterDates, deleteDispatchDraft, dispatchDate, dispatchDeadline, issueDispatch, letterTypes, parseDispatchStart, readDispatchPdf, saveDispatchDraft,
  watchDispatch, watchDispatchCounter, watchDispatchDrafts, watchUnnumberedDispatchCases } from '../../services/dispatchRegister';
import type { DispatchDraft, DispatchEntry, LetterCopy, LetterDate, LetterDraft } from '../../services/dispatchRegister';
import { suggestLetterDates } from '../../utils/letterDates';
import { deleteLetterFormat, saveLetterFormat, watchLetterFormats } from '../../services/letterFormats';
import type { LetterFormat } from '../../services/letterFormats';
import { fillTemplate, templateLabels } from '../../utils/formatBlanks';
import { FormatFill, FormatMaker } from './LetterFormats';
import { demarcationFormatValues, demarcationLetter } from '../../utils/demarcationLetters';
import type { DemarcationStep, DemarcationValues } from '../../utils/demarcationLetters';
import { dateFieldClass, LetterDatesEditor } from '../common/LetterDatesEditor';
import { useLeaveGuard, useUnsaved } from '../../lib/navigation';
import { attachLetterCopy, latestRevision, markLegacyIssued, nextRevision, readLetterCopy, readSnapshot, saveSnapshotRevision } from '../../services/issuedReports';
import { captureReportPage, displayDate, fillLetterTokens, LETTER_DATE_TOKEN, LETTER_NUMBER_TOKEN, printSnapshot } from '../../utils/reportSnapshot';

/** Reports issued from workspaces (kept as saved pages, not PDFs). */
const snapshotKinds = {
  'farmer-verification': { en: 'PPAS field report', or: 'PPAS କ୍ଷେତ୍ର ତଦନ୍ତ' },
  'column-2-camp': { en: 'Column 2 camp report', or: 'ସ୍ତମ୍ଭ ୨ କ୍ୟାମ୍ପ' },
  'house-damage': { en: 'House damage report', or: 'ଗୃହ କ୍ଷତି' },
  'lrms-enquiry': { en: 'LRMS enquiry report', or: 'LRMS ତଦନ୍ତ' },
} as const;

import { dispatchBlocks, dispatchTable, fullLetterParts } from '../../utils/dispatchBlocks';
import type { LetterBlock } from '../../utils/dispatchBlocks';
import { pasteKeepingTables } from '../../utils/pasteToMarkdown';
import { dispatchEmblem, odiaLetterLayout, issuedLetterLayout, letterNumberLine, letterParagraphs, numberedFullLetter, parsePastedLetter, repeatedLetterHeadings, signoff } from '../../utils/dispatchLetter';

const odiaLetterTypes: Record<LetterDraft['type'], string> = {
  "Birth enquiry": "ଜନ୍ମ ତଦନ୍ତ",
  "Death enquiry": "ମୃତ୍ୟୁ ତଦନ୍ତ",
  "Genealogy": "ବଂଶାବଳୀ",
  "Land schedule": "ଜମି ତଫସିଲ",
  "Grievance": "ଅଭିଯୋଗ",
  "Annexure III": "ପରିଶିଷ୍ଟ III",
  "Legal Heir Enquiry": "ଉତ୍ତରାଧିକାରୀ ତଦନ୍ତ",
  "Other": "ଅନ୍ୟାନ୍ୟ"
};

const blank: LetterDraft = { type: 'Other', language: 'en', recipient: '', subject: '', reference: '', deadline: '', body: '', enclosure: '' };
const fieldClass = 'mt-1 block w-full rounded-xl border border-emerald-900/20 bg-white px-3 py-2 text-sm text-slate-900';
const buttonClass = 'rounded-xl bg-emerald-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';

function classify(subject: string): LetterDraft['type'] {
  if (/birth|ଜନ୍ମ/i.test(subject)) return 'Birth enquiry';
  if (/death|ମୃତ୍ୟୁ/i.test(subject)) return 'Death enquiry';
  if (/genealogy|legal heir|ଉତ୍ତରାଧିକାରୀ/i.test(subject)) return 'Genealogy';
  if (/land schedule|sketch map/i.test(subject)) return 'Land schedule';
  if (/grievance|petition/i.test(subject)) return 'Grievance';
  return 'Other';
}

/** A reply to an incoming letter: Compose opens with its reference and subject, linked to it. */
export type DispatchReply = { id: string; reference: string; subject: string };
/** A demarcation step opened from Office Desk: the police letter or notice, filled from the case. */
/** A demarcation letter to write; formatId is the RI's choice for this letter: a saved format's id, or 'standard' (or none) for the app's own letter. */
export type DispatchDemarcation = { id: string; step: DemarcationStep; values: DemarcationValues; incomingId?: string; label?: string; formatId?: string };

export function DispatchModule({ profile, interfaceLanguage, initialEntry, onOpenSource, embedded, initialReply, initialDemarcation }: {
  profile: RIProfile;
  interfaceLanguage: LetterDraft['language'];
  initialEntry?: { year: string; number: number };
  onOpenSource?: (source: WorkSource) => void;
  /** Inside Office Desk: no page header of its own, and cases awaiting a number are shown on its Today tab. */
  embedded?: boolean;
  initialReply?: DispatchReply;
  initialDemarcation?: DispatchDemarcation;
}) {
  const t = (en: string, or: string) => interfaceLanguage === 'or' ? or : en;
  const typeLabel = (value: LetterDraft['type']) => interfaceLanguage === 'or' ? odiaLetterTypes[value] ?? value : value;
  const { user, login } = useAuth();
  const currentYear = dispatchDate().slice(0, 4);
  const [year, setYear] = useState(initialEntry?.year ?? currentYear);
  const openingEntry = useRef(initialEntry);
  const defaultRecipient = (language: LetterDraft['language']) => profile.tahasil?.trim()
    ? language === 'or' ? `ମାନନୀୟ ଶ୍ରୀଯୁକ୍ତ ତହସିଲଦାର, ${odiaProfileLabels(profile).tahasil}` : `The Tahasildar, ${profile.tahasil.trim()}` : '';
  const [draft, setDraft] = useState<LetterDraft>(() => ({ ...blank, language: interfaceLanguage, recipient: defaultRecipient(interfaceLanguage),
    ...(initialReply ? { reference: initialReply.reference, subject: initialReply.subject } : {}) }));
  const previousRecipient = useRef({ en: '', or: '' });
  const englishRecipient = defaultRecipient('en');
  const odiaRecipient = defaultRecipient('or');
  useEffect(() => {
    const previous = previousRecipient.current;
    const next = { en: englishRecipient, or: odiaRecipient };
    previousRecipient.current = next;
    setDraft(current => (!current.recipient || current.recipient === previous[current.language]) &&
      current.recipient !== next[current.language] ? { ...current, recipient: next[current.language] } : current);
  }, [englishRecipient, odiaRecipient]);
  const [id, setId] = useState(() => crypto.randomUUID());
  const [unnumberedCases, setUnnumberedCases] = useState<WorkSource[]>([]);
  const [entries, setEntries] = useState<DispatchEntry[]>([]);
  const [issued, setIssued] = useState<DispatchEntry>();
  const [manualId, setManualId] = useState(() => crypto.randomUUID());
  const [tab, setTab] = useState<'compose' | 'register'>(initialEntry ? 'register' : 'compose');
  const [mode, setMode] = useState<'paste' | 'template' | 'manual' | 'format'>('paste');
  const [mobilePreview, setMobilePreview] = useState(false);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [editing, setEditing] = useState<DispatchEntry>();

  const [scanType, setScanType] = useState<LetterDraft['type']>('Other');
  const [scanSubject, setScanSubject] = useState(initialReply?.subject ?? '');
  const [scanDeadline, setScanDeadline] = useState('');
  const [incomingRows, setIncomingRows] = useState<IncomingLetter[]>([]);
  const [incomingChoice, setIncomingChoice] = useState<{ reference: string; id: string } | undefined>(() =>
    initialReply ? { reference: initialReply.reference, id: initialReply.id } : undefined);
  const [scanReference, setScanReference] = useState(initialReply?.reference ?? '');

  const [scanRecipient, setScanRecipient] = useState('');
  const [scanNotice, setScanNotice] = useState('');

  const [paper, setPaper] = useState('');
  const [filter, setFilter] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [pasted, setPasted] = useState('');
  const fullText = (mode === 'paste' || mode === 'format') && pasted.trim() ? pasted : undefined;
  // Formats the RI made from their own letters.
  const [formats, setFormats] = useState<LetterFormat[]>([]);
  const [formatsLoaded, setFormatsLoaded] = useState(false);
  const demarcationApplied = useRef(false);
  const [makerText, setMakerText] = useState('');
  const [activeFormat, setActiveFormat] = useState<LetterFormat>();
  const [formatValues, setFormatValues] = useState<Record<string, string>>({});
  const [deletingFormat, setDeletingFormat] = useState('');
  const composeDate = editing?.date ?? dispatchDate();
  const composeNumber = editing?.number ?? 0;
  const [drafts, setDrafts] = useState<DispatchDraft[]>([]);
  const [deletingDraft, setDeletingDraft] = useState('');
  // The current year's register counter: the next number is shown on the Issue button.
  const [counter, setCounter] = useState<number | undefined | 'loading'>('loading');

  function applyFullLetter(text: string) {
    setPasted(text);
    const fields = parsePastedLetter(text);
    const before = parsePastedLetter(pasted);
    setDraft(previous => ({
      ...previous,
      body: fields.body ?? '',
      recipient: !pasted || previous.recipient === (before.recipient ?? '') ? fields.recipient ?? '' : previous.recipient,
      reference: !pasted || previous.reference === (before.reference ?? '') ? fields.reference ?? (pasted ? '' : previous.reference) : previous.reference,
      subject: !pasted || previous.subject === (before.subject ?? '') ? fields.subject ?? (pasted ? '' : previous.subject) : previous.subject,
      type: fields.subject ? classify(fields.subject) : previous.type,
    }));
  }
  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    const stopDrafts = watchDispatchDrafts(uid, setDrafts, error => setNotice(error.message));
    const stopCounter = watchDispatchCounter(uid, currentYear, setCounter, error => setNotice(error.message));
    const stopFormats = watchLetterFormats(uid, rows => { setFormats(rows); setFormatsLoaded(true); }, error => { setNotice(error.message); setFormatsLoaded(true); });
    return () => { stopDrafts(); stopCounter(); stopFormats(); };
  }, [uid, currentYear]);
  // A letter being written is lost by leaving: ask first, and offer to keep it as a draft.
  const unsaved = useUnsaved({ pasted, body: draft.body, subject: draft.subject, deadline: draft.deadline, dates: draft.dates ?? [] }, id, !busy);
  useLeaveGuard(tab === 'compose' && mode !== 'manual' && unsaved.dirty, editing ? undefined : () => saveDraft(), embedded ? 'office.tab' : 'app.module');
  useEffect(() => {
    setUnnumberedCases([]);
    if (!uid || tab !== 'register' || embedded) return;
    return watchUnnumberedDispatchCases(uid, setUnnumberedCases, error => setNotice(error.message));
  }, [uid, tab]);
  const office = profile.officeName || profile.riCircle;
  const layout = odiaLetterLayout(profile);
  const officer = odiaProfileLabels(profile).name || 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ';

  useEffect(() => {
    setEntries([]);
    if (uid) return watchDispatch(uid, year, (rows, fromCache) => {
      setEntries(rows);
      const target = openingEntry.current;
      if (target?.year !== year) return;
      const entry = rows.find(row => row.number === target.number);
      if (entry) {
        openingEntry.current = undefined;
        setIssued(entry);
      } else if (!fromCache) {
        openingEntry.current = undefined;
        setNotice(interfaceLanguage === 'or' ? 'ଏହି ପ୍ରେରିତ ପତ୍ର ମିଳିଲା ନାହିଁ।' : 'This dispatch letter could not be found.');
      }
    }, error => setNotice(error.message));
  }, [uid, year, interfaceLanguage]);

  async function readMemo(file: File) {
    setBusy(true);
    setNotice('Reading the memo on this device…');
    try {
      const { readPdfPages } = await import('../../utils/rorPdf');
      const text = (await readPdfPages(file, setNotice)).join('\n');
      const extract = (labels: string) => text.match(new RegExp('^\\s*(?:' + labels + ')\\s*[-:：]\\s*([^\\n]+)', 'imu'))?.[1].trim() ?? '';
      const subject = extract('Sub(?:ject)?|ବିଷୟ');
      const reference = extract('Memo No\\.?|Letter No\\.?|Ref(?:erence)?|ସୂତ୍ର');
      const recipient = extract('From|Issued by|ପ୍ରେରକ');
      const deadline = extract('Due date|Deadline|Submit by');
      setSource(text);
      setDraft(previous => ({ ...previous, subject: subject || previous.subject, reference: reference || previous.reference,
        recipient: recipient || previous.recipient, deadline: deadline || previous.deadline,
        type: subject ? classify(subject) : previous.type }));
      setNotice('Check the detected details against the received memo.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to read the received PDF.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!uid) return;
    return watchIncoming(uid, setIncomingRows, error => setNotice(error.message));
  }, [uid]);

  const quotedReference = mode === 'manual' ? scanReference : draft.reference;
  const matches = matchIncomingReference(quotedReference, incomingRows);
  const linkChoice = incomingChoice?.reference === quotedReference ? incomingChoice.id : matches.length === 1 ? matches[0].id : '';
  const match = matches.find(item => item.id === linkChoice);
  const incomingLink = match ? { id: match.id, reference: match.reference,
    ...(match.file && !match.inward ? { url: match.file.url } : {}), ...(match.inward ? { inward: inwardLabel(match) } : {}) } : undefined;

  /** A fresh, empty letter. */
  function resetCompose() {
    setActiveFormat(undefined);
    setFormatValues({});
    setMode(current => current === 'format' ? 'paste' : current);
    setDraft({ ...blank, language: interfaceLanguage, recipient: defaultRecipient(interfaceLanguage) });
    setId(crypto.randomUUID());
    setSource('');
    setPasted('');
    setIncomingChoice(undefined);
  }

  /** Keeps the letter as it is, without a number. Returns false if it was not saved. */
  async function saveDraft() {
    if (!uid || busy) return false;
    if (!pasted.trim() && !draft.body.trim() && !draft.subject.trim()) { setNotice(t('Write or paste the letter first.', 'ପ୍ରଥମେ ପତ୍ର ଲେଖନ୍ତୁ ବା ଲଗାନ୍ତୁ।')); return false; }
    setBusy(true);
    try {
      await saveDispatchDraft(uid, { id, mode: mode === 'template' ? 'template' : 'paste', draft, pasted,
        ...(incomingChoice ? { incoming: incomingChoice } : {}), savedAt: new Date().toISOString() });
      resetCompose();
      setNotice(t('Draft saved without a number. Open it from Drafts to finish and issue it.', 'ସଂଖ୍ୟା ବିନା ଖସଡ଼ା ସଂରକ୍ଷିତ। ଖସଡ଼ାରୁ ଖୋଲି ଜାରି କରନ୍ତୁ।'));
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openDraft(item: DispatchDraft) {
    if (unsaved.dirty) return setNotice(t('Save the letter you are writing as a draft first, or issue it.', 'ଲେଖୁଥିବା ପତ୍ରକୁ ପ୍ରଥମେ ଖସଡ଼ା ଭାବେ ରଖନ୍ତୁ ବା ଜାରି କରନ୍ତୁ।'));
    setMode(item.mode);
    setDraft({ ...blank, ...item.draft });
    setPasted(item.pasted);
    setIncomingChoice(item.incoming);
    setSource('');
    setId(item.id);
    setNotice(t('Draft opened.', 'ଖସଡ଼ା ଖୋଲାଗଲା।'));
  }

  async function removeDraft(draftId: string) {
    if (!uid) return;
    try {
      await deleteDispatchDraft(uid, draftId);
      setDeletingDraft('');
      setNotice(t('Draft deleted.', 'ଖସଡ଼ା ବିଲୋପ ହେଲା।'));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }

  const villageNames = profile.jurisdiction?.villages.map(village => village.name) ?? [];

  /** The letter from a format and the values typed so far; its calendar blanks become the letter's dates. */
  function fillFormat(format: LetterFormat, values: Record<string, string>) {
    setFormatValues(values);
    applyFullLetter(fillTemplate(format.text, format.fields, values, format.language === 'or'));
    const time = format.fields.find(item => item.kind === 'time' && values[item.label])?.label;
    const village = templateLabels(format.text).find(label => /village|mouza|ଗ୍ରାମ|ମୌଜା/iu.test(label) && values[label]?.trim());
    const fromFormat: LetterDate[] = format.fields.flatMap((item, index) => item.kind === 'date' && item.calendar && values[item.label]
      ? [{ id: `format-${index}`, kind: item.calendar, date: values[item.label], time: time ? values[time] : '',
        title: item.label.replace(/\s*(?:date|ତାରିଖ)$/iu, '').trim() || format.name, place: village ? values[village].trim() : '' }] : []);
    // A demarcation's letters do not add its date again: the case already holds it in the calendar.
    setDraft(previous => ({ ...previous, language: format.language, formatName: format.name,
      dates: previous.demarcation ? previous.dates : [...(previous.dates ?? []).filter(item => !item.id.startsWith('format-')), ...fromFormat] }));
  }

  // Opened from a demarcation case: the police letter or notice from the RI's format, or a plain letter to complete.
  useEffect(() => {
    if (!initialDemarcation || demarcationApplied.current || !formatsLoaded) return;
    demarcationApplied.current = true;
    const { step, values } = initialDemarcation;
    // The format the RI chose for this letter on the case page; otherwise the app's standard letter.
    const format = initialDemarcation.formatId && initialDemarcation.formatId !== 'standard' ? formats.find(item => item.id === initialDemarcation.formatId) : undefined;
    setDraft(previous => ({ ...previous, type: 'Other', dates: [], demarcation: { id: initialDemarcation.id, step, ...(initialDemarcation.label ? { label: initialDemarcation.label } : {}) } }));
    if (format) {
      setActiveFormat(format);
      setMode('format');
      fillFormat(format, demarcationFormatValues(format.text, format.fields, values));
    } else {
      setMode('paste');
      applyFullLetter(demarcationLetter(step, values, interfaceLanguage === 'or'));
      // The register keeps the Tahasildar's letter number, not the whole reference line.
      if (values.reference) setDraft(previous => ({ ...previous, reference: values.reference }));
    }
    if (initialDemarcation.incomingId) setIncomingChoice({ reference: values.reference, id: initialDemarcation.incomingId });
    setNotice(format ? t(`Filled from your format "${format.name}". Check the blanks, then issue.`, `ଆପଣଙ୍କ "${format.name}" ନମୁନାରୁ ପୂରଣ ହେଲା। ଯାଞ୍ଚ କରି ଜାରି କରନ୍ତୁ।`)
      : t(`The standard ${step === 'police' ? 'police letter' : step === 'tenants' ? 'notice to boundary tenants' : 'notice to the party'} is filled in from the case. Complete any ____ parts, then issue.${initialDemarcation.formatId && initialDemarcation.formatId !== 'standard' ? ' (The format chosen for it was not found.)' : ''}`,
        `ମାମଲାରୁ ${step === 'police' ? 'ପୋଲିସ ପତ୍ର' : step === 'tenants' ? 'ଚୌହଦୀ ପ୍ରଜାଙ୍କୁ ନୋଟିସ' : 'ପକ୍ଷଙ୍କୁ ନୋଟିସ'}ର ମାନକ ପତ୍ର ପୂରଣ ହେଲା। ____ ଅଂଶ ପୂରଣ କରି ଜାରି କରନ୍ତୁ।${initialDemarcation.formatId && initialDemarcation.formatId !== 'standard' ? ' (ବଛା ନମୁନା ମିଳିଲା ନାହିଁ।)' : ''}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDemarcation, formatsLoaded, formats]);

  function applyFormat(format: LetterFormat) {
    if (unsaved.dirty) return setNotice(t('Save the letter you are writing as a draft first, or issue it.', 'ଲେଖୁଥିବା ପତ୍ରକୁ ପ୍ରଥମେ ଖସଡ଼ା ଭାବେ ରଖନ୍ତୁ ବା ଜାରି କରନ୍ତୁ।'));
    setActiveFormat(format);
    setMode('format');
    setDraft(previous => ({ ...previous, type: 'Other', dates: [] }));
    fillFormat(format, {});
  }

  async function saveFormat(format: Omit<LetterFormat, 'id' | 'savedAt'>, replaces?: LetterFormat) {
    if (!uid || busy) return;
    setBusy(true);
    try {
      await saveLetterFormat(uid, { ...format, id: replaces?.id ?? crypto.randomUUID(), savedAt: new Date().toISOString() });
      setMakerText('');
      if (tab === 'compose' && fullText) setDraft(previous => ({ ...previous, formatName: format.name }));
      setNotice(t(`Format "${format.name}" saved. Use it from Predefined formats.`, `"${format.name}" ନମୁନା ସଂରକ୍ଷିତ। ନମୁନା ବ୍ୟବହାରରୁ ବାଛନ୍ତୁ।`));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function removeFormat(formatId: string) {
    if (!uid) return;
    try {
      await deleteLetterFormat(uid, formatId);
      setDeletingFormat('');
      setNotice(t('Format deleted.', 'ନମୁନା ବିଲୋପ ହେଲା।'));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  }

  function issueBlocker() {
    if (!profile.tahasil?.trim()) return 'Select your Tahasil in RI Profile.';
    if (!office) return 'Set the RI office or circle in your profile.';
    if (mode === 'format' && activeFormat) {
      const empty = templateLabels(activeFormat.text).filter(label => !formatValues[label]?.trim());
      if (empty.length) return t(`Fill the blanks: ${empty.join(', ')}. Or edit the letter text directly.`, `ଖାଲି ପୂରଣ କରନ୍ତୁ: ${empty.join(', ')}।`);
    }
    if (fullText) return '';
    const missing = [!draft.recipient.trim() && 'recipient', !draft.subject.trim() && 'subject', !draft.body.trim() && 'letter body'].filter(Boolean);
    if (missing.length) return `Complete the ${missing.join(', ')} before issuing.`;
    return '';
  }

  async function issue() {
    if (!uid || busy) return;
    const blocker = issueBlocker();
    if (blocker) return setNotice(blocker);
    setBusy(true);
    setNotice('');
    try {
      const letter = { ...draft, ...(fullText ? { fullText } : {}) };
      const tokenPage = document.getElementById('dispatch-token-letter');
      if (!tokenPage) throw new Error('Open the letter preview first.');
      const page = await captureReportPage(tokenPage);
      const stationery = editing?.layout ?? layout;
      const lineLanguage = letter.fullText ? letter.language : stationery.stationeryLanguage ?? letter.language;
      let saved = '';
      const row = editing
        ? await saveSnapshotRevision(uid, editing, (rev, date) => (saved = fillLetterTokens(page, { number: editing.number, date, rev, language: lineLanguage })),
          { ...letter, fullText: letter.fullText ?? '', incoming: incomingLink ?? null })
        : await issueDispatch(uid, id, letter, office, officer, parseDispatchStart(paper), layout,
          { incoming: incomingLink, snapshot: (number, date) => (saved = fillLetterTokens(page, { number, date, language: lineLanguage })) });
      showSavedLetter(row);
      if (!editing && draft.demarcation) setNotice(previous => `${previous} ${draft.demarcation!.step === 'police'
        ? t('Demarcation case: police intimated.', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା: ପୋଲିସକୁ ସୂଚନା ଦିଆଗଲା।')
        : draft.demarcation!.step === 'tenants' ? t('Demarcation case: notice to boundary tenants sent.', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା: ଚକଦାରଙ୍କୁ ନୋଟିସ ପଠାଗଲା।')
        : t('Demarcation case: notice to party sent.', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ମାମଲା: ପକ୍ଷଙ୍କୁ ନୋଟିସ ପଠାଗଲା।')}`);
      else if (!editing && incomingLink && !incomingLink.url) setNotice(previous => `${previous} ${t('The inward letter it answers is marked done.', 'ଏହାର ପ୍ରାପ୍ତ ପତ୍ରର କାମ ସମ୍ପୂର୍ଣ୍ଣ ଚିହ୍ନିତ।')}`);
      if (cleanLetterDates(row.dates).length) setNotice(previous => `${previous} ${t(`${cleanLetterDates(row.dates).length} date(s) added to the calendar.`, `${cleanLetterDates(row.dates).length}ଟି ତାରିଖ କ୍ୟାଲେଣ୍ଡରରେ ଯୋଡ଼ାଗଲା।`)}`);
      // A draft issued now leaves the Drafts list (same id).
      if (!editing && drafts.some(item => item.id === id)) void deleteDispatchDraft(uid, id).catch(() => undefined);
      resetCompose();
      await printSnapshot(saved || await readSnapshot(uid, row), '');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to issue the letter.');
    } finally {
      setBusy(false);
    }
  }

  function showSavedLetter(row: DispatchEntry) {
    setIssued(row);
    setEditing(undefined);
    setTab('register');
    setYear(row.date.slice(0, 4));
    const rev = latestRevision(row)?.rev;
    setNotice(row.manual ? `Number ${row.number} reserved. Sign the paper letter and attach a copy if you want one kept here.`
      : rev ? `Letter ${row.number} (Rev. ${rev}) saved.` : `Letter ${row.number} issued.`);
  }

  /** A letter written outside the portal: only its number, date and register details are recorded. */
  async function reserveManual() {
    if (!uid || busy) return;
    if (!office) return setScanNotice('Set your RI office or circle in your profile.');
    if (!scanSubject.trim()) return setScanNotice('Enter the subject.');
    setBusy(true);
    setScanNotice('');
    try {
      const letter = { ...blank, type: scanType, language: interfaceLanguage,
        subject: scanSubject.trim(), recipient: scanRecipient.trim(), reference: scanReference.trim(), deadline: scanDeadline };
      const row = await issueDispatch(uid, manualId, letter, office, officer, parseDispatchStart(paper), layout,
        { manual: true, incoming: incomingLink });
      showSavedLetter(row);
      setManualId(crypto.randomUUID());
      setScanType('Other');
      setScanSubject('');
      setScanDeadline('');
      setScanRecipient('');
      setScanReference('');
      setIncomingChoice(undefined);
    } catch (error) {
      setScanNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  /** Keeps a small copy of the signed paper letter (PDF or phone photo), shrunk on this device first. */
  async function attachCopy(row: DispatchEntry, file: File) {
    if (!uid || busy) return;
    setBusy(true);
    setNotice(t('Shrinking the copy on this device…', 'ଏହି ଡିଭାଇସରେ ପ୍ରତି ଛୋଟ କରାଯାଉଛି…'));
    try {
      const { shrinkLetterCopy } = await import('../../utils/letterCopy');
      const pdf = await shrinkLetterCopy(file, message => setNotice(message));
      const saved = await attachLetterCopy(uid, row, pdf);
      setIssued(saved);
      setNotice(t(`Copy saved (${Math.round(pdf.byteLength / 1024)} KB).`, `ପ୍ରତି ସଂରକ୍ଷିତ (${Math.round(pdf.byteLength / 1024)} KB)।`));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  function printCopy(row: DispatchEntry, copy: LetterCopy) {
    void printReportPdf(() => readLetterCopy(uid!, row, copy)).catch(error => setNotice(error.message));
  }

  async function markIssued(row: DispatchEntry) {
    if (!uid || busy) return;
    setBusy(true);
    try {
      setIssued(await markLegacyIssued(uid, row));
      setNotice(t(`Letter ${row.number} marked as issued.`, `ପତ୍ର ${row.number} ଜାରି ହୋଇଛି ବୋଲି ଚିହ୍ନିତ।`));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function editLetter(row: DispatchEntry) {
    if (!uid || busy) return;
    setBusy(true);
    try {
      setDraft({ ...blank, type: row.type, language: row.language, recipient: row.recipient,
        subject: row.subject, reference: row.reference, deadline: dispatchDeadline(row.deadline) || row.deadline, body: row.body, enclosure: row.enclosure,
        dates: row.dates ?? [] });
      setPasted(row.fullText ?? '');
      setSource('');
      setIncomingChoice({ reference: row.reference, id: row.incoming?.id ?? '' });
      setEditing(row);
      setMode(row.fullText || !['Birth enquiry', 'Death enquiry'].includes(row.type) ? 'paste' : 'template');
      setMobilePreview(true);
      setTab('compose');
      setNotice(t(`Revising letter ${row.number}: saving keeps the number and adds Rev. ${nextRevision(row)}.`, `ପତ୍ର ${row.number} ସଂଶୋଧନ: ସଂଖ୍ୟା ସମାନ ରହିବ, Rev. ${nextRevision(row)} ଯୋଡ଼ାଯିବ।`));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  function letterTable(block: Extract<LetterBlock, { kind: 'table' }>, key: number) {
    const table = dispatchTable(block);
    // Wide tables (six columns or more, like the land schedule) wrap inside their cells instead of running off the page.
    const wide = table.headings.length >= 6;
    const cellPad = wide ? 'px-1.5 py-1' : 'p-2';
    const wrap = wide ? { overflowWrap: 'anywhere' as const } : undefined;
    return <div className="overflow-x-auto" key={key}>
      <table className="w-full border-collapse text-sm">
        <thead className="bg-slate-100">
          {table.groups && <tr>{table.groups.map((group, column) => <th key={column} colSpan={4} className="border p-2 text-center">{group}</th>)}</tr>}
          <tr>{table.headings.map((heading, column) => <th key={column} scope="col" className={`border ${cellPad}`} style={wrap}>{heading}</th>)}</tr>
        </thead>
        <tbody>{table.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, column) =>
          <td key={column} className={`${block.witness ? 'h-12 ' : ''}border ${cellPad}`} style={wrap}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>;
  }
  /** **bold** in letter text prints bold. */
  const withBold = (text: string) => text.split(/(\*\*[^*\n]+\*\*)/u).map((part, partIndex) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <strong key={partIndex}>{part.slice(2, -2)}</strong> : part);

  function letterPreview(letter: LetterDraft, targetId: string, stationery: ReturnType<typeof issuedLetterLayout>, name: string, number: string, date: string) {
    const stationeryLanguage = stationery.stationeryLanguage ?? letter.language;
    const letterhead = (
          <header lang={stationeryLanguage} className="border-b pb-3 text-center text-lg font-semibold">
            <img src={dispatchEmblem} alt="Odisha government emblem" className="mx-auto mb-2 h-16 w-auto" />
            {stationery.header}
            {stationery.footer && <p className="mt-1 text-sm font-normal">{stationery.footer}</p>}
          </header>);
    return <article id={targetId} className="dispatch-letter-paper my-3 space-y-4 rounded border bg-white p-5" lang={letter.language}>
          {letterhead}
          {letter.fullText ? fullTextLetter(letter, stationeryLanguage, stationery.stationeryLanguage, name, number, date) : <>
          <p lang={stationeryLanguage} className="whitespace-pre-wrap text-center">{letterNumberLine(stationeryLanguage, number, date)}</p>
          {letterParagraphs({ ...letter, enclosure: '' }, stationery.stationeryLanguage === 'or').map((paragraph, index) => <p className="whitespace-pre-wrap break-words" key={index}>{paragraph}</p>)}
          {dispatchBlocks(letter.body).map((block, index) => {
            if (block.kind === 'table') return letterTable(block, index);
            if (block.kind === 'list') {
              const List = block.ordered ? 'ol' : 'ul';
              return <List key={index} className={block.ordered ? 'ml-5 list-decimal' : 'ml-5 list-disc'}>
                {block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}
              </List>;
            }
            if (block.kind === 'heading') return <h3 className="font-semibold" key={index}>{block.text}</h3>;
            if (block.kind === 'field') return <p key={index}>{block.text} <span className="inline-block w-40 border-b border-slate-500" /></p>;
            return <p className="whitespace-pre-wrap break-words" key={index}>{withBold(block.text)}</p>;
          })}
          {letter.enclosure && <p>{letter.language === 'or' ? 'ସଂଲଗ୍ନ' : 'Enclosures'}: {letter.enclosure}</p>}
          <div lang={stationeryLanguage} className="flex flex-col items-end" data-ri-signoff>
            <p>{stationeryLanguage === 'or' ? 'ଆପଣଙ୍କର ବିଶ୍ୱସ୍ତ' : 'Yours faithfully'}</p>
            {/* Signed in ink on the printed letter. */}
            <div data-ri-signature-slot className="w-32 border-b border-slate-500" />
            <p>{name}</p>
            {stationery.stationeryLanguage && name !== 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ' && <p lang="or">ରାଜସ୍ୱ ନିରୀକ୍ଷକ</p>}
          </div>
          </>}
          {stationery.footer && <footer lang="or" className="border-t pt-3 text-center" data-letter-footer>{stationery.footer}</footer>}
        </article>;
  }

  /**
   * A pasted or standard full letter: its text as typed, justified; the letter number and date on one line, the date on the right;
   * tables bordered; and its sign-off line ("Yours faithfully") on the right with room to sign and the officer's name under it.
   */
  function fullTextLetter(letter: LetterDraft, stationeryLanguage: LetterDraft['language'], officialLanguage: LetterDraft['language'] | undefined, name: string, number: string, date: string) {
    const numberLine = /^(\s*(?:letter\s*(?:no\.?|number)|ପତ୍ର\s*ସଂଖ୍ୟା).*?\S)\s{3,}((?:date|ତାରିଖ)\s*[:：].*)$/iu;
    let signed = false;
    const text = (value: string, key: string) => {
      const lines = value.split('\n');
      while (lines.length && !lines[0].trim()) lines.shift();
      while (lines.length && !lines.at(-1)!.trim()) lines.pop();
      if (!lines.length) return [];
      const groups: (string[] | RegExpMatchArray)[] = [];
      for (const line of lines) {
        const found = line.match(numberLine);
        if (found) groups.push(found);
        else if (Array.isArray(groups.at(-1)) && !('index' in (groups.at(-1) as object))) (groups.at(-1) as string[]).push(line);
        else groups.push([line]);
      }
      return groups.map((group, index) => 'index' in group
        ? <p key={`${key}-${index}`} className="flex flex-wrap justify-between gap-x-6" data-letter-number-line><span>{group[1].trim()}</span><span>{group[2].trim()}</span></p>
        : <div key={`${key}-${index}`} className="whitespace-pre-wrap break-words text-justify" data-letter-text>{withBold((group as string[]).join('\n'))}</div>);
    };
    const officer = (own: string[]) => own.length ? own.map((line, index) => <p key={index}>{line}</p>) : <>
      <p>{name}</p>
      {officialLanguage && name !== 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ' && <p lang="or">ରାଜସ୍ୱ ନିରୀକ୍ଷକ</p>}
    </>;
    const parts = fullLetterParts(numberedFullLetter(letter.fullText!, letter.language, number, date)).flatMap((part, index) => {
      if (part.kind === 'table') return [letterTable(part, index)];
      const lines = part.text.split('\n');
      const at = signed ? -1 : lines.findIndex(line => signoff.test(line.trim()));
      if (at < 0) return text(part.text, String(index));
      signed = true;
      let end = at + 1;
      while (end < lines.length && lines[end].trim() && end - at <= 4) end++;
      return [...text(lines.slice(0, at).join('\n'), `${index}a`),
        <div key={`${index}-signoff`} lang={stationeryLanguage} data-ri-signoff className="ml-auto flex w-fit min-w-48 flex-col items-center text-center">
          <p>{lines[at].trim()}</p>
          {/* Signed in ink on the printed letter. */}
          <div data-ri-signature-slot className="w-40 border-b border-slate-500" />
          {officer(lines.slice(at + 1, end).map(line => line.trim()))}
        </div>,
        ...text(lines.slice(end).join('\n'), `${index}b`)];
    });
    return <>
      {parts}
      {!signed && <div data-ri-signoff className="ml-auto w-44"><div data-ri-signature-slot className="border-b border-slate-500" /></div>}
    </>;
  }

  const paperStart = parseDispatchStart(paper);
  const nextNumber = typeof counter === 'number' ? counter + 1 : counter === undefined && paperStart !== null ? paperStart + 1 : undefined;
  const today = dispatchDate();
  const letterDates = draft.dates ?? [];
  const setLetterDates = (dates: LetterDate[]) => setDraft(previous => ({ ...previous, dates }));
  const replyDue = dispatchDeadline(draft.deadline);
  const suggestions = suggestLetterDates(fullText ?? draft.body, today, { subject: draft.subject, odia: draft.language === 'or',
    villages: profile.jurisdiction?.villages.map(village => village.name) ?? [] })
    .filter(item => item.date !== replyDue);
  const datesPanel = <LetterDatesEditor id="dispatch-dates" dates={letterDates} onChange={setLetterDates} suggestions={suggestions} t={t}
    intro={t('Saved in the Office Desk calendar (and your calendar app) when the letter is issued.', 'ପତ୍ର ଜାରି ହେଲେ କାର୍ଯ୍ୟାଳୟ କ୍ୟାଲେଣ୍ଡରରେ (ଓ ଆପଣଙ୍କ କ୍ୟାଲେଣ୍ଡର ଆପରେ) ରହିବ।')}>
    <label className="text-sm">{t('Reply due from the recipient (optional)', 'ଉତ୍ତର ଦେବାର ଶେଷ ତାରିଖ (ଇଚ୍ଛାଧୀନ)')}
      <input className={dateFieldClass + ' sm:w-48'} type="date" value={replyDue} onChange={event => setDraft({ ...draft, deadline: event.target.value })} />
    </label>
  </LetterDatesEditor>;
  const paperField = counter === undefined && <label>{t(`Last paper dispatch number for ${currentYear}, or 0 for a new series`, `${currentYear} ପାଇଁ କାଗଜ ପଞ୍ଜିର ଶେଷ ସଂଖ୍ୟା, ନୂଆ କ୍ରମ ପାଇଁ ୦`)}<input className={fieldClass} type="text" inputMode="numeric" value={paper} onChange={event => setPaper(event.target.value)} /></label>;

  const incomingPicker = Boolean(quotedReference.trim()) && <div className="rounded-xl bg-emerald-50 p-3 text-sm">
    {matches.length ? <label>{t('Link original incoming letter', 'ମୂଳ ପ୍ରାପ୍ତ ପତ୍ର ଯୋଡ଼ନ୍ତୁ')}
      <select className={fieldClass} value={linkChoice} onChange={event => setIncomingChoice({ reference: quotedReference, id: event.target.value })}>
        <option value="">{t('No link', 'ଲିଙ୍କ ନାହିଁ')}</option>
        {matches.map(item => <option value={item.id} key={item.id}>
          {[item.inward ? `${t('Inward', 'ଆଗମ')} ${inwardLabel(item)}` : '', item.reference, item.sender, displayDate(item.letterDate || item.received), item.subject].filter(Boolean).join(' · ')}
        </option>)}
      </select>
      {incomingLink && <IncomingLetterLink uid={uid} id={incomingLink.id} url={incomingLink.url} className="mt-1 inline-block underline">
        {t('Open incoming letter', 'ପ୍ରାପ୍ତ ପତ୍ର ଖୋଲନ୍ତୁ')}
      </IncomingLetterLink>}
      {matches.length > 1 && !match && <p>{t('Several letters have this reference. Choose the original if known.', 'ଏହି ସଂଖ୍ୟାର ଏକାଧିକ ପତ୍ର ଅଛି। ସଠିକ ପତ୍ର ବାଛନ୍ତୁ।')}</p>}
    </label> : <p>{t('No filed incoming letter matches this reference.', 'ଏହି ସଂଖ୍ୟାର ପ୍ରାପ୍ତ ପତ୍ର ମିଳିଲା ନାହିଁ।')}</p>}
  </div>;

  function printSnapshotCopy(row: DispatchEntry, rev?: number) {
    const latest = latestRevision(row);
    const chosen = rev ?? latest?.rev ?? 0;
    const snapshot = row.snapshots?.find(item => item.rev === chosen);
    const label = [chosen < (latest?.rev ?? 0) ? t('Superseded copy', 'ପୂର୍ବ ସଂସ୍କରଣ') : t('Reprint', 'ପୁନଃମୁଦ୍ରଣ'),
      `${t('No.', 'ସଂଖ୍ୟା')} ${row.number}${chosen ? ` (Rev. ${chosen})` : ''}`,
      `${t('issued', 'ଜାରି')} ${displayDate(snapshot?.date ?? row.date)}`, `${t('printed', 'ମୁଦ୍ରଣ')} ${displayDate(dispatchDate())}`].join(' · ');
    void readSnapshot(uid!, row, chosen).then(html => printSnapshot(html, label)).catch(error => setNotice(error.message));
  }

  function archiveAction(row: DispatchEntry) {
    if (row.snapshots?.length) return <button type="button" className="whitespace-nowrap text-emerald-900 underline" disabled={busy}
      onClick={() => printSnapshotCopy(row)}>
      {t('Print as issued', 'ଜାରି ପ୍ରତି ପ୍ରିଣ୍ଟ')}{(latestRevision(row)?.rev ?? 0) > 0 ? ` · Rev. ${latestRevision(row)!.rev}` : ''}
    </button>;
    // Older letters: the stored PDF, the Drive copy, or a kept copy of a manual letter.
    if (row.pdfParts) return <button type="button" className="whitespace-nowrap text-emerald-900 underline" disabled={busy}
      onClick={() => void printReportPdf(() => readDispatchPdf(uid!, row)).catch(error => setNotice(error.message))}>
      {t('Archived PDF (old)', 'ପୁରୁଣା ସଂରକ୍ଷିତ PDF')}
    </button>;
    if (row.driveArchive?.url) return <a className="whitespace-nowrap text-emerald-900 underline" href={row.driveArchive.url} target="_blank" rel="noreferrer">
      {t('Archived PDF (old) · Drive', 'ପୁରୁଣା ସଂରକ୍ଷିତ PDF · Drive')}
    </a>;
    const copy = row.copies?.length ? [...row.copies].sort((a, b) => b.rev - a.rev)[0] : undefined;
    if (copy) return <button type="button" className="whitespace-nowrap text-emerald-900 underline" disabled={busy} onClick={() => printCopy(row, copy)}>
      {t('Print copy', 'ପ୍ରତି ପ୍ରିଣ୍ଟ')}{copy.rev ? ` · Rev. ${copy.rev}` : ''}
    </button>;
    return row.manual ? <span className="text-slate-600">{t('No copy kept', 'ପ୍ରତି ନାହିଁ')}</span> : null;
  }

  const duplicateHeadings = repeatedLetterHeadings(pasted);
  const normalized = (value: string) => value.normalize('NFC').toLowerCase().replace(/[୦-୯]/g, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit)));
  const query = normalized(search.trim());
  const matchingEntries = entries.filter(entry => (!filter || entry.type === filter) &&
    (!fromDate || entry.date >= fromDate) && (!toDate || entry.date <= toDate) &&
    (!query || normalized([entry.number, entry.subject, entry.recipient, entry.reference].join(' ')).includes(query)));
  const panel = 'rounded-2xl border border-emerald-900/15 bg-[#fffdf7] p-5 shadow-sm print:border-0 print:bg-white print:p-0 print:shadow-none';
  const selectedClass = 'rounded-xl bg-emerald-900 px-4 py-2 text-sm font-semibold text-white';
  const optionClass = 'rounded-xl px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-100';

  return <section className={embedded ? 'space-y-5' : 'mx-auto max-w-[1440px] space-y-5 p-4 sm:p-6'}>
    <header className={embedded ? 'flex flex-wrap items-center justify-between gap-4' : 'flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-900/15 bg-emerald-50/80 p-5'}>
      {embedded ? <h2 className="text-xl font-bold text-emerald-950">{t('Outward · Dispatch', 'ପ୍ରେରଣ')}</h2>
        : <h1 className="text-2xl font-bold text-emerald-950">{t("Dispatch & Letters", "ପତ୍ର ଓ ପ୍ରେରଣ ପଞ୍ଜି")}</h1>}
      <nav aria-label={t('Dispatch workspace', 'ପ୍ରେରଣ କାର୍ଯ୍ୟକ୍ଷେତ୍ର')} className="flex gap-1 rounded-xl bg-white/80 p-1">
        {([['compose', t('Compose', 'ପତ୍ର ପ୍ରସ୍ତୁତି')], ['register', t('Register', 'ପଞ୍ଜି')]] as const).map(([value, label]) =>
          <button key={value} type="button" aria-pressed={tab === value} className={tab === value ? selectedClass : optionClass}
            disabled={busy} onClick={() => setTab(value)}>{label}</button>)}
      </nav>
    </header>
    {tab === 'compose' && editing && <p className="flex gap-3">{t(`Revising letter ${editing.number} · ${displayDate(editing.date)}`, `ପତ୍ର ${editing.number} ସଂଶୋଧନ · ${displayDate(editing.date)}`)}
      <button type="button" className="underline" disabled={busy} onClick={() => { setEditing(undefined); setTab('register'); setDraft({ ...blank, language: interfaceLanguage, recipient: defaultRecipient(interfaceLanguage) }); setPasted(''); setId(crypto.randomUUID()); }}>{t('Cancel revision', 'ସଂଶୋଧନ ବାତିଲ')}</button></p>}
    {tab === 'compose' && <nav aria-label={t('Letter source', 'ପତ୍ରର ଉତ୍ସ')} className="flex flex-wrap gap-2">
      {([['paste', t('Paste full letter', 'ଖସଡ଼ା ଲଗାନ୍ତୁ')], ['template', t('Predefined formats', 'ନମୁନା ବ୍ୟବହାର କରନ୍ତୁ')], ...(editing ? [] : [['manual', t('Manual letter (number only)', 'ହାତ ଲେଖା ପତ୍ର (କେବଳ ସଂଖ୍ୟା)')]] as const)] as const).map(([value, label]) =>
        <button key={value} type="button" aria-pressed={mode === value || (value === 'template' && mode === 'format')} className={mode === value || (value === 'template' && mode === 'format') ? selectedClass : optionClass}
          disabled={busy} onClick={() => {
            setMode(value);
            setMobilePreview(false);
            if (value === 'template' && draft.type !== 'Birth enquiry' && draft.type !== 'Death enquiry') setDraft(previous => ({ ...previous, type: 'Birth enquiry' }));
          }}>{label}</button>)}
    </nav>}
    {makerText && <FormatMaker text={makerText} language={draft.language} villages={villageNames} existing={formats} t={t} busy={busy}
      onSave={(format, replaces) => void saveFormat(format, replaces)} onClose={() => setMakerText('')} />}
    {tab === 'compose' && mode === 'manual' && (uid ? <section className={panel}>
      <h2 className="text-xl font-semibold">{t('Manual letter', 'ହାତ ଲେଖା ପତ୍ର')}</h2>
      <form className="mt-3 grid gap-3" onSubmit={event => { event.preventDefault(); void reserveManual(); }}>
        <p>{t('For a letter written outside the portal. This only reserves the next Dispatch number and date and records it in the register; write the number on the paper letter. You can attach a copy afterwards.',
          'ପୋର୍ଟାଲ ବାହାରେ ଲେଖାଯାଇଥିବା ପତ୍ର ପାଇଁ। ଏହା କେବଳ ପରବର୍ତ୍ତୀ ପ୍ରେରଣ ସଂଖ୍ୟା ଓ ତାରିଖ ପଞ୍ଜିରେ ରଖେ; କାଗଜ ପତ୍ରରେ ସଂଖ୍ୟା ଲେଖନ୍ତୁ। ପରେ ପ୍ରତି ଯୋଡ଼ିପାରିବେ।')}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>{t('Letter type', 'ପତ୍ରର ପ୍ରକାର')}
            <select className={fieldClass} value={scanType} disabled={busy} onChange={event => setScanType(event.target.value as LetterDraft['type'])}>
              {letterTypes.filter(type => !['Annexure III', 'Legal Heir Enquiry'].includes(type)).map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
            </select>
          </label>
          <label>{t('Subject', 'ବିଷୟ')}
            <input className={fieldClass} value={scanSubject} required disabled={busy} onChange={event => setScanSubject(event.target.value)} />
          </label>
          <label>{t('Recipient (optional)', 'ପ୍ରାପ୍ତକର୍ତ୍ତା (ଇଚ୍ଛାଧୀନ)')}
            <input className={fieldClass} value={scanRecipient} disabled={busy} onChange={event => setScanRecipient(event.target.value)} />
          </label>
        </div>
        <label>{t('Incoming reference (optional)', 'ପ୍ରାପ୍ତ ପତ୍ର ସଂଖ୍ୟା (ଇଚ୍ଛାଧୀନ)')}
          <input className={fieldClass} value={scanReference} disabled={busy} onChange={event => setScanReference(event.target.value)} />
        </label>
        <label>{t('Response deadline (optional)', 'ଉତ୍ତର ଦେବାର ଶେଷ ତାରିଖ (ଇଚ୍ଛାଧୀନ)')}
          <input className={fieldClass} type="date" value={scanDeadline} disabled={busy} onChange={event => setScanDeadline(event.target.value)} />
        </label>
        {incomingPicker}
        {paperField}
        <button className={buttonClass + ' justify-self-start'} disabled={busy || !scanSubject.trim()}>{t('Reserve number', 'ସଂଖ୍ୟା ସଂରକ୍ଷଣ')}</button>
        <p role="status" className="text-sm text-slate-700">{scanNotice}</p>
      </form>
    </section> : <button type="button" className={buttonClass} onClick={() => void login().catch(error => setNotice(error.message))}>
      {t('Sign in to reserve a number', 'ସଂଖ୍ୟା ସଂରକ୍ଷଣ ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ')}
    </button>)}
    {tab === 'compose' && mode !== 'manual' && <form className={panel + ' grid gap-4'} onSubmit={event => event.preventDefault()}>
      {uid && !editing && drafts.length > 0 && <section aria-labelledby="dispatch-drafts" className="rounded-xl border border-emerald-900/15 bg-white p-3">
        <h2 id="dispatch-drafts" className="font-semibold">{t(`Drafts (${drafts.length}) · not numbered`, `ଖସଡ଼ା (${drafts.length}) · ସଂଖ୍ୟା ନାହିଁ`)}</h2>
        <ul>{drafts.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm">
          <span className="min-w-0 break-words font-medium">{item.draft.subject || parsePastedLetter(item.pasted).subject || t('No subject', 'ବିଷୟ ନାହିଁ')}</span>
          <span className="text-slate-600">{t('saved', 'ସଂରକ୍ଷିତ')} {new Date(item.savedAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kolkata' })}</span>
          {item.id === id ? <span className="text-emerald-800">{t('(open below)', '(ତଳେ ଖୋଲା)')}</span>
            : deletingDraft === item.id ? <>
              <span>{t('Delete this draft?', 'ଏହି ଖସଡ଼ା ବିଲୋପ କରିବେ?')}</span>
              <button type="button" className={optionClass} disabled={busy} onClick={() => void removeDraft(item.id)}>{t('Yes, delete', 'ହଁ, ବିଲୋପ')}</button>
              <button type="button" className={optionClass} onClick={() => setDeletingDraft('')}>{t('No', 'ନା')}</button>
            </> : <>
              <button type="button" className={optionClass} disabled={busy} onClick={() => openDraft(item)}>{t('Open', 'ଖୋଲନ୍ତୁ')}</button>
              <button type="button" className={optionClass} disabled={busy} onClick={() => setDeletingDraft(item.id)}>{t('Delete', 'ବିଲୋପ')}</button>
            </>}
        </li>)}</ul>
      </section>}
      <div className="flex gap-2 lg:hidden">
        <button type="button" aria-pressed={!mobilePreview} className={!mobilePreview ? selectedClass : optionClass} onClick={() => setMobilePreview(false)}>{t('Edit', 'ସମ୍ପାଦନ')}</button>
        <button type="button" aria-pressed={mobilePreview} className={mobilePreview ? selectedClass : optionClass} onClick={() => setMobilePreview(true)}>{t('Preview', 'ପୂର୍ବଦୃଶ୍ୟ')}</button>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] print:block">
        <div className={`${mobilePreview ? 'hidden lg:grid' : 'grid'} min-w-0 content-start gap-4`}>
          {mode === 'paste' && <>
            <label className="font-semibold">{t('Letter', 'ପତ୍ର')}
              <span className="block text-sm font-normal text-slate-600">{t('Paste your finished letter (tables and bold are kept), or type the body below.', 'ପ୍ରସ୍ତୁତ ପତ୍ର ଏଠାରେ ଲଗାନ୍ତୁ (ସାରଣୀ ଓ ମୋଟା ଅକ୍ଷର ରହିବ), କିମ୍ବା ତଳେ ମୂଳ ପାଠ ଲେଖନ୍ତୁ।')}</span>
              <textarea lang={draft.language} className={fieldClass + ' font-normal'} rows={fullText ? 16 : 5} value={pasted} disabled={busy} onPaste={pasteKeepingTables} onChange={event => applyFullLetter(event.target.value)} />
            </label>
            {fullText && uid && !makerText && <button type="button" className="justify-self-start text-sm font-semibold text-emerald-900 underline"
              onClick={() => setMakerText(pasted)}>{t('Save this letter as a format…', 'ଏହି ପତ୍ରକୁ ନମୁନା ଭାବେ ରଖନ୍ତୁ…')}</button>}
            {duplicateHeadings.length > 0 && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950" role="status">
              {t('Repeated headings detected. Check which values belong in the fields below.', 'ଦୋହରା ଶୀର୍ଷକ ମିଳିଛି। ତଳର ବିବରଣୀ ଯାଞ୍ଚ କରନ୍ତୁ।')}
              <ul className="ml-4 mt-1 list-disc">{duplicateHeadings.map((heading, index) => <li key={index}>{heading}</li>)}</ul>
            </div>}
          </>}
          {mode === 'template' && <section aria-labelledby="your-formats" className="rounded-xl border border-emerald-900/15 bg-white p-3">
            <h3 id="your-formats" className="font-semibold">{t(`Your formats (${formats.length})`, `ଆପଣଙ୍କ ନମୁନା (${formats.length})`)}</h3>
            {!formats.length && <p className="text-sm text-slate-600">{t('Paste a finished letter, then press "Save this letter as a format" to make your own.', 'ପ୍ରସ୍ତୁତ ପତ୍ର ଲଗାଇ "ଏହି ପତ୍ରକୁ ନମୁନା ଭାବେ ରଖନ୍ତୁ" ଦବାନ୍ତୁ।')}</p>}
            <ul>{formats.map(format => <li key={format.id} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm">
              <span className="font-medium">{format.name}</span>
              <span className="text-slate-600">{format.language === 'or' ? 'ଓଡ଼ିଆ' : 'English'} · {t(`${templateLabels(format.text).length} blanks`, `${templateLabels(format.text).length}ଟି ଖାଲି`)}</span>
              {deletingFormat === format.id ? <>
                <span>{t('Delete this format?', 'ଏହି ନମୁନା ବିଲୋପ କରିବେ?')}</span>
                <button type="button" className={optionClass} onClick={() => void removeFormat(format.id)}>{t('Yes, delete', 'ହଁ, ବିଲୋପ')}</button>
                <button type="button" className={optionClass} onClick={() => setDeletingFormat('')}>{t('No', 'ନା')}</button>
              </> : <>
                <button type="button" className={selectedClass} disabled={busy} onClick={() => applyFormat(format)}>{t('Use', 'ବ୍ୟବହାର')}</button>
                <button type="button" className={optionClass} disabled={busy} onClick={() => setDeletingFormat(format.id)}>{t('Delete', 'ବିଲୋପ')}</button>
              </>}
            </li>)}</ul>
            <h3 className="mt-3 font-semibold">{t('Built-in: birth and death enquiry', 'ଜନ୍ମ ଓ ମୃତ୍ୟୁ ତଦନ୍ତ ନମୁନା')}</h3>
          </section>}
          {mode === 'format' && activeFormat && <>
            <FormatFill format={activeFormat} values={formatValues} villages={villageNames} t={t} noCalendar={Boolean(draft.demarcation)} onChange={values => fillFormat(activeFormat, values)} />
            <div className="flex flex-wrap gap-3 text-sm">
              <button type="button" className="font-semibold text-emerald-900 underline" onClick={() => setMode('paste')}>{t('Edit the letter text directly', 'ପତ୍ରର ପାଠ ସିଧା ସମ୍ପାଦନ କରନ୍ତୁ')}</button>
              <button type="button" className="text-emerald-900 underline" onClick={() => { if (unsaved.dirty) return setNotice(t('Save the letter as a draft first, or issue it.', 'ପ୍ରଥମେ ଖସଡ଼ା ଭାବେ ରଖନ୍ତୁ ବା ଜାରି କରନ୍ତୁ।')); resetCompose(); setMode('template'); }}>{t('Choose another format', 'ଅନ୍ୟ ନମୁନା ବାଛନ୍ତୁ')}</button>
            </div>
          </>}
          {mode === 'template' && (draft.type === 'Birth enquiry' || draft.type === 'Death enquiry') && <div key={draft.type}><EnquiryTemplate
            type={draft.type}
            language={draft.language}
            disabled={busy}
            onGenerate={generated => {
              setDraft(previous => ({
                ...previous,
                ...generated,
                recipient: previous.recipient || defaultRecipient(previous.language),
              }));
              setNotice('Template filled. Review the letter and add any verified findings before issuing.');
            }}
          /></div>}
          {!fullText && <label className="font-semibold">{t('Letter body', 'ପତ୍ରର ମୂଳ ପାଠ')}
            <textarea lang={draft.language} className={fieldClass + ' font-normal'} rows={8} value={draft.body} disabled={busy} onPaste={pasteKeepingTables}
              onChange={event => setDraft({ ...draft, body: event.target.value })} />
          </label>}
          <section aria-labelledby="dispatch-register-details" className="grid gap-3 rounded-xl border border-emerald-900/15 bg-white p-3 sm:grid-cols-2">
            <h3 id="dispatch-register-details" className="font-semibold sm:col-span-2">{t('Register details', 'ପଞ୍ଜି ବିବରଣୀ')}
              {fullText && <span className="block text-sm font-normal text-slate-600">{t('Read from the letter; correct them here if needed.', 'ପତ୍ରରୁ ନିଆଯାଇଛି; ଆବଶ୍ୟକ ହେଲେ ଏଠାରେ ସଂଶୋଧନ କରନ୍ତୁ।')}</span>}</h3>
            <label>{t('Type', 'ପତ୍ରର ପ୍ରକାର')}<select className={fieldClass} value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as LetterDraft['type'] })}>
              {letterTypes.filter(type => mode === 'template' ? type === 'Birth enquiry' || type === 'Death enquiry' : type !== 'Annexure III' && type !== 'Legal Heir Enquiry').map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
            </select></label>
            <label>{t('Draft language', 'ଖସଡ଼ାର ଭାଷା')}<select className={fieldClass} disabled={busy} value={draft.language} onChange={event => setDraft({ ...draft, language: event.target.value as LetterDraft['language'],
                recipient: !draft.recipient || draft.recipient === defaultRecipient(draft.language)
                  ? defaultRecipient(event.target.value as LetterDraft['language']) : draft.recipient })}>
              <option value="or">ଓଡ଼ିଆ</option><option value="en">English</option>
            </select></label>
            <label className="sm:col-span-2">{t('Recipient', 'ପ୍ରାପ୍ତକର୍ତ୍ତା')}<textarea className={fieldClass} rows={2} value={draft.recipient} required={!fullText} onChange={event => setDraft({ ...draft, recipient: event.target.value })} /></label>
            <label className="sm:col-span-2">{t('Subject', 'ବିଷୟ')}<input className={fieldClass} value={draft.subject} required onChange={event => setDraft({ ...draft, subject: event.target.value })} /></label>
            <label>{t('Incoming memo number and date', 'ପ୍ରାପ୍ତ ପତ୍ର ସଂଖ୍ୟା ଓ ତାରିଖ')}<input className={fieldClass} value={draft.reference} onChange={event => setDraft({ ...draft, reference: event.target.value })} /></label>
            {!fullText && <label>{t('Enclosures', 'ସଂଲଗ୍ନକ')}<input className={fieldClass} value={draft.enclosure} onChange={event => setDraft({ ...draft, enclosure: event.target.value })} /></label>}
            <label className="sm:col-span-2 text-sm">{t('Reply to a received PDF (fills subject and reference)', 'ପ୍ରାପ୍ତ PDF ପତ୍ରର ଉତ୍ତର (ବିଷୟ ଓ ସୂତ୍ର ପୂରଣ ହେବ)')}<input className={fieldClass} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void readMemo(file);
            }} /></label>
            {source && <details className="sm:col-span-2"><summary>{t('Read extracted memo text', 'ପ୍ରାପ୍ତ ପତ୍ରର ପାଠ୍ୟ')}</summary><pre className="max-h-60 overflow-auto whitespace-pre-wrap">{source}</pre></details>}
            {fullText && (!draft.recipient.trim() || !draft.reference.trim()) && <p role="status" className="text-sm text-amber-900 sm:col-span-2">{t('Check the recipient and reference. Add any missing register details that apply.', 'ପ୍ରାପ୍ତକର୍ତ୍ତା ଓ ସୂତ୍ର ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>}
            {incomingPicker && <div className="sm:col-span-2">{incomingPicker}</div>}
          </section>
          {datesPanel}
        </div>
        <div data-dispatch-preview className={`${mobilePreview ? 'block' : 'hidden lg:block'} min-w-0 self-start rounded-2xl bg-[#f6f3e9] p-3 sm:p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto print:static print:block print:max-h-none print:overflow-visible print:p-0 print:bg-transparent`}>
          <h2 className="font-semibold text-emerald-950">{t('Live letter preview', 'ପତ୍ରର ପୂର୍ବଦୃଶ୍ୟ')}</h2>
          {letterPreview({ ...draft, ...(fullText ? { fullText } : {}) }, 'dispatch-draft-letter', editing?.layout ?? layout,
            officer, composeNumber ? String(composeNumber) : '—', composeDate)}
          {/* The same letter with number/date placeholders: this is what is saved when it is issued. */}
          <div hidden>{letterPreview({ ...draft, ...(fullText ? { fullText } : {}) }, 'dispatch-token-letter', editing?.layout ?? layout,
            officer, LETTER_NUMBER_TOKEN, LETTER_DATE_TOKEN)}</div>
        </div>
      </div>
      {/* Save draft keeps the letter without a number; Issue gives the number shown on the button and opens the print window. */}
      <div className="sticky bottom-0 z-10 -mx-5 -mb-5 flex flex-wrap items-end gap-3 rounded-b-2xl border-t border-emerald-900/15 bg-[#fffdf7]/95 px-5 py-3 backdrop-blur print:hidden">
        <button type="button" className={optionClass + ' border border-emerald-900/20'}
          disabled={busy || !(fullText || draft.body.trim())}
          onClick={() => void printReport('dispatch-draft-letter').catch(error => setNotice(error.message))}>
          {t('Print draft', 'ଖସଡ଼ା ପ୍ରିଣ୍ଟ')}
        </button>
        {uid ? <>
          {!editing && <button type="button" className={optionClass + ' border border-emerald-900/20'} disabled={busy} onClick={() => void saveDraft()}>{t('Save draft', 'ଖସଡ଼ା ସଂରକ୍ଷଣ')}</button>}
          {!editing && paperField}
          {!office && <p className="text-sm">{t('Set the RI office or circle in your profile to issue letters.', 'ପତ୍ର ଜାରି ପାଇଁ ପ୍ରୋଫାଇଲରେ କାର୍ଯ୍ୟାଳୟ ଦିଅନ୍ତୁ।')}</p>}
          <button type="button" className={buttonClass} disabled={busy || (!editing && counter === 'loading')} onClick={() => void issue()}>{editing
            ? t(`Save Rev. ${nextRevision(editing)} and print`, `Rev. ${nextRevision(editing)} ସଂରକ୍ଷଣ କରି ପ୍ରିଣ୍ଟ`)
            : nextNumber ? t(`Issue No. ${nextNumber}/${currentYear} & Print`, `ପ୍ରେରଣ ସଂଖ୍ୟା ${nextNumber}/${currentYear} ସହ ଜାରି ଓ ପ୍ରିଣ୍ଟ`)
            : t('Issue with Dispatch number and print', 'ପ୍ରେରଣ ସଂଖ୍ୟା ସହ ଜାରି କରି ପ୍ରିଣ୍ଟ')}</button>
        </> : <button type="button" className={buttonClass + ' justify-self-start'} onClick={() => void login().catch(error => setNotice(error.message))}>{t("Sign in with Google to issue", "ପତ୍ର ଜାରି ପାଇଁ Googleରେ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ")}</button>}
      </div>
    </form>}
    <p role="status" className="text-sm text-slate-700">{notice}</p>
    {tab === 'register' && issued && <section className={panel + ' space-y-2'}>
      <h2 className="font-semibold">{t('Letter', 'ପତ୍ର')} {issued.number} · {displayDate(issued.date)}</h2><p>{issued.subject}</p>
      {(() => {
        const legacyPending = !issued.snapshots?.length && (issued.filingStatus === 'draft' || issued.filingStatus === 'signed-pending' || Boolean(issued.revision));
        const composed = Boolean(issued.fullText || issued.body) && Boolean(issued.layout);
        const rev = latestRevision(issued)?.rev;
        return <>
          <p className="font-semibold">{issued.cancelledReason ? t('Void', 'ବାତିଲ')
            : legacyPending ? t('Numbered · not marked as issued', 'ସଂଖ୍ୟାଯୁକ୍ତ · ଜାରି ଚିହ୍ନିତ ନୁହେଁ')
            : issued.manual ? t('Manual letter · number reserved', 'ହାତ ଲେଖା ପତ୍ର · ସଂଖ୍ୟା ସଂରକ୍ଷିତ')
            : rev ? `${t('Issued', 'ଜାରି')} · Rev. ${rev}` : t('Issued', 'ଜାରି')}</p>
          {uid && !issued.cancelledReason && <div className="flex flex-wrap gap-3">
            {composed && !issued.sourceCase && !['Annexure III', 'Legal Heir Enquiry'].includes(issued.type) &&
              <button type="button" className={buttonClass} disabled={busy} onClick={() => void editLetter(issued)}>{t('Revise', 'ସଂଶୋଧନ')}</button>}
            {legacyPending && !issued.sourceCase &&
              <button type="button" className={buttonClass} disabled={busy} onClick={() => void markIssued(issued)}>{t('Mark as issued', 'ଜାରି ହୋଇଛି ବୋଲି ଚିହ୍ନିତ')}</button>}
            {!composed && !issued.sourceCase && !issued.snapshots?.length && <label className={buttonClass + ' cursor-pointer'}>
              {issued.copies?.length ? t('Replace copy', 'ପ୍ରତି ବଦଳାନ୍ତୁ') : t('Attach copy (PDF or photo)', 'ପ୍ରତି ଯୋଡ଼ନ୍ତୁ (PDF ବା ଫଟୋ)')}
              <input className="sr-only" type="file" accept="application/pdf,.pdf,image/*" disabled={busy} onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void attachCopy(issued, file);
              }} />
            </label>}
          </div>}
          {Boolean(issued.copies?.length) && <ul className="text-sm">{[...issued.copies!].sort((a, b) => b.rev - a.rev).map((copy, index) => <li key={copy.rev}>
            {copy.rev ? `Rev. ${copy.rev}` : t('Copy', 'ପ୍ରତି')} · {displayDate(copy.date)} · {Math.round(copy.size / 1024)} KB{index > 0 ? ` · ${t('earlier', 'ପୂର୍ବ')}` : ''}{' '}
            <button type="button" className="underline" disabled={busy} onClick={() => printCopy(issued, copy)}>{t('Print', 'ପ୍ରିଣ୍ଟ')}</button>
          </li>)}</ul>}
        </>;
      })()}
      {issued.sourceCase && snapshotKinds[issued.sourceCase.kind as keyof typeof snapshotKinds] && <p>
        {t('From', 'ଉତ୍ସ')}: {snapshotKinds[issued.sourceCase.kind as keyof typeof snapshotKinds][interfaceLanguage === 'or' ? 'or' : 'en']}
        {issued.revisionOpen ? ` · ${t('Revision open', 'ସଂଶୋଧନ ଖୋଲା')}` : ''}
      </p>}
      {(issued.snapshots?.length ?? 0) > 1 && <ul className="text-sm">{[...issued.snapshots!].sort((a, b) => b.rev - a.rev).map(item => <li key={item.rev}>
        {item.rev ? `Rev. ${item.rev}` : t('Original', 'ମୂଳ')} · {displayDate(item.date)}{' '}
        <button type="button" className="underline" disabled={busy} onClick={() => printSnapshotCopy(issued, item.rev)}>{t('Print', 'ପ୍ରିଣ୍ଟ')}</button>
      </li>)}</ul>}
      {issued.type === 'Legal Heir Enquiry' && issued.reference && <p>Online Certificate Application Ref. {issued.reference}</p>}
      {uid && <div className="flex flex-wrap gap-3">
        {archiveAction(issued)}
        {issued.driveArchive?.url && issued.pdfParts ? <a className={buttonClass} href={issued.driveArchive.url} target="_blank" rel="noreferrer">{t('Archived PDF (old) · Drive', 'ପୁରୁଣା ସଂରକ୍ଷିତ PDF · Drive')}</a> : null}
        {issued.incoming && <IncomingLetterLink uid={uid} id={issued.incoming.id} url={issued.incoming.url} className="text-emerald-900 underline">
          {t('Open incoming letter', 'ପ୍ରାପ୍ତ ପତ୍ର ଖୋଲନ୍ତୁ')} · {issued.incoming.inward ? `${t('Inward', 'ଆଗମ')} ${issued.incoming.inward} · ` : ''}{issued.incoming.reference}
        </IncomingLetterLink>}
      </div>}
      {issued.fullText && uid && !makerText && <button type="button" className="text-sm font-semibold text-emerald-900 underline"
        onClick={() => { setMakerText(issued.fullText!); window.scrollTo({ top: 0 }); }}>{t('Save this letter as a format…', 'ଏହି ପତ୍ରକୁ ନମୁନା ଭାବେ ରଖନ୍ତୁ…')}</button>}
      {(issued.fullText || issued.body) && issued.layout && <details>
        <summary>{t('View letter', 'ପତ୍ର ଦେଖନ୍ତୁ')}</summary>
        {letterPreview(issued, 'dispatch-issued-letter', issuedLetterLayout(issued), issued.officer, String(issued.number), issued.date)}
      </details>}
      {!issued.cancelledReason && uid && issued.filingStatus !== 'signed-pending' && issued.revision?.status !== 'signed' && <form className="flex flex-wrap gap-2" onSubmit={event => {
        event.preventDefault();
        if (!cancelReason.trim() || busy) return;
        setBusy(true);
        void cancelDispatch(uid, issued, cancelReason.trim()).then(() => {
          setIssued(undefined);
          setCancelReason('');
          setNotice('Letter cancelled. Its dispatch number remains in the register.');
        }).catch(error => setNotice(error.message)).finally(() => setBusy(false));
      }}><input className="rounded border p-2" aria-label={t('Cancellation reason', 'ବାତିଲର କାରଣ')} placeholder={t('Cancellation reason', 'ବାତିଲର କାରଣ')} value={cancelReason} required onChange={event => setCancelReason(event.target.value)} />
      <button className="rounded border px-3 py-2" disabled={busy}>{issued.filingStatus === 'draft' ? t('Void draft', 'ଖସଡ଼ା ବାତିଲ') : t("Cancel issued letter", "ଜାରି ପତ୍ର ବାତିଲ କରନ୍ତୁ")}</button></form>}
    </section>}
    {tab === 'register' && unnumberedCases.length > 0 && <section className={panel}>
      <h2 className="font-semibold">Completed cases awaiting a draft number</h2>
      <ul className="space-y-2">{unnumberedCases.map(source => <li key={`${source.module}:${source.case.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>{source.module === 'KHANA_2' ? `Column 2 Offline Correction · ${source.case.rorDocument?.mouza ?? ''} · Khata ${source.case.rorDocument?.khataNumber ?? ''}`
          : `Legal Heir Enquiry · ${'caseNo' in source.case ? source.case.caseNo || source.case.id : source.case.id}`}</span>
        <button type="button" className="underline" onClick={() => onOpenSource?.(source)}>
          {t('Open report to assign number', 'ସଂଖ୍ୟା ଦେବା ପାଇଁ ପ୍ରତିବେଦନ ଖୋଲନ୍ତୁ')}
        </button>
      </li>)}</ul>
    </section>}
    {tab === 'register' && <section className={panel + ' space-y-3'}>
      <h2 className="text-xl font-semibold">{t("Dispatch register", "ପ୍ରେରଣ ପଞ୍ଜି")}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]">
        <label>{t('Search letters', 'ପତ୍ର ଖୋଜନ୍ତୁ')}<input className={fieldClass} type="search" value={search}
          placeholder={t('Number, subject, recipient or reference', 'ସଂଖ୍ୟା, ବିଷୟ, ପ୍ରାପ୍ତକର୍ତ୍ତା ବା ସୂତ୍ର')}
          onChange={event => setSearch(event.target.value)} /></label>
        <label>{t("Year", "ବର୍ଷ")}<select className={fieldClass} value={year} onChange={event => setYear(event.target.value)}>
          {Array.from({ length: 10 }, (_, index) => String(Number(currentYear) - index)).map(option => <option key={option}>{option}</option>)}
        </select></label>
        <label>{t("Type", "ପତ୍ରର ପ୍ରକାର")}<select className={fieldClass} value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">{t("All types", "ସମସ୍ତ ପ୍ରକାର")}</option>{letterTypes.map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
        </select></label>
        <label>{t('From date', 'ତାରିଖଠାରୁ')}<input className={fieldClass} type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} /></label>
        <label>{t('To date', 'ତାରିଖ ପର୍ଯ୍ୟନ୍ତ')}<input className={fieldClass} type="date" value={toDate} onChange={event => setToDate(event.target.value)} /></label>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left">
        <thead><tr>{[t('Number', 'ସଂଖ୍ୟା'), t('Date', 'ତାରିଖ'), t('Type', 'ପ୍ରକାର'), t('Recipient', 'ପ୍ରାପ୍ତକର୍ତ୍ତା'), t('Subject', 'ବିଷୟ'), t('Status', 'ସ୍ଥିତି'), t('Archive', 'ସଂରକ୍ଷିତ ପ୍ରତି')].map(label => <th key={label} className="p-2" scope="col">{label}</th>)}</tr></thead>
        <tbody>{matchingEntries.map(entry =>
          <tr className="border-t" key={entry.id}><td className="p-2"><button className="underline" onClick={() => { setIssued(entry); setCancelReason(''); }}>{entry.number}</button></td>
            <td>{displayDate(entry.date)}</td><td>{entry.sourceCase && snapshotKinds[entry.sourceCase.kind as keyof typeof snapshotKinds]
              ? snapshotKinds[entry.sourceCase.kind as keyof typeof snapshotKinds][interfaceLanguage === 'or' ? 'or' : 'en'] : entry.formatName || typeLabel(entry.type)}
              {entry.demarcation?.label && <span className="block text-xs text-slate-600">{entry.demarcation.label}</span>}</td><td>{entry.recipient}</td><td>{entry.subject}</td><td>{entry.cancelledReason ? t('Void / Cancelled', 'ବାତିଲ')
                : !entry.snapshots?.length && (entry.filingStatus === 'draft' || entry.filingStatus === 'signed-pending' || entry.revision) ? t('Not marked as issued', 'ଜାରି ଚିହ୍ନିତ ନୁହେଁ')
                : entry.manual ? t('Manual', 'ହାତ ଲେଖା')
                : entry.revisionOpen ? t('Revision open', 'ସଂଶୋଧନ ଖୋଲା')
                : latestRevision(entry)?.rev ? `${t('Issued', 'ଜାରି')} · Rev. ${latestRevision(entry)!.rev}` : t('Issued', 'ଜାରି')}</td>
            <td className="space-y-1 p-2">{archiveAction(entry)}
              {entry.incoming && <IncomingLetterLink uid={uid} id={entry.incoming.id} url={entry.incoming.url} className="block text-emerald-900 underline">
                {t('Incoming letter', 'ପ୍ରାପ୍ତ ପତ୍ର')}
              </IncomingLetterLink>}</td></tr>)}</tbody>
      </table></div>
      {!entries.length && <p>{uid ? t('No letters in this year’s register.', 'ଏହି ବର୍ଷର ପଞ୍ଜିରେ ପତ୍ର ନାହିଁ।') : t('Sign in to view your register.', 'ପଞ୍ଜି ଦେଖିବା ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p>}
      {entries.length > 0 && !matchingEntries.length && <p>{t('No letters match the current filters.', 'ବର୍ତ୍ତମାନର ଚୟନ ସହ କୌଣସି ପତ୍ର ମେଳ ଖାଉନାହିଁ।')}</p>}
    </section>}
  </section>;
}
