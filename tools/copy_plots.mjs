// Saves our own copy of the 4K GEO plot outlines of a tahasil in public/plots, one small file per village (no owner names).
// node tools/copy_plots.mjs [only these village codes…]   Used by .github/workflows/plots.yml once a month.
// A village's file is replaced only when the new answer is complete, so a bad night at 4K GEO never damages the copy.
import fs from 'node:fs';

const TAHASIL = { layer: 'keonjhar_champua' };
const WFS = 'https://mapserver.odisha4kgeo.in/geoserver/revenue/wfs?', OUT = new URL('../public/plots/', import.meta.url);
const INDEX = new URL('index.json', OUT), STOP = Date.now() + 100 * 60 * 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms)), today = new Date().toISOString().slice(0, 10);
const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX)) : { villages: {} };
const only = process.argv.slice(2);
// The tahasil's villages: those in the copy, and those 4K GEO had no plots for
const codes = [...Object.keys(index.villages), ...(index.empty ?? [])].filter(c => !only.length || only.includes(c)).sort();

async function read(code) {
  const q = new URLSearchParams({ service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName: 'revenue:' + TAHASIL.layer, outputFormat: 'application/json', srsName: 'EPSG:4326',
    CQL_FILTER: `revenue_village_code='${code}'`, propertyName: 'revenue_plot,revenue_village_code,revenue_village_name,tehsil_name,district_name,grampanchayat_name,shape_spa' });
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(WFS + q, { signal: AbortSignal.timeout(90000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (!Array.isArray(j.features) || j.features.length !== j.totalFeatures) throw new Error(`${j.features?.length} of ${j.totalFeatures} plots`);
      // A few plots come as a collection of pieces: the same as one plot with several parts
      for (const f of j.features) if (f.geometry?.type === 'GeometryCollection') f.geometry = { type: 'MultiPolygon', coordinates: f.geometry.geometries.flatMap(g => g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) };
      if (j.features.some(f => f.properties.revenue_village_code !== code || !/Polygon$/.test(f.geometry?.type))) throw new Error('unexpected plot');
      return j.features;
    } catch (e) { if (attempt === 3) throw e; await sleep(attempt * 10000); }
  }
}

// Corners as whole numbers (1 = 0.0000001 degree, about 1 cm), each as the step from the corner before it.
const ring = points => { let a = 0, b = 0; return points.flatMap(([x, y]) => { const u = Math.round(x * 1e7), v = Math.round(y * 1e7), step = [u - a, v - b]; a = u; b = v; return step; }); };
const polygons = g => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map(p => p.map(ring));
const most = values => { const n = new Map(); for (const v of values) if (v) n.set(v, (n.get(v) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''; };

let saved = 0, kept = 0, empty = 0;
for (const code of codes) {
  if (Date.now() > STOP) { console.log('Out of time; the rest keep their old copy.'); break; }
  const old = index.villages[code];
  try {
    const features = await read(code);
    index.empty = (index.empty ?? []).filter(c => c !== code); if (!features.length) { empty++; if (!old) index.empty.push(code); console.log(code, 'no plots on 4K GEO', old ? '(old copy kept)' : ''); continue; }
    if (old && features.length < old.n * 0.95) throw new Error(`only ${features.length} plots, the copy has ${old.n}`);
    const p = features.map(f => f.properties), file = { v: 1, code, name: most(p.map(x => x.revenue_village_name)), gp: most(p.map(x => x.grampanchayat_name)), tahasil: most(p.map(x => x.tehsil_name)), district: most(p.map(x => x.district_name)),
      // sorted, so a village that has not changed gives the same file
      plots: features.map(f => [f.properties.revenue_plot ?? '', polygons(f.geometry)]).map(x => [x, JSON.stringify(x)]).sort((a, b) => a[0][0].localeCompare(b[0][0], 'en', { numeric: true }) || (a[1] < b[1] ? -1 : 1)).map(x => x[0]) };
    fs.writeFileSync(new URL(code + '.json', OUT), JSON.stringify(file));
    const all = features.flatMap(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat(2)), edge = (i, pick) => Number(all.reduce((m, c) => pick(m, c[i]), all[0][i]).toFixed(6));
    index.villages[code] = { n: features.length, d: today, b: [edge(0, Math.min), edge(1, Math.min), edge(0, Math.max), edge(1, Math.max)] };   // plots, date of the copy, [west, south, east, north]
    saved++; console.log(code, features.length);
  } catch (e) { kept++; console.log(code, 'NOT UPDATED:', e.name === 'TimeoutError' ? 'no answer' : e.message); }
  fs.writeFileSync(INDEX, JSON.stringify(index));
  await sleep(1500);
}
// The sites draw this whole map layer from the copy only when the copy holds (nearly) all of its plots
try {
  const t = await (await fetch(WFS + new URLSearchParams({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'revenue:' + TAHASIL.layer, resultType: 'hits' }), { signal: AbortSignal.timeout(60000) })).text();
  const total = Number(t.match(/numberMatched="(\d+)"/)?.[1]), have = Object.values(index.villages).reduce((n, v) => n + v.n, 0);
  if (total) { index.layers = have >= total * 0.99 ? [TAHASIL.layer] : []; console.log(`The copy has ${have} of the layer's ${total} plots.`); }
} catch { console.log('The layer total could not be read.'); }
index.layers ??= [];
index.at = new Date().toISOString();   // last run
fs.writeFileSync(INDEX, JSON.stringify(index));
console.log(`Saved ${saved}, not updated ${kept}, empty ${empty}, of ${codes.length}.`);
if (!saved) process.exit(1);
