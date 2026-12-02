import type { LegalHeirEnquiryCase } from '../../types';
import { GeneratedPdf, pdfBlob } from './GeneratedPdf';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { downloadDispatchPdf, issueCaseDispatch, parseDispatchStart, readCaseDispatch, readLegalDispatchPreview, readDispatchPdf } from '../../services/dispatchRegister';
import type { CaseDispatchKind, DispatchEntry, LetterDraft } from '../../services/dispatchRegister';
import { readProfileSignature, signatureLanguages } from '../../services/profileSignatures';
import type { SignatureLanguage } from '../../services/profileSignatures';
import { toOdiaNumber } from '../../utils/successionCalculator';
import { getRIProfile } from '../../utils/storage';

const odia = {
  signIn: 'ଏହି ରିପୋର୍ଟରେ ସ୍ୱାକ୍ଷର କରି ଜାରି କରିବା ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।',
  title: 'ସ୍ୱାକ୍ଷର କରି ପ୍ରେରଣ ପଞ୍ଜିରେ ଜାରି କରନ୍ତୁ',
  checking: 'ଜାରି ହୋଇଥିବା ରିପୋର୍ଟ ଖୋଜା ଚାଲିଛି…',
  number: 'କାର୍ଯ୍ୟାଳୟ ପ୍ରେରଣ ସଂଖ୍ୟା',
  reference: 'ଅନଲାଇନ୍ ପ୍ରମାଣପତ୍ର ଆବେଦନ ସନ୍ଦର୍ଭ ସଂଖ୍ୟା',
  cancelled: 'ବାତିଲ',
  download: 'ସଂରକ୍ଷିତ ସ୍ୱାକ୍ଷରିତ PDF ଡାଉନଲୋଡ୍ କରନ୍ତୁ',
  signature: 'ପ୍ରୋଫାଇଲରେ ସଂରକ୍ଷିତ ସ୍ୱାକ୍ଷର',
  preview: 'ସ୍ୱାକ୍ଷର ଦେଖନ୍ତୁ',
  paper: 'ନୂଆ ବାର୍ଷିକ କ୍ରମ ପାଇଁ କାଗଜ ପ୍ରେରଣ ପଞ୍ଜିର ଶେଷ ସଂଖ୍ୟା',
  preparing: 'ସ୍ୱାକ୍ଷରିତ PDF ପ୍ରସ୍ତୁତ ହେଉଛି…',
  confirm: 'ସ୍ୱାକ୍ଷର ନିଶ୍ଚିତ କରି ଜାରି କରନ୍ତୁ',
};

const english: Record<keyof typeof odia, string> = {
  signIn: 'Sign in to sign and issue this report.',
  title: 'Sign & issue to Dispatch Register',
  checking: 'Checking for an issued report…',
  number: 'Office Dispatch No.',
  reference: 'Online Certificate Application Ref.',
  cancelled: 'Cancelled',
  download: 'Download archived signed PDF',
  signature: 'Profile signature',
  preview: 'Preview signature',
  paper: 'Last paper register number for a new annual series',
  preparing: 'Preparing signed PDF…',
  confirm: 'Confirm signing and issue',
};

export type CaseReportPreview = { issued?: DispatchEntry; signature?: string; report?: LegalHeirEnquiryCase };

export function CaseDispatchPanel({ kind, caseId, targetId, draft, language, blocked, beforeIssue, onHtmlPreview, legalReport }: {
  kind: CaseDispatchKind;
  caseId: string;
  targetId: string;
  draft: LetterDraft;
  language: SignatureLanguage;
  blocked?: string;
  beforeIssue?: () => Promise<void>;
  legalReport?: LegalHeirEnquiryCase;
  onHtmlPreview?: (value: CaseReportPreview) => void;
}) {
  const { user } = useAuth();
  const uid = user?.uid;
  return uid ? <div key={JSON.stringify([uid, kind, caseId])} className="print:hidden">
    <SignedCaseDispatch {...{ uid, kind, caseId, targetId, draft, language, blocked, beforeIssue, onHtmlPreview, legalReport }} />
  </div>
    : <p className="print:hidden text-sm">{(language === 'or' ? odia : english).signIn}</p>;
}

