/**
 * Field-visit arithmetic for demarcation: GPS readings in degrees-minutes-seconds, Gunter's chain readings in metres,
 * and a check of the measured boundary (closing gap, area) from chain lengths laid along the GPS directions.
 * Plots are small, so a flat local projection around the first corner is accurate enough.
 */

export type GpsReading = { lat: number; lng: number; accuracy?: number; at?: string; manual?: boolean };
export type ChainReading = { chains?: number; links?: number };
export type FieldPoint = { gps?: GpsReading; distance?: ChainReading; closing?: boolean };

/** Gunter's chain: 66 ft = 20.1168 m, divided into 100 links. */
export const CHAIN_M = 20.1168;
export const LINK_M = CHAIN_M / 100;
const EARTH_M = 6371008.8;
const ACRE_M2 = 4046.8564224;

export function chainMetres(reading?: ChainReading): number | undefined {
  if (!reading) return undefined;
  const chains = Number(reading.chains ?? 0), links = Number(reading.links ?? 0);
  if (!Number.isFinite(chains) || !Number.isFinite(links) || chains < 0 || links < 0) return undefined;
  if (!reading.chains && !reading.links) return undefined;
  return chains * CHAIN_M + links * LINK_M;
}

/** "1-82" style: chains, then links as two digits (a fractional link keeps its decimals). */
export function chainLabel(reading?: ChainReading) {
  if (chainMetres(reading) === undefined) return '';
  const links = Number(reading?.links ?? 0);
  return `${Number(reading?.chains ?? 0)}-${links < 10 ? '0' : ''}${links}`;
}

export const metresLabel = (metres?: number) => metres === undefined ? '' : metres.toFixed(2);

export type Dms = { degrees: number; minutes: number; seconds: string; hemisphere: string };

/** Decimal degrees to degrees, minutes and seconds (seconds to 2 decimals, about 0.3 m). */
export function toDms(value: number, axis: 'lat' | 'lng'): Dms {
  const hemisphere = axis === 'lat' ? (value < 0 ? 'S' : 'N') : (value < 0 ? 'W' : 'E');
  let hundredths = Math.round(Math.abs(value) * 360000);
  const degrees = Math.floor(hundredths / 360000); hundredths -= degrees * 360000;
  const minutes = Math.floor(hundredths / 6000); hundredths -= minutes * 6000;
  return { degrees, minutes, seconds: (hundredths / 100).toFixed(2).padStart(5, '0'), hemisphere };
}

export function dmsLabel(value: number | undefined, axis: 'lat' | 'lng') {
  if (value === undefined || !Number.isFinite(value)) return '';
  const dms = toDms(value, axis);
  return `${dms.degrees}°${String(dms.minutes).padStart(2, '0')}'${dms.seconds}"${dms.hemisphere}`;
}

/**
 * Reads a typed coordinate: decimal degrees ("21.634127") or degrees, minutes, seconds in any punctuation
 * ("21 38 2.86", "21°38'02.86\"N"). S and W make it negative. Undefined if it is not a coordinate.
 */
export function parseCoordinate(text: string, axis: 'lat' | 'lng'): number | undefined {
  const numbers = text.replace(/,/g, '.').match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  if (!numbers.length || numbers.length > 3) return undefined;
  const [degrees, minutes = 0, seconds = 0] = numbers;
  if (numbers.length > 1 && (minutes >= 60 || seconds >= 60 || !Number.isInteger(degrees))) return undefined;
  let value = degrees + minutes / 60 + seconds / 3600;
  if (/[SWsw]|^\s*-/.test(text)) value = -value;
  const limit = axis === 'lat' ? 90 : 180;
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : undefined;
}

