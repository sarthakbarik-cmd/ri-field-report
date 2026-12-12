import type { CaseData, Column2CampRecord } from '../types';
import { offlineCaseIdFor } from './campCorrection';

/**
 * The Column 2 list: Annexure-II camp records plus old offline-correction (Khana-2) cases that have no
 * camp record. Route, stage and the issued letter are worked out from what is saved; nothing is rewritten.
 */

export type Column2Route = 'portal' | 'offline' | 'comma' | 'none';
export type Column2Stage = 'draft' | 'collected' | 'offline-issued' | 'offline-pending' | 'portal-entered' | 'portal-pending';
export type Column2Sort = 'village' | 'updated' | 'enquiry' | 'record';
export type IssuedLetter = { number: number; date: string; rev?: number };

export type Column2Item = {
  kind: 'camp' | 'old-offline';
  id: string;
  village: string;
  khata: string;
  tenants: string;
  route: Column2Route;
  /** Annexure-II progress (camp records only). */
  collected: boolean;
  draft: boolean;
  portalEntered: boolean;
  portalDate?: string;
  commaIntimation?: string;
  /** The offline correction case behind this item, if one was opened. */
  offlineCaseId?: string;
  letter?: IssuedLetter;
  updatedAt: string;
  enquiryDate: string;
  recordNo: string;
  search: string;
  record?: Column2CampRecord;
  caseData?: CaseData;
};


export function routeOf(record: Column2CampRecord): Column2Route {
  if (record.correctionRoute) return record.correctionRoute;
  return record.annexure3Entered || record.status === 'Entered in Annexure-III' ? 'portal' : 'none';
}

const displayDay = (date?: string) => date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('.') : date;
const lower = (values: (string | undefined)[]) => values.filter(Boolean).join(' ').toLowerCase();

function campItem(record: Column2CampRecord, offline: Map<string, CaseData>, letters: Map<string, IssuedLetter>): Column2Item {
  const route = routeOf(record);
  const offlineCaseId = offline.has(offlineCaseIdFor(record)) ? offlineCaseIdFor(record) : undefined;
  const groups = record.deceasedRtEntries?.length ? record.deceasedRtEntries : [];
  const heirs = groups.length ? groups.flatMap(group => group.heirs) : record.heirs ?? [];
  const rtNames = groups.map(group => group.deceasedRtName.trim()).filter(Boolean).join(', ') || record.deceasedRtName || '';
  return {
    kind: 'camp', id: record.id, record,
    village: record.mouza?.trim() ?? '', khata: record.khataNo?.trim() ?? '', tenants: rtNames,
    route,
    draft: record.status === 'Draft',
    collected: record.status !== 'Draft',
    portalEntered: route === 'portal' && Boolean(record.portalEntryDate || record.annexure3Entered || record.status === 'Entered in Annexure-III'),
    portalDate: record.portalEntryDate || record.annexure3EnteredAt?.slice(0, 10),
    commaIntimation: [record.commaIntimationNumber, displayDay(record.commaIntimationDate)].filter(Boolean).join(' · ') || undefined,
    offlineCaseId,
    letter: route === 'offline' ? letters.get(offlineCaseIdFor(record)) : undefined,
    updatedAt: record.updatedAt ?? '', enquiryDate: record.enquiryDate ?? '', recordNo: record.recordNo ?? '',
    search: lower([record.recordNo, record.mouza, record.khataNo, record.deceasedRtName, record.recordedTenantsText,
      ...groups.map(group => group.deceasedRtName), ...heirs.flatMap(heir => [heir.name, heir.mobileNumber, heir.aadhaarNumber])]),
  };
}

function oldOfflineItem(caseData: CaseData, letters: Map<string, IssuedLetter>): Column2Item {
  const ror = caseData.rorDocument ?? ({} as CaseData['rorDocument']);
  const corrections = caseData.offlineCorrections ?? [];
  const names = corrections.map(item => item.recordedTenantName).filter(Boolean);
  const tenants = (names.length ? names : (caseData.recordedTenants ?? []).map(rt => rt.name)).join(', ');
  return {
    kind: 'old-offline', id: caseData.id, caseData,
    village: (ror.mouza || ror.village || '').trim(), khata: (ror.khataNumber || '').trim(), tenants,
    route: 'offline', draft: false, collected: true, portalEntered: false,
    offlineCaseId: caseData.id, letter: letters.get(caseData.id),
    updatedAt: caseData.updatedAt ?? '', enquiryDate: caseData.verification?.date ?? '', recordNo: caseData.caseNo ?? '',
    search: lower([caseData.caseNo, ror.mouza, ror.village, ror.khataNumber, ...(caseData.recordedTenants ?? []).map(rt => rt.name), ...names]),
  };
}

