// ORSAC 4kGeo cadastral map service (Government of Odisha), read from the browser.
// One layer per tahasil; plot outlines with village and plot number. No owner names.
import layers from '../../data/orsacLayers.json';
import { copiedLayers, copiedPlotAt, copiedVillage, copyIndex } from './villageCopy';

export const ORSAC = 'https://mapserver.odisha4kgeo.in/geoserver/revenue/';

export interface OrsacLayer { layer: string; d: string; t: string; bbox: [number, number, number, number] }
export const orsacLayers = layers as OrsacLayer[];

export interface PlotFeature {
  type: 'Feature';
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: number[][][] | number[][][][] };
  properties: {
    revenue_plot?: string; revenue_village_code?: string; revenue_village_name?: string;
    tehsil_code?: string; tehsil_name?: string; district_name?: string; grampanchayat_name?: string;
  };
}

const pad2 = (n: string | number) => String(n).padStart(2, '0');
export const tahasilCode = (district: string, tahasil: string) => pad2(district) + pad2(tahasil);

/** Map layers for a tahasil (some tahasils span several block layers); empty if none is labelled with it. */
export function layersFor(district: string, tahasil: string) {
  return orsacLayers.filter(l => l.d === String(Number(district)) && l.t === String(Number(tahasil)));
}

/** Layers to search for a tahasil: its own first, then the rest of the district (a block layer can hold two tahasils). */
export function searchLayers(district: string, tahasil: string) {
  const own = layersFor(district, tahasil);
  return [...own, ...orsacLayers.filter(l => l.d === String(Number(district)) && !own.includes(l))];
}

/** Bounding box [west, south, east, north] of a tahasil's layers (or its district's). */
export function tahasilBox(district: string, tahasil: string) {
  const list = layersFor(district, tahasil).length ? layersFor(district, tahasil) : orsacLayers.filter(l => l.d === String(Number(district)));
  if (!list.length) return null;
  return [Math.min(...list.map(l => l.bbox[0])), Math.min(...list.map(l => l.bbox[1])), Math.max(...list.map(l => l.bbox[2])), Math.max(...list.map(l => l.bbox[3]))];
}

/** Layers whose box overlaps the given box [west, south, east, north]. */
export function layersInView([w, s, e, n]: number[], limit = 8) {
  return orsacLayers.filter(l => l.bbox[0] <= e && l.bbox[2] >= w && l.bbox[1] <= n && l.bbox[3] >= s).slice(0, limit);
}

/** Bhulekh district / tahasil / village codes from a 4kGeo village code such as 0703012. */
export function bhulekhCodes(villageCode = '') {
  if (!/^\d{5,}$/.test(villageCode)) return null;
  return { district: String(Number(villageCode.slice(0, 2))), tahasil: String(Number(villageCode.slice(2, 4))), village: String(Number(villageCode.slice(4))) };
}

/** 4kGeo village names look like "G_Kamanda(Ka)_17"; this returns "Kamanda (Ka)". */
export const cleanVillageName = (name = '') => name.replace(/^G_/, '').replace(/_\d+$/, '').replace(/_/g, ' ').replace(/\(/g, ' (').replace(/\s+/g, ' ').trim();

async function getJson(url: string, signal?: AbortSignal, wait = 20000) {
  const response = await fetch(url, { credentials: 'omit', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(wait)]) : AbortSignal.timeout(wait) });
  if (!response.ok) throw new Error(`The map service returned HTTP ${response.status}.`);
  return response.json();
}

