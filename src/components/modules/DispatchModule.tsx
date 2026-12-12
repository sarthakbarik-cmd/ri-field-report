import type { WorkSource } from '../../services/workDeskHistory';
import { signArchivedDispatch } from '../../utils/signArchivedDispatch';
import { renderDispatchPdf } from '../../utils/dispatchPdf';
import { matchIncomingReference, watchIncoming } from '../../services/incomingLetters';
import type { IncomingLetter } from '../../services/incomingLetters';
import { printReport, printReportPdf } from '../common/PrintReport';
import { odiaProfileLabels } from '../../utils/profileOdia';
import { prepareSignature, watchProfileSignature } from '../../services/profileSignatures';
import { EnquiryTemplate } from './EnquiryTemplate';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import type { RIProfile } from '../../types';
import { cancelDispatch, fileSignedDispatch, stageSignedDispatch, dispatchDate, dispatchDeadline, downloadDispatchPdf, uploadDispatchPdf, issueDispatch, letterTypes, maxPdfSize, parseDispatchStart, readDispatchPdf, readDispatchScan, readFiledDispatchPdf, updateComposedDispatch, readIssuedSignature, saveDispatchPdf, saveDispatchSignature, watchDispatch, watchUnnumberedDispatchCases } from '../../services/dispatchRegister';
import type { DispatchEntry, LetterDraft, ScanPlacement } from '../../services/dispatchRegister';
import { latestRevision, readSnapshot } from '../../services/issuedReports';
import { displayDate, printSnapshot } from '../../utils/reportSnapshot';

/** Reports issued from workspaces (kept as saved pages, not PDFs). */
const snapshotKinds = {
  'farmer-verification': { en: 'PPAS field report', or: 'PPAS କ୍ଷେତ୍ର ତଦନ୍ତ' },
  'column-2-camp': { en: 'Column 2 camp report', or: 'ସ୍ତମ୍ଭ ୨ କ୍ୟାମ୍ପ' },
  'house-damage': { en: 'House damage report', or: 'ଗୃହ କ୍ଷତି' },
  'lrms-enquiry': { en: 'LRMS enquiry report', or: 'LRMS ତଦନ୍ତ' },
} as const;

import { dispatchBlocks, dispatchTable } from '../../utils/dispatchBlocks';
import { dispatchEmblem, odiaLetterLayout, issuedLetterLayout, letterNumberLine, letterParagraphs, numberedFullLetter, parsePastedLetter, repeatedLetterHeadings } from '../../utils/dispatchLetter';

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

