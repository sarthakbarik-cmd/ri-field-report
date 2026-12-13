// ORSAC 4kGeo cadastral map service (Government of Odisha), read from the browser.
// One layer per tahasil; plot outlines with village and plot number. No owner names.
import layers from '../../data/orsacLayers.json';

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

export function layerFor(district: string, tahasil: string) {
  return orsacLayers.find(l => l.d === String(Number(district)) && l.t === String(Number(tahasil)));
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

async function getJson(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { credentials: 'omit', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`The map service returned HTTP ${response.status}.`);
  return response.json();
}

/** The plot under a map point, if any. */
export async function plotAt(lat: number, lng: number, signal?: AbortSignal): Promise<PlotFeature | null> {
  const candidates = layersInView([lng, lat, lng, lat], 4);
  if (!candidates.length) return null;
  const d = 0.00005;
  const names = candidates.map(l => 'revenue:' + l.layer).join(',');
  const query = new URLSearchParams({
    service: 'WMS', version: '1.1.1', request: 'GetFeatureInfo', layers: names, query_layers: names, styles: '',
    srs: 'EPSG:4326', bbox: [lng - d, lat - d, lng + d, lat + d].join(','), width: '101', height: '101', x: '50', y: '50',
    info_format: 'application/json', feature_count: '1',
  });
  const json = await getJson(`${ORSAC}wms?${query}`, signal);
  return json.features?.[0] ?? null;
}

/** Finds a plot's outline by village and plot number. */
export async function findPlot(district: string, tahasil: string, village: string, plot: string, signal?: AbortSignal): Promise<PlotFeature[]> {
  const layer = layerFor(district, tahasil);
  if (!layer) throw new Error('This tahasil is not in the 4kGeo map service.');
  const safePlot = plot.replace(/[^0-9/]/g, '');
  const run = async (filter: string) => {
    const query = new URLSearchParams({
      service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'revenue:' + layer.layer, outputFormat: 'application/json',
      srsName: 'EPSG:4326', count: '400', CQL_FILTER: filter,
      propertyName: 'revenue_plot,revenue_village_code,revenue_village_name,tehsil_code,tehsil_name,district_name,grampanchayat_name,shape_spa',
    });
    return ((await getJson(`${ORSAC}wfs?${query}`, signal)).features ?? []) as PlotFeature[];
  };
  const code = tahasilCode(district, tahasil);
  let found = await run(`revenue_village_code='${code}${village.padStart(3, '0')}' AND revenue_plot='${safePlot}'`);
  if (!found.length) {
    found = (await run(`tehsil_code='${code}' AND revenue_plot='${safePlot}'`))
      .filter(f => bhulekhCodes(f.properties.revenue_village_code)?.village === String(Number(village)));
  }
  return found;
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