function SignedCaseDispatch({ uid, kind, caseId, targetId, draft, language, blocked, beforeIssue, onHtmlPreview, legalReport }: {
  uid: string; kind: CaseDispatchKind; caseId: string; targetId: string; draft: LetterDraft; language: SignatureLanguage; blocked?: string; beforeIssue?: () => Promise<void>;
  legalReport?: LegalHeirEnquiryCase;
  onHtmlPreview?: (value: CaseReportPreview) => void;
}) {
  const odiaUi = language === 'or';
  const labels = odiaUi ? odia : english;
  const [choice, setChoice] = useState<SignatureLanguage>(draft.language);
  const [image, setImage] = useState<string>();
  const [signed, setSigned] = useState(false);
  const [pdf, setPdf] = useState<Blob>();
  const [paper, setPaper] = useState('');
  const [issued, setIssued] = useState<DispatchEntry>();
  const [archivedPreview, setArchivedPreview] = useState<CaseReportPreview>();
  const [previewLoading, setPreviewLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const running = useRef(false);

  useEffect(() => {
    let active = true;
    readCaseDispatch(uid, kind, caseId).then(row => {
      if (active) setIssued(row);
    }).catch(error => { if (active) setNotice(error.message); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [uid, kind, caseId]);

  useEffect(() => {
    let active = true;
    if (!signed || issued) { setImage(undefined); return; }
    setImage(undefined);
    void readProfileSignature(uid, choice).then(signature => {
      if (!active) return;
      setImage(signature);
      if (!signature) setNotice(`Save your ${signatureLanguages[choice]} signature in Profile Settings first.`);
    }).catch(error => { if (active) setNotice(error.message); });
    return () => { active = false; };
  }, [signed, choice, uid, issued]);

  useEffect(() => {
    if (!issued || onHtmlPreview) return;
    let active = true;
    setPdf(undefined);
    void readDispatchPdf(uid, issued).then(blob => { if (active) setPdf(blob); })
      .catch(error => { if (active) setNotice(error.message); });
    return () => { active = false; };
  }, [uid, issued, onHtmlPreview]);

  useEffect(() => {
    if (!onHtmlPreview || !issued) return;
    let active = true;
    setPreviewLoading(true);
    void readLegalDispatchPreview(uid, issued)
      .then(value => { if (active) setArchivedPreview(value); })
      .catch(error => { if (active) setNotice(error.message); })
      .finally(() => { if (active) setPreviewLoading(false); });
    return () => { active = false; };
  }, [uid, issued, onHtmlPreview]);

  useEffect(() => {
    onHtmlPreview?.(issued ? { ...archivedPreview, issued } : { signature: signed ? image : undefined });
  }, [onHtmlPreview, issued, archivedPreview, signed, image]);

  useEffect(() => () => onHtmlPreview?.({}), [onHtmlPreview]);

  async function downloadArchive() {
    if (!issued || running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      await downloadDispatchPdf(uid, issued);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to download the archived PDF.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  async function printHtml() {
    await document.fonts.ready;
    const signature = document.getElementById(targetId)?.querySelector<HTMLImageElement>('[data-ri-signature-slot] img');
    if (signature) await signature.decode().catch(() => undefined);
    window.print();
  }

  async function generate(issue: boolean) {
    if (running.current || (signed && !image) || (issue && blocked)) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      if (issue) {
        const previous = await readCaseDispatch(uid, kind, caseId);
        if (previous) { setIssued(previous); return; }
      }
      const target = document.getElementById(targetId);
      if (!target) throw new Error('Open the report preview first.');
      const { prepareReportPdf } = await import('../../utils/reportPdf');
      const buildPdf = prepareReportPdf(target, signed ? image : undefined, draft.language);
      if (!issue) {
        setPdf(pdfBlob(await buildPdf()));
        return;
      }
      const profile = getRIProfile();
      const office = profile.officeName || profile.riCircle;
      if (!office) throw new Error('Set your RI office or circle in Profile Settings.');
      await beforeIssue?.();
      const legalPreview = legalReport ? {
        report: JSON.parse(JSON.stringify(legalReport)) as LegalHeirEnquiryCase,
        ...(signed && image ? { signature: image } : {}),
      } : undefined;
      setIssued(await issueCaseDispatch(uid, kind, caseId, draft, office,
        profile.riName || 'Revenue Inspector', parseDispatchStart(paper), buildPdf, signed, legalPreview));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to generate this report.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  const button = 'rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50';
  return <div className="space-y-3 text-sm print:hidden">
    {checking ? <p>{labels.checking}</p> : issued ? <>
      <p>{labels.number} <strong>{odiaUi ? toOdiaNumber(issued.number) : issued.number}</strong> · {odiaUi ? toOdiaNumber(issued.date) : issued.date}{issued.cancelledReason && ` · ${labels.cancelled}`}</p>
      {issued.reference && <p>{labels.reference} {issued.reference}</p>}
      {onHtmlPreview ? <div className="flex flex-wrap gap-2">
        <button className={button} type="button" disabled={busy} onClick={() => void downloadArchive()}>
          {odiaUi ? 'ସଂରକ୍ଷିତ PDF ଡାଉନଲୋଡ୍ କରନ୍ତୁ' : 'Download archived PDF'}
        </button>
        {archivedPreview && !previewLoading && !issued.cancelledReason && <button className={button} type="button" onClick={() => void printHtml()}>
          {odiaUi ? 'ପ୍ରିଣ୍ଟ କରନ୍ତୁ' : 'Print report'}
        </button>}
        {!archivedPreview && !previewLoading && <p className="basis-full">
          {odiaUi ? 'ଜାରି ହୋଇଥିବା ପ୍ରତି ପାଇଁ ସଂରକ୍ଷିତ PDF ବ୍ୟବହାର କରନ୍ତୁ।' : 'Use the archived PDF for the issued copy.'}
        </p>}
      </div> : <>
      {!pdf && !notice && <p>{odiaUi ? 'PDF ଖୋଲାଯାଉଛି…' : 'Loading archived PDF…'}</p>}
      {!pdf && notice && <button className={button} type="button" onClick={() => { setNotice(''); setIssued({ ...issued }); }}>Retry PDF preview</button>}
      </>}
    </> : <>
      <div className="flex flex-wrap items-end gap-3">
        <label>{odiaUi ? 'ସ୍ୱାକ୍ଷର ବିକଳ୍ପ' : 'Signature mode'}
          <select className="ml-2 rounded border p-1" disabled={busy} value={signed ? 'signed' : 'unsigned'}
            onChange={event => { setNotice(''); setImage(undefined); setPdf(undefined); setSigned(event.target.value === 'signed'); }}>
            <option value="unsigned">{odiaUi ? 'ବିନା ସ୍ୱାକ୍ଷରରେ' : 'Unsigned'}</option>
            <option value="signed">{odiaUi ? 'ସ୍ୱାକ୍ଷର ସହିତ' : 'Signed'}</option>
          </select>
        </label>
        {signed && <label>{labels.signature}
          <select className="ml-2 rounded border p-1" disabled={busy} value={choice} onChange={event => {
            setNotice('');
            setImage(undefined);
            setPdf(undefined);
            setChoice(event.target.value as SignatureLanguage);
          }}>
            <option value="or">{odiaUi ? 'ଓଡ଼ିଆ' : 'Odia'}</option><option value="en">{odiaUi ? 'ଇଂରାଜୀ' : 'English'}</option>
          </select>
        </label>}
        {!onHtmlPreview && signed && image && <img src={image} alt={labels.preview} className="max-h-12 max-w-36 object-contain" />}
        {!blocked && <label>{labels.paper}
          <input type="text" inputMode="numeric" className="ml-2 w-20 rounded border p-1" value={paper}
            placeholder={odiaUi ? '୦' : '0'} disabled={busy} onChange={event => setPaper(event.target.value)} />
        </label>}
        <button type="button" className={button} disabled={busy || (signed && !image)} onClick={() => void (onHtmlPreview ? printHtml() : generate(false))}>
          {onHtmlPreview ? (odiaUi ? 'ଖସଡ଼ା ପ୍ରିଣ୍ଟ କରନ୍ତୁ' : 'Print draft') : busy ? labels.preparing : odiaUi ? 'PDF ପୂର୍ବଦୃଶ୍ୟ' : 'Preview PDF'}
        </button>
        <button type="button" className={button} disabled={busy || Boolean(blocked) || (signed && !image)} onClick={() => void generate(true)}>
          {onHtmlPreview ? (signed
            ? (odiaUi ? 'ସ୍ୱାକ୍ଷର ସହ ଜାରି କରି PDF ସଂରକ୍ଷଣ କରନ୍ତୁ' : 'Issue signed & save PDF')
            : (odiaUi ? 'ବିନା ସ୍ୱାକ୍ଷରରେ ଜାରି କରି PDF ସଂରକ୍ଷଣ କରନ୍ତୁ' : 'Issue unsigned & save PDF')) : odiaUi ? 'ଜାରି କରି PDF ଦେଖନ୍ତୁ' : 'Issue & Preview PDF'}
        </button>
      </div>
      {onHtmlPreview && <p>{odiaUi
        ? 'ଜାରି କଲେ ପରବର୍ତ୍ତୀ ପ୍ରେରଣ ସଂଖ୍ୟା ମିଳିବ ଓ PDF ପଞ୍ଜିରେ ସଂରକ୍ଷିତ ହେବ। ଖସଡ଼ା ପ୍ରିଣ୍ଟ ପାଇଁ ପ୍ରେରଣ ସଂଖ୍ୟା ଲାଗେ ନାହିଁ।'
        : 'Issuing assigns the next dispatch number and saves the PDF in the register. Printing a draft uses no dispatch number.'}</p>}
      {blocked && <p>{blocked}</p>}
    </>}
    {notice && <p role="status">{notice}</p>}
    {pdf && <div data-final-pdf><GeneratedPdf pdf={pdf} language={language}
      filename={issued ? `Letter-${issued.date.slice(0, 4)}-${issued.number}.pdf` : 'Report-preview.pdf'} /></div>}
  </div>;
}
