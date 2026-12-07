import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { readProfileSignature } from '../../services/profileSignatures';
import { issueWorkspaceReport, readWorkspaceReport, watchIssuedReport, type ReportWorkspace } from '../../services/workspaceReports';
import { prepareReportPdf } from '../../utils/reportPdf';
import { openReportPdf, PrintReportButton, ReportSignature } from './PrintReport';

export function ReportPreviewAction({ targetId, language = 'or', appliedSignature, workspace, caseId }: {
  targetId: string; language?: 'or' | 'en'; appliedSignature?: string; workspace?: ReportWorkspace; caseId?: string;
}) {
  const { user } = useAuth();
  const uid = user?.uid;
  const [mode, setMode] = useState<'unsigned' | 'applied' | 'or' | 'en'>(appliedSignature ? 'applied' : 'unsigned');
  const [loaded, setLoaded] = useState<{ uid: string; mode: 'or' | 'en'; image?: string; error?: string }>();
  const signature = uid && mode === 'applied' ? appliedSignature : uid && loaded?.uid === uid && loaded.mode === mode ? loaded.image : undefined;
  const error = uid && loaded?.uid === uid && loaded.mode === mode ? loaded.error : undefined;
  const odia = language === 'or';
  useEffect(() => {
    if (!uid || mode === 'unsigned' || mode === 'applied') return;
    let current = true;
    void readProfileSignature(uid, mode).then(image => {
      if (current) setLoaded({ uid, mode, image, error: image ? undefined : 'Save this signature in Profile Settings first.' });
    }).catch(failure => {
      if (current) setLoaded({ uid, mode, error: failure instanceof Error ? failure.message : 'Unable to load the signature.' });
    });
    return () => { current = false; };
  }, [uid, mode]);

  const reportKey = uid && workspace && caseId ? JSON.stringify([uid, workspace, caseId]) : '';
  const [archive, setArchive] = useState<{ key: string; report?: Awaited<ReturnType<typeof issueWorkspaceReport>>; error?: string }>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const currentArchive = archive?.key === reportKey ? archive : undefined;
  const issued = currentArchive?.report;
  useEffect(() => {
    if (!uid || !workspace || !caseId) return;
    return watchIssuedReport(uid, workspace, caseId, report => setArchive({ key: reportKey, report }),
      failure => setArchive({ key: reportKey, error: failure.message }));
  }, [uid, workspace, caseId, reportKey]);

  function draftRenderer() {
    const target = document.getElementById(targetId);
    if (!target) throw new Error('Open the report preview first.');
    const reportLanguage = target.lang === 'en' || target.lang === 'or' ? target.lang : language;
    return prepareReportPdf(target, signature, reportLanguage, true);
  }

  async function issue() {
    if (!uid || !workspace || !caseId || !currentArchive || currentArchive.error || issued || running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try {
      const report = await issueWorkspaceReport(uid, workspace, caseId, draftRenderer());
      setArchive({ key: reportKey, report });
    } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : 'Could not issue the report.');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const signaturePending = Boolean(uid && mode !== 'unsigned' && !signature);
  const showPdf = (load: () => Promise<Blob | Uint8Array>) =>
    void openReportPdf(load).catch(failure => setNotice(failure.message));

  return <div className="space-y-2 print:hidden">
    <div className="flex flex-wrap items-center gap-2">
      {!issued && <label>{odia ? 'ସ୍ୱାକ୍ଷର ବିକଳ୍ପ' : 'Signature mode'}
        <select value={uid ? mode : 'unsigned'} className="ml-2 rounded border p-1" onChange={event => {
          setLoaded(undefined);
          setMode(event.target.value as typeof mode);
        }}>
          <option value="unsigned">{odia ? 'ବିନା ସ୍ୱାକ୍ଷରରେ' : 'Unsigned'}</option>
          {uid && appliedSignature && <option value="applied">{odia ? 'ଏହି ରିପୋର୍ଟର ସ୍ୱାକ୍ଷର' : 'Signature saved with this report'}</option>}
          {uid && <><option value="or">{odia ? 'ଓଡ଼ିଆ ସ୍ୱାକ୍ଷର' : 'Signed · Odia'}</option>
            <option value="en">{odia ? 'ଇଂରାଜୀ ସ୍ୱାକ୍ଷର' : 'Signed · English'}</option></>}
        </select>
      </label>}
      {workspace && caseId ? issued && uid ? <>
        <span>{odia ? 'କ୍ରମିକ ସଂଖ୍ୟା' : 'Sl. No.'} {issued.serial}/{issued.year} · {issued.date}</span>
        <button type="button" className="rounded border px-3 py-2"
          onClick={() => showPdf(() => readWorkspaceReport(uid, workspace, caseId, issued))}>
          {odia ? 'ଜାରି PDF ଦେଖନ୍ତୁ / ପ୍ରିଣ୍ଟ' : 'Preview / Print issued PDF'}
        </button>
      </> : <>
        <button type="button" className="rounded border px-3 py-2" disabled={busy || signaturePending}
          onClick={() => showPdf(() => draftRenderer()())}>
          {odia ? 'ଖସଡ଼ା PDF ଦେଖନ୍ତୁ / ପ୍ରିଣ୍ଟ' : 'Preview / Print draft PDF'}
        </button>
        {uid && <button type="button" className="rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50"
          disabled={busy || signaturePending || !currentArchive || Boolean(currentArchive.error)} onClick={() => void issue()}>
          {odia ? 'ଜାରି କରି PDF ସଂରକ୍ଷଣ' : 'Issue numbered PDF'}
        </button>}
      </> : <PrintReportButton targetId={targetId} language={language} disabled={signaturePending} />}
    </div>
    {(notice || currentArchive?.error) && <p role="status">{notice || currentArchive?.error}</p>}
    {error && <p role="alert">{error}</p>}
    <ReportSignature targetId={targetId} signature={signature} />
  </div>;
}