export function DispatchModule({ profile, interfaceLanguage, initialEntry, onOpenSource }: {
  profile: RIProfile;
  interfaceLanguage: LetterDraft['language'];
  initialEntry?: { year: string; number: number };
  onOpenSource?: (source: WorkSource) => void;
}) {
  const t = (en: string, or: string) => interfaceLanguage === 'or' ? or : en;
  const typeLabel = (value: LetterDraft['type']) => interfaceLanguage === 'or' ? odiaLetterTypes[value] ?? value : value;
  const { user, login, driveSession } = useAuth();
  const currentYear = dispatchDate().slice(0, 4);
  const [year, setYear] = useState(initialEntry?.year ?? currentYear);
  const openingEntry = useRef(initialEntry);
  const defaultRecipient = (language: LetterDraft['language']) => profile.tahasil?.trim()
    ? language === 'or' ? `ମାନନୀୟ ଶ୍ରୀଯୁକ୍ତ ତହସିଲଦାର, ${odiaProfileLabels(profile).tahasil}` : `The Tahasildar, ${profile.tahasil.trim()}` : '';
  const [draft, setDraft] = useState<LetterDraft>(() => ({ ...blank, language: interfaceLanguage, recipient: defaultRecipient(interfaceLanguage) }));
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
  const [selectedScan, setSignedScan] = useState<{ entryId: string; file: File }>();
  const [id, setId] = useState(() => crypto.randomUUID());
  const [unnumberedCases, setUnnumberedCases] = useState<WorkSource[]>([]);
  const [entries, setEntries] = useState<DispatchEntry[]>([]);
  const [issued, setIssued] = useState<DispatchEntry>();
  const signedScan = selectedScan?.entryId === issued?.id ? selectedScan?.file : undefined;
  const [scanId, setScanId] = useState(() => crypto.randomUUID());
  const [tab, setTab] = useState<'compose' | 'register'>(initialEntry ? 'register' : 'compose');
  const [mode, setMode] = useState<'paste' | 'template' | 'scan'>('paste');
  const [mobilePreview, setMobilePreview] = useState(false);
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [scanPreview, setScanPreview] = useState<{ file: File; image?: string; error?: string }>();
  const [scanFile, setScanFile] = useState<File>();
  const [scanText, setScanText] = useState('');
  const [scanCaption, setScanCaption] = useState('');
  const [scanPlacement, setScanPlacement] = useState<ScanPlacement>('center');
  const [replacePage, setReplacePage] = useState(1);
  const [editing, setEditing] = useState<DispatchEntry>();
  const [printSigned, setPrintSigned] = useState(false);

  const [scanType, setScanType] = useState<LetterDraft['type']>('Other');
  const [scanSubject, setScanSubject] = useState('');
  const [scanDeadline, setScanDeadline] = useState('');
  const driveAccount = driveSession?.account;
  const [incomingRows, setIncomingRows] = useState<IncomingLetter[]>([]);
  const [incomingChoice, setIncomingChoice] = useState<{ reference: string; id: string }>();
  const [scanReference, setScanReference] = useState('');

  const [scanRecipient, setScanRecipient] = useState('');
  const [scanNotice, setScanNotice] = useState('');

  const [paper, setPaper] = useState('');
  const [filter, setFilter] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [pasted, setPasted] = useState('');
  const fullText = mode === 'paste' && pasted.trim() ? pasted : undefined;
  const composeDate = editing?.date ?? dispatchDate();
  const composeNumber = editing?.number ?? 0;

  function applyFullLetter(text: string) {
    setPasted(text);
    const fields = parsePastedLetter(text);
    const before = parsePastedLetter(pasted);
    setDraft(previous => ({
      ...previous,
      body: fields.body ?? '',
      recipient: !pasted || previous.recipient === (before.recipient ?? '') ? fields.recipient ?? '' : previous.recipient,
      reference: !pasted || previous.reference === (before.reference ?? '') ? fields.reference ?? '' : previous.reference,
      subject: !pasted || previous.subject === (before.subject ?? '') ? fields.subject ?? '' : previous.subject,
      type: fields.subject ? classify(fields.subject) : previous.type,
    }));
  }
  const [signatures, setSignatures] = useState<Partial<Record<LetterDraft['language'], string>>>({});
  const [signatureChoice, setSignatureChoice] = useState<LetterDraft['language']>();
  const signatureLanguage = signatureChoice ?? draft.language;
  const signature = signatures[signatureLanguage];
  const [signatureLoading, setSignatureLoading] = useState(false);
  const uid = user?.uid;
  useEffect(() => {
    setUnnumberedCases([]);
    if (!uid || tab !== 'register') return;
    return watchUnnumberedDispatchCases(uid, setUnnumberedCases, error => setNotice(error.message));
  }, [uid, tab]);
  const office = profile.officeName || profile.riCircle;
  const layout = odiaLetterLayout(profile);
  const officer = odiaProfileLabels(profile).name || 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ';

  const [archivedSignature, setArchivedSignature] = useState<{ entry: DispatchEntry; image: string }>();
  useEffect(() => {
    setArchivedSignature(undefined);
    if (!uid || !issued?.signedBy || !issued.body || !issued.layout) return;
    let active = true;
    void readIssuedSignature(uid, issued).then(image => { if (active && image) setArchivedSignature({ entry: issued, image }); })
      .catch(error => { if (active) setNotice(error.message); });
    return () => { active = false; };
  }, [uid, issued]);

  useEffect(() => {
    if (!uid) return;
    setSignatureLoading(true);
    const loaded = new Set<string>();
    const stops = (['en', 'or'] as const).map(language => watchProfileSignature(uid, language, image => {
      setSignatures(previous => ({ ...previous, [language]: image }));
      loaded.add(language);
      if (loaded.size === 2) setSignatureLoading(false);
    }, () => {
      setNotice('Could not load all saved signatures. Check your connection before signing.');
    }));
    return () => stops.forEach(stop => stop());
  }, [uid]);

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

  async function uploadSignature(file: File) {
    if (!uid || busy || signatureLoading) return;
    const language = signatureLanguage;
    setBusy(true);
    try {
      const data = await prepareSignature(file);
      await saveDispatchSignature(uid, language, data);
      setSignatures(previous => ({ ...previous, [language]: data }));
      setNotice(`${language === 'or' ? 'Odia' : 'English'} signature saved privately.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to save this signature.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!uid) return;
    return watchIncoming(uid, setIncomingRows, error => setNotice(error.message));
  }, [uid]);

  const quotedReference = mode === 'scan' ? scanReference : draft.reference;
  const matches = matchIncomingReference(quotedReference, incomingRows);
  const linkChoice = incomingChoice?.reference === quotedReference ? incomingChoice.id : matches.length === 1 ? matches[0].id : '';
  const match = matches.find(item => item.id === linkChoice);
  const incomingLink = match?.file ? { id: match.id, reference: match.reference, url: match.file.url } : undefined;

  async function archivePdf(account: string, row: DispatchEntry) {
    const image = await readIssuedSignature(account, row);
    const parts = await saveDispatchPdf(account, row, await renderDispatchPdf(row, image));
    setIssued({ ...row, pdfParts: parts });
  }

  function issueBlocker() {
    if (!profile.tahasil?.trim()) return 'Select your Tahasil in RI Profile.';
    if (!office) return 'Set the RI office or circle in your profile.';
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
      const build = (number: number, date: string) => renderDispatchPdf({
        ...letter, id, number, date, office, officer, layout: editing?.layout ?? layout,
      });
      const row = editing
        ? await updateComposedDispatch(uid, editing, letter, await build(editing.number, editing.date), incomingLink)
        : await issueDispatch(uid, id, letter, office, officer, parseDispatchStart(paper), layout, undefined, build,
          { reserveDraft: true, incoming: incomingLink });
      showSavedLetter(row);
      setDraft({ ...blank, language: interfaceLanguage, recipient: defaultRecipient(interfaceLanguage) });
      setId(crypto.randomUUID());
      setSource('');
      setPasted('');
      setIncomingChoice(undefined);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to reserve the draft.');
    } finally {
      setBusy(false);
    }
  }

  async function finalize(row: DispatchEntry, mode: 'scan' | 'saved' | 'retry', fileToDrive = true) {
    if (!uid || busy) return;
    setBusy(true);
    setNotice('');
    let staged = row;
    try {
      if (mode !== 'retry') {
        if (mode === 'scan' && (!signedScan || signedScan.size > maxPdfSize)) throw new Error('Choose a signed PDF up to 6 MB.');
        if (mode === 'saved' && !signature) throw new Error('Choose a saved signature first.');
        const pdf = mode === 'scan' ? new Uint8Array(await signedScan!.arrayBuffer())
          : (row.sourceCase || row.scanParts) ? await signArchivedDispatch(await readDispatchPdf(uid, row), signature!)
          : await renderDispatchPdf(row, signature);
        staged = await stageSignedDispatch(uid, row, pdf, mode === 'saved' ? signature : undefined);
        setIssued(staged);
        setSignedScan(undefined);
      }
      if (!fileToDrive) {
        setNotice(`Signed copy of letter ${row.number} saved in the portal. File it to Drive when ready.`);
        return;
      }
      setIssued(await fileSignedDispatch(uid, staged, driveSession?.connection));
      setNotice(row.driveArchive?.url ? `Letter ${row.number} updated at its existing Google Drive link. The earlier version is kept in Drive's version history.` : `Letter ${row.number} issued and saved in Google Drive.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setNotice((staged.filingStatus === 'signed-pending' || staged.revision?.status === 'signed') ? `Signed copy saved. Drive upload pending. ${message}` : message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!scanFile) return;
    let active = true;
    if (!scanFile.size || scanFile.size > maxPdfSize) {
      setScanPreview({ file: scanFile, error: 'Choose a non-empty PDF up to 6 MB.' });
    } else {
      void import('../../utils/rorPdf').then(({ previewPdfFirstPage }) => previewPdfFirstPage(scanFile))
        .then(image => { if (active) setScanPreview({ file: scanFile, image }); })
        .catch(() => { if (active) setScanPreview({ file: scanFile, error: 'Could not preview this PDF. Choose a readable PDF without password protection.' }); });
    }
    return () => { active = false; };
  }, [scanFile]);

  function showSavedLetter(row: DispatchEntry) {
    setIssued(row);
    setEditing(undefined);
    setTab('register');
    setYear(row.date.slice(0, 4));
    setNotice(row.revision ? `Updated letter ${row.number} is ready to sign and file.` : `Numbered draft ${row.number} saved.`);
  }

  async function readScan(file: File) {
    setScanFile(file);
    setScanText('');
    if (!file.size || file.size > maxPdfSize) return;
    setBusy(true);
    try {
      const { readPdfPages } = await import('../../utils/rorPdf');
      const text = (await readPdfPages(file, setScanNotice)).join('\n');
      const fields = parsePastedLetter(text);
      setScanText(text);
      if (fields.subject) setScanSubject(current => current || fields.subject!);
      if (fields.recipient) setScanRecipient(current => current || fields.recipient!);
      if (fields.reference) setScanReference(current => current || fields.reference!);
      setScanNotice(fields.recipient && fields.reference ? 'Review the detected recipient and reference.' : 'Check the scan and fill in any missing recipient or reference.');
    } catch {
      setScanNotice('Text extraction was unavailable. Enter the register details from the scan.');
    } finally {
      setBusy(false);
    }
  }

  async function scanPdf(file: File, number: number, date: string) {
    const { numberScannedLetter } = await import('../../utils/scannedDispatchPdf');
    return numberScannedLetter(await file.arrayBuffer(), number, date, scanPlacement, scanCaption);
  }

  async function issueScan() {
    if (!uid || busy || !scanFile || scanPreview?.file !== scanFile || !scanPreview.image) return;
    if (!office) return setScanNotice('Set your RI office or circle in your profile.');
    setBusy(true);
    setScanNotice('');
    try {
      const scan = new Uint8Array(await scanFile.arrayBuffer());
      const letter = { ...blank, type: scanType, language: interfaceLanguage, scanPlacement, scanCaption,
        subject: scanSubject.trim(), recipient: scanRecipient.trim(), reference: scanReference.trim(), deadline: scanDeadline };
      const build = (number: number, date: string) => scanPdf(scanFile, number, date);
      const row = editing
        ? await updateComposedDispatch(uid, editing, letter, await build(editing.number, editing.date), incomingLink, scan)
        : await issueDispatch(uid, scanId, letter, office, officer, parseDispatchStart(paper), layout, undefined, build,
          { reserveDraft: true, incoming: incomingLink, scan });
      showSavedLetter(row);
      setScanId(crypto.randomUUID());
      setScanFile(undefined);
      setScanPreview(undefined);
      setScanText('');
      setScanType('Other');
      setScanCaption('');
      setScanPlacement('center');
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

  async function editLetter(row: DispatchEntry) {
    if (!uid || busy) return;
    setBusy(true);
    try {
      const scanned = Boolean(row.scanParts || (!row.body && !row.fullText));
      const original = row.scanParts ? await readDispatchScan(uid, row) : undefined;
      setDraft({ ...blank, type: row.type, language: row.language, recipient: row.recipient,
        subject: row.subject, reference: row.reference, deadline: row.deadline, body: row.body, enclosure: row.enclosure });
      setPasted(row.fullText ?? '');
      setSource('');
      setScanText('');
      setScanFile(original ? new File([original], 'Original scan.pdf', { type: 'application/pdf' }) : undefined);
      setScanCaption(row.scanCaption ?? '');
      setScanPlacement(row.scanPlacement ?? 'center');
      setScanType(row.type);
      setScanRecipient(row.recipient);
      setScanReference(row.reference);
      setScanSubject(row.subject);
      setScanDeadline(row.deadline);
      setIncomingChoice({ reference: row.reference, id: row.incoming?.id ?? '' });
      setEditing(row);
      setMode(scanned ? 'scan' : row.fullText || !['Birth enquiry', 'Death enquiry'].includes(row.type) ? 'paste' : 'template');
      setMobilePreview(true);
      setTab('compose');
      setNotice(scanned && !original ? 'Upload the original scan to revise this older letter.' : '');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  async function openPdf(row: DispatchEntry) {
    if (!uid || busy) return;
    setBusy(true);
    try {
      if (row.driveArchive) {
        setIssued(await uploadDispatchPdf(uid, row, driveSession?.connection));
        setNotice(`Letter ${row.number} saved in Google Drive.`);
      } else if (row.pdfParts) await downloadDispatchPdf(uid, row);
      else {
        await archivePdf(uid, row);
        setNotice(`PDF saved for letter ${row.number}.`);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to open the PDF.');
    } finally {
      setBusy(false);
    }
  }

  function letterPreview(letter: LetterDraft, targetId: string, stationery: ReturnType<typeof issuedLetterLayout>, name: string, number: string, date: string, image?: string) {
    const stationeryLanguage = stationery.stationeryLanguage ?? letter.language;
    const letterhead = (
          <header lang={stationeryLanguage} className="border-b pb-3 text-center text-lg font-semibold">
            <img src={dispatchEmblem} alt="Odisha government emblem" className="mx-auto mb-2 h-16 w-auto" />
            {stationery.header}
            {stationery.footer && <p className="mt-1 text-sm font-normal">{stationery.footer}</p>}
          </header>);
    return <article id={targetId} className="dispatch-letter-paper my-3 space-y-4 rounded border bg-white p-5" lang={letter.language}>
          {letterhead}
          {letter.fullText ? <>
            <div className="whitespace-pre-wrap break-words">{numberedFullLetter(letter.fullText, letter.language, number, date)}</div>
            {image && <img className="ml-auto mt-2 max-h-24 max-w-44 object-contain" src={image} alt="Saved RI signature" />}
          </> : <>
          <p lang={stationeryLanguage} className="whitespace-pre-wrap text-center">{letterNumberLine(stationeryLanguage, number, date)}</p>
          {letterParagraphs({ ...letter, enclosure: '' }, stationery.stationeryLanguage === 'or').map((paragraph, index) => <p className="whitespace-pre-wrap break-words" key={index}>{paragraph}</p>)}
          {dispatchBlocks(letter.body).map((block, index) => {
            if (block.kind === 'table') {
              const table = dispatchTable(block);
              return <div className="overflow-x-auto" key={index}>
                <table className="w-full border-collapse text-sm">
                  <thead className="bg-slate-100">
                    {table.groups && <tr>{table.groups.map((group, column) => <th key={column} colSpan={4} className="border p-2 text-center">{group}</th>)}</tr>}
                    <tr>{table.headings.map((heading, column) => <th key={column} scope="col" className="border p-2">{heading}</th>)}</tr>
                  </thead>
                  <tbody>{table.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, column) =>
                    <td key={column} className={block.witness ? 'h-12 border p-2' : 'border p-2'}>{cell}</td>)}</tr>)}</tbody>
                </table>
              </div>;
            }
            if (block.kind === 'list') {
              const List = block.ordered ? 'ol' : 'ul';
              return <List key={index} className={block.ordered ? 'ml-5 list-decimal' : 'ml-5 list-disc'}>
                {block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}
              </List>;
            }
            if (block.kind === 'heading') return <h3 className="font-semibold" key={index}>{block.text}</h3>;
            if (block.kind === 'field') return <p key={index}>{block.text} <span className="inline-block w-40 border-b border-slate-500" /></p>;
            return <p className="whitespace-pre-wrap break-words" key={index}>{block.text.split(/(\*\*[^*]+\*\*)/u).map((part, partIndex) =>
              part.startsWith('**') && part.endsWith('**') ? <strong key={partIndex}>{part.slice(2, -2)}</strong> : part)}</p>;
          })}
          {letter.enclosure && <p>{letter.language === 'or' ? 'ସଂଲଗ୍ନ' : 'Enclosures'}: {letter.enclosure}</p>}
          <div lang={stationeryLanguage} className="flex flex-col items-end" data-ri-signoff>
            <p>{stationeryLanguage === 'or' ? 'ଆପଣଙ୍କର ବିଶ୍ୱସ୍ତ' : 'Yours faithfully'}</p>
            {image ? <img className="max-h-24 max-w-44 object-contain" src={image} alt="RI signature" /> : <div className="my-2 w-32 border-b border-slate-500" />}
            <p>{name}</p>
            {stationery.stationeryLanguage && name !== 'ରାଜସ୍ୱ ନିରୀକ୍ଷକ' && <p lang="or">ରାଜସ୍ୱ ନିରୀକ୍ଷକ</p>}
          </div>
          </>}
          {stationery.footer && <footer lang="or" className="border-t pt-3 text-center">{stationery.footer}</footer>}
        </article>;
  }

  const paperField = (!entries.length || year !== currentYear) && <label>{t(`Last paper dispatch number for ${currentYear}, or 0 for a new series`, `${currentYear} ପାଇଁ କାଗଜ ପଞ୍ଜିର ଶେଷ ସଂଖ୍ୟା, ନୂଆ କ୍ରମ ପାଇଁ ୦`)}<input className={fieldClass} type="text" inputMode="numeric" value={paper} onChange={event => setPaper(event.target.value)} /></label>;

  const incomingPicker = Boolean(quotedReference.trim()) && <div className="rounded-xl bg-emerald-50 p-3 text-sm">
    {matches.length ? <label>{t('Link original incoming letter', 'ମୂଳ ପ୍ରାପ୍ତ ପତ୍ର ଯୋଡ଼ନ୍ତୁ')}
      <select className={fieldClass} value={linkChoice} onChange={event => setIncomingChoice({ reference: quotedReference, id: event.target.value })}>
        <option value="">{t('No link', 'ଲିଙ୍କ ନାହିଁ')}</option>
        {matches.map(item => <option value={item.id} key={item.id}>
          {[item.reference, item.sender, item.letterDate || item.received, item.subject].filter(Boolean).join(' · ')}
        </option>)}
      </select>
      {match?.file && <a className="mt-1 inline-block underline" href={match.file.url} target="_blank" rel="noreferrer">
        {t('Open incoming letter', 'ପ୍ରାପ୍ତ ପତ୍ର ଖୋଲନ୍ତୁ')}
      </a>}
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
    if ((row.filingStatus === 'draft' || row.filingStatus === 'signed-pending' || row.revision) && row.pdfParts) return <button type="button"
      className="text-emerald-900 underline" disabled={busy}
      onClick={() => void printReportPdf(() => readDispatchPdf(uid!, row)).catch(error => setNotice(error.message))}>
      {row.revision?.status === 'draft' ? 'Preview updated report' : row.filingStatus === 'draft' ? 'Print numbered draft' : 'Preview signed copy'}
    </button>;
    if (row.driveArchive?.url) return <span className="inline-flex flex-col items-start">
      <button type="button" className="text-emerald-900 underline" disabled={busy}
        onClick={() => void printReportPdf(() => readFiledDispatchPdf(row, driveSession?.connection)).catch(error => setNotice(error.message))}>
        {t('Print filed PDF', 'ଜାରି PDF ପ୍ରିଣ୍ଟ')}
      </button>
      {Boolean(row.driveArchive && row.driveRevisions?.length) && <span className="text-xs text-slate-600"
        title={t('Earlier versions are kept in Google Drive: open the file, then File → Version history.', 'ପୂର୍ବ ସଂସ୍କରଣ Google Driveରେ ରଖାଯାଇଛି: ଫାଇଲ୍ ଖୋଲି File → Version history ଦେଖନ୍ତୁ।')}>
        {t(`Revised ${row.driveRevisions!.length}× · earlier versions kept in Drive`, `${row.driveRevisions!.length} ଥର ସଂଶୋଧିତ · ପୂର୍ବ ସଂସ୍କରଣ Driveରେ ସୁରକ୍ଷିତ`)}
      </span>}
    </span>;
    return <button type="button" className="whitespace-nowrap text-emerald-900 underline disabled:opacity-50"
      disabled={busy || Boolean(row.driveArchive && !driveAccount)} onClick={() => void openPdf(row)}>
      {row.driveArchive ? t('Retry Drive upload', 'Drive ଅପଲୋଡ୍ ପୁଣି କରନ୍ତୁ') :
        row.pdfParts ? t('Download PDF', 'PDF ଡାଉନଲୋଡ୍') : t('Prepare archived PDF', 'ସଂରକ୍ଷିତ PDF ପ୍ରସ୍ତୁତ କରନ୍ତୁ')}
    </button>;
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

  return <section className="mx-auto max-w-[1440px] space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-900/15 bg-emerald-50/80 p-5">
      <h1 className="text-2xl font-bold text-emerald-950">{t("Dispatch & Letters", "ପତ୍ର ଓ ପ୍ରେରଣ ପଞ୍ଜି")}</h1>
      <nav aria-label={t('Dispatch workspace', 'ପ୍ରେରଣ କାର୍ଯ୍ୟକ୍ଷେତ୍ର')} className="flex gap-1 rounded-xl bg-white/80 p-1">
        {([['compose', t('Compose', 'ପତ୍ର ପ୍ରସ୍ତୁତି')], ['register', t('Register', 'ପଞ୍ଜି')]] as const).map(([value, label]) =>
          <button key={value} type="button" aria-pressed={tab === value} className={tab === value ? selectedClass : optionClass}
            disabled={busy} onClick={() => setTab(value)}>{label}</button>)}
      </nav>
    </header>
    {tab === 'register' && uid && !driveAccount && <p className="text-sm">
      {t('Connect Google Drive in Profile Settings when you are ready to file signed letters.', 'ପତ୍ର ଜାରି ଓ ସଂରକ୍ଷଣ ପାଇଁ ପ୍ରୋଫାଇଲରେ Google Drive ଯୋଡ଼ନ୍ତୁ।')}
    </p>}
    {tab === 'compose' && editing && <p className="flex gap-3">Editing letter {editing.number} · {editing.date}
      <button type="button" className="underline" disabled={busy} onClick={() => { setEditing(undefined); setTab('register'); setDraft({ ...blank, language: interfaceLanguage, recipient: defaultRecipient(interfaceLanguage) }); setPasted(''); setScanFile(undefined); setScanText(''); setId(crypto.randomUUID()); setScanId(crypto.randomUUID()); }}>Cancel edit</button></p>}
    {tab === 'compose' && <nav aria-label={t('Letter source', 'ପତ୍ରର ଉତ୍ସ')} className="flex flex-wrap gap-2">
      {([['paste', t('Paste full letter', 'ଖସଡ଼ା ଲଗାନ୍ତୁ')], ['template', t('Predefined formats', 'ନମୁନା ବ୍ୟବହାର କରନ୍ତୁ')], ['scan', t('Upload scanned letter', 'ଅଫଲାଇନ୍ ପତ୍ର ସଂରକ୍ଷଣ')]] as const).map(([value, label]) =>
        <button key={value} type="button" aria-pressed={mode === value} className={mode === value ? selectedClass : optionClass}
          disabled={busy} onClick={() => {
            setMode(value);
            setMobilePreview(false);
            if (value === 'template' && draft.type !== 'Birth enquiry' && draft.type !== 'Death enquiry') setDraft(previous => ({ ...previous, type: 'Birth enquiry' }));
          }}>{label}</button>)}
    </nav>}
    {tab === 'compose' && mode === 'scan' && (uid ? <section className={panel}>
      <h2 className="text-xl font-semibold">{t('Upload scanned letter', 'ଅଫଲାଇନ୍ ପତ୍ର ସଂରକ୍ଷଣ')}</h2>
      <form className="mt-3 grid gap-3" onSubmit={event => { event.preventDefault(); void issueScan(); }}>
        <p>{t('Upload the finished letter as a PDF. Review the first page and register details. Saving reserves a number and date in the portal.', 'ପ୍ରସ୍ତୁତ ପତ୍ରର PDF ବାଛନ୍ତୁ। ପ୍ରଥମ ପୃଷ୍ଠା ଉପରେ ପ୍ରେରଣ ସଂଖ୍ୟା ଯୋଡ଼ାଯିବ ଏବଂ ସଂଖ୍ୟା ସହ PDF ଓ ଆଜିର ତାରିଖ ପଞ୍ଜିରେ ସଂରକ୍ଷିତ ହେବ।')}</p>
        <label>{t('Scanned PDF (up to 6 MB)', 'ସ୍କାନ୍ PDF (୬ MB ପର୍ଯ୍ୟନ୍ତ)')}
          <input key={scanId} className={fieldClass} type="file" accept="application/pdf,.pdf" disabled={busy}
            onChange={event => { const file = event.target.files?.[0]; if (file) void readScan(file); }} />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>{t('Letter type', 'ପତ୍ରର ପ୍ରକାର')}
            <select className={fieldClass} value={scanType} disabled={busy} onChange={event => setScanType(event.target.value as LetterDraft['type'])}>
              {letterTypes.filter(type => !['Annexure III', 'Legal Heir Enquiry'].includes(type)).map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
            </select>
          </label>
          <label>{t('Subject (optional)', 'ବିଷୟ (ଇଚ୍ଛାଧୀନ)')}
            <input className={fieldClass} value={scanSubject} disabled={busy} onChange={event => setScanSubject(event.target.value)} />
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
        {scanFile && (scanPreview?.file !== scanFile ? <p role="status">{t('Loading first page…', 'ପ୍ରଥମ ପୃଷ୍ଠା ଲୋଡ୍ ହେଉଛି…')}</p> :
          scanPreview.image ? <figure className="rounded-xl bg-slate-100 p-3">
            <figcaption className="mb-2 text-sm font-medium">{t('First page', 'ପ୍ରଥମ ପୃଷ୍ଠା')} · {scanFile.name}</figcaption>
            <label>Number and date position<select className={fieldClass} value={scanPlacement} onChange={event => setScanPlacement(event.target.value as ScanPlacement)}>
              <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
            </select></label>
            <p className={`mt-2 bg-white px-3 py-2 text-sm ${scanPlacement === 'right' ? 'text-right' : scanPlacement === 'center' ? 'text-center' : 'text-left'}`}>{letterNumberLine('en', composeNumber ? String(composeNumber) : '—', composeDate)}</p>
            <label>Added text (optional)<input className={fieldClass} maxLength={140} value={scanCaption} onChange={event => setScanCaption(event.target.value)} /></label>
            <img className="mx-auto max-h-[480px] max-w-full rounded border border-slate-300 bg-white object-contain" src={scanPreview.image} alt={t('First page of the offline letter', 'ଅଫଲାଇନ୍ ପତ୍ରର ପ୍ରଥମ ପୃଷ୍ଠା')} />
          </figure> : <p role="alert" className="text-sm text-rose-800">{scanPreview.error}</p>)}
        {scanFile && scanPreview?.image && <div className="flex flex-wrap items-end gap-3">
          <label>Page to replace<input type="number" min={1} className={fieldClass} value={replacePage} onChange={event => setReplacePage(Number(event.target.value))} /></label>
          <label>Replacement page PDF<input type="file" accept=".pdf,application/pdf" className={fieldClass} disabled={busy} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void import('../../utils/scannedDispatchPdf').then(({replaceScannedPage}) => replaceScannedPage(scanFile, file, replacePage))
              .then(readScan).catch(error => setScanNotice(error.message));
          }} /></label>
          <button type="button" className={buttonClass} disabled={busy} onClick={() => void printReportPdf(async () => {
            const pdf = await scanPdf(scanFile, composeNumber, composeDate);
            return printSigned && signature ? signArchivedDispatch(new Blob([pdf], { type: 'application/pdf' }), signature) : pdf;
          }).catch(error => setScanNotice(error.message))}>Print / Save as PDF</button>
        </div>}
        {scanText && <details><summary>Recognized text</summary>
          <pre className="max-h-52 overflow-auto whitespace-pre-wrap">{scanText}</pre>
          <button type="button" className={optionClass} onClick={() => { applyFullLetter(scanText); setMode('paste'); setMobilePreview(true); }}>Edit recognized text as a letter</button>
        </details>}
        {signature && <label><input type="checkbox" checked={printSigned} onChange={event => setPrintSigned(event.target.checked)} /> Include saved signature when printing</label>}
        {!editing && paperField}
        <button className={buttonClass + ' justify-self-start'} disabled={busy || !scanFile || scanPreview?.file !== scanFile || !scanPreview.image}>{editing ? 'Save updated report' : 'Save numbered draft'}</button>
        <p role="status" className="text-sm text-slate-700">{scanNotice}</p>
      </form>
    </section> : <button type="button" className={buttonClass} onClick={() => void login().catch(error => setNotice(error.message))}>
      {t('Sign in to file a letter', 'ପତ୍ର ସଂରକ୍ଷଣ ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ')}
    </button>)}
    {tab === 'compose' && mode !== 'scan' && <form className={panel + ' grid gap-4'} onSubmit={event => event.preventDefault()}>
      <div className="flex gap-2 lg:hidden">
        <button type="button" aria-pressed={!mobilePreview} className={!mobilePreview ? selectedClass : optionClass} onClick={() => setMobilePreview(false)}>{t('Edit', 'ସମ୍ପାଦନ')}</button>
        <button type="button" aria-pressed={mobilePreview} className={mobilePreview ? selectedClass : optionClass} onClick={() => setMobilePreview(true)}>{t('Preview', 'ପୂର୍ବଦୃଶ୍ୟ')}</button>
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] print:block">
        <div className={`${mobilePreview ? 'hidden lg:grid' : 'grid'} min-w-0 content-start gap-4`}>
      {mode === 'paste' && <>
      <label>{interfaceLanguage === 'or' ? 'ପ୍ରସ୍ତୁତ ପତ୍ର ଏଠାରେ ଲଗାନ୍ତୁ' : 'Paste your finished letter'}
        <span className="block text-sm text-slate-600">{draft.language === 'or' ? 'ଓଡ଼ିଆ ଖସଡ଼ା ଲଗାନ୍ତୁ।' : 'Paste the English draft.'}</span>
        <textarea lang={draft.language} className={fieldClass} rows={4} value={pasted} disabled={busy} onChange={event => applyFullLetter(event.target.value)} />
      </label>
      {duplicateHeadings.length > 0 && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950" role="status">
        {t('Repeated headings detected. Check which values belong in the fields below.', 'ଦୋହରା ଶୀର୍ଷକ ମିଳିଛି। ତଳର ବିବରଣୀ ଯାଞ୍ଚ କରନ୍ତୁ।')}
        <ul className="ml-4 mt-1 list-disc">{duplicateHeadings.map((heading, index) => <li key={index}>{heading}</li>)}</ul>
      </div>}
      <label>{t("Reply to a received PDF", "ପ୍ରାପ୍ତ PDF ପତ୍ରର ଉତ୍ତର")}<input className={fieldClass} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void readMemo(file);
      }} /></label>
      {source && <details><summary>{t("Read extracted memo text", "ପ୍ରାପ୍ତ ପତ୍ରର ପାଠ୍ୟ")}</summary><pre className="max-h-60 overflow-auto whitespace-pre-wrap">{source}</pre></details>}
      </>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>{t("Type", "ପତ୍ରର ପ୍ରକାର")}<select className={fieldClass} value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as LetterDraft['type'] })}>
          {letterTypes.filter(type => mode === 'template' ? type === 'Birth enquiry' || type === 'Death enquiry' : type !== 'Annexure III' && type !== 'Legal Heir Enquiry').map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
        </select></label>
        <label>{interfaceLanguage === 'or' ? 'ଖସଡ଼ାର ଭାଷା' : 'Draft language'}<select className={fieldClass} disabled={busy} value={draft.language} onChange={event => setDraft({ ...draft, language: event.target.value as LetterDraft['language'],
            recipient: !draft.recipient || draft.recipient === defaultRecipient(draft.language)
              ? defaultRecipient(event.target.value as LetterDraft['language']) : draft.recipient })}>
          <option value="or">ଓଡ଼ିଆ</option><option value="en">English</option>
        </select></label>
        {!fullText && <label>{t("Recipient", "ପ୍ରାପ୍ତକର୍ତ୍ତା")}<textarea className={fieldClass} rows={2} value={draft.recipient} required onChange={event => setDraft({ ...draft, recipient: event.target.value })} /></label>}
        {([['subject', t('Subject', 'ବିଷୟ')], ['reference', t('Incoming memo number and date', 'ପ୍ରାପ୍ତ ପତ୍ର ସଂଖ୍ୟା ଓ ତାରିଖ')], ['deadline', t('Response deadline', 'ଉତ୍ତର ଦେବାର ଶେଷ ତାରିଖ')], ['enclosure', t('Enclosures', 'ସଂଲଗ୍ନକ')]] as const).filter(([key]) => !fullText || key === 'deadline').map(([key, label]) =>
          <label key={key}>{label}<input className={fieldClass} value={draft[key]} required={key === 'subject'} onChange={event => setDraft({ ...draft, [key]: event.target.value })} /></label>)}
      </div>
      {draft.deadline.trim() && !dispatchDeadline(draft.deadline) && <p className="text-sm">
        {t('Use YYYY-MM-DD or DD/MM/YYYY to add this deadline to Work Desk.', 'କାର୍ଯ୍ୟ ପଞ୍ଜିରେ ଶେଷ ତାରିଖ ଯୋଡ଼ିବା ପାଇଁ YYYY-MM-DD ବା DD/MM/YYYY ବ୍ୟବହାର କରନ୍ତୁ।')}
      </p>}
      {fullText && (!draft.recipient.trim() || !draft.reference.trim()) && <p role="status" className="text-amber-900">Check the recipient and reference in the preview. Add any missing register details that apply.</p>}
      {incomingPicker}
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

        </div>
        <div data-dispatch-preview className={`${mobilePreview ? 'block' : 'hidden lg:block'} min-w-0 self-start rounded-2xl bg-[#f6f3e9] p-3 sm:p-4 print:block print:p-0 print:bg-transparent`}>
          <h2 className="font-semibold text-emerald-950">{t('Live letter preview', 'ପତ୍ରର ପୂର୍ବଦୃଶ୍ୟ')}</h2>
          {letterPreview({ ...draft, ...(fullText ? { fullText } : {}) }, 'dispatch-draft-letter', editing?.layout ?? layout,
            officer, composeNumber ? String(composeNumber) : '—', composeDate, printSigned ? signature : undefined)}
          {fullText ? <label> Edit full letter<textarea className={fieldClass} rows={10} value={pasted} onChange={event => applyFullLetter(event.target.value)} /></label> :
            <label>Edit letter body<textarea className={fieldClass} rows={7} value={draft.body} onChange={event => setDraft({ ...draft, body: event.target.value })} /></label>}
          <div className="grid gap-2 sm:grid-cols-2">
            {(['recipient', 'reference', 'subject', 'enclosure'] as const).filter(key => !fullText || key !== 'enclosure').map(key => <label key={key} className="capitalize">{fullText ? 'Register ' : ''}{key}
              <input className={fieldClass} value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
            </label>)}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3 border-t border-emerald-900/15 pt-4">
        <button type="button" className={buttonClass}
          disabled={busy || !(fullText || draft.body.trim())}
          onClick={() => void printReport('dispatch-draft-letter').catch(error => setNotice(error.message))}>
          {t('Print / Save as PDF', 'ପ୍ରିଣ୍ଟ / PDF ଭାବେ ସଂରକ୍ଷଣ')}
        </button>
      {uid ? <>
        {!editing && paperField}
        <p>{t("Save this draft to reserve its number and date before printing.", "ଜାରି ପୂର୍ବରୁ ପତ୍ର ଯାଞ୍ଚ କରନ୍ତୁ। ପ୍ରେରଣ ପଞ୍ଜିରୁ ସଂଖ୍ୟା ଓ ତାରିଖ ମିଳିବ।")}</p>
        {!office && <p>Set the RI office or circle in your profile to issue letters.</p>}
        <label>{t("Signature", "ସ୍ୱାକ୍ଷର")}<select className={fieldClass} disabled={busy} value={signatureLanguage}
          onChange={event => setSignatureChoice(event.target.value as LetterDraft['language'])}>
          <option value="en">{t('English', 'ଇଂରାଜୀ')}{signatures.en ? t(' (saved)', ' (ସଂରକ୍ଷିତ)') : ''}</option>
          <option value="or">{t('Odia', 'ଓଡ଼ିଆ')}{signatures.or ? t(' (saved)', ' (ସଂରକ୍ଷିତ)') : ''}</option>
        </select></label>
        {signature && <label><input type="checkbox" checked={printSigned} onChange={event => setPrintSigned(event.target.checked)} /> Include saved signature when printing</label>}
        <details>
          <summary>{t("Manage signatures", "ସ୍ୱାକ୍ଷର ପରିଚାଳନା")}</summary>
          <label className="block pt-2">{signatureLanguage === 'or' ? 'Odia' : 'English'} signature PNG
            <input className={fieldClass} type="file" accept="image/png,.png" disabled={busy || signatureLoading} onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void uploadSignature(file);
            }} />
          </label>
        </details>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass} disabled={busy} onClick={() => void issue()}>{editing ? "Save updated report" : t("Save numbered draft", "ସଂଖ୍ୟା ସହ ଖସଡ଼ା ସଂରକ୍ଷଣ")}</button>
        </div>
      </> : <button type="button" className={buttonClass + ' justify-self-start'} onClick={() => void login().catch(error => setNotice(error.message))}>{t("Sign in with Google to issue", "ପତ୍ର ଜାରି ପାଇଁ Googleରେ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ")}</button>}
      </div>
    </form>}
    <p role="status" className="text-sm text-slate-700">{notice}</p>
    {tab === 'register' && issued && <section className={panel + ' space-y-2'}>
      <h2 className="font-semibold">Letter {issued.number} · {issued.date}</h2><p>{issued.subject}</p>
      {uid && !issued.cancelledReason && !issued.sourceCase && !['Annexure III', 'Legal Heir Enquiry'].includes(issued.type) &&
        issued.filingStatus !== 'signed-pending' && issued.revision?.status !== 'signed' && (issued.filingStatus === 'draft' || issued.driveArchive?.url) &&
        <button type="button" className={buttonClass} disabled={busy} onClick={() => void editLetter(issued)}>Edit in Compose</button>}
      {(issued.filingStatus || issued.revision) && <p className="font-semibold">{issued.cancelledReason ? 'Void' :
        issued.filingStatus === 'draft' ? 'Numbered · Unsigned' :
        issued.revision?.status === 'signed' ? 'Signed revision · Awaiting Drive filing' : issued.revision?.status === 'draft' ? 'Updated report · Awaiting signature' : issued.filingStatus === 'signed-pending' ? 'Signed · Awaiting Drive filing' : 'Signed · Filed'}</p>}
      {!issued.cancelledReason && uid && (issued.filingStatus === 'draft' || (issued.driveArchive?.url && issued.revision?.status !== 'signed')) && <div className="flex flex-wrap items-end gap-3">
        {(issued.filingStatus === 'draft' || issued.revision?.status === 'draft') && <><label>Saved signature<select className={fieldClass} value={signatureLanguage}
          onChange={event => setSignatureChoice(event.target.value as LetterDraft['language'])}>
          <option value="en">English</option><option value="or">Odia</option>
        </select></label>
        <button type="button" className={buttonClass} disabled={busy || !signature} onClick={() => void finalize(issued, 'saved', false)}>Save signed copy</button></>}
        <label>Physically signed PDF<input className={fieldClass} type="file" accept=".pdf,application/pdf"
          key={issued.id} onChange={event => { const file = event.target.files?.[0]; setSignedScan(file ? { entryId: issued.id, file } : undefined); }} /></label>
        {signedScan && <button type="button" className={buttonClass} onClick={() => void printReportPdf(async () => signedScan).catch(error => setNotice(error.message))}>Print selected scan</button>}
        <button type="button" className={buttonClass} disabled={busy || !signedScan} onClick={() => void finalize(issued, 'scan', false)}>Save physically signed copy</button>
      </div>}
      {!issued.cancelledReason && uid && (issued.filingStatus === 'signed-pending' || issued.revision?.status === 'signed') && <button type="button" className={buttonClass}
        disabled={busy || !driveAccount} onClick={() => void finalize(issued, 'retry')}>File signed copy to Drive</button>}
      {issued.sourceCase && snapshotKinds[issued.sourceCase.kind as keyof typeof snapshotKinds] && <p>
        {t('From', 'ଉତ୍ସ')}: {snapshotKinds[issued.sourceCase.kind as keyof typeof snapshotKinds][interfaceLanguage === 'or' ? 'or' : 'en']}
        {issued.revisionOpen ? ` · ${t('Revision open', 'ସଂଶୋଧନ ଖୋଲା')}` : ''}
      </p>}
      {(issued.snapshots?.length ?? 0) > 1 && <ul className="text-sm">{[...issued.snapshots!].sort((a, b) => b.rev - a.rev).map(item => <li key={item.rev}>
        {item.rev ? `Rev. ${item.rev}` : t('Original', 'ମୂଳ')} · {displayDate(item.date)}{' '}
        <button type="button" className="underline" disabled={busy} onClick={() => printSnapshotCopy(issued, item.rev)}>{t('Print', 'ପ୍ରିଣ୍ଟ')}</button>
      </li>)}</ul>}
      {issued.type === 'Legal Heir Enquiry' && issued.reference && <p>Online Certificate Application Ref. {issued.reference}</p>}
      {issued.signedAt && <p>Signed {new Date(issued.signedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>}
      {uid && <div className="flex flex-wrap gap-3">
        {archiveAction(issued)}
        {issued.revision && issued.driveArchive?.url && <a className={buttonClass} href={issued.driveArchive.url} target="_blank" rel="noreferrer">Open current Drive PDF</a>}
        {!issued.driveArchive?.url && Boolean(issued.pdfParts) && <button type="button" className={buttonClass}
          onClick={() => void printReportPdf(() => readDispatchPdf(uid, issued)).catch(error => setNotice(error.message))}>
          {t('Print issued PDF', 'ଜାରି PDF ଦେଖନ୍ତୁ / ପ୍ରିଣ୍ଟ')}
        </button>}
        {issued.incoming && <a className="text-emerald-900 underline" href={issued.incoming.url} target="_blank" rel="noreferrer">
          {t('Open original incoming letter', 'ମୂଳ ପ୍ରାପ୍ତ ପତ୍ର ଖୋଲନ୍ତୁ')} · {issued.incoming.reference}
        </a>}
      </div>}
      {(issued.fullText || issued.body) && issued.layout && <details>
        <summary>{t('View letter', 'ପତ୍ର ଦେଖନ୍ତୁ')}</summary>
        {letterPreview(issued, 'dispatch-issued-letter', issuedLetterLayout(issued), issued.officer, String(issued.number), issued.date, archivedSignature?.entry === issued ? archivedSignature?.image : undefined)}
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
            <td>{entry.date}</td><td>{entry.sourceCase && snapshotKinds[entry.sourceCase.kind as keyof typeof snapshotKinds]
              ? snapshotKinds[entry.sourceCase.kind as keyof typeof snapshotKinds][interfaceLanguage === 'or' ? 'or' : 'en'] : typeLabel(entry.type)}</td><td>{entry.recipient}</td><td>{entry.subject}</td><td>{entry.cancelledReason ? t('Void / Cancelled', 'ବାତିଲ') : entry.filingStatus === 'draft' ? 'Numbered · Unsigned' : entry.revision?.status === 'signed' ? 'Signed revision · Awaiting Drive filing' : entry.revision?.status === 'draft' ? 'Updated report · Awaiting signature' : entry.filingStatus === 'signed-pending' ? 'Signed · Awaiting Drive filing' : entry.driveArchive && !entry.driveArchive.url ? t('Drive upload pending', 'Drive ଅପଲୋଡ୍ ବାକି') : !entry.driveArchive?.url && entry.pdfParts === 0 ? t('PDF pending', 'PDF ବାକି ଅଛି') : t('Issued', 'ଜାରି ହୋଇଛି')}</td>
            <td className="space-y-1 p-2">{archiveAction(entry)}
              {entry.incoming && <a className="block text-emerald-900 underline" href={entry.incoming.url} target="_blank" rel="noreferrer">
                {t('Incoming letter', 'ପ୍ରାପ୍ତ ପତ୍ର')}
              </a>}</td></tr>)}</tbody>
      </table></div>
      {!entries.length && <p>{uid ? t('No letters in this year’s register.', 'ଏହି ବର୍ଷର ପଞ୍ଜିରେ ପତ୍ର ନାହିଁ।') : t('Sign in to view your register.', 'ପଞ୍ଜି ଦେଖିବା ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p>}
      {entries.length > 0 && !matchingEntries.length && <p>{t('No letters match the current filters.', 'ବର୍ତ୍ତମାନର ଚୟନ ସହ କୌଣସି ପତ୍ର ମେଳ ଖାଉନାହିଁ।')}</p>}
    </section>}
  </section>;
}
