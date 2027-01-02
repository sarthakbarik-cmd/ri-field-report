// Draws plot outlines and numbers on the map, as 4K GEO's own map pictures do.
import L from 'leaflet';
import { plotBox } from './villageCopy';
import type { PlotFeature } from './orsac';

const centres = new WeakMap<PlotFeature, [number, number]>();
/** Middle of the plot's largest outline, for its number. */
function centre(feature: PlotFeature) {
  let at = centres.get(feature);
  if (at) return at;
  const [x0, y0] = plotBox(feature);
  let best = -1; at = [x0, y0];
  for (const polygon of (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates) as number[][][][]) {
    let area = 0, x = 0, y = 0;
    const ring = polygon[0];
    for (let i = 1; i < ring.length; i++) {
      // from the plot's own corner: degrees squared are too small to add up safely otherwise
      const ax = ring[i - 1][0] - x0, ay = ring[i - 1][1] - y0, bx = ring[i][0] - x0, by = ring[i][1] - y0, cross = ax * by - bx * ay;
      area += cross; x += (ax + bx) * cross; y += (ay + by) * cross;
    }
    if (Math.abs(area) > best && area) { best = Math.abs(area); at = [x0 + x / (3 * area), y0 + y / (3 * area)]; }
  }
  centres.set(feature, at);
  return at;
}

/** The plots for a tile's [west, south, east, north], and whether to draw their outlines or only their numbers. */
export type PlotSource = (box: number[]) => Promise<{ features: PlotFeature[]; lines: boolean }>;

const PlotTiles = L.GridLayer.extend({
  createTile(this: L.GridLayer, coords: L.Coords, done: L.DoneCallback) {
    const size = this.getTileSize(), ratio = Math.min(window.devicePixelRatio || 1, 2), tile = document.createElement('canvas');
    tile.width = size.x * ratio; tile.height = size.y * ratio;
    const map = (this as unknown as { _map: L.Map })._map, origin = coords.scaleBy(size);
    // a little beyond the tile, so that a number on its edge is drawn by both neighbours
    const nw = map.unproject(origin.subtract([30, 30]), coords.z), se = map.unproject(origin.add(size).add([30, 30]), coords.z);
    (this.options as { source: PlotSource }).source([nw.lng, se.lat, se.lng, nw.lat]).then(({ features, lines }) => {
      const g = tile.getContext('2d');
      if (g) {
        const at = ([lng, lat]: number[]) => map.project([lat, lng], coords.z).subtract(origin);
        g.scale(ratio, ratio); g.strokeStyle = '#00e5ff'; g.lineWidth = 1.2; g.lineJoin = 'round'; g.beginPath();
        if (lines) for (const feature of features) for (const polygon of (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates) as number[][][][])
          for (const ring of polygon) ring.forEach((point, i) => { const p = at(point); if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); });
        g.stroke();
        g.font = '600 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.fillStyle = '#0f172a';
        for (const feature of features) {
          const plot = feature.properties.revenue_plot, [w, s, e, n] = plotBox(feature), a = at([w, n]), b = at([e, s]);
          if (!plot || b.y - a.y < 11 || b.x - a.x < g.measureText(plot).width) continue;   // no room at this zoom
          const p = at(centre(feature)); g.strokeText(plot, p.x, p.y); g.fillText(plot, p.x, p.y);
        }
      }
      done(undefined, tile);
    }).catch(error => done(error as Error, tile));
    return tile;
  },
});

export const plotTiles = (source: PlotSource, options: L.GridLayerOptions) =>
  new (PlotTiles as unknown as new (options: L.GridLayerOptions & { source: PlotSource }) => L.GridLayer)({ ...options, source });
