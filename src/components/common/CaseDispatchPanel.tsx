import { odiaProfileLabels } from '../../utils/profileOdia';
import { renderOfflineReportPdf } from '../../utils/offlineReportPdf';
import { prepareReportPdf } from '../../utils/reportPdf';
import type { LegalHeirEnquiryCase } from '../../types';
import { printReport, printReportPdf, PrintReportButton } from './PrintReport';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { downloadDispatchPdf, issueCaseDispatch, parseDispatchStart, readCaseDispatch, readDispatchPdf, readFiledDispatchPdf, readLegalDispatchPreview, updateCaseDispatchReport, uploadDispatchPdf } from '../../services/dispatchRegister';
import type { CaseDispatchKind, DispatchEntry, LetterDraft } from '../../services/dispatchRegister';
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
    : <div className="space-y-2 print:hidden">
      <p className="text-sm">{(language === 'or' ? odia : english).signIn}</p>
      <PrintReportButton targetId={targetId} language={language} />
    </div>;
}

function SignedCaseDispatch({ uid, kind, caseId, targetId, draft, language, blocked, beforeIssue, onHtmlPreview, legalReport }: {
  uid: string; kind: CaseDispatchKind; caseId: string; targetId: string; draft: LetterDraft; language: SignatureLanguage; blocked?: string; beforeIssue?: () => Promise<void>;
  legalReport?: LegalHeirEnquiryCase;
  onHtmlPreview?: (value: CaseReportPreview) => void;
}) {
  const odiaUi = language === 'or';
  const labels = odiaUi ? odia : english;
  const [paper, setPaper] = useState('');
  const [issued, setIssued] = useState<DispatchEntry>();
  const [archivedPreview, setArchivedPreview] = useState<CaseReportPreview>();
  const [previewLoading, setPreviewLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const running = useRef(false);
  const { driveSession } = useAuth();
  const driveAccount = driveSession?.account;
  const editableLegalDraft = kind === 'legal-heir' && Boolean(legalReport) && issued?.filingStatus === 'draft' && !issued.cancelledReason;
  const drivePending = Boolean(issued?.driveArchive && !issued.driveArchive.url);

  async function retryDrive() {
    if (!issued || running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      setIssued(await uploadDispatchPdf(uid, issued, driveSession?.connection));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  useEffect(() => {
    let active = true;
    readCaseDispatch(uid, kind, caseId).then(row => {
      if (active) setIssued(row);
    }).catch(error => { if (active) setNotice(error.message); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [uid, kind, caseId]);

  useEffect(() => {
    if (!onHtmlPreview || !issued || kind === 'legal-heir') return;
    let active = true;
    setPreviewLoading(true);
    void readLegalDispatchPreview(uid, issued)
      .then(value => { if (active) setArchivedPreview(value); })
      .catch(error => { if (active) setNotice(error.message); })
      .finally(() => { if (active) setPreviewLoading(false); });
    return () => { active = false; };
  }, [uid, issued, onHtmlPreview, kind]);

  useEffect(() => {
    onHtmlPreview?.(issued ? (kind === 'legal-heir' ? { issued: editableLegalDraft ? issued : undefined } : { ...archivedPreview, issued }) : {});
  }, [onHtmlPreview, issued, archivedPreview, kind, editableLegalDraft]);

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

  async function previewPdf(currentCase = false) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      // The current report (before issue, or the latest case edits) always uses the browser's own print: instant, real text.
      if (currentCase || !issued) {
        await printReport(targetId);
        return;
      }
      await printReportPdf(async () => {
        if (issued && !currentCase && !editableLegalDraft) return readDispatchPdf(uid, issued);

        const target = document.getElementById(targetId);
        if (!target) throw new Error('Open the report preview first.');
        if (editableLegalDraft && issued && legalReport && !currentCase) {
          if (blocked) throw new Error(blocked);
          const pdf = await prepareReportPdf(target, undefined, draft.language)(issued.number, issued.date);
          await beforeIssue?.();
          setIssued(await updateCaseDispatchReport(uid, issued, kind, caseId, pdf, legalReport));
          return pdf;
        }
        return kind === 'offline-correction' ? renderOfflineReportPdf(target, issued?.number, issued?.date)
          : prepareReportPdf(target, undefined, draft.language)();
      });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open the PDF.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  async function saveUpdatedReport() {
    if (!issued || blocked || running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      const target = document.getElementById(targetId);
      if (!target) throw new Error('Open the report preview first.');
      const pdf = kind === 'offline-correction'
        ? await renderOfflineReportPdf(target, issued.number, issued.date)
        : await prepareReportPdf(target, undefined, draft.language)(issued.number, issued.date);
      await beforeIssue?.();
      const updated = await updateCaseDispatchReport(uid, issued, kind, caseId, pdf, legalReport);
      setIssued(updated);
      setNotice(updated.revision ? 'Updated report saved. Open Dispatch to sign and replace the Drive copy.' : 'Updated numbered report saved.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to update the report.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function generate() {
    if (running.current || blocked) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      const previous = await readCaseDispatch(uid, kind, caseId);
      if (previous) { setIssued(previous); return; }
      const target = document.getElementById(targetId);
      if (!target) throw new Error('Open the report preview first.');
      const reportSnapshot = kind === 'offline-correction' ? target.cloneNode(true) as HTMLElement : target;
      const buildPdf = kind === 'offline-correction'
        ? (number: number, date: string) => renderOfflineReportPdf(reportSnapshot, number, date)
        : prepareReportPdf(target, undefined, draft.language);
      const profile = getRIProfile();
      const office = profile.officeName || profile.riCircle;
      if (!profile.tahasil?.trim()) throw new Error('Select your Tahasil in Profile Settings.');
      const letter = { ...draft, recipient: draft.language === 'or' ? `ମାନନୀୟ ଶ୍ରୀଯୁକ୍ତ ତହସିଲଦାର, ${odiaProfileLabels(profile).tahasil}` : `The Tahasildar, ${profile.tahasil.trim()}` };
      if (!office) throw new Error('Set your RI office or circle in Profile Settings.');
      await beforeIssue?.();
      const legalPreview = legalReport ? {
        report: JSON.parse(JSON.stringify(legalReport)) as LegalHeirEnquiryCase,
      } : undefined;
      const row = await issueCaseDispatch(uid, kind, caseId, letter, office,
        profile.riName || 'Revenue Inspector', parseDispatchStart(paper), buildPdf, false, legalPreview);
      setIssued(row);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to generate this report.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  const button = 'rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50';
  return <div className="space-y-3 text-sm print:hidden">
    {!checking && drivePending && !issued?.filingStatus && <div className="flex flex-wrap items-center gap-2">
      {!driveAccount && <p>{odiaUi ? 'ପ୍ରୋଫାଇଲରେ Google Drive ଯୋଡ଼ନ୍ତୁ।' : 'Connect Google Drive in Profile Settings.'}</p>}
      {drivePending && <span>{odiaUi ? 'ପ୍ରେରଣ ସଂଖ୍ୟା ଜାରି ହୋଇଛି। Drive ଅପଲୋଡ୍ ବାକି ଅଛି।' : 'Dispatch number assigned. Drive upload pending.'}</span>}
      {drivePending && <button type="button" className={button} disabled={busy || !driveAccount} onClick={() => void retryDrive()}>
        {odiaUi ? 'Drive ଅପଲୋଡ୍ ପୁଣି କରନ୍ତୁ' : 'Retry Drive upload'}
      </button>}
    </div>}
    {checking ? <p>{labels.checking}</p> : issued ? <>
      <p>{labels.number} <strong>{odiaUi ? toOdiaNumber(issued.number) : issued.number}</strong> · {odiaUi ? toOdiaNumber(issued.date) : issued.date}{issued.cancelledReason && ` · ${labels.cancelled}`}</p>
      {(issued.filingStatus || issued.driveArchive?.url) && <a className={button} href={`?dispatchYear=${issued.date.slice(0, 4)}&dispatchNumber=${issued.number}#dispatch`}>
        {odiaUi ? 'ପ୍ରେରଣ ପଞ୍ଜି ଖୋଲନ୍ତୁ' : 'Open in Dispatch'}
      </a>}
      {issued.reference && <p>{labels.reference} {issued.reference}</p>}
      <div className="flex flex-wrap gap-2">
        {issued.driveArchive?.url ? <button className={button} type="button" disabled={busy}
          onClick={() => void printReportPdf(() => readFiledDispatchPdf(issued, driveSession?.connection)).catch(error => setNotice(error.message))}>
          {odiaUi ? 'ଜାରି PDF ପ୍ରିଣ୍ଟ' : 'Print filed PDF'}
        </button> : !editableLegalDraft && <button className={button} type="button" disabled={busy} onClick={() => void downloadArchive()}>
          {odiaUi ? 'ସଂରକ୍ଷିତ PDF ଡାଉନଲୋଡ୍ କରନ୍ତୁ' : 'Download archived PDF'}
        </button>}
        {!issued.driveArchive?.url && Boolean(issued.pdfParts) && <button
          className={button} type="button" disabled={busy} onClick={() => void previewPdf()}>
          {odiaUi ? 'ଜାରି PDF ଦେଖନ୍ତୁ / ପ୍ରିଣ୍ଟ' : (issued.filingStatus === 'draft' ? 'Print numbered draft' : 'Print issued PDF')}
        </button>}
        {!issued.cancelledReason && (issued.filingStatus === 'draft' || issued.driveArchive?.url) &&
          issued.revision?.status !== 'signed' && <button className={button} type="button" disabled={busy || Boolean(blocked)}
            onClick={() => void saveUpdatedReport()}>Save / Update report</button>}
        {issued.revision?.status === 'signed' && <p>Drive replacement pending. Open Dispatch to retry.</p>}
        {!editableLegalDraft && <button className={button} type="button" disabled={busy}
          onClick={() => void previewPdf(true)}>
          {odiaUi ? 'ବର୍ତ୍ତମାନ ଖସଡ଼ା ଦେଖନ୍ତୁ' : 'Print current case edits'}
        </button>}
        {editableLegalDraft && <p className="basis-full">
          {odiaUi ? 'ଖସଡ଼ା ପ୍ରିଣ୍ଟ କଲେ ସଂଶୋଧନ ସଂରକ୍ଷିତ ହେବ ।' : 'Opening the numbered draft saves the latest case details under the same number.'}
        </p>}
        {!editableLegalDraft && !archivedPreview && !previewLoading && <p className="basis-full">
          {odiaUi ? 'ଜାରି ହୋଇଥିବା ପ୍ରତି ପାଇଁ ସଂରକ୍ଷିତ PDF ବ୍ୟବହାର କରନ୍ତୁ।' : 'Use the archived PDF for the issued copy.'}
        </p>}
      </div>
    </> : <>
      <div className="flex flex-wrap items-end gap-3">
        {!blocked && <label>{labels.paper}
          <input type="text" inputMode="numeric" className="ml-2 w-20 rounded border p-1" value={paper}
            placeholder={odiaUi ? '୦' : '0'} disabled={busy} onChange={event => setPaper(event.target.value)} />
        </label>}
        <button type="button" className={button} disabled={busy}
          onClick={() => void previewPdf()}>{odiaUi ? 'ଖସଡ଼ା PDF ଦେଖନ୍ତୁ / ପ୍ରିଣ୍ଟ' : 'Print draft PDF'}</button>
        <button type="button" className={button} disabled={busy || Boolean(blocked)} onClick={() => void generate()}>
          {odiaUi ? 'ସଂଖ୍ୟା ସହ ଖସଡ଼ା ସଂରକ୍ଷଣ' : 'Save numbered draft to Dispatch'}
        </button>
      </div>
      <p>{odiaUi ? 'ମୁଦ୍ରିତ ଖସଡ଼ାରେ ହାତରେ ସ୍ୱାକ୍ଷର କରନ୍ତୁ ।' : 'Print the numbered draft for physical signature and file it in Dispatch.'}</p>
      {blocked && <p>{blocked}</p>}
    </>}
    {notice && <p role="status">{notice}</p>}

  </div>;
}
