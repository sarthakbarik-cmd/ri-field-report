import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { downloadDispatchPdf, issueCaseDispatch, readCaseDispatch } from '../../services/dispatchRegister';
import type { CaseDispatchKind, DispatchEntry, LetterDraft } from '../../services/dispatchRegister';
import { readProfileSignature, signatureLanguages } from '../../services/profileSignatures';
import type { SignatureLanguage } from '../../services/profileSignatures';
import { getRIProfile } from '../../utils/storage';

export function CaseDispatchPanel({ kind, caseId, targetId, draft, blocked, beforeIssue }: {
  kind: CaseDispatchKind;
  caseId: string;
  targetId: string;
  draft: LetterDraft;
  blocked?: string;
  beforeIssue?: () => Promise<void>;
}) {
  const { user } = useAuth();
  const uid = user?.uid;
  return uid ? <div key={JSON.stringify([uid, kind, caseId])} className="print:hidden">
    <SignedCaseDispatch {...{ uid, kind, caseId, targetId, draft, blocked, beforeIssue }} />
  </div>
    : <p className="print:hidden text-sm">Sign in to sign and issue this report.</p>;
}

function SignedCaseDispatch({ uid, kind, caseId, targetId, draft, blocked, beforeIssue }: {
  uid: string; kind: CaseDispatchKind; caseId: string; targetId: string; draft: LetterDraft; blocked?: string; beforeIssue?: () => Promise<void>;
}) {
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
        profile.riName || 'Revenue Inspector', paper.trim() ? Number(paper) : null, buildPdf);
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
    <h3 className="font-semibold">Sign &amp; issue to Dispatch Register</h3>
    {checking ? <p>Checking for an issued report…</p> : issued ? <>
      <p>Office Dispatch No. <strong>{issued.number}</strong> · {issued.date}{issued.cancelledReason ? ' · Cancelled' : ''}</p>
      {issued.reference && <p>Online Certificate Application Ref. {issued.reference}</p>}
      <button type="button" className={button} disabled={busy} onClick={() => void download(issued)}>Download archived signed PDF</button>
    </> : blocked ? <p>{blocked}</p> : <>
      <div className="flex flex-wrap items-end gap-3">
        <label>Profile signature
          <select className="ml-2 rounded border p-1" disabled={busy} value={choice} onChange={event => {
            setChoice(event.target.value as SignatureLanguage);
            setImage(undefined);
          }}>
            <option value="or">Odia</option><option value="en">English</option>
          </select>
        </label>
        <button type="button" className={button} disabled={busy} onClick={() => void preview()}>Preview signature</button>
      </div>
      {image && <div className="space-y-2">
        <img src={image} alt={`${signatureLanguages[choice]} signature preview`} className="max-h-24 max-w-full object-contain" />
        <label className="block">Last paper register number for a new annual series
          <input type="number" min="0" step="1" className="ml-2 w-24 rounded border p-1" value={paper}
            placeholder="e.g. 0" disabled={busy} onChange={event => setPaper(event.target.value)} />
        </label>
        <button type="button" className={button} disabled={busy} onClick={() => void issue()}>
          {busy ? 'Preparing signed PDF…' : 'Confirm signing and issue'}
        </button>
      </div>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
