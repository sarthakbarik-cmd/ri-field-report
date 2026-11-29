import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { downloadDispatchPdf, issueCaseDispatch, parseDispatchStart, readCaseDispatch } from '../../services/dispatchRegister';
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

export function CaseDispatchPanel({ kind, caseId, targetId, draft, language, blocked, beforeIssue }: {
  kind: CaseDispatchKind;
  caseId: string;
  targetId: string;
  draft: LetterDraft;
  language: SignatureLanguage;
  blocked?: string;
  beforeIssue?: () => Promise<void>;
}) {
  const { user } = useAuth();
  const uid = user?.uid;
  return uid ? <div key={JSON.stringify([uid, kind, caseId])} className="print:hidden">
    <SignedCaseDispatch {...{ uid, kind, caseId, targetId, draft, language, blocked, beforeIssue }} />
  </div>
    : <p className="print:hidden text-sm">{(language === 'or' ? odia : english).signIn}</p>;
}

function SignedCaseDispatch({ uid, kind, caseId, targetId, draft, language, blocked, beforeIssue }: {
  uid: string; kind: CaseDispatchKind; caseId: string; targetId: string; draft: LetterDraft; language: SignatureLanguage; blocked?: string; beforeIssue?: () => Promise<void>;
}) {
  const odiaUi = language === 'or';
  const labels = odiaUi ? odia : english;
  const [choice, setChoice] = useState<SignatureLanguage>(draft.language);
  const [image, setImage] = useState<string>();
  const [paper, setPaper] = useState('');
  const [issued, setIssued] = useState<DispatchEntry>();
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

  async function preview() {
    setBusy(true);
    setNotice('');
    try {
      const signature = await readProfileSignature(uid, choice);
      if (!signature) throw new Error(`Save your ${signatureLanguages[choice]} signature in Profile Settings first.`);
      setImage(signature);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to load the signature.');
    } finally {
      setBusy(false);
    }
  }

  async function issue() {
    if (!image || blocked || running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      const previous = await readCaseDispatch(uid, kind, caseId);
      if (previous) {
        setIssued(previous);
        return;
      }
      const profile = getRIProfile();
      const office = profile.officeName || profile.riCircle;
      if (!office) throw new Error('Set your RI office or circle in Profile Settings.');
      const target = document.getElementById(targetId);
      if (!target) throw new Error('Open the report preview first.');
      const { prepareSignedCasePdf } = await import('../../utils/signedCasePdf');
      const buildPdf = await prepareSignedCasePdf(target, image);
      await beforeIssue?.();
      const row = await issueCaseDispatch(uid, kind, caseId, draft, office,
        profile.riName || 'Revenue Inspector', parseDispatchStart(paper), buildPdf);
      setIssued(row);
      setImage(undefined);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to issue this report.');
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  async function download(row: DispatchEntry) {
    setBusy(true);
    setNotice('');
    try {
      await downloadDispatchPdf(uid, row);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Unable to download the archived report.');
    } finally {
      setBusy(false);
    }
  }

  const button = 'rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50';
  return <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm print:hidden">
    <h3 className="font-semibold">{labels.title}</h3>
    {checking ? <p>{labels.checking}</p> : issued ? <>
      <p>{labels.number} <strong>{odiaUi ? toOdiaNumber(issued.number) : issued.number}</strong> · {odiaUi ? toOdiaNumber(issued.date) : issued.date}{issued.cancelledReason && ` · ${labels.cancelled}`}</p>
      {issued.reference && <p>{labels.reference} {issued.reference}</p>}
      <button type="button" className={button} disabled={busy} onClick={() => void download(issued)}>{labels.download}</button>
    </> : blocked ? <p>{blocked}</p> : <>
      <div className="flex flex-wrap items-end gap-3">
        <label>{labels.signature}
          <select className="ml-2 rounded border p-1" disabled={busy} value={choice} onChange={event => {
            setChoice(event.target.value as SignatureLanguage);
            setImage(undefined);
          }}>
            <option value="or">{odiaUi ? 'ଓଡ଼ିଆ' : 'Odia'}</option><option value="en">{odiaUi ? 'ଇଂରାଜୀ' : 'English'}</option>
          </select>
        </label>
        <button type="button" className={button} disabled={busy} onClick={() => void preview()}>{labels.preview}</button>
      </div>
      {image && <div className="space-y-2">
        <img src={image} alt={labels.preview} className="max-h-24 max-w-full object-contain" />
        <label className="block">{labels.paper}
          <input type="text" inputMode="numeric" className="ml-2 w-24 rounded border p-1" value={paper}
            placeholder={odiaUi ? '୦' : '0'} disabled={busy} onChange={event => setPaper(event.target.value)} />
        </label>
        <button type="button" className={button} disabled={busy} onClick={() => void issue()}>
          {busy ? labels.preparing : labels.confirm}
        </button>
      </div>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
