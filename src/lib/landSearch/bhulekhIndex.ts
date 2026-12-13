// Builds temporary, in-memory search lists for one village from Bhulekh's public pages,
// read from the user's own browser. Nothing here is saved to storage or to the cloud.
import { fetchBhulekhKhatas, fetchBhulekhLocations } from '../../utils/bhulekhLocations.js';
import { normalizeNumber } from '../../utils/bhulekhRor.js';

export interface Holder {
  name: string;
  /** Relation label as written in the RoR, e.g. ପି (father) or ସ୍ୱା (husband). */
  relation?: string;
  relative?: string;
}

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

/** Splits the RoR "name of tenant" cell into holders with their father's or husband's name. */
export function parseHolders(text: string): Holder[] {
  const flat = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  // Caste (ଜା / ଜାତି) and residence (ବା / ବାସିନ୍ଦା) come after the names.
  const namesPart = flat.split(/\s(?:ଜା|ଜାତି)\s*:/u)[0].split(/\s(?:ବା|ବାସିନ୍ଦା)\s*:/u)[0];
  const holders: Holder[] = [];
  let pending: string[] = [];
  for (const raw of namesPart.split(',')) {
    const chunk = raw.trim();
    if (!chunk) continue;
    const labelled = chunk.match(/^(.*?)\s+([଀-୿]{1,8})\s*:\s*(.*)$/u) ?? (chunk.includes(':') ? [chunk, '', '', ''] : null);
    if (labelled && labelled[1].trim()) {
      const [, name, relation, relative] = labelled;
      for (const each of [...pending, name.trim()]) holders.push({ name: each, relation, relative: relative.trim() || undefined });
      pending = [];
    } else if (!labelled) pending.push(chunk);
  }
  for (const each of pending) holders.push({ name: each });
  return holders.filter(holder => holder.name);
}

export function relationLabel(relation: string | undefined, language: 'en' | 'or') {
  if (!relation) return '';
  if (language === 'or') return relation + ':';
  if (relation.startsWith('ପି')) return 'S/D/o';
  if (relation.startsWith('ସ୍ୱା') || relation.startsWith('ସ୍ଵା')) return 'W/o';
  if (relation.startsWith('ମା')) return 'Mother:';
  return relation + ':';
}

export function holdersFromRoR(html: string): Holder[] {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const cell = page.querySelector('#gvfront [id$="_lblName"]');
  if (!cell) throw new Error('No owner details on this RoR page.');
  cell.querySelectorAll('br').forEach(br => br.replaceWith(', '));
  return parseHolders(cell.textContent ?? '');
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
  const { results, failed } = await pool(khatas, async khata => holdersFromRoR(await getText(rorUrl(v, khata), signal)), signal, onProgress);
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
  return holdersFromRoR(await getText(rorUrl(v, khata), signal));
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
