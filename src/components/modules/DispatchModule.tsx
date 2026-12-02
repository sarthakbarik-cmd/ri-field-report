import { PrintReportButton } from '../common/PrintReport';
import { odiaProfileLabels } from '../../utils/profileOdia';
import { prepareSignature, watchProfileSignature } from '../../services/profileSignatures';
import { EnquiryTemplate } from './EnquiryTemplate';
import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import type { RIProfile } from '../../types';
import { cancelDispatch, dispatchDate, downloadDispatchPdf, issueDispatch, letterTypes, maxPdfSize, parseDispatchStart, readIssuedSignature, saveDispatchPdf, saveDispatchSignature, watchDispatch } from '../../services/dispatchRegister';
import type { DispatchEntry, LetterDraft } from '../../services/dispatchRegister';

import { dispatchBlocks, dispatchTable } from '../../utils/dispatchBlocks';
import { dispatchEmblem, odiaLetterLayout, issuedLetterLayout, letterNumberLine, letterParagraphs, parsePastedLetter } from '../../utils/dispatchLetter';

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
const fieldClass = 'block w-full rounded border border-slate-300 p-2';
const buttonClass = 'rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50';

function classify(subject: string): LetterDraft['type'] {
  if (/birth|ଜନ୍ମ/i.test(subject)) return 'Birth enquiry';
  if (/death|ମୃତ୍ୟୁ/i.test(subject)) return 'Death enquiry';
  if (/genealogy|legal heir|ଉତ୍ତରାଧିକାରୀ/i.test(subject)) return 'Genealogy';
  if (/land schedule|sketch map/i.test(subject)) return 'Land schedule';
  if (/grievance|petition/i.test(subject)) return 'Grievance';
  return 'Other';
}

