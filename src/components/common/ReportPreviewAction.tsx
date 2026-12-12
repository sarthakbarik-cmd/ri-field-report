import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { dispatchDate, parseDispatchStart, type DispatchEntry } from '../../services/dispatchRegister';
import {
  issueSnapshotReport, latestRevision, LOCKED_REPORTS, openSnapshotRevision, readSnapshot,
  saveSnapshotRevision, watchIssuedSnapshotReport,
} from '../../services/issuedReports';
import { readWorkspaceReport, watchIssuedReport, type ReportWorkspace } from '../../services/workspaceReports';
import { getRIProfile } from '../../utils/storage';
import {
  captureReportPage, displayDate, printLiveReport, printSnapshot, reportText, snapshotText, withIssueLine, type IssueMark,
} from '../../utils/reportSnapshot';
import { printReportPdf } from './PrintReport';

type LegacyReport = { serial: number; year: string; date: string; pdfParts: number };
type IssuedState = { key: string; entry?: DispatchEntry; legacy?: LegacyReport; loaded: { entry: boolean; legacy: boolean }; error?: string };

const workspaceLabels: Record<ReportWorkspace, { en: string; or: string }> = {
  'farmer-verification': { en: 'PPAS field report', or: 'PPAS କ୍ଷେତ୍ର ତଦନ୍ତ ରିପୋର୍ଟ' },
  'column-2-camp': { en: 'Column 2 camp report', or: 'ସ୍ତମ୍ଭ ୨ କ୍ୟାମ୍ପ ରିପୋର୍ଟ' },
  'house-damage': { en: 'House damage report', or: 'ଗୃହ କ୍ଷତି ରିପୋର୍ଟ' },
  'lrms-enquiry': { en: 'LRMS enquiry report', or: 'LRMS ତଦନ୍ତ ରିପୋର୍ଟ' },
};

/** The Dispatch entry of a workspace report (and any report issued before Dispatch numbering). */
export function useIssuedReport(workspace?: ReportWorkspace, caseId?: string) {
  const { user } = useAuth();
  const uid = user?.uid;
  const key = uid && workspace && caseId ? JSON.stringify([uid, workspace, caseId]) : '';
  const [state, setState] = useState<IssuedState>();
  useEffect(() => {
    if (!uid || !workspace || !caseId) return;
    const update = (change: (current: IssuedState) => IssuedState) => setState(current =>
      change(current?.key === key ? current : { key, loaded: { entry: false, legacy: false } }));
    const fail = (failure: Error) => update(current => ({ ...current, error: failure.message }));
    const stopEntry = watchIssuedSnapshotReport(uid, workspace, caseId,
      entry => update(current => ({ ...current, entry, loaded: { ...current.loaded, entry: true } })), fail);
    const stopLegacy = watchIssuedReport(uid, workspace, caseId,
      legacy => update(current => ({ ...current, legacy, loaded: { ...current.loaded, legacy: true } })), fail);
    return () => { stopEntry(); stopLegacy(); };
  }, [uid, workspace, caseId, key]);
  const current = state?.key === key ? state : undefined;
  const entry = current?.entry && !current.entry.cancelledReason ? current.entry : undefined;
  const locked = Boolean(workspace && LOCKED_REPORTS.has(workspace) && entry && !entry.revisionOpen);
  return {
    uid, entry, legacy: current?.legacy, error: current?.error, locked,
    loaded: Boolean(current?.loaded.entry && current.loaded.legacy),
  };
}

