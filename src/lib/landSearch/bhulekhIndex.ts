// Builds temporary, in-memory search lists for one village from Bhulekh's public pages,
// read from the user's own browser. Nothing here is saved to storage or to the cloud.
import { fetchBhulekhKhatas, fetchBhulekhLocations } from '../../utils/bhulekhLocations.js';
import { fetchBrowserRoR, normalizeNumber } from '../../utils/bhulekhRor.js';
import { parseRecordedTenants, type RecordedTenant as OwnerEntry } from '../../utils/recordedTenants';

/** One recorded owner, as read by the app's shared RoR owner parser. */
export type Holder = OwnerEntry;

export interface KhataOwners {
  khata: string;
  holders: Holder[];
}

export interface VillageRef {
  district: string;
  tahasil: string;
  village: string;
  villageName?: string;
}

export interface Progress { done: number; total: number; failed: number }

const BHULEKH = 'https://bhulekh.ori.nic.in';

export const villageKey = (v: VillageRef) => `${v.district}/${v.tahasil}/${v.village}`;

export function rorUrl(v: VillageRef, khata: string, type: 'front' | 'back' = 'front') {
  return `${BHULEKH}/ViewRoR.aspx?` + new URLSearchParams({ DistCode: v.district, TehCode: v.tahasil, VillCode: v.village, KhataNo: khata, type });
}

export function relationLabel(holder: Holder, language: 'en' | 'or') {
  if (!holder.relative) return '';
  if (holder.relative.kind === 'husband') return language === 'or' ? 'ସ୍ୱାମୀ:' : 'W/o';
  return language === 'or' ? 'ପିତା:' : 'S/D/o';
}

/** Owners from a RoR front page, using the same parser as the case modules. */
export function holdersFromRoR(html: string, mouza = ''): Holder[] {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const cell = page.querySelector('#gvfront [id$="_lblName"]');
  if (!cell) throw new Error('No owner details on this RoR page.');
  cell.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
  return parseRecordedTenants(cell.textContent ?? '', mouza);
}

export interface RoRRecord {
  khata: string;
  rows: { plot: string; kisam: string; area: string }[];
  complete: boolean;
  fetchedAt: number;
  recordedTenantsText?: string;
  thana?: string;
  source: string;
}

/** Reads one khata's full RoR (front and, if needed, back page) from Bhulekh. */
export async function fetchRoR(v: VillageRef, khata: string, signal: AbortSignal, allowFrontOnly = true): Promise<RoRRecord> {
  const source = rorUrl(v, khata);
  const record = await fetchBrowserRoR(source, signal, allowFrontOnly) as RoRRecord;
  if (record.khata !== normalizeNumber(khata)) throw new Error('Bhulekh returned a different khata.');
  return { ...record, source };
}

/** Total of the plot rows, only when every row was read and no plot repeats. */
export function totalArea(record: Pick<RoRRecord, 'rows' | 'complete'>) {
  return record.complete && record.rows.length && new Set(record.rows.map(row => row.plot)).size === record.rows.length
    ? (record.rows.reduce((sum, row) => sum + Math.round(Number(row.area) * 10000), 0) / 10000).toFixed(4) : '';
}

async function getText(url: string, signal: AbortSignal) {
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
  if (!response.ok || response.redirected) throw new Error(`Bhulekh returned ${response.redirected ? 'an error page' : 'HTTP ' + response.status}.`);
  return response.text();
}

/** Runs tasks a few at a time (gentle on Bhulekh), retrying each once. */
async function pool<T, R>(items: T[], worker: (item: T) => Promise<R>, signal: AbortSignal,
  onProgress: (p: Progress) => void, parallel = 3) {
  const results = new Map<T, R>();
  const failed: T[] = [];
  let done = 0;
  const queue = [...items];
  onProgress({ done, total: items.length, failed: 0 });
  await Promise.all(Array.from({ length: Math.min(parallel, items.length) }, async () => {
    while (queue.length && !signal.aborted) {
      const item = queue.shift() as T;
      for (let attempt = 0; attempt < 2; attempt++) {
        try { results.set(item, await worker(item)); break; } catch {
          if (signal.aborted) return;
          if (attempt === 1) failed.push(item);
          else await new Promise(resolve => setTimeout(resolve, 800));
        }
      }
      done++;
      onProgress({ done, total: items.length, failed: failed.length });
    }
  }));
  if (signal.aborted) throw new DOMException('Stopped', 'AbortError');
  return { results, failed };
}