/** Camp records, then offline cases whose camp record no longer exists (or never did). */
export function column2Items(records: Column2CampRecord[], cases: CaseData[], letters: Map<string, IssuedLetter>) {
  const offline = new Map(cases.map(item => [item.id, item]));
  const campIds = new Set(records.map(record => record.id));
  const claimed = new Set(records.map(record => offlineCaseIdFor(record)));
  const linked = (item: CaseData) => {
    if (claimed.has(item.id)) return true;
    const source = item.sourceCampRecordId ?? (item.id.startsWith('camp-correction-') ? item.id.slice('camp-correction-'.length) : undefined);
    return Boolean(source && campIds.has(source));
  };
  return [
    ...records.map(record => campItem(record, offline, letters)),
    ...cases.filter(item => !linked(item)).map(item => oldOfflineItem(item, letters)),
  ];
}

export function hasStage(item: Column2Item, stage: Column2Stage) {
  switch (stage) {
    case 'draft': return item.kind === 'camp' && item.draft;
    case 'collected': return item.kind === 'camp' && item.collected;
    case 'offline-issued': return item.route === 'offline' && Boolean(item.letter);
    case 'offline-pending': return item.route === 'offline' && !item.letter;
    case 'portal-entered': return item.route === 'portal' && item.portalEntered;
    case 'portal-pending': return item.route === 'portal' && !item.portalEntered;
  }
}

/** Finished means entered in the official portal or issued as an offline correction. */
export const isFinished = (item: Column2Item) => (item.route === 'portal' && item.portalEntered) || (item.route === 'offline' && Boolean(item.letter));

export function column2Counts(items: Column2Item[]) {
  return {
    total: items.length,
    portalEntered: items.filter(item => hasStage(item, 'portal-entered')).length,
    offlineIssued: items.filter(item => hasStage(item, 'offline-issued')).length,
    pending: items.filter(item => !isFinished(item)).length,
  };
}

const odiaDigits = (value: string) => value.replace(/[୦-୯]/g, digit => String(digit.charCodeAt(0) - '୦'.charCodeAt(0)));
const khataNumber = (value: string) => {
  const match = /\d+/.exec(odiaDigits(value));
  return match ? Number(match[0]) : Number.POSITIVE_INFINITY;
};
const byVillage = (a: Column2Item, b: Column2Item) =>
  (a.village || '￿').localeCompare(b.village || '￿', 'or') ||
  khataNumber(a.khata) - khataNumber(b.khata) || a.khata.localeCompare(b.khata, 'or', { numeric: true });

export function sortColumn2(items: Column2Item[], sort: Column2Sort) {
  const sorted = [...items];
  if (sort === 'village') sorted.sort(byVillage);
  if (sort === 'updated') sorted.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byVillage(a, b));
  if (sort === 'enquiry') sorted.sort((a, b) => (b.enquiryDate || '').localeCompare(a.enquiryDate || '') || byVillage(a, b));
  if (sort === 'record') sorted.sort((a, b) => (a.recordNo || '￿').localeCompare(b.recordNo || '￿', 'en', { numeric: true }) || byVillage(a, b));
  return sorted;
}

export type Column2View = { route: 'all' | Column2Route; stage: 'all' | Column2Stage; village: string; sort: Column2Sort; search: string };
export const defaultColumn2View: Column2View = { route: 'all', stage: 'all', village: '', sort: 'village', search: '' };

export function filterColumn2(items: Column2Item[], view: Column2View) {
  const query = view.search.trim().toLowerCase();
  return sortColumn2(items.filter(item =>
    (view.route === 'all' || item.route === view.route) &&
    (view.stage === 'all' || hasStage(item, view.stage)) &&
    (!view.village || item.village === view.village) &&
    (!query || item.search.includes(query))), view.sort);
}

export function villagesOf(items: Column2Item[]) {
  return [...new Set(items.map(item => item.village).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'or'));
}