export function ReportPreviewAction({ targetId, language = 'or', workspace, caseId, subject }: {
  targetId: string; language?: 'or' | 'en'; workspace?: ReportWorkspace; caseId?: string; subject?: string;
}) {
  const { uid, entry, legacy, error, loaded } = useIssuedReport(workspace, caseId);
  const odia = language === 'or';
  const t = (en: string, or: string) => odia ? or : en;
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [paper, setPaper] = useState('');
  const running = useRef(false);
  const lockable = Boolean(workspace && LOCKED_REPORTS.has(workspace));
  const latest = entry ? latestRevision(entry) : undefined;

  function reportLanguage(): 'en' | 'or' {
    const lang = document.getElementById(targetId)?.lang;
    return lang === 'en' || lang === 'or' ? lang : language;
  }
  function mark(rev = latest?.rev, date = latest?.date ?? entry?.date ?? ''): IssueMark | undefined {
    return entry ? { number: entry.number, date, rev: rev || undefined, language: reportLanguage() } : undefined;
  }
  const numberText = (rev?: number) => entry ? `${t('No.', 'ସଂଖ୍ୟା')} ${entry.number}${rev ? ` (Rev. ${rev})` : ''}` : '';

  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setNotice('');
    try { await task(); } catch (failure) {
      setNotice(failure instanceof Error ? failure.message : t('Something went wrong.', 'କିଛି ତ୍ରୁଟି ହେଲା।'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const target = () => {
    const element = document.getElementById(targetId);
    if (!element) throw new Error(t('Open the report preview first.', 'ପ୍ରଥମେ ରିପୋର୍ଟ ଖୋଲନ୍ତୁ।'));
    return element;
  };

  const issue = () => run(async () => {
    if (!uid || !workspace || !caseId) return;
    setConfirming(false);
    const profile = getRIProfile();
    const office = profile.officeName || profile.riCircle;
    if (!office) throw new Error(t('Set your RI office or circle in Profile Settings.', 'ପ୍ରୋଫାଇଲରେ RI କାର୍ଯ୍ୟାଳୟ ବା ସର୍କଲ ଦିଅନ୍ତୁ।'));
    const language = reportLanguage();
    const page = await captureReportPage(target());
    let issuedPage = '';
    const issued = await issueSnapshotReport(uid, workspace, caseId, {
      subject: subject || workspaceLabels[workspace][language], language, office,
      officer: profile.riName || 'Revenue Inspector', lastPaperNumber: parseDispatchStart(paper),
      html: (number, date) => (issuedPage = withIssueLine(page, { number, date, language })),
    });
    // Already issued elsewhere (another tab): print the saved copy instead of this page.
    await printSnapshot(issuedPage || await readSnapshot(uid, issued), '');
  });

  const printIssued = (rev = latest?.rev ?? 0) => run(async () => {
    if (!uid || !entry) return;
    const html = await readSnapshot(uid, entry, rev);
    const snapshot = entry.snapshots?.find(item => item.rev === rev);
    const superseded = latest && rev < latest.rev;
    await printSnapshot(html, [
      superseded ? t('Superseded copy', 'ପୂର୍ବ ସଂସ୍କରଣ') : t('Reprint', 'ପୁନଃମୁଦ୍ରଣ'),
      numberText(rev), `${t('issued', 'ଜାରି')} ${displayDate(snapshot?.date ?? entry.date)}`,
      `${t('printed', 'ମୁଦ୍ରଣ')} ${displayDate(dispatchDate())}`,
    ].join(' · '));
  });

  const printCurrent = () => run(async () => {
    if (!uid || !entry) return;
    const html = await readSnapshot(uid, entry);
    const changed = snapshotText(html) !== reportText(target());
    await printLiveReport(targetId, mark(), changed
      ? `${numberText(latest?.rev)} · ${t('issued', 'ଜାରି')} ${displayDate(latest?.date ?? entry.date)} · ${t('Changed after issue', 'ଜାରି ପରେ ପରିବର୍ତ୍ତିତ')} · ${t('printed', 'ମୁଦ୍ରଣ')} ${displayDate(dispatchDate())}`
      : `${t('Reprint', 'ପୁନଃମୁଦ୍ରଣ')} · ${numberText(latest?.rev)} · ${t('issued', 'ଜାରି')} ${displayDate(latest?.date ?? entry.date)}`);
  });

  const revise = () => run(async () => {
    if (!uid || !entry) return;
    await openSnapshotRevision(uid, entry);
    setNotice(t('The case is open for revision. Edit it, then save the revision here.', 'ମାମଲା ସଂଶୋଧନ ପାଇଁ ଖୋଲା। ସଂଶୋଧନ କରି ଏଠାରେ ସଂରକ୍ଷଣ କରନ୍ତୁ।'));
  });

  const saveRevision = () => run(async () => {
    if (!uid || !entry || !latest) return;
    const rev = latest.rev + 1;
    const date = dispatchDate();
    const html = withIssueLine(await captureReportPage(target()), { number: entry.number, date, rev, language: reportLanguage() });
    await saveSnapshotRevision(uid, entry, html);
    await printSnapshot(html, '');
  });

  const button = 'rounded border px-3 py-2 disabled:opacity-50';
  const primary = 'rounded bg-indigo-700 px-3 py-2 text-white disabled:opacity-50';
  const printDraft = <button type="button" className={primary} disabled={busy}
    onClick={() => void run(() => printLiveReport(targetId, undefined,
      workspace ? t('Draft · not issued', 'ଖସଡ଼ା · ଜାରି ହୋଇନାହିଁ') : ''))}>
    {workspace ? t('Print draft', 'ଖସଡ଼ା ପ୍ରିଣ୍ଟ') : t('Print / Save as PDF', 'ପ୍ରିଣ୍ଟ / PDF ଭାବେ ସଂରକ୍ଷଣ')}
  </button>;

  let actions;
  if (!workspace || !caseId || !uid) {
    actions = <button type="button" className={primary} disabled={busy}
      onClick={() => void run(() => printLiveReport(targetId))}>{t('Print / Save as PDF', 'ପ୍ରିଣ୍ଟ / PDF ଭାବେ ସଂରକ୍ଷଣ')}</button>;
  } else if (!loaded) {
    actions = <span>{error ?? t('Checking issue status…', 'ଜାରି ସ୍ଥିତି ଯାଞ୍ଚ ହେଉଛି…')}</span>;
  } else if (legacy && !entry) {
    // Issued before Dispatch numbering: the stored PDF is the record.
    actions = <>
      <span>{t('Sl. No.', 'କ୍ରମିକ ସଂଖ୍ୟା')} {legacy.serial}/{legacy.year} · {legacy.date}</span>
      <button type="button" className={button} disabled={busy}
        onClick={() => void run(() => printReportPdf(() => readWorkspaceReport(uid, workspace, caseId, legacy)))}>
        {t('Print issued PDF', 'ଜାରି PDF ଦେଖନ୍ତୁ / ପ୍ରିଣ୍ଟ')}
      </button>
    </>;
  } else if (!entry) {
    actions = <>
      {printDraft}
      {confirming ? <>
        <span>{lockable
          ? t('Issue with the next Dispatch number? The case will be locked; later changes need a revision.', 'ପରବର୍ତ୍ତୀ ପ୍ରେରଣ ସଂଖ୍ୟା ସହ ଜାରି କରିବେ? ମାମଲା ଲକ୍ ହେବ; ପରେ ପରିବର୍ତ୍ତନ ପାଇଁ ସଂଶୋଧନ ଦରକାର।')
          : t('Issue with the next Dispatch number?', 'ପରବର୍ତ୍ତୀ ପ୍ରେରଣ ସଂଖ୍ୟା ସହ ଜାରି କରିବେ?')}</span>
        <button type="button" className={primary} disabled={busy} onClick={() => void issue()}>{t('Issue and print', 'ଜାରି କରି ପ୍ରିଣ୍ଟ')}</button>
        <button type="button" className={button} disabled={busy} onClick={() => setConfirming(false)}>{t('Cancel', 'ବାତିଲ')}</button>
      </> : <button type="button" className={button} disabled={busy || Boolean(error)} onClick={() => setConfirming(true)}>
        {t('Issue with Dispatch number', 'ପ୍ରେରଣ ସଂଖ୍ୟା ସହ ଜାରି')}
      </button>}
      <label className="text-sm">{t('Last paper register number (new year only)', 'କାଗଜ ପଞ୍ଜିର ଶେଷ ସଂଖ୍ୟା (ନୂଆ ବର୍ଷ ପାଇଁ)')}
        <input type="text" inputMode="numeric" className="ml-2 w-20 rounded border p-1" value={paper}
          placeholder={odia ? '୦' : '0'} disabled={busy} onChange={event => setPaper(event.target.value)} />
      </label>
    </>;
  } else {
    const earlier = (entry.snapshots ?? []).filter(item => item.rev !== latest?.rev).sort((a, b) => b.rev - a.rev);
    actions = <>
      <span className="font-semibold">{t('Dispatch', 'ପ୍ରେରଣ')} {numberText(latest?.rev)} · {displayDate(latest?.date ?? entry.date)}
        {lockable && !entry.revisionOpen && ` · ${t('Locked', 'ଲକ୍')}`}</span>
      {lockable && entry.revisionOpen ? <>
        <span>{t(`Revision open: edit the case, then save Rev. ${(latest?.rev ?? 0) + 1}.`, `ସଂଶୋଧନ ଖୋଲା: ମାମଲା ସଂଶୋଧନ କରି Rev. ${(latest?.rev ?? 0) + 1} ସଂରକ୍ଷଣ କରନ୍ତୁ।`)}</span>
        <button type="button" className={button} disabled={busy}
          onClick={() => void run(() => printLiveReport(targetId, undefined, t('Draft revision · not issued', 'ସଂଶୋଧନ ଖସଡ଼ା · ଜାରି ହୋଇନାହିଁ')))}>
          {t('Print draft revision', 'ସଂଶୋଧନ ଖସଡ଼ା ପ୍ରିଣ୍ଟ')}
        </button>
        <button type="button" className={primary} disabled={busy} onClick={() => void saveRevision()}>
          {t(`Save Rev. ${(latest?.rev ?? 0) + 1} and print`, `Rev. ${(latest?.rev ?? 0) + 1} ସଂରକ୍ଷଣ କରି ପ୍ରିଣ୍ଟ`)}
        </button>
      </> : <>
        <button type="button" className={primary} disabled={busy} onClick={() => void printIssued()}>{t('Print as issued', 'ଜାରି ପ୍ରତି ପ୍ରିଣ୍ଟ')}</button>
        {lockable
          ? <button type="button" className={button} disabled={busy} onClick={() => void revise()}>{t('Revise', 'ସଂଶୋଧନ')}</button>
          : <button type="button" className={button} disabled={busy} onClick={() => void printCurrent()}>{t('Print current', 'ବର୍ତ୍ତମାନ ପ୍ରତି ପ୍ରିଣ୍ଟ')}</button>}
      </>}
      {earlier.length > 0 && <details className="w-full text-sm">
        <summary>{t('Earlier versions', 'ପୂର୍ବ ସଂସ୍କରଣ')} ({earlier.length})</summary>
        <ul className="mt-1 space-y-1">{earlier.map(item => <li key={item.rev}>
          {numberText(item.rev)} · {displayDate(item.date)}{' '}
          <button type="button" className="underline" disabled={busy} onClick={() => void printIssued(item.rev)}>{t('Print', 'ପ୍ରିଣ୍ଟ')}</button>
        </li>)}</ul>
      </details>}
    </>;
  }

  return <div className="space-y-2 print:hidden">
    <div className="flex flex-wrap items-center gap-2">{actions}</div>
    {(notice || error) && <p role="status">{notice || error}</p>}
  </div>;
}
