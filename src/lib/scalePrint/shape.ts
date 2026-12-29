// Plot outlines in metres around one point, and the few measurements a scale print needs.
import type { PlotFeature } from '../landSearch/orsac';

export type P = [number, number];
export type Shape = { plot: string; code: string; village: string; rings: P[][]; box: [number, number, number, number] };

const rad = Math.PI / 180;
/** Longitude/latitude to metres (east, north) of a centre. Exact to millimetres over a few hundred metres. */
export function metres([lng0, lat0]: P) {
  const ky = 111132.95 - 559.85 * Math.cos(2 * lat0 * rad) + 1.17 * Math.cos(4 * lat0 * rad), kx = 111412.88 * Math.cos(lat0 * rad) - 93.5 * Math.cos(3 * lat0 * rad);
  return ([x, y]: number[]): P => [(x - lng0) * kx, (y - lat0) * ky];
}
export const polygons = (f: PlotFeature) => (f.geometry?.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates : []) as number[][][][];
export const boxOf = (pts: number[][]): [number, number, number, number] => pts.reduce<[number, number, number, number]>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);

export function toShape(f: PlotFeature, to: (p: number[]) => P): Shape | null {
  const rings = polygons(f).flat().map(r => r.map(to)).filter(r => r.length > 3); if (!rings.length) return null;
  return { plot: f.properties.revenue_plot ?? '', code: f.properties.revenue_village_code ?? '', village: f.properties.revenue_village_name ?? '', rings, box: boxOf(rings.flat()) };
}

const toSegment = ([px, py]: P, [ax, ay]: P, [bx, by]: P) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - k * dx, py - ay - k * dy);
};
export function toEdge(p: P, s: Shape) { let d = Infinity; for (const r of s.rings) for (let i = 1; i < r.length; i++) d = Math.min(d, toSegment(p, r[i - 1], r[i])); return d; }
export function inside([x, y]: P, s: Shape) {
  let c = false; for (const r of s.rings) for (let i = 1; i < r.length; i++) { const [ax, ay] = r[i - 1], [bx, by] = r[i]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c; }
  return c;
}
/** Gap between two plots, 0 when they overlap. Stops looking beyond `limit`. */
export function gap(a: Shape, b: Shape, limit = Infinity) {
  if (Math.max(a.box[0] - b.box[2], b.box[0] - a.box[2], a.box[1] - b.box[3], b.box[1] - a.box[3]) > limit) return Infinity;
  if (inside(a.rings[0][0], b) || inside(b.rings[0][0], a)) return 0;
  let d = Infinity; for (const r of a.rings) for (const p of r) d = Math.min(d, toEdge(p, b)); for (const r of b.rings) for (const p of r) d = Math.min(d, toEdge(p, a)); return d;
}
const area2 = (r: P[]) => r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0);
export const largestRing = (s: Shape) => s.rings.reduce((a, b) => Math.abs(area2(b)) > Math.abs(area2(a)) ? b : a);
export const anticlockwise = (r: P[]) => area2(r) > 0;

/** The roomiest point inside the plot, for its number, and the free distance around it. */
export function labelPoint(s: Shape, view = s.box): { at: P; room: number } {
  let [x0, y0, x1, y1] = [Math.max(s.box[0], view[0]), Math.max(s.box[1], view[1]), Math.min(s.box[2], view[2]), Math.min(s.box[3], view[3])], at: P = [(x0 + x1) / 2, (y0 + y1) / 2], room = -1;
  for (let pass = 0; pass < 5; pass++) {
    const w = (x1 - x0) / 14, v = (y1 - y0) / 14;
    for (let i = 0; i <= 14; i++) for (let j = 0; j <= 14; j++) {
      const p: P = [x0 + i * w, y0 + j * v]; if (p[0] < view[0] || p[0] > view[2] || p[1] < view[1] || p[1] > view[3] || !inside(p, s)) continue;
      const d = Math.min(toEdge(p, s), p[0] - view[0], view[2] - p[0], p[1] - view[1], view[3] - p[1]); if (d > room) { room = d; at = p; }
    }
    [x0, y0, x1, y1] = [at[0] - w, at[1] - v, at[0] + w, at[1] + v];
  }
  return { at, room };
}

/** Drops points that move the outline by less than `by` metres, leaving the real corners. */
export function corners(ring: P[], by = 1): P[] {
  const r = ring.slice(0, -1); let a = 0, b = 0, far = -1;
  for (let i = 0; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]); if (d > far) { far = d; a = i; } }
  far = -1; for (let i = 0; i < r.length; i++) { const d = Math.hypot(r[i][0] - r[a][0], r[i][1] - r[a][1]); if (d > far) { far = d; b = i; } }
  const loop = [...r.slice(a), ...r.slice(0, a)], m = (b - a + r.length) % r.length;
  const cut = (p: P[]): P[] => { let k = 0, d = by; for (let i = 1; i < p.length - 1; i++) { const x = toSegment(p[i], p[0], p[p.length - 1]); if (x > d) { d = x; k = i; } } return k ? [...cut(p.slice(0, k + 1)).slice(0, -1), ...cut(p.slice(k))] : [p[0], p[p.length - 1]]; };
  return [...cut(loop.slice(0, m + 1)).slice(0, -1), ...cut([...loop.slice(m), loop[0]])];
}

/** True when part of the plot's outline has no plot of the given ones beyond it: the village edge. */
export function openEdge(main: Shape, others: Shape[]) {
  for (const r of main.rings) for (let i = 1; i < r.length; i++) {
    const [ax, ay] = r[i - 1], [bx, by] = r[i], l = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(l / 5)); if (l < .5) continue;
    for (let k = 0; k < n; k++) for (const side of [1, -1]) {
      const f = (k + .5) / n, p: P = [ax + (bx - ax) * f - side * (by - ay) / l * 2.5, ay + (by - ay) * f + side * (bx - ax) / l * 2.5];
      if (!inside(p, main) && !others.some(o => p[0] >= o.box[0] && p[0] <= o.box[2] && p[1] >= o.box[1] && p[1] <= o.box[3] && inside(p, o))) return true;
    }
  }
  return false;
}
