import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { dispatchDate, parseDispatchStart, readDispatchPdf, type CaseDispatchKind, type DispatchEntry, type LetterDraft } from '../../services/dispatchRegister';
import {
  issueSnapshotReport, latestRevision, LOCKED_REPORTS, markLegacyIssued, nextRevision, openSnapshotRevision, readSnapshot,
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

const workspaceLabels: Record<CaseDispatchKind, { en: string; or: string }> = {
  'offline-correction': { en: 'Khana-2 offline correction report', or: 'ଦ୍ୱିତୀୟ ଖାନା ଅଫଲାଇନ୍ ସଂଶୋଧନ ପ୍ରତିବେଦନ' },
  'legal-heir': { en: 'Legal heir enquiry report', or: 'ଉତ୍ତରାଧିକାରୀ ତଦନ୍ତ ପ୍ରତିବେଦନ' },
  'farmer-verification': { en: 'PPAS field report', or: 'PPAS କ୍ଷେତ୍ର ତଦନ୍ତ ରିପୋର୍ଟ' },
  'column-2-camp': { en: 'Column 2 camp report', or: 'ସ୍ତମ୍ଭ ୨ କ୍ୟାମ୍ପ ରିପୋର୍ଟ' },
  'house-damage': { en: 'House damage report', or: 'ଗୃହ କ୍ଷତି ରିପୋର୍ଟ' },
  'lrms-enquiry': { en: 'LRMS enquiry report', or: 'LRMS ତଦନ୍ତ ରିପୋର୍ଟ' },
};

const legacyWorkspaces: ReadonlySet<string> = new Set<ReportWorkspace>(['column-2-camp', 'farmer-verification', 'house-damage', 'lrms-enquiry']);

/** The Dispatch entry of a case report (and any workspace report issued before Dispatch numbering). */
export function useIssuedReport(workspace?: CaseDispatchKind, caseId?: string) {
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
    const stopLegacy = legacyWorkspaces.has(workspace)
      ? watchIssuedReport(uid, workspace as ReportWorkspace, caseId,
        legacy => update(current => ({ ...current, legacy, loaded: { ...current.loaded, legacy: true } })), fail)
      : (update(current => ({ ...current, loaded: { ...current.loaded, legacy: true } })), () => {});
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

export function ReportPreviewAction({ targetId, language = 'or', workspace, caseId, subject, letter, blocked, beforeIssue, onEntry }: {
  targetId: string; language?: 'or' | 'en'; workspace?: CaseDispatchKind; caseId?: string; subject?: string;
  /** Register details (type, recipient, reference) for reports sent as letters. */
  letter?: Partial<Pick<LetterDraft, 'type' | 'recipient' | 'reference'>>;
  /** Why the report cannot be issued yet. */
  blocked?: string;
  /** Saves the case before its page is issued or revised. */
  beforeIssue?: () => Promise<void>;
  onEntry?: (entry: DispatchEntry | undefined) => void;
}) {
  const { uid, entry, legacy, error, loaded } = useIssuedReport(workspace, caseId);
  useEffect(() => { onEntry?.(entry); }, [entry, onEntry]);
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
    if (blocked) throw new Error(blocked);
    const language = reportLanguage();
    await beforeIssue?.();
    const page = await captureReportPage(target());
    let issuedPage = '';
    const issued = await issueSnapshotReport(uid, workspace, caseId, {
      subject: subject || workspaceLabels[workspace][language], language, office, letter,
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
    if (!uid || !entry) return;
    if (blocked) throw new Error(blocked);
    await beforeIssue?.();
    const page = await captureReportPage(target());
    const language = reportLanguage();
    let revised = '';
    await saveSnapshotRevision(uid, entry, (rev, date) => (revised = withIssueLine(page, { number: entry.number, date, rev, language })));
    await printSnapshot(revised, '');
  });

  const markIssued = () => run(async () => {
    if (!uid || !entry) return;
    await markLegacyIssued(uid, entry);
    setNotice(t('Marked as issued (signed on paper).', 'ଜାରି ହୋଇଛି ବୋଲି ଚିହ୍ନିତ (କାଗଜରେ ସ୍ୱାକ୍ଷରିତ)।'));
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
        onClick={() => void run(() => printReportPdf(() => readWorkspaceReport(uid, workspace as ReportWorkspace, caseId, legacy)))}>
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
      </> : <button type="button" className={button} disabled={busy || Boolean(error) || Boolean(blocked)} onClick={() => setConfirming(true)}>
        {t('Issue with Dispatch number', 'ପ୍ରେରଣ ସଂଖ୍ୟା ସହ ଜାରି')}
      </button>}
      {blocked && <span className="basis-full text-sm">{blocked}</span>}
      <label className="text-sm">{t('Last paper register number (new year only)', 'କାଗଜ ପଞ୍ଜିର ଶେଷ ସଂଖ୍ୟା (ନୂଆ ବର୍ଷ ପାଇଁ)')}
        <input type="text" inputMode="numeric" className="ml-2 w-20 rounded border p-1" value={paper}
          placeholder={odia ? '୦' : '0'} disabled={busy} onChange={event => setPaper(event.target.value)} />
      </label>
    </>;
  } else if (!entry.snapshots?.length && !entry.revisionOpen) {
    // Issued before saved pages: its stored PDF (or Drive copy) is the record.
    actions = <>
      <span className="font-semibold">{t('Dispatch', 'ପ୍ରେରଣ')} {numberText()} · {displayDate(entry.date)}
        {lockable && ` · ${t('Locked', 'ଲକ୍')}`}</span>
      {entry.driveArchive?.url
        ? <a className={button} href={entry.driveArchive.url} target="_blank" rel="noreferrer">{t('Open in Drive', 'Driveରେ ଖୋଲନ୍ତୁ')}</a>
        : Boolean(entry.pdfParts) && <button type="button" className={primary} disabled={busy}
          onClick={() => void run(() => printReportPdf(() => readDispatchPdf(uid, entry)))}>{t('Print issued PDF', 'ଜାରି PDF ପ୍ରିଣ୍ଟ')}</button>}
      {(entry.filingStatus === 'draft' || entry.filingStatus === 'signed-pending' || entry.revision) &&
        <button type="button" className={button} disabled={busy} onClick={() => void markIssued()}>{t('Mark as issued', 'ଜାରି ହୋଇଛି ବୋଲି ଚିହ୍ନିତ')}</button>}
      {lockable && <button type="button" className={button} disabled={busy} onClick={() => void revise()}>{t('Revise', 'ସଂଶୋଧନ')}</button>}
    </>;
  } else {
    const earlier = (entry.snapshots ?? []).filter(item => item.rev !== latest?.rev).sort((a, b) => b.rev - a.rev);
    actions = <>
      <span className="font-semibold">{t('Dispatch', 'ପ୍ରେରଣ')} {numberText(latest?.rev)} · {displayDate(latest?.date ?? entry.date)}
        {lockable && !entry.revisionOpen && ` · ${t('Locked', 'ଲକ୍')}`}</span>
      {blocked && entry.revisionOpen && <span>{blocked}</span>}
      {lockable && entry.revisionOpen ? <>
        <span>{t(`Revision open: edit the case, then save Rev. ${nextRevision(entry)}.`, `ସଂଶୋଧନ ଖୋଲା: ମାମଲା ସଂଶୋଧନ କରି Rev. ${nextRevision(entry)} ସଂରକ୍ଷଣ କରନ୍ତୁ।`)}</span>
        <button type="button" className={button} disabled={busy}
          onClick={() => void run(() => printLiveReport(targetId, undefined, t('Draft revision · not issued', 'ସଂଶୋଧନ ଖସଡ଼ା · ଜାରି ହୋଇନାହିଁ')))}>
          {t('Print draft revision', 'ସଂଶୋଧନ ଖସଡ଼ା ପ୍ରିଣ୍ଟ')}
        </button>
        <button type="button" className={primary} disabled={busy} onClick={() => void saveRevision()}>
          {t(`Save Rev. ${nextRevision(entry)} and print`, `Rev. ${nextRevision(entry)} ସଂରକ୍ଷଣ କରି ପ୍ରିଣ୍ଟ`)}
        </button>
      </> : <>
        <button type="button" className={primary} disabled={busy} onClick={() => void printIssued()}>{t('Print as issued', 'ଜାରି ପ୍ରତି ପ୍ରିଣ୍ଟ')}</button>
        {lockable
          ? <button type="button" className={button} disabled={busy} onClick={() => void revise()}>{t('Revise', 'ସଂଶୋଧନ')}</button>
          : <button type="button" className={button} disabled={busy} onClick={() => void printCurrent()}>{t('Print current', 'ବର୍ତ୍ତମାନ ପ୍ରତି ପ୍ରିଣ୍ଟ')}</button>}
      </>}
      {(earlier.length > 0 || Boolean(entry.pdfParts || entry.driveArchive?.url)) && <details className="w-full text-sm">
        <summary>{t('Earlier versions', 'ପୂର୍ବ ସଂସ୍କରଣ')} ({earlier.length + (entry.pdfParts || entry.driveArchive?.url ? 1 : 0)})</summary>
        <ul className="mt-1 space-y-1">
        {Boolean(entry.pdfParts || entry.driveArchive?.url) && <li>{numberText()} · {displayDate(entry.date)} · {t('original PDF', 'ମୂଳ PDF')}{' '}
          {entry.driveArchive?.url ? <a className="underline" href={entry.driveArchive.url} target="_blank" rel="noreferrer">{t('Open in Drive', 'Driveରେ ଖୋଲନ୍ତୁ')}</a>
            : <button type="button" className="underline" disabled={busy} onClick={() => void run(() => printReportPdf(() => readDispatchPdf(uid, entry)))}>{t('Print', 'ପ୍ରିଣ୍ଟ')}</button>}
        </li>}
        {earlier.map(item => <li key={item.rev}>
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