// Session-only caches (cleared when the page is closed or reloaded).
const ownerCache = new Map<string, { owners: KhataOwners[]; failed: string[] }>();
const plotCache = new Map<string, { plots: Map<string, string[]>; failed: string[] }>();
const khataCache = new Map<string, string[]>();

async function khatasOf(v: VillageRef, signal: AbortSignal) {
  const key = villageKey(v);
  if (!khataCache.has(key)) khataCache.set(key, await fetchBhulekhKhatas(v.district, v.tahasil, v.village, signal));
  return khataCache.get(key) as string[];
}

export const cachedOwners = (v: VillageRef) => ownerCache.get(villageKey(v));
export const cachedPlots = (v: VillageRef) => plotCache.get(villageKey(v));

export function clearSessionLists() {
  ownerCache.clear(); plotCache.clear(); khataCache.clear();
}

/** Reads every khata's RoR in a village and keeps the owner names in memory. */
export async function loadVillageOwners(v: VillageRef, signal: AbortSignal, onProgress: (p: Progress) => void, retryOnly = false) {
  const key = villageKey(v);
  const previous = ownerCache.get(key);
  const khatas = retryOnly && previous ? previous.failed : await khatasOf(v, signal);
  const { results, failed } = await pool(khatas, async khata => holdersFromRoR(await getText(rorUrl(v, khata), signal), v.villageName), signal, onProgress);
  const owners = [...(retryOnly && previous ? previous.owners : []), ...[...results].map(([khata, holders]) => ({ khata, holders }))]
    .sort((a, b) => a.khata.localeCompare(b.khata, 'en', { numeric: true }));
  const entry = { owners, failed };
  ownerCache.set(key, entry);
  return entry;
}

function parsePlotList(xmlText: string) {
  const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (xml.querySelector('parsererror') || !xml.querySelector('DataSet')) throw new Error('Unreadable plot list.');
  return Array.from(xml.querySelectorAll('NewDataSet > Table > oplot_no'), node => normalizeNumber(node.textContent));
}

export async function fetchKhataPlots(v: VillageRef, khata: string, signal: AbortSignal) {
  const query = new URLSearchParams({ dCode: v.district, tCode: v.tahasil, vCode: v.village, khata_no: khata });
  return parsePlotList(await getText(`${BHULEKH}/bhulekhservice.asmx/PlotsUnicode?${query}`, signal));
}

/** Reads every khata's plot list in a village: plot number → khata numbers. */
export async function loadVillagePlots(v: VillageRef, signal: AbortSignal, onProgress: (p: Progress) => void) {
  const key = villageKey(v);
  const khatas = await khatasOf(v, signal);
  const { results, failed } = await pool(khatas, khata => fetchKhataPlots(v, khata, signal), signal, onProgress, 4);
  const plots = new Map<string, string[]>();
  for (const [khata, list] of results) for (const plot of list) plots.set(plot, [...(plots.get(plot) ?? []), khata]);
  const entry = { plots, failed };
  plotCache.set(key, entry);
  return entry;
}

export async function fetchOwnersOfKhata(v: VillageRef, khata: string, signal: AbortSignal) {
  return holdersFromRoR(await getText(rorUrl(v, khata), signal), v.villageName);
}

const villageListCache = new Map<string, [string, string][]>();

/** Odia names of every village in a tahasil (cached for the session). */
export async function villagesOf(district: string, tahasil: string, signal: AbortSignal) {
  const key = `${district}/${tahasil}`;
  if (!villageListCache.has(key)) villageListCache.set(key, await fetchBhulekhLocations(district, tahasil, signal) as [string, string][]);
  return villageListCache.get(key) as [string, string][];
}

const tahasilCache = new Map<string, [string, string][]>();
export async function tahasilsOf(district: string, signal: AbortSignal) {
  if (!tahasilCache.has(district)) tahasilCache.set(district, await fetchBhulekhLocations(district, '', signal) as [string, string][]);
  return tahasilCache.get(district) as [string, string][];
}