export function DispatchModule({ profile, interfaceLanguage }: { profile: RIProfile; interfaceLanguage: LetterDraft['language'] }) {
  const t = (en: string, or: string) => interfaceLanguage === 'or' ? or : en;
  const typeLabel = (value: LetterDraft['type']) => interfaceLanguage === 'or' ? odiaLetterTypes[value] ?? value : value;
  const { user, login } = useAuth();
  const currentYear = dispatchDate().slice(0, 4);
  const [year, setYear] = useState(currentYear);
  const [draft, setDraft] = useState<LetterDraft>(() => ({ ...blank, language: interfaceLanguage }));
  const [id, setId] = useState(() => crypto.randomUUID());
  const [entries, setEntries] = useState<DispatchEntry[]>([]);
  const [issued, setIssued] = useState<DispatchEntry>();
  const [signed, setSigned] = useState(false);
  const [scanId, setScanId] = useState(() => crypto.randomUUID());
  const [scanFile, setScanFile] = useState<File>();
  const [scanType, setScanType] = useState<LetterDraft['type']>('Other');
  const [scanSubject, setScanSubject] = useState('');
  const [scanRecipient, setScanRecipient] = useState('');
  const [scanNotice, setScanNotice] = useState('');

  const [paper, setPaper] = useState('');
  const [filter, setFilter] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [pasted, setPasted] = useState('');
  const [signatures, setSignatures] = useState<Partial<Record<LetterDraft['language'], string>>>({});
  const [signatureChoice, setSignatureChoice] = useState<LetterDraft['language']>();
  const signatureLanguage = signatureChoice ?? draft.language;
  const signature = signatures[signatureLanguage];
  const [signatureLoading, setSignatureLoading] = useState(false);
  const uid = user?.uid;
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
    if (uid) return watchDispatch(uid, year, setEntries, error => setNotice(error.message));
  }, [uid, year]);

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

  async function archivePdf(account: string, row: DispatchEntry) {
    const { renderDispatchPdf } = await import('../../utils/dispatchPdf');
    const image = await readIssuedSignature(account, row);
    const parts = await saveDispatchPdf(account, row, await renderDispatchPdf(row, image));
    setIssued({ ...row, pdfParts: parts });
  }

  function issueBlocker(sign: boolean) {
    if (!office) return 'Set the RI office or circle in your profile.';
    const missing = [!draft.recipient.trim() && 'recipient', !draft.subject.trim() && 'subject', !draft.body.trim() && 'letter body'].filter(Boolean);
    if (missing.length) return `Complete the ${missing.join(', ')} before issuing.`;
    if (sign && signatureLoading) return 'Wait for your saved signatures to load.';
    if (sign && !signature) return 'Choose a saved signature or add it once under Manage signatures.';
    return '';
  }

  async function issue(sign = false) {
    if (!uid || busy) return;
    const blocker = issueBlocker(sign);
    if (blocker) return setNotice(blocker);
    const image = sign ? signature : undefined;
    setBusy(true);
    setNotice('');
    let row: DispatchEntry | undefined;
    try {
      row = await issueDispatch(uid, id, draft, office, officer,
        parseDispatchStart(paper), layout, image);
      setIssued(row);
      setYear(row.date.slice(0, 4));
      setNotice(`Letter ${row.number} issued. Saving PDF…`);
      setDraft({ ...blank, language: interfaceLanguage });
      setId(crypto.randomUUID());
      setSource('');
      setPasted('');
      if (!row.pdfParts) await archivePdf(uid, row);
      setNotice(`Issued letter ${row.number} on ${row.date}. PDF saved in the register.`);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unknown error.';
      setNotice(row ? `Letter ${row.number} was issued. PDF pending. ${detail}` : `Unable to issue this letter. ${detail}`);
    } finally {
      setBusy(false);
    }
  }

  async function issueScan() {
    if (!uid || busy || !scanFile) return;
    if (!office) return setScanNotice(t('Set your RI office or circle in your profile.', 'ପ୍ରୋଫାଇଲ୍‌ରେ ଆର୍‌ଆଇ କାର୍ଯ୍ୟାଳୟ ବା ମଣ୍ଡଳ ବାଛନ୍ତୁ।'));
    if (!scanFile.size || scanFile.size > maxPdfSize) {
      return setScanNotice(t('Choose a non-empty PDF up to 6 MB.', '୬ MB ପର୍ଯ୍ୟନ୍ତ ଏକ PDF ବାଛନ୍ତୁ।'));
    }
    setBusy(true);
    setScanNotice('');
    try {
      const { numberScannedLetter } = await import('../../utils/scannedDispatchPdf');
      const sourcePdf = await scanFile.arrayBuffer();
      const row = await issueDispatch(uid, scanId, {
        ...blank, type: scanType, language: interfaceLanguage,
        subject: scanSubject.trim(), recipient: scanRecipient.trim(),
      }, office, officer, parseDispatchStart(paper), layout, undefined,
      number => numberScannedLetter(sourcePdf, number));
      setIssued(row);
      setYear(row.date.slice(0, 4));
      setScanId(crypto.randomUUID());
      setScanFile(undefined);
      setScanType('Other');
      setScanSubject('');
      setScanRecipient('');
      setScanNotice(t(`Letter ${row.number} numbered and archived.`, `ପତ୍ର ସଂଖ୍ୟା ${row.number} ସହ PDF ସଂରକ୍ଷିତ ହୋଇଛି।`));
    } catch (error) {
      setScanNotice(error instanceof Error ? error.message : t('Could not archive the scanned letter.', 'ସ୍କାନ୍ ପତ୍ର ସଂରକ୍ଷଣ ହୋଇପାରିଲା ନାହିଁ।'));
    } finally {
      setBusy(false);
    }
  }

  async function openPdf(row: DispatchEntry) {
    if (!uid || busy) return;
    setBusy(true);
    try {
      if (row.pdfParts) await downloadDispatchPdf(uid, row);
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
    return <article id={targetId} className="my-3 space-y-4 rounded border bg-white p-5" lang={letter.language}>
          <header lang={stationeryLanguage} className="border-b pb-3 text-center text-lg font-semibold">
            <img src={dispatchEmblem} alt="Odisha government emblem" className="mx-auto mb-2 h-16 w-auto" />
            {stationery.header}
            {stationery.footer && <p className="mt-1 text-sm font-normal">{stationery.footer}</p>}
          </header>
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
          {stationery.footer && <footer lang="or" className="border-t pt-3 text-center">{stationery.footer}</footer>}
        </article>;
  }

  const paperField = (!entries.length || year !== currentYear) && <label>{t(`Last paper dispatch number for ${currentYear}, or 0 for a new series`, `${currentYear} ପାଇଁ କାଗଜ ପଞ୍ଜିର ଶେଷ ସଂଖ୍ୟା, ନୂଆ କ୍ରମ ପାଇଁ ୦`)}<input className={fieldClass} type="text" inputMode="numeric" value={paper} onChange={event => setPaper(event.target.value)} /></label>;

  return <section className="mx-auto max-w-5xl space-y-5 p-4">
    <h1 className="text-2xl font-bold">{t("Dispatch & Letters", "ପତ୍ର ଓ ପ୍ରେରଣ ପଞ୍ଜି")}</h1>
    {uid && <details className="rounded-xl bg-white p-4 shadow-sm">
      <summary className="cursor-pointer text-xl font-semibold">{t('Number a scanned letter', 'ସ୍କାନ୍ ପତ୍ରକୁ ସଂଖ୍ୟା ଦିଅନ୍ତୁ')}</summary>
      <form className="mt-3 grid gap-3" onSubmit={event => { event.preventDefault(); void issueScan(); }}>
        <p>{t('Upload the finished letter as a PDF. The dispatch number goes above the first page, and the numbered PDF and today’s date are saved in the register.', 'ପ୍ରସ୍ତୁତ ପତ୍ରର PDF ବାଛନ୍ତୁ। ପ୍ରଥମ ପୃଷ୍ଠା ଉପରେ ପ୍ରେରଣ ସଂଖ୍ୟା ଯୋଡ଼ାଯିବ ଏବଂ ସଂଖ୍ୟା ସହ PDF ଓ ଆଜିର ତାରିଖ ପଞ୍ଜିରେ ସଂରକ୍ଷିତ ହେବ।')}</p>
        <label>{t('Scanned PDF (up to 6 MB)', 'ସ୍କାନ୍ PDF (୬ MB ପର୍ଯ୍ୟନ୍ତ)')}
          <input key={scanId} className={fieldClass} type="file" accept="application/pdf,.pdf" required disabled={busy}
            onChange={event => setScanFile(event.target.files?.[0])} />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label>{t('Letter type', 'ପତ୍ରର ପ୍ରକାର')}
            <select className={fieldClass} value={scanType} disabled={busy} onChange={event => setScanType(event.target.value as LetterDraft['type'])}>
              {letterTypes.map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
            </select>
          </label>
          <label>{t('Subject (optional)', 'ବିଷୟ (ଇଚ୍ଛାଧୀନ)')}
            <input className={fieldClass} value={scanSubject} disabled={busy} onChange={event => setScanSubject(event.target.value)} />
          </label>
          <label>{t('Recipient (optional)', 'ପ୍ରାପ୍ତକର୍ତ୍ତା (ଇଚ୍ଛାଧୀନ)')}
            <input className={fieldClass} value={scanRecipient} disabled={busy} onChange={event => setScanRecipient(event.target.value)} />
          </label>
        </div>
        {paperField}
        <button className={buttonClass + ' justify-self-start'} disabled={busy || !scanFile}>{t('Number & save PDF', 'ସଂଖ୍ୟା ଦେଇ PDF ସଂରକ୍ଷଣ କରନ୍ତୁ')}</button>
        <p role="status" className="text-sm text-slate-700">{scanNotice}</p>
      </form>
    </details>}
    <form className="grid gap-3 rounded-xl bg-white p-4 shadow-sm" onSubmit={event => event.preventDefault()}>
      <h2 className="text-xl font-semibold">{t("Format and issue a letter", "ପତ୍ର ପ୍ରସ୍ତୁତ ଓ ଜାରି କରନ୍ତୁ")}</h2>
      <label>{interfaceLanguage === 'or' ? 'ପ୍ରସ୍ତୁତ ପତ୍ର ଏଠାରେ ଲଗାନ୍ତୁ' : 'Paste your finished letter'}
        <span className="block text-sm text-slate-600">{draft.language === 'or' ? 'ଓଡ଼ିଆ ଖସଡ଼ା ଲଗାନ୍ତୁ।' : 'Paste the English draft.'}</span>
        <textarea lang={draft.language} className={fieldClass} rows={5} value={pasted} disabled={busy} onChange={event => {
        const text = event.target.value;
        setPasted(text);
        const fields = parsePastedLetter(text);
        setDraft(previous => ({ ...previous, ...fields, type: fields.subject ? classify(fields.subject) : previous.type }));
        setNotice(text.trim() ? 'Review the detected details below before issuing.' : '');
      }} /></label>
      <label>{t("Reply to a received PDF", "ପ୍ରାପ୍ତ PDF ପତ୍ରର ଉତ୍ତର")}<input className={fieldClass} type="file" accept=".pdf,application/pdf" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void readMemo(file);
      }} /></label>
      {source && <details><summary>{t("Read extracted memo text", "ପ୍ରାପ୍ତ ପତ୍ରର ପାଠ୍ୟ")}</summary><pre className="max-h-60 overflow-auto whitespace-pre-wrap">{source}</pre></details>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>{t("Type", "ପତ୍ରର ପ୍ରକାର")}<select className={fieldClass} value={draft.type} onChange={event => setDraft({ ...draft, type: event.target.value as LetterDraft['type'] })}>
          {letterTypes.filter(type => type !== 'Annexure III' && type !== 'Legal Heir Enquiry').map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
        </select></label>
        <label>{interfaceLanguage === 'or' ? 'ଖସଡ଼ାର ଭାଷା' : 'Draft language'}<select className={fieldClass} disabled={busy} value={draft.language} onChange={event => setDraft({ ...draft, language: event.target.value as LetterDraft['language'] })}>
          <option value="or">ଓଡ଼ିଆ</option><option value="en">English</option>
        </select></label>
        <label>{t("Recipient", "ପ୍ରାପ୍ତକର୍ତ୍ତା")}<textarea className={fieldClass} rows={2} value={draft.recipient} required onChange={event => setDraft({ ...draft, recipient: event.target.value })} /></label>
        {([['subject', t('Subject', 'ବିଷୟ')], ['reference', t('Incoming memo number and date', 'ପ୍ରାପ୍ତ ପତ୍ର ସଂଖ୍ୟା ଓ ତାରିଖ')], ['deadline', t('Response deadline', 'ଉତ୍ତର ଦେବାର ଶେଷ ତାରିଖ')], ['enclosure', t('Enclosures', 'ସଂଲଗ୍ନକ')]] as const).map(([key, label]) =>
          <label key={key}>{label}<input className={fieldClass} value={draft[key]} required={key === 'subject'} onChange={event => setDraft({ ...draft, [key]: event.target.value })} /></label>)}
      </div>
      {(draft.type === 'Birth enquiry' || draft.type === 'Death enquiry') && <div key={draft.type}><EnquiryTemplate
        type={draft.type}
        language={draft.language}
        disabled={busy}
        onGenerate={generated => {
          setDraft(previous => ({
            ...previous,
            ...generated,
            recipient: previous.recipient || (profile.tahasil
              ? `${previous.language === 'or' ? 'ତହସିଲଦାର' : 'Tahasildar'},\n${[profile.tahasil, profile.district].filter(Boolean).join(', ')}`
              : ''),
          }));
          setNotice('Template filled. Review the letter and add any verified findings before issuing.');
        }}
      /></div>}
      <label>{t("Letter body", "ପତ୍ରର ମୂଳ ପାଠ୍ୟ")}<textarea className={fieldClass} rows={7} value={draft.body} required onChange={event => setDraft({ ...draft, body: event.target.value })} /></label>
      <details>
        <summary>{t("Preview official letter", "ପତ୍ରର ପୂର୍ବଦୃଶ୍ୟ")}</summary>
        {letterPreview(draft, 'dispatch-draft-letter', layout, officer, '—', dispatchDate(), signed && !signatureLoading ? signature : undefined)}
        <PrintReportButton targetId="dispatch-draft-letter" language={interfaceLanguage}
          disabled={busy || !draft.body.trim() || (signed && (!signature || signatureLoading))} />
      </details>
      {uid ? <>
        {paperField}
        <p>{t("Check the letter before issuing. The register assigns its official number and date.", "ଜାରି ପୂର୍ବରୁ ପତ୍ର ଯାଞ୍ଚ କରନ୍ତୁ। ପ୍ରେରଣ ପଞ୍ଜିରୁ ସଂଖ୍ୟା ଓ ତାରିଖ ମିଳିବ।")}</p>
        {!office && <p>Set the RI office or circle in your profile to issue letters.</p>}
        <label>{t("Signature", "ସ୍ୱାକ୍ଷର")}<select className={fieldClass} disabled={busy} value={signatureLanguage}
          onChange={event => setSignatureChoice(event.target.value as LetterDraft['language'])}>
          <option value="en">{t('English', 'ଇଂରାଜୀ')}{signatures.en ? t(' (saved)', ' (ସଂରକ୍ଷିତ)') : ''}</option>
          <option value="or">{t('Odia', 'ଓଡ଼ିଆ')}{signatures.or ? t(' (saved)', ' (ସଂରକ୍ଷିତ)') : ''}</option>
        </select></label>
        {signature && !signatureLoading && <img className="max-h-24 max-w-44 object-contain" src={signature} alt="Signature selected for this letter" />}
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
          <label>{t("Signature mode", "ସ୍ୱାକ୍ଷର ବିକଳ୍ପ")}<select className={fieldClass} disabled={busy} value={signed ? 'signed' : 'unsigned'}
            onChange={event => { setSigned(event.target.value === 'signed'); }}>
            <option value="unsigned">{t("Unsigned", "ବିନା ସ୍ୱାକ୍ଷରରେ")}</option><option value="signed">{t("Signed", "ସ୍ୱାକ୍ଷର ସହିତ")}</option>
          </select></label>
          <button type="button" className={buttonClass} disabled={busy} onClick={() => void issue(signed)}>{t("Issue & Save PDF", "ଜାରି କରି PDF ସଂରକ୍ଷଣ କରନ୍ତୁ")}</button>
        </div>
      </> : <button type="button" className={buttonClass + ' justify-self-start'} onClick={() => void login().catch(error => setNotice(error.message))}>{t("Sign in with Google to issue", "ପତ୍ର ଜାରି ପାଇଁ Googleରେ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ")}</button>}
      <p role="status" className="text-sm text-slate-700">{notice}</p>
    </form>
    {issued && <section className="space-y-2 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="font-semibold">Letter {issued.number} · {issued.date}</h2><p>{issued.subject}</p>
      {issued.type === 'Legal Heir Enquiry' && issued.reference && <p>Online Certificate Application Ref. {issued.reference}</p>}
      {issued.signedAt && <p>Signed {new Date(issued.signedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>}
      {uid && <button type="button" className={buttonClass} disabled={busy} onClick={() => void openPdf(issued)}>
        {issued.pdfParts ? t('Download archived PDF', 'ସଂରକ୍ଷିତ PDF ଡାଉନଲୋଡ୍ କରନ୍ତୁ') : issued.pdfParts === 0 ? t('Retry PDF archive', 'PDF ପୁଣି ସଂରକ୍ଷଣ କରନ୍ତୁ') : t('Generate PDF from register', 'ପଞ୍ଜିରୁ PDF ପ୍ରସ୍ତୁତ କରନ୍ତୁ')}
      </button>}
      {issued.body && issued.layout && <details>
        <summary>{t('View letter', 'ପତ୍ର ଦେଖନ୍ତୁ')}</summary>
        {letterPreview(issued, 'dispatch-issued-letter', issuedLetterLayout(issued), issued.officer, String(issued.number), issued.date, archivedSignature?.entry === issued ? archivedSignature?.image : undefined)}
        {!issued.cancelledReason && <PrintReportButton targetId="dispatch-issued-letter" language={interfaceLanguage}
          disabled={Boolean(issued.signedBy && archivedSignature?.entry !== issued)} />}
      </details>}
      {!issued.cancelledReason && uid && <form className="flex flex-wrap gap-2" onSubmit={event => {
        event.preventDefault();
        if (!cancelReason.trim() || busy) return;
        setBusy(true);
        void cancelDispatch(uid, issued, cancelReason.trim()).then(() => {
          setIssued(undefined);
          setCancelReason('');
          setNotice('Letter cancelled. Its dispatch number remains in the register.');
        }).catch(error => setNotice(error.message)).finally(() => setBusy(false));
      }}><input className="rounded border p-2" aria-label={t('Cancellation reason', 'ବାତିଲର କାରଣ')} placeholder={t('Cancellation reason', 'ବାତିଲର କାରଣ')} value={cancelReason} required onChange={event => setCancelReason(event.target.value)} />
      <button className="rounded border px-3 py-2" disabled={busy}>{t("Cancel issued letter", "ଜାରି ପତ୍ର ବାତିଲ କରନ୍ତୁ")}</button></form>}
    </section>}
    <section className="space-y-3 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-xl font-semibold">{t("Dispatch register", "ପ୍ରେରଣ ପଞ୍ଜି")}</h2>
      <div className="flex flex-wrap gap-3">
        <label>{t("Year", "ବର୍ଷ")}<select className={fieldClass} value={year} onChange={event => setYear(event.target.value)}>
          {Array.from({ length: 10 }, (_, index) => String(Number(currentYear) - index)).map(option => <option key={option}>{option}</option>)}
        </select></label>
        <label>{t("Type", "ପତ୍ରର ପ୍ରକାର")}<select className={fieldClass} value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">{t("All types", "ସମସ୍ତ ପ୍ରକାର")}</option>{letterTypes.map(type => <option key={type} value={type}>{typeLabel(type)}</option>)}
        </select></label>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-left">
        <thead><tr>{[t('Number', 'ସଂଖ୍ୟା'), t('Date', 'ତାରିଖ'), t('Type', 'ପ୍ରକାର'), t('Recipient', 'ପ୍ରାପ୍ତକର୍ତ୍ତା'), t('Subject', 'ବିଷୟ'), t('Status', 'ସ୍ଥିତି')].map(label => <th key={label} className="p-2" scope="col">{label}</th>)}</tr></thead>
        <tbody>{entries.filter(entry => !filter || entry.type === filter).map(entry =>
          <tr className="border-t" key={entry.id}><td className="p-2"><button className="underline" onClick={() => { setIssued(entry); setCancelReason(''); }}>{entry.number}</button></td>
            <td>{entry.date}</td><td>{typeLabel(entry.type)}</td><td>{entry.recipient}</td><td>{entry.subject}</td><td>{entry.cancelledReason ? t('Cancelled', 'ବାତିଲ') : entry.pdfParts === 0 ? t('PDF pending', 'PDF ବାକି ଅଛି') : t('Issued', 'ଜାରି ହୋଇଛି')}</td></tr>)}</tbody>
      </table></div>
      {!entries.length && <p>{uid ? t('No letters in this year’s register.', 'ଏହି ବର୍ଷର ପଞ୍ଜିରେ ପତ୍ର ନାହିଁ।') : t('Sign in to view your register.', 'ପଞ୍ଜି ଦେଖିବା ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p>}
    </section>
  </section>;
}
