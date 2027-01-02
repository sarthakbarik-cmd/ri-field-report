// Our own copy of the 4K GEO plot outlines (Champua tahasil), kept with this site (public/plots) and refreshed once a month by
// tools/copy_plots.mjs. 4K GEO itself is often down or slow. Outlines, plot numbers and village names only.
import type { PlotFeature } from './orsac';

const COPY = `${import.meta.env.BASE_URL}plots/`;
type Box = number[];   // [west, south, east, north]
interface CopyIndex { layers: string[]; villages: Record<string, { n: number; d: string; b: Box }> }
interface VillageFile { v: number; code: string; name: string; gp: string; tahasil: string; district: string; plots: [string, number[][][]][] }

const getJson = async (url: string, wait: number) => {
  const response = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(wait) });
  if (!response.ok) throw new Error(`The map copy returned HTTP ${response.status}.`);
  return response.json();
};

let index: Promise<CopyIndex | null> | null = null;
/** What the copy holds; null when it cannot be reached (4K GEO is then used, and the copy is tried again later). */
export function copyIndex(): Promise<CopyIndex | null> {
  return index ??= getJson(COPY + 'index.json', 10000).then(value => value?.villages && Array.isArray(value.layers) ? value as CopyIndex : null).catch(() => null)
    .then(value => { if (!value) setTimeout(() => { index = null; }, 30000); return value; });
}

const boxes = new WeakMap<PlotFeature, Box>();
const polygons = (feature: PlotFeature) => (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates) as number[][][][];
export function plotBox(feature: PlotFeature) {
  let box = boxes.get(feature);
  if (!box) {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const polygon of polygons(feature)) for (const [x, y] of polygon[0]) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
    boxes.set(feature, box);
  }
  return box;
}
export const meets = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

// Corners are whole numbers (1 = 0.0000001 degree), each the step from the corner before it.
function decode(file: VillageFile): PlotFeature[] {
  const ring = (steps: number[]) => { const points: number[][] = []; let x = 0, y = 0; for (let i = 0; i < steps.length; i += 2) { x += steps[i]; y += steps[i + 1]; points.push([x / 1e7, y / 1e7]); } return points; };
  const common = { revenue_village_code: file.code, revenue_village_name: file.name, grampanchayat_name: file.gp, tehsil_name: file.tahasil, district_name: file.district };
  return file.plots.map(([plot, shape]) => {
    const coordinates = (shape as unknown as number[][][]).map(polygon => polygon.map(ring));
    return { type: 'Feature', geometry: coordinates.length === 1 ? { type: 'Polygon', coordinates: coordinates[0] } : { type: 'MultiPolygon', coordinates }, properties: { revenue_plot: plot, ...common } };
  });
}

const villages = new Map<string, Promise<PlotFeature[]>>();
/** Every plot of a village from the copy, or null when the copy does not have the village. */
export async function copiedVillage(code: string): Promise<{ features: PlotFeature[]; date: string } | null> {
  const entry = (await copyIndex())?.villages[code];
  if (!entry) return null;
  let load = villages.get(code);
  if (!load) {
    // The date in the address makes the browser fetch a refreshed village, and keep an unchanged one.
    load = getJson(`${COPY}${code}.json?${entry.d}`, 30000).then(file => {
      if (file?.v !== 1 || file.code !== code || !file.plots?.length) throw new Error('Unreadable map copy.');
      return decode(file as VillageFile);
    });
    load.catch(() => villages.delete(code));
    villages.set(code, load);
  }
  return { features: await load, date: entry.d };
}

/** Map service layers the copy replaces completely. */
export const copiedLayers = async () => (await copyIndex())?.layers ?? [];

/** Copied plots that reach into any of the given boxes. */
export async function copiedPlotsIn(areas: Box[]): Promise<PlotFeature[]> {
  const list = await copyIndex();
  if (!list) return [];
  const codes = Object.keys(list.villages).filter(code => areas.some(area => meets(list.villages[code].b, area)));
  const all = (await Promise.all(codes.map(code => copiedVillage(code)))).flatMap(value => value?.features ?? []);
  return all.filter(feature => areas.some(area => meets(plotBox(feature), area)));
}

const within = (x: number, y: number, feature: PlotFeature) => {
  let odd = false;
  for (const polygon of polygons(feature)) for (const ring of polygon) for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};
export async function copiedPlotAt(lat: number, lng: number) {
  return (await copiedPlotsIn([[lng, lat, lng, lat]])).find(feature => within(lng, lat, feature)) ?? null;
}