/** Great-circle distance in metres. */
export function gpsDistance(a?: GpsReading, b?: GpsReading): number | undefined {
  if (!a || !b) return undefined;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** A chain reading far from the GPS distance: more than the two readings' accuracy (at least 3 m) and more than 10%. */
export function distanceMismatch(chain?: number, gps?: number, accuracyA = 5, accuracyB = 5) {
  if (chain === undefined || gps === undefined) return false;
  const gap = Math.abs(chain - gps);
  return gap > Math.max(3, accuracyA + accuracyB) && gap > 0.1 * Math.max(chain, gps);
}

type Xy = { x: number; y: number };

/** East / north metres from an origin reading. */
function project(origin: GpsReading, point: GpsReading): Xy {
  const rad = Math.PI / 180;
  return { x: (point.lng - origin.lng) * rad * EARTH_M * Math.cos(origin.lat * rad), y: (point.lat - origin.lat) * rad * EARTH_M };
}

const shoelace = (corners: Xy[]) => Math.abs(corners.reduce((sum, corner, index) => {
  const next = corners[(index + 1) % corners.length];
  return sum + corner.x * next.y - next.x * corner.y;
}, 0)) / 2;

const heron = (a: number, b: number, c: number) => {
  const s = (a + b + c) / 2;
  const square = s * (s - a) * (s - b) * (s - c);
  return square > 0 ? Math.sqrt(square) : undefined;
};

export type Side = { from: number; to: number; chain?: number; gps?: number; length?: number; mismatch: boolean; label: string };

export type BoundaryCheck = {
  /** Corners of the plot in metres east / north of corner 1, after spreading the closing gap (for the sketch). */
  corners: Xy[];
  sides: Side[];
  closed: boolean;
  perimeter: number;
  /** How far the measured boundary ends from corner 1, before adjusting. */
  closingGap?: number;
  areaM2?: number;
  /** Exact area of a four-cornered plot from its four sides and the 1–3 diagonal, all by chain. */
  exactAreaM2?: number;
  /** Every side has a chain reading, so the area rests on the chain lengths. */
  allChained: boolean;
};

/**
 * Lays each side's length (the chain reading, or the GPS distance where there is none) along the GPS direction of that side,
 * starting at corner 1. When the boundary is closed, the gap between where it ends and corner 1 is spread over the corners in
 * proportion to the distance walked (Bowditch's rule), and the area is worked out from the adjusted corners.
 * Until then it is an open line through the corners read so far.
 */
export function checkBoundary(allPoints: FieldPoint[], diagonal?: ChainReading): BoundaryCheck | undefined {
  // Drawn as the boundary is walked: corners from point 1 up to the first one not read yet (empty boxes are skipped).
  const firstGap = allPoints.findIndex(point => !point.gps);
  const points = firstGap === -1 ? allPoints : allPoints.slice(0, firstGap);
  if (points.length < 2) return undefined;
  const origin = points[0].gps!;
  const closed = points.length >= 4 && Boolean(points[points.length - 1].closing);
  const raw = points.map(point => project(origin, point.gps!));
  const sides: Side[] = [];
  const walked: Xy[] = [{ x: 0, y: 0 }];
  let perimeter = 0;
  for (let index = 1; index < points.length; index++) {
    const chain = chainMetres(points[index].distance);
    const gps = gpsDistance(points[index - 1].gps, points[index].gps);
    const length = chain ?? gps ?? 0;
    const dx = raw[index].x - raw[index - 1].x, dy = raw[index].y - raw[index - 1].y;
    const norm = Math.hypot(dx, dy) || 1;
    const last = walked[walked.length - 1];
    walked.push({ x: last.x + dx / norm * length, y: last.y + dy / norm * length });
    perimeter += length;
    const to = closed && index === points.length - 1 ? 1 : index + 1;
    sides.push({ from: index, to, chain, gps, length, label: chainLabel(points[index].distance),
      mismatch: distanceMismatch(chain, gps, points[index - 1].gps?.accuracy, points[index].gps?.accuracy) });
  }
  const allChained = sides.every(side => side.chain !== undefined);
  if (!closed) return { corners: walked, sides, closed, perimeter, allChained };
  const end = walked[walked.length - 1];
  const closingGap = Math.hypot(end.x, end.y);
  let along = 0;
  const adjusted = walked.map((corner, index) => {
    if (index > 0) along += sides[index - 1].length ?? 0;
    const share = perimeter ? along / perimeter : 0;
    return { x: corner.x - end.x * share, y: corner.y - end.y * share };
  }).slice(0, -1);
  const result: BoundaryCheck = { corners: adjusted, sides, closed, perimeter, closingGap, areaM2: shoelace(adjusted), allChained };
  const d = chainMetres(diagonal);
  if (adjusted.length === 4 && allChained && d !== undefined) {
    const [s12, s23, s34, s41] = sides.map(side => side.chain!);
    const first = heron(s12, s23, d), second = heron(d, s34, s41);
    if (first !== undefined && second !== undefined) result.exactAreaM2 = first + second;
  }
  return result;
}

export const acres = (m2: number) => m2 / ACRE_M2;
export const hectaresOf = (m2: number) => m2 / 10000;

/** The recorded area as acres from text such as "0.4300" or "0.43 Ac"; undefined if there is none. */
export function recordedAcres(area?: string) {
  const digits = (area ?? '').replace(/[୦-୯]/gu, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit)));
  const value = Number(digits.match(/\d+(?:\.\d+)?/)?.[0] ?? NaN);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}
