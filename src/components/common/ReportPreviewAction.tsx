import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { issueWorkspaceReport, readWorkspaceReport, watchIssuedReport, type ReportWorkspace } from '../../services/workspaceReports';
import { prepareReportPdf } from '../../utils/reportPdf';
import { openReportPdf, PrintReportButton } from './PrintReport';

export function ReportPreviewAction({ targetId, language = 'or', workspace, caseId }: {
  targetId: string; language?: 'or' | 'en'; workspace?: ReportWorkspace; caseId?: string;
}) {
  const { user } = useAuth();
  const uid = user?.uid;
  const odia = language === 'or';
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
    return prepareReportPdf(target, undefined, reportLanguage, true);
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

  const showPdf = (load: () => Promise<Blob | Uint8Array>) =>
    void openReportPdf(load).catch(failure => setNotice(failure.message));

  return <div className="space-y-2 print:hidden">
    <div className="flex flex-wrap items-center gap-2">
      {workspace && caseId ? issued && uid ? <>
        <span>{odia ? 'କ୍ରମିକ ସଂଖ୍ୟା' : 'Sl. No.'} {issued.serial}/{issued.year} · {issued.date}</span>
        <button type="button" className="rounded border px-3 py-2"
          onClick={() => showPdf(() => readWorkspaceReport(uid, workspace, caseId, issued))}>
          {odia ? 'ଜାରି PDF ଦେଖନ୍ତୁ / ପ୍ରିଣ୍ଟ' : 'Preview / Print issued PDF'}
        </button>
      </> : <>
        <button type="button" className="rounded border px-3 py-2" disabled={busy}
          onClick={() => showPdf(() => draftRenderer()())}>
          {odia ? 'ଖସଡ଼ା PDF ଦେଖନ୍ତୁ / ପ୍ରିଣ୍ଟ' : 'Preview / Print draft PDF'}
        </button>
        {uid && <button type="button" className="rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50"
          disabled={busy || !currentArchive || Boolean(currentArchive.error)} onClick={() => void issue()}>
          {odia ? 'ଜାରି କରି PDF ସଂରକ୍ଷଣ' : 'Save numbered copy for physical signature'}
        </button>}
      </> : <PrintReportButton targetId={targetId} language={language} />}
    </div>
    {(notice || currentArchive?.error) && <p role="status">{notice || currentArchive?.error}</p>}
  </div>;
}
