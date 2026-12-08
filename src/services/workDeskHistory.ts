import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { CaseData, Column2CampRecord, DisasterDamageRecord, LegalHeirEnquiryCase } from '../types';
import { gSerial, watchGEntries, type GEntry } from './encroachmentRegister';
import type { DispatchEntry } from './dispatchRegister';

type CaseWorkSource =
  | { module: 'KHANA_2'; case: CaseData }
  | { module: 'COLUMN_2_CAMP'; case: Column2CampRecord }
  | { module: 'LEGAL_HEIR_ENQUIRY'; case: LegalHeirEnquiryCase };

type DamageActivity = Pick<DisasterDamageRecord, 'id' | 'slNo' | 'village' | 'completedAt'>;

export type WorkSource = CaseWorkSource | { module: 'ENCROACHMENT'; case: GEntry }
  | { module: 'DISASTER_MANAGEMENT'; case: DamageActivity };

export type WorkHistoryItem = {
  id: string;
  date: string;
  reference: string;
  location: string;
  module: WorkSource['module'];
  source?: WorkSource;
  dispatch?: DispatchEntry;
};

type IndexedIssue = { kind: 'legal-heir' | 'offline-correction'; caseId: string; entry: DispatchEntry };

function officeDate(value?: string) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(date);
}