/** The plot under a map point, if any. */
export async function plotAt(lat: number, lng: number, signal?: AbortSignal): Promise<PlotFeature | null> {
  const own = await copiedPlotAt(lat, lng).catch(() => null);
  if (own) return own;
  const copied = await copiedLayers();
  const candidates = layersInView([lng, lat, lng, lat], 4).filter(l => !copied.includes(l.layer));
  if (!candidates.length) return null;
  const d = 0.00005;
  const names = candidates.map(l => 'revenue:' + l.layer).join(',');
  const query = new URLSearchParams({
    service: 'WMS', version: '1.1.1', request: 'GetFeatureInfo', layers: names, query_layers: names, styles: '',
    srs: 'EPSG:4326', bbox: [lng - d, lat - d, lng + d, lat + d].join(','), width: '101', height: '101', x: '50', y: '50',
    info_format: 'application/json', feature_count: '1',
  });
  const json = await getJson(`${ORSAC}wms?${query}`, signal);
  return json.features?.[0] ? wholePlot(json.features[0]) : null;
}

/** Finds a plot's outline by village and plot number. */
export async function findPlot(district: string, tahasil: string, village: string, plot: string, signal?: AbortSignal): Promise<PlotFeature[]> {
  const layers = searchLayers(district, tahasil);
  if (!layers.length) throw new Error('This district is not in the 4kGeo map service.');
  const safePlot = plot.replace(/[^0-9/]/g, '');
  const code = tahasilCode(district, tahasil) + village.padStart(3, '0');
  const run = async (layer: OrsacLayer) => {
    const query = new URLSearchParams({
      service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'revenue:' + layer.layer, outputFormat: 'application/json',
      srsName: 'EPSG:4326', count: '20', CQL_FILTER: `revenue_village_code='${code}' AND revenue_plot='${safePlot}'`,
      propertyName: 'revenue_plot,revenue_village_code,revenue_village_name,tehsil_code,tehsil_name,district_name,grampanchayat_name,shape_spa',
    });
    return ((await getJson(`${ORSAC}wfs?${query}`, signal)).features ?? []) as PlotFeature[];
  };
  for (let i = 0; i < layers.length; i += 4) {
    const found = (await Promise.all(layers.slice(i, i + 4).map(l => run(l).catch(() => [] as PlotFeature[])))).flat();
    if (found.length) return found;
  }
  return [];
}

/** Approximate area of a lon/lat polygon in acres (spherical formula). */
export function areaAcres(feature: PlotFeature) {
  const R = 6378137;
  const ring = (points: number[][]) => {
    let total = 0;
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i], [x2, y2] = points[(i + 1) % points.length];
      total += (x2 - x1) * Math.PI / 180 * (2 + Math.sin(y1 * Math.PI / 180) + Math.sin(y2 * Math.PI / 180));
    }
    return Math.abs(total * R * R / 2);
  };
  const polygons = (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates) as number[][][][];
  const m2 = polygons.reduce((sum, rings) => sum + ring(rings[0]) - rings.slice(1).reduce((s, r) => s + ring(r), 0), 0);
  return m2 / 4046.8564224;
}

/** A village sheet and where it came from: our monthly copy, or 4K GEO itself, with the date it was read there. */
export interface VillageSheet { features: PlotFeature[]; date: string; live: boolean }
const sheetCache = new Map<string, VillageSheet>();
const sheetLoads = new Map<string, Promise<VillageSheet>>();

// Village outlines (no owner names) are also kept in this browser once read: until our copy has a newer one, or for a
// month where there is no copy. An older one still serves if nothing else answers.
const SHEET_STORE = 'land-village-sheets-v1';
const SHEET_FRESH = 30 * 24 * 60 * 60 * 1000;
const sheetKey = (code: string) => `/village-sheet/${code}`;
const day = (time: number) => new Date(time).toISOString().slice(0, 10);

async function savedSheet(code: string): Promise<VillageSheet & { savedAt: number } | null> {
  try {
    const value = await (await (await caches.open(SHEET_STORE)).match(sheetKey(code)))?.json();
    return Array.isArray(value?.features) && value.features.length && Number.isFinite(value.savedAt) ? { date: day(value.savedAt), live: true, ...value } : null;
  } catch { return null; }   // storage is off (private browsing) or full
}
async function saveSheet(code: string, sheet: VillageSheet) {
  try { await (await caches.open(SHEET_STORE)).put(sheetKey(code), Response.json({ ...sheet, savedAt: Date.now() })); } catch { /* it is read again next time */ }
}

