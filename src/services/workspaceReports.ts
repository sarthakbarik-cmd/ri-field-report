import { doc, onSnapshot, runTransaction } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { dispatchDate, readArchivedPdf, writePdfParts } from './dispatchRegister';

export type ReportWorkspace = 'column-2-camp' | 'farmer-verification' | 'house-damage' | 'lrms-enquiry';

type IssuedReport = { serial: number; year: string; date: string; pdfParts: number };

function reportRef(uid: string, workspace: ReportWorkspace, caseId: string) {
  return doc(db, 'users', uid, 'issuedWorkspaceReports', `${workspace}:${encodeURIComponent(caseId)}`);
}

export function watchIssuedReport(uid: string, workspace: ReportWorkspace, caseId: string,
  receive: (report: IssuedReport | undefined) => void, fail: (error: Error) => void) {
  return onSnapshot(reportRef(uid, workspace, caseId), snapshot => receive(snapshot.data() as IssuedReport | undefined), fail);
}

export function issueWorkspaceReport(uid: string, workspace: ReportWorkspace, caseId: string,
  render: (serial: string, date: string) => Promise<Uint8Array>) {
  const date = dispatchDate();
  const year = date.slice(0, 4);
  const counter = doc(db, 'users', uid, 'workspaceReportCounters', `${workspace}:${year}`);
  const ref = reportRef(uid, workspace, caseId);
  return runTransaction(db, async transaction => {
    if (auth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
    const previous = await transaction.get(ref);
    if (previous.exists()) return previous.data() as IssuedReport;
    const lastSerial: unknown = (await transaction.get(counter)).get('lastSerial') ?? 0;
    if (typeof lastSerial !== 'number' || !Number.isSafeInteger(lastSerial) || lastSerial < 0 ||
      lastSerial >= Number.MAX_SAFE_INTEGER) throw new Error('The workspace report sequence is invalid.');
    const serial = lastSerial + 1;
    const pdfParts = writePdfParts(transaction, ref, await render(`${serial}/${year}`, date));
    const report = { serial, year, date, pdfParts };
    transaction.set(counter, { lastSerial: serial });
    transaction.set(ref, report);
    return report;
  });
}

export function readWorkspaceReport(uid: string, workspace: ReportWorkspace, caseId: string, report: IssuedReport) {
  return readArchivedPdf(reportRef(uid, workspace, caseId), report.pdfParts);
}