export function buildWorkHistory(sources: CaseWorkSource[], issues: IndexedIssue[], gForms: GEntry[] = [], damageRecords: DamageActivity[] = []): WorkHistoryItem[] {
  const rows = new Map<string, WorkHistoryItem>();
  const byKey = new Map(sources.map(source => [`${source.module}:${source.case.id}`, source]));
  for (const source of sources) {
    const id = `${source.module}:${source.case.id}`;
    if (source.module === 'KHANA_2' && source.case.status === 'Completed') {
      const date = officeDate(source.case.completedAt || source.case.verifiedAt);
      if (date) rows.set(id, { id, date, module: source.module, source,
        reference: source.case.caseNo || source.case.id, location: source.case.rorDocument?.mouza || '' });
    }
    if (source.module === 'LEGAL_HEIR_ENQUIRY' &&
      (source.case.status === 'Report Generated' || source.case.status === 'Submitted')) {
      const date = officeDate(source.case.reportCompletedAt) || officeDate(source.case.updatedAt);
      if (date) rows.set(id, { id, date, module: source.module, source,
        reference: source.case.caseNo || source.case.id, location: source.case.mouza || source.case.applicantVillage || '' });
    }
    if (source.module === 'COLUMN_2_CAMP') {
      const date = officeDate(source.case.completedAt || (source.case.status === 'Entered in Annexure-III' ? source.case.annexure3EnteredAt :
        source.case.status === 'Signed & Verified' ? source.case.riSignedAt : undefined));
      if (date) rows.set(id, { id, date, module: source.module, source,
        reference: source.case.recordNo || source.case.id, location: source.case.mouza });
    }
  }
  for (const { kind, caseId, entry } of issues) {
    if (entry.cancelledReason || !entry.date || (entry.filingStatus && entry.filingStatus !== 'issued')) continue;
    const module = kind === 'legal-heir' ? 'LEGAL_HEIR_ENQUIRY' : 'KHANA_2';
    const id = `${module}:${caseId}`;
    const source = byKey.get(id);
    const row = rows.get(id);
    rows.set(id, { id, date: row?.date || entry.date, module, source, dispatch: entry,
      reference: (source?.module === 'COLUMN_2_CAMP' ? source.case.recordNo : source?.case.caseNo) || entry.reference || caseId,
      location: source?.module === 'LEGAL_HEIR_ENQUIRY' ? source.case.mouza || source.case.applicantVillage || '' : row?.location || '' });
  }
  for (const entry of gForms) {
    const date = officeDate(entry.reportDate);
    if (!date) continue;
    const id = `ENCROACHMENT:${entry.year}:${entry.id}`;
    rows.set(id, { id, date, module: 'ENCROACHMENT', source: { module: 'ENCROACHMENT', case: entry },
      reference: gSerial(entry), location: entry.village });
  }
  for (const record of damageRecords) {
    const date = officeDate(record.completedAt);
    if (!date) continue;
    const id = `DISASTER_MANAGEMENT:${record.id}`;
    rows.set(id, { id, date, module: 'DISASTER_MANAGEMENT', source: { module: 'DISASTER_MANAGEMENT', case: record },
      reference: record.slNo ? `Damage record #${record.slNo}` : record.id, location: record.village });
  }
  return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function watchWorkHistory(uid: string, onRows: (rows: WorkHistoryItem[]) => void, onError: (error: Error) => void) {
  let sources: CaseWorkSource[] = [];
  let damageRecords: DamageActivity[] = [];
  const gFormsByYear = new Map<string, GEntry[]>();
  const gFormSubscriptions = new Map<string, () => void>();
  const issued = new Map<string, IndexedIssue>();
  const subscriptions = new Map<string, () => void>();
  const publish = () => onRows(buildWorkHistory(sources, [...issued.values()], [...gFormsByYear.values()].flat(), damageRecords));
  const cases = query(collection(db, 'users', uid, 'cases'), where('moduleType', 'in', ['KHANA_2', 'COLUMN_2_CAMP', 'LEGAL_HEIR_ENQUIRY']));
  const stopCases = onSnapshot(cases, snapshot => {
    sources = snapshot.docs.map(item => ({ module: item.data().moduleType, case: { ...item.data(), id: item.id } } as CaseWorkSource));
    publish();
  }, onError);
  const stopGYears = onSnapshot(collection(db, 'users', uid, 'encroachmentYears'), snapshot => {
    const years = new Set(snapshot.docs.map(item => item.id).filter(year => /^\d{4}-\d{2}$/.test(year)));
    for (const [year, stop] of gFormSubscriptions) {
      if (years.has(year)) continue;
      stop();
      gFormSubscriptions.delete(year);
      gFormsByYear.delete(year);
    }
    for (const year of years) {
      if (gFormSubscriptions.has(year)) continue;
      gFormSubscriptions.set(year, watchGEntries(uid, year, entries => {
        gFormsByYear.set(year, entries);
        publish();
      }, onError));
    }
    publish();
  }, onError);
  const completedDamage = query(collection(db, 'users', uid, 'disaster_records'), where('completedAt', '>', ''));
  const stopDamage = onSnapshot(completedDamage, snapshot => {
    damageRecords = snapshot.docs.map(item => ({
      id: item.id, slNo: item.get('slNo'), village: item.get('village'), completedAt: item.get('completedAt'),
    }));
    publish();
  }, onError);
  const stopIndex = onSnapshot(collection(db, 'users', uid, 'caseDispatch'), snapshot => {
    const paths = new Set<string>();
    for (const item of snapshot.docs) {
      const match = /^(legal-heir|offline-correction):(.+)$/.exec(item.id);
      const year = item.get('year');
      if (!match || typeof year !== 'string' || !/^\d{4}$/.test(year)) continue;
      const path = `${year}/${item.id}`;
      paths.add(path);
      if (subscriptions.has(path)) continue;
      const kind = match[1] === 'legal-heir' ? 'legal-heir' : 'offline-correction';
      let caseId: string;
      try { caseId = decodeURIComponent(match[2]); } catch { continue; }
      const ref = doc(db, 'users', uid, 'dispatchYears', year, 'entries', item.id);
      subscriptions.set(path, onSnapshot(ref, entry => {
        if (entry.exists()) issued.set(path, { kind, caseId, entry: entry.data() as DispatchEntry });
        else issued.delete(path);
        publish();
      }, onError));
    }
    for (const [path, stop] of subscriptions) {
      if (paths.has(path)) continue;
      stop();
      subscriptions.delete(path);
      issued.delete(path);
    }
    publish();
  }, onError);
  return () => {
    stopCases();
    stopIndex();
    stopGYears();
    stopDamage();
    for (const stop of gFormSubscriptions.values()) stop();
    for (const stop of subscriptions.values()) stop();
  };
}