/** A large request to a service that is busy on and off: wait longer, and ask once more. */
async function getSheetJson(url: string) {
  try { return await getJson(url, undefined, 45000); } catch {
    await new Promise(resolve => setTimeout(resolve, 2000));
    return getJson(url, undefined, 45000);
  }
}

/** A few plots come as a collection of pieces: the same as one plot with several parts. */
function wholePlot(feature: PlotFeature): PlotFeature {
  const shape = feature.geometry as unknown as { type: string; geometries?: { type: string; coordinates: unknown }[] };
  if (shape?.type !== 'GeometryCollection') return feature;
  const coordinates = (shape.geometries ?? []).flatMap(g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates as unknown[] : []);
  return { ...feature, geometry: { type: 'MultiPolygon', coordinates: coordinates as number[][][][] } };
}

async function readLive(district: string, tahasil: string, code: string): Promise<VillageSheet> {
  for (const layer of searchLayers(district, tahasil)) {
    const query = new URLSearchParams({
      service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName: 'revenue:' + layer.layer, outputFormat: 'application/json',
      srsName: 'EPSG:4326', CQL_FILTER: `revenue_village_code='${code}'`,
      propertyName: 'revenue_plot,revenue_village_code,revenue_village_name,tehsil_name,district_name,grampanchayat_name,shape_spa',
    });
    const features = ((await getSheetJson(`${ORSAC}wfs?${query}`)).features ?? []) as PlotFeature[];
    if (features.length) return { features: features.map(wholePlot), date: day(Date.now()), live: true };
  }
  return { features: [], date: day(Date.now()), live: true };
}

async function readSheet(district: string, tahasil: string, code: string): Promise<VillageSheet> {
  const [saved, index] = await Promise.all([savedSheet(code), copyIndex()]);
  const copy = index?.villages[code];
  if (saved && (copy ? saved.date >= copy.d : Date.now() - saved.savedAt < SHEET_FRESH)) return saved;
  try {
    const own = copy ? await copiedVillage(code).catch(() => null) : null;
    const sheet = own ? { ...own, live: false } : await readLive(district, tahasil, code);
    if (sheet.features.length) await saveSheet(code, sheet);
    return sheet;
  } catch (error) {
    if (saved) return saved;
    throw error;
  }
}

function shared(load: Promise<VillageSheet>, signal?: AbortSignal): Promise<VillageSheet> {
  if (!signal) return load;
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    load.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/** Every plot outline of one village, with its date. Screens asking for the same village share one request, which carries
 *  on when a screen closes so that the next one finds it ready. */
export async function villageSheetInfo(district: string, tahasil: string, village: string, signal?: AbortSignal): Promise<VillageSheet> {
  signal?.throwIfAborted();
  const code = tahasilCode(district, tahasil) + village.padStart(3, '0');
  const ready = sheetCache.get(code);
  if (ready) return ready;
  let load = sheetLoads.get(code);
  if (!load) {
    load = readSheet(district, tahasil, code).then(sheet => { sheetCache.set(code, sheet); return sheet; }).finally(() => sheetLoads.delete(code));
    load.catch(() => undefined);   // the screen that asked may have closed
    sheetLoads.set(code, load);
  }
  return shared(load, signal);
}
export const villageSheet = async (district: string, tahasil: string, village: string, signal?: AbortSignal) =>
  (await villageSheetInfo(district, tahasil, village, signal)).features;

/** Reads the village from 4K GEO now, past our copy (a plot divided since the copy was made). */
export async function liveVillageSheet(district: string, tahasil: string, village: string, signal?: AbortSignal): Promise<VillageSheet> {
  const code = tahasilCode(district, tahasil) + village.padStart(3, '0');
  const sheet = await shared(readLive(district, tahasil, code), signal);
  if (sheet.features.length) { sheetCache.set(code, sheet); await saveSheet(code, sheet); }
  return sheet;
}
