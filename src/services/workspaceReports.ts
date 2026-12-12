import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { readArchivedPdf } from './dispatchRegister';

/** Reports issued before Dispatch numbering kept their own serial and a stored PDF. New issues use issuedReports.ts. */

export type ReportWorkspace = 'column-2-camp' | 'farmer-verification' | 'house-damage' | 'lrms-enquiry';

type IssuedReport = { serial: number; year: string; date: string; pdfParts: number };

function reportRef(uid: string, workspace: ReportWorkspace, caseId: string) {
  return doc(db, 'users', uid, 'issuedWorkspaceReports', `${workspace}:${encodeURIComponent(caseId)}`);
}

export function watchIssuedReport(uid: string, workspace: ReportWorkspace, caseId: string,
  receive: (report: IssuedReport | undefined) => void, fail: (error: Error) => void) {
  return onSnapshot(reportRef(uid, workspace, caseId), snapshot => receive(snapshot.data() as IssuedReport | undefined), fail);
}

export function readWorkspaceReport(uid: string, workspace: ReportWorkspace, caseId: string, report: IssuedReport) {
  return readArchivedPdf(reportRef(uid, workspace, caseId), report.pdfParts);
}
