import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { ChainReading, FieldPoint, GpsReading } from '../utils/fieldSurvey';

/** What the RI records at the field for the portal's Demarcation Field Visit screen. */
export interface FieldVisit {
  status?: 'done' | 'not-possible';
  reason?: string;
  reference?: GpsReading;
  /** Corners in walking order; each corner's distance is from the one before it (corner 1's from the reference point). */
  points: FieldPoint[];
  /** Corner 1 to corner 3 by chain, for the exact area of a four-cornered plot. */
  diagonal?: ChainReading;
  remarks?: string;
  photosTaken?: boolean;
  photoCount?: number;
  traceMap?: boolean;
  annexureSigned?: boolean;
  marksShown?: boolean;
  updatedAt: string;
}

export const emptyFieldVisit = (): FieldVisit => ({ points: [{}, {}, {}], updatedAt: '' });

const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;

function cleanGps(value?: GpsReading): GpsReading | undefined {
  const lat = number(value?.lat), lng = number(value?.lng);
  if (lat === undefined || lng === undefined) return undefined;
  const out: GpsReading = { lat, lng };
  const accuracy = number(value?.accuracy);
  if (accuracy !== undefined) out.accuracy = Math.round(accuracy * 10) / 10;
  if (value?.at) out.at = value.at;
  if (value?.manual) out.manual = true;
  return out;
}

function cleanChain(value?: ChainReading): ChainReading | undefined {
  const chains = number(value?.chains), links = number(value?.links);
  if (!chains && !links) return undefined;
  const out: ChainReading = {};
  if (chains) out.chains = chains;
  if (links) out.links = links;
  return out;
}

/** Drops empty and undefined values: Firestore refuses undefined fields. */
export function cleanFieldVisit(visit: FieldVisit): FieldVisit {
  const out: FieldVisit = { points: [], updatedAt: visit.updatedAt || new Date().toISOString() };
  if (visit.status) out.status = visit.status;
  if (visit.status === 'not-possible' && visit.reason?.trim()) out.reason = visit.reason.trim().slice(0, 500);
  const reference = cleanGps(visit.reference); if (reference) out.reference = reference;
  out.points = (visit.points ?? []).slice(0, 60).map((point, index, all) => {
    const clean: FieldPoint = {};
    const gps = cleanGps(point.gps); if (gps) clean.gps = gps;
    const distance = cleanChain(point.distance); if (distance) clean.distance = distance;
    if (point.closing && index === all.length - 1) clean.closing = true;
    return clean;
  });
  const diagonal = cleanChain(visit.diagonal); if (diagonal) out.diagonal = diagonal;
  if (visit.remarks?.trim()) out.remarks = visit.remarks.slice(0, 4000);
  if (visit.photosTaken) { out.photosTaken = true; const count = number(visit.photoCount); if (count) out.photoCount = Math.round(count); }
  if (visit.traceMap) out.traceMap = true;
  if (visit.annexureSigned) out.annexureSigned = true;
  if (visit.marksShown) out.marksShown = true;
  return out;
}

/** Something has been entered (an empty visit is not worth saving or printing). */
export const fieldVisitStarted = (visit?: FieldVisit) => Boolean(visit && (visit.status || visit.reference || visit.remarks?.trim()
  || visit.points?.some(point => point.gps || point.distance) || visit.photosTaken || visit.traceMap || visit.annexureSigned || visit.marksShown));

/** The phone's copy, kept until the server has it, so a visit entered without signal is not lost on a reload. */
type Draft = { visit: FieldVisit; sent: boolean };
const draftKey = (uid: string, caseId: string) => `ri-field-visit:${uid}:${caseId}`;

export function readDraft(uid: string, caseId: string): Draft | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(draftKey(uid, caseId)) ?? 'null') as Draft | null;
    return value && Array.isArray(value.visit?.points) ? value : undefined;
  } catch { return undefined; }
}

export function writeDraft(uid: string, caseId: string, visit: FieldVisit, sent: boolean) {
  try { localStorage.setItem(draftKey(uid, caseId), JSON.stringify({ visit, sent })); } catch { /* storage full or blocked: the server copy still goes */ }
}

/** The visit to show: the phone's copy if it is newer than the case's, else the case's. */
export function startingVisit(uid: string, caseId: string, saved?: FieldVisit): { visit: FieldVisit; unsent: boolean } {
  const draft = readDraft(uid, caseId);
  if (draft && (!saved || draft.visit.updatedAt > saved.updatedAt)) return { visit: draft.visit, unsent: !draft.sent };
  return { visit: saved ?? emptyFieldVisit(), unsent: false };
}

/**
 * Saves the visit on the case. A plain update (not a transaction), so without signal Firestore keeps it queued while the
 * page is open; the phone's copy covers a reload. Resolves once the server has it.
 */
export async function saveFieldVisit(uid: string, caseId: string, visit: FieldVisit) {
  const clean = cleanFieldVisit(visit);
  writeDraft(uid, caseId, clean, false);
  await updateDoc(doc(db, 'users', uid, 'demarcations', caseId), { fieldVisit: clean, updatedAt: new Date().toISOString() });
  const latest = readDraft(uid, caseId);
  if (latest?.visit.updatedAt === clean.updatedAt) writeDraft(uid, caseId, clean, true);
}
