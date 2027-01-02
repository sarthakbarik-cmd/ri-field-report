// "Print to scale": a few chosen plots, or all plots of one khata, with their boundary plots at 16 or 32 inches to a mile, on A4 or A3.
// Plots that fit together share a map; plots further apart get a map each, all at the same true scale.
// Details are read from Bhulekh only for what is ticked, and kept in memory only.
// The same print as on the public map (champua-map repo, search/print.ts). Added here: the demarcation trace (case line, signature
// space, its own footer) and the app's Back history. Make other changes in both places.
import './print.css';
import { $, h, svg, type Child } from './dom';
import { cachedPlots, fetchRoR, loadVillagePlots, totalArea, type RoRRecord, type VillageRef } from '../landSearch/bhulekhIndex';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { latinHint } from '../landSearch/odiaMatch';
import { copiedLayers, copiedPlotsIn } from '../landSearch/villageCopy';
import { ORSAC, cleanVillageName, layersInView, type PlotFeature } from '../landSearch/orsac';
import { parseRecordedTenants, type RecordedTenant } from '../../utils/recordedTenants';
import { anticlockwise, boxOf, corners, gap, labelPoint, largestRing, metres, openEdge, polygons, toShape, type Shape } from './shape';

type Row = { khata: string; kisam: string; area: string; tenants: RecordedTenant[]; text: string };
type Group = { mains: Shape[]; touch: Shape[]; box: Shape['box']; letter: string };   // plots that share one map
type Detail = { state: 'ok'; rows: Row[] } | { state: 'none' | 'unread' | 'other' | 'reading' };
export type PrintInput = { village: VillageRef; plots: PlotFeature[]; khata?: { no: string; record: RoRRecord }; sheet: PlotFeature[]; records: Map<string, RoRRecord>; lang: 'en' | 'or'; place: string; hint: string;
  /** A demarcation case's trace: its case line, who signs (roles only), and its plots that are not on the map. */
  trace?: { line: string; signers: string[]; missing: string[] } };

const PAPER = { A4: [210, 297], A3: [297, 420] } as const, SCALE = { 16: 3960, 32: 1980 } as const;
const MARGIN = 12, GREY = ['#b5b5b5', '#444444', '#c00000'], FILL = ['#ffffff', '#eef3ef', '#fff6d9'], INK = ['#8a8a8a', '#111111', '#a00000'];
const MOST = 6;   // plots in one trace
const choice = { inch: 16 as 16 | 32, paper: 'A4' as 'A4' | 'A3', wide: false, near: 0, mine: true, mineTenants: false, sides: false, others: false, othersTenants: false, signs: true };   // kept while the page is open

/** Opens the print view. Returns a function that closes it. */
export function openPrint(input: PrintInput, onClose: () => void) {
  const { village: v, lang, records } = input, t = (en: string, or: string) => lang === 'or' ? or : en, life = new AbortController();
  const title = document.title, scroll = scrollY, khata = input.khata, trace = input.trace, ownCode = input.plots[0].properties.revenue_village_code ?? '';
  const b = boxOf(input.plots.flatMap(f => polygons(f).flat(2))), to = metres([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]);
  const village = input.sheet.map(f => toShape(f, to)).filter((s): s is Shape => !!s);
  // The chosen plots, as they are in the village map (a tapped plot can come from another copy of it)
  let mains = [...new Set(input.plots.map(f => { const s = toShape(f, to)!, at = input.sheet.indexOf(f); return (at >= 0 && village.find(x => x.plot === s.plot && x.box.every((n, i) => n === s.box[i]))) || village.find(x => x.plot === s.plot && gap(x, s, 1) === 0) || s; }))];
  let beyond: Shape[] = [], around: { s: Shape; gap: number }[] = [];   // plots of the next village; plots near the chosen ones
  const measure = () => { const chosen = new Set(mains); around = [...village, ...beyond].filter(s => !chosen.has(s)).map(s => { let d = Infinity; for (const m of mains) { d = Math.min(d, gap(m, s, 61)); if (!d) break; } return { s, gap: d }; }).filter(x => x.gap <= 60); };
  measure();
  let edge: '' | 'loading' | 'failed' = '', reading: { done: number; total: number } | null = null, failed = false, run = new AbortController();
  const details = new Map<string, Detail>();   // own village's plot number -> what Bhulekh says

  const touching = () => around.filter(x => x.gap < 1).map(x => x.s);
  const own = (s: Shape) => s.code === ownCode;
  const numbers = () => [...new Set(mains.map(s => s.plot))];
  const boundary = () => { const seen = new Map<string, Shape>(), mine = numbers(); touching().forEach(s => { if (s.plot && !(own(s) && mine.includes(s.plot))) seen.set(`${s.code}/${s.plot}`, s); }); return [...seen.values()].sort((a, c) => +own(c) - +own(a) || a.village.localeCompare(c.village) || a.plot.localeCompare(c.plot, 'en', { numeric: true })); };

  // ---------- Reading ----------
  /** Plots across the village edge, from the same map service. */
  let edgeCall = new AbortController();
  async function readEdge() {
    edgeCall.abort(); edgeCall = new AbortController(); const stop = AbortSignal.any([life.signal, edgeCall.signal]);
    const known = [...mains, ...touching().filter(own)], open = mains.filter(m => openEdge(m, known.filter(s => s !== m))).slice(0, 40);
    if (!open.length) return;
    edge = 'loading'; draw();
    try {
      const round = (s: Shape) => { const [w, e] = [s.box[0] - 70, s.box[2] + 70], [so, no] = [s.box[1] - 70, s.box[3] + 70], [x0, y0] = to([0, 0]), [x1, y1] = to([1, 1]), lng = (x: number) => ((x - x0) / (x1 - x0)).toFixed(6), lat = (y: number) => ((y - y0) / (y1 - y0)).toFixed(6); return [lng(w), lat(so), lng(e), lat(no)].map(Number); };
      const boxes = open.map(round), box = boxOf(boxes.flatMap(x => [[x[0], x[1]], [x[2], x[3]]]));
      const take = (features: PlotFeature[]) => { beyond = features.filter(f => f.properties.revenue_village_code !== ownCode).map(f => toShape(f, to)).filter((s): s is Shape => !!s); measure(); };
      // Our own copy first; 4K GEO is asked only when the copy leaves part of the edge open (the tahasil's border)
      const [copied, near] = await Promise.all([copiedLayers(), copiedPlotsIn(boxes).catch(() => [] as PlotFeature[])]); if (stop.aborted) return;
      if (near.length) { take(near); const all = [...mains, ...touching()]; if (!open.some(m => openEdge(m, all.filter(s => s !== m)))) { edge = ''; draw(); return; } }
      const lists = await Promise.all(layersInView(box, 4).filter(l => !near.length || !copied.includes(l.layer)).map(async l => {
        const q = new URLSearchParams({ service: 'WFS', version: '1.0.0', request: 'GetFeature', typeName: `revenue:${l.layer}`, outputFormat: 'application/json', srsName: 'EPSG:4326', maxFeatures: '1000', CQL_FILTER: boxes.map(x => `BBOX(shape_spa,${x.join(',')})`).join(' OR '), propertyName: 'revenue_plot,revenue_village_code,revenue_village_name,shape_spa' });
        const r = await fetch(`${ORSAC}wfs?${q}`, { credentials: 'omit', signal: AbortSignal.any([stop, AbortSignal.timeout(20000)]) }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return ((await r.json()).features ?? []) as PlotFeature[];
      }));
      if (stop.aborted) return; take([...near, ...lists.flat()]); edge = '';
    } catch { if (stop.aborted) return; edge = 'failed'; }
    draw();
  }

  /** Reads khata, kisam, area and tenants of the plots whose boxes are ticked. */
  async function readDetails() {
    run.abort(); run = new AbortController(); const signal = AbortSignal.any([life.signal, run.signal]);
    const wanted = [...(!khata && (choice.mine || choice.mineTenants) ? numbers() : []), ...(choice.others || choice.othersTenants ? boundary().filter(own).map(s => s.plot) : [])].filter(p => !['ok', 'none'].includes(details.get(p)?.state ?? ''));
    reading = null; failed = false; if (!wanted.length) { draw(); return; }
    wanted.forEach(p => details.set(p, { state: 'reading' })); reading = { done: 0, total: 0 }; draw();
    const step = (done: number, total: number) => { if (!signal.aborted) { reading = { done, total }; drawStatus(); } };
    try {
      const list = cachedPlots(v) ?? await loadVillagePlots(v, signal, p => step(p.done, p.total)); if (signal.aborted) return;
      const khatas = [...new Set(wanted.flatMap(p => list.plots.get(p) ?? []))], got = new Map<string, RoRRecord>(); let done = 0; step(0, khatas.length);
      const queue = [...khatas];
      await Promise.all([1, 2, 3].map(async () => {
        for (let k = queue.shift(); k && !signal.aborted; k = queue.shift()) {
          const key = `${v.district}/${v.tahasil}/${v.village}/${k}`;
          try { const r = records.get(key) ?? await fetchRoR(v, k, signal, true); if (r.complete) records.set(key, r); got.set(k, r); } catch { /* printed as "not read" */ }
          step(++done, khatas.length);
        }
      }));
      if (signal.aborted) return;
      for (const p of wanted) {
        const ks = list.plots.get(p) ?? [];
        if (!ks.length) { details.set(p, { state: list.failed.length ? 'unread' : 'none' }); continue; }
        if (ks.some(k => !got.has(k))) { details.set(p, { state: 'unread' }); continue; }
        details.set(p, { state: 'ok', rows: ks.flatMap(k => {
          const r = got.get(k)!, text = r.recordedTenantsText ?? '', tenants = parseRecordedTenants(text, v.villageName ?? ''), rows = r.rows.filter(x => x.plot === p), no = t('not read', 'ପଢ଼ାଗଲା ନାହିଁ');
          return (rows.length ? rows : [{ kisam: no, area: no }]).map(x => ({ khata: k, kisam: x.kisam || '—', area: x.area, tenants, text }));
        }) });
      }
    } catch { if (signal.aborted) return; wanted.forEach(p => details.set(p, { state: 'unread' })); }
    failed = wanted.some(p => details.get(p)?.state === 'unread'); reading = null; draw();
  }

  // ---------- The sheet ----------
  const word = (d?: Detail) => !d || d.state === 'reading' ? '…' : d.state === 'none' ? t('not in Bhulekh', 'ଭୂଲେଖରେ ନାହିଁ') : d.state === 'unread' ? t('not read', 'ପଢ଼ାଗଲା ନାହିଁ') : '';
  const tenant = (p: RecordedTenant) => [p.name, p.relative && `${p.relative.kind === 'husband' ? 'ସ୍ୱା' : 'ପି'}: ${p.relative.name}`, p.village && `ସା: ${p.village}`].filter(Boolean).join(', ');   // caste is left out on purpose
  const people = (r: Row) => r.tenants.length ? r.tenants.map(tenant) : [r.text || '—'];
  const villageName = (s: Shape) => cleanVillageName(s.village), forest = (s: Shape) => !/^\d{5,}$/.test(s.code) && /\br\.?f\b|forest/i.test(s.village);   // forest blocks have no village code or real plot number

  const span = (list: Shape[]) => boxOf(list.flatMap(s => [[s.box[0], s.box[1]], [s.box[2], s.box[3]]]));
  /** Puts plots together that fit on a map of w x h mm, nearest first. */
  function groups(k: number, w: number, h2: number): Group[] {
    const of = new Map(mains.map(s => [s, [s]])), pairs: [number, Shape, Shape][] = [];
    mains.forEach((a, i) => mains.slice(i + 1).forEach(c => pairs.push([Math.hypot(Math.max(0, a.box[0] - c.box[2], c.box[0] - a.box[2]), Math.max(0, a.box[1] - c.box[3], c.box[1] - a.box[3])), a, c])));
    for (const [, a, c] of pairs.sort((x, y) => x[0] - y[0])) {
      const p = of.get(a)!, q = of.get(c)!; if (p === q) continue; const x = span([...p, ...q]);
      if ((x[2] - x[0]) * k <= w && (x[3] - x[1]) * k <= h2) { p.push(...q); q.forEach(s => of.set(s, p)); }
    }
    const byPlot = (a: Shape, c: Shape) => a.plot.localeCompare(c.plot, 'en', { numeric: true });
    return [...new Set(of.values())].map(list => list.sort(byPlot)).sort((a, c) => byPlot(a[0], c[0])).map(list => ({ mains: list, touch: around.filter(x => x.gap < 1 && list.some(m => gap(m, x.s, 1) < 1)).map(x => x.s), box: span(list), letter: '' }));
  }

  let clips = 0;
  /** One map at true scale. `low` and `most` are the least and greatest height in mm; `small` is for maps side by side. */
  function mapArt(g: Group, k: number, W: number, low: number, most: number, small = false) {
    const chosen = new Set(mains), touch = new Set(g.touch), near = around.filter(x => touch.has(x.s) || (x.gap <= choice.near && g.mains.some(m => gap(m, x.s, choice.near + 1) <= choice.near))), core = [...g.mains, ...g.touch], all = span(core), rose = small ? 13 : 24, pad = choice.near ? 10 : 6;
    const wide = span([...core, ...near.map(x => x.s)]);
    // Fit the plots that matter; when they are too long for the paper (roads, rivers), keep the chosen plots in the middle
    const fit = (i: 0 | 1, x: Shape['box'], room: number) => { const y = (x[i + 2] - x[i]) * k <= room ? x : g.box; return (y[i] + y[i + 2]) / 2; };
    const H = Math.min(most, Math.max(low, ((wide[3] - wide[1]) * k <= most - pad ? wide[3] - wide[1] : (all[3] - all[1])) * k + pad));
    const box = (wide[2] - wide[0]) * k <= W - rose - 8 && (wide[3] - wide[1]) * k <= H - pad + .01 ? wide : all;
    const room = (box[2] - box[0]) * k <= W - rose - 8 ? W - rose : W, cx = fit(0, box, room - 6), cy = fit(1, box, H - pad + .01);
    const X = (x: number) => (x - cx) * k + room / 2, Y = (y: number) => H / 2 - (y - cy) * k, view: Shape['box'] = [cx - room / 2 / k, cy - H / 2 / k, cx + (W - room / 2) / k, cy + H / 2 / k];
    const seen = (s: Shape) => s.box[0] < view[2] && s.box[2] > view[0] && s.box[1] < view[3] && s.box[3] > view[1];
    const layer = [...near.map(x => ({ s: x.s, z: touch.has(x.s) ? 1 : 0 })), ...[...chosen].map(s => ({ s, z: 2 }))].filter(x => seen(x.s)).sort((a, c) => a.z - c.z), id = `printclip${clips++}`;
    const path = ({ s, z }: { s: Shape; z: number }) => svg('path', { d: s.rings.map(r => `M${r.map(([x, y]) => `${X(x).toFixed(3)} ${Y(y).toFixed(3)}`).join('L')}Z`).join(''), fill: FILL[z], 'fill-rule': 'evenodd', stroke: GREY[z], 'stroke-width': [.1, .2, .35][z], 'stroke-linejoin': 'round', ...(z === 2 ? { 'data-main': s.plot } : {}) });
    const number = ({ s, z }: { s: Shape; z: number }) => {
      const text = forest(s) ? 'RF' : s.plot, { at, room: r } = labelPoint(s, view); if (r < 0 || (!z && r * k < 1.1)) return '';
      const size = Math.min([2.1, 2.8, 3.5][z], Math.max(2.1, 3.2 * r * k / Math.max(2, text.length)));   // smaller numbers in small plots
      return svg('text', { x: X(at[0]).toFixed(2), y: (Y(at[1]) + size * .35).toFixed(2), 'font-size': size.toFixed(2), 'font-weight': z ? 700 : 400, fill: INK[z], 'text-anchor': 'middle', stroke: '#fff', 'stroke-width': .5, 'paint-order': 'stroke' }, text);
    };
    const north = svg('g', { transform: small ? `translate(${W - 6.5} 2.5) scale(.55)` : `translate(${W - 12} 4)` }, svg('rect', { x: -8, y: -2, width: 17, height: 27, fill: '#fff' }), svg('text', { x: 0, y: 4, 'font-size': 5, 'font-weight': 700, 'text-anchor': 'middle' }, 'N'), svg('path', { d: 'M0 6L4.5 21L0 17.5L-4.5 21Z', fill: '#fff', stroke: '#111', 'stroke-width': .4 }), svg('path', { d: 'M0 6V17.5L-4.5 21Z', fill: '#111' }));
    const cut = (g.box[2] - g.box[0]) * k > W - 4 || (g.box[3] - g.box[1]) * k > H - 4;
    return { cut, el: svg('svg', { viewBox: `0 0 ${W} ${H}`, style: `width:${W}mm;height:${H}mm`, class: 'pmap', role: 'img', 'aria-label': `${t('Plot', 'ପ୍ଲଟ')} ${g.mains.map(s => s.plot).join(', ')}` }, svg('clipPath', { id }, svg('rect', { width: W, height: H })), svg('g', { 'clip-path': `url(#${id})` }, ...layer.map(path), ...layer.map(number)), north, svg('rect', { x: .15, y: .15, width: W - .3, height: H - .3, fill: 'none', stroke: '#111', 'stroke-width': .3 })) };
  }

  /** Small picture of the whole village that shows where each map is. Not to scale. */
  function guide(list: Group[]) {
    const S = 62, x = span([...village, ...mains]), z = (S - 4) / Math.max(x[2] - x[0], x[3] - x[1]), X = (v: number) => S / 2 + (v - (x[0] + x[2]) / 2) * z, Y = (v: number) => S / 2 - (v - (x[1] + x[3]) / 2) * z;
    const d = (s: Shape) => s.rings.map(r => `M${r.map(([a, c]) => `${X(a).toFixed(2)} ${Y(c).toFixed(2)}`).join('L')}Z`).join('');
    return h('div', { class: 'pguide' }, h('b', {}, t('Where the plots are (not to scale)', 'ପ୍ଲଟଗୁଡ଼ିକ କେଉଁଠି (ସ୍କେଲରେ ନୁହେଁ)')), svg('svg', { viewBox: `0 0 ${S} ${S}`, style: `width:${S}mm;height:${S}mm` },
      svg('path', { d: village.map(d).join(''), fill: 'none', stroke: '#c4cbc6', 'stroke-width': .06 }), ...mains.map(s => svg('path', { d: d(s), fill: '#c00000', stroke: '#c00000', 'stroke-width': .25 })),
      ...list.map(g => svg('text', { x: Math.min(S - 3, X(g.box[2]) + .8).toFixed(2), y: Math.max(3, Y(g.box[3])).toFixed(2), 'font-size': 3.2, 'font-weight': 700, fill: '#a00000', stroke: '#fff', 'stroke-width': .6, 'paint-order': 'stroke' }, g.letter))));
  }

  function bars(k: number, W: number) {
    const one = (x0: number, n: number, step: number, each: number, name: string) => svg('g', { 'font-size': 2.6 }, ...Array.from({ length: n }, (_, i) => svg('rect', { x: x0 + i * step, y: .6, width: step, height: 1.5, fill: i % 2 ? '#fff' : '#111', stroke: '#111', 'stroke-width': .2 })), ...Array.from({ length: n + 1 }, (_, i) => svg('text', { x: x0 + i * step, y: 4.8, 'text-anchor': 'middle' }, String(i * each))), svg('text', { x: x0 + n * step + 3, y: 2.1 }, name));
    const big = choice.inch === 16, m = big ? 50 : 25;
    return svg('svg', { viewBox: `0 0 ${W} 5.4`, style: `width:${W}mm;height:5.4mm`, class: 'pbars' }, one(1.5, big ? 10 : 5, 20.1168 * k, 1, t('chains (66 ft)', 'ଚେନ୍ (୬୬ ଫୁଟ)')), one(92, 4, m * k, m, t('metres', 'ମିଟର')));
  }

  function sideArt(main: Shape, named = false) {
    const e = corners(largestRing(main)), bx = boxOf(e), z = Math.min(46 / (bx[2] - bx[0]), 26 / (bx[3] - bx[1])), side = anticlockwise(e) ? 1 : -1;
    const X = (x: number) => 32 + (x - (bx[0] + bx[2]) / 2) * z, Y = (y: number) => 18 - (y - (bx[1] + bx[3]) / 2) * z, out: Node[] = [];
    e.slice(1).forEach(([x2, y2], i) => {
      const [x1, y1] = e[i], a = [X(x1), Y(y1)], c = [X(x2), Y(y2)], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 4.5) return;
      let turn = Math.atan2(c[1] - a[1], c[0] - a[0]) * 180 / Math.PI; if (turn > 90 || turn < -90) turn += 180;
      const x = (a[0] + c[0]) / 2 - side * (c[1] - a[1]) / l * 2, y = (a[1] + c[1]) / 2 + side * (c[0] - a[0]) / l * 2;
      out.push(svg('text', { x, y: y + .8, 'font-size': 2.4, 'text-anchor': 'middle', transform: `rotate(${turn.toFixed(1)} ${x} ${y})` }, `${Math.hypot(x2 - x1, y2 - y1).toFixed(1)} m`));
    });
    return h('div', { class: 'psides' }, h('b', {}, named ? `${t('Plot', 'ପ୍ଲଟ')} ${main.plot}` : t('Side lengths (not to scale)', 'ପାର୍ଶ୍ୱ ଲମ୍ବ (ସ୍କେଲରେ ନୁହେଁ)')), svg('svg', { viewBox: '0 0 64 36', style: 'width:64mm;height:36mm' }, svg('path', { d: `M${e.map(([x, y]) => `${X(x)} ${Y(y)}`).join('L')}Z`, fill: 'none', stroke: '#c00000', 'stroke-width': .35 }), ...out));
  }

  const chunks = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => ({ from: i * n, items: list.slice(i * n, (i + 1) * n) }));
  const names = (list: string[], from = 0) => h('span', { lang: 'or' }, list.map((x, i) => list.length + from > 1 ? `${from + i + 1}) ${x}` : x).join('; '));
  function boundaryRows() {
    const cell = (x: Child, or = false) => h('td', { lang: or ? 'or' : null }, x), rows: HTMLElement[] = [], n = (choice.others ? 3 : 0) + (choice.othersTenants ? 1 : 0);
    const told = new Map<string, string>();   // khata -> the plot its tenants are printed at
    if (choice.mineTenants && !khata) numbers().forEach(p => { const d = details.get(p); if (d?.state === 'ok') d.rows.forEach(r => { if (!told.has(r.khata)) told.set(r.khata, p); }); });
    for (const s of boundary()) {
      const no = h('b', {}, forest(s) ? 'RF' : s.plot);
      if (!own(s)) { rows.push(h('tr', {}, cell(no), h('td', { colspan: n }, forest(s) ? `${t('Reserve forest', 'ସଂରକ୍ଷିତ ଜଙ୍ଗଲ')}${/^\W*r\.?f\W*$/i.test(villageName(s)) ? '' : ` (${villageName(s)})`}` : t(`in village ${villageName(s)}`, `ଗ୍ରାମ ${villageName(s)} ରେ`)))); continue; }
      const d = details.get(s.plot); if (d?.state !== 'ok') { rows.push(h('tr', {}, cell(no), h('td', { colspan: n }, word(d)))); continue; }
      d.rows.forEach((r, i) => {
        const facts = choice.others ? [cell(r.khata), cell(r.kisam, true), cell(r.area)] : [], before = told.get(r.khata), parts = choice.othersTenants ? before ? [{ from: 0, items: [''] }] : chunks(people(r), 20) : []; if (!before) told.set(r.khata, s.plot);
        rows.push(h('tr', {}, cell(i ? '' : no), ...facts, parts[0] && h('td', {}, before ? before !== s.plot && h('i', {}, t(`same as plot ${before}`, `ପ୍ଲଟ ${before} ପରି`)) : names(parts[0].items))));
        parts.slice(1).forEach(p => rows.push(h('tr', {}, cell(`${s.plot} …`), choice.others && h('td', { colspan: 3 }), h('td', {}, names(p.items, p.from)))));
      });
    }
    return rows;
  }

  let pageStyle: HTMLStyleElement | null = null;
  const and = (list: string[]) => lang === 'or' || list.length < 2 ? list.join(', ') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
  const heading = () => khata ? `${t('Khata', 'ଖତିୟାନ')} ${khata.no}` : `${lang === 'en' && numbers().length > 1 ? 'Plots' : t('Plot', 'ପ୍ଲଟ')} ${and(numbers())}`;
  let sheets = 1;
  /** Tries slightly smaller letters to stay on one page; when that is not enough, uses more pages at the normal size. */
  function drawSheets() {
    const count = () => { sheets = $('printsheets').childElementCount; return sheets; };
    let w = layOut(9.5); if (count() !== 2) return w;
    for (const pt of [8.5, 7.5]) { w = layOut(pt); if (count() === 1) return w; }
    w = layOut(9.5); count(); return w;
  }
  function layOut(pt: number) {
    const [PW, PH] = choice.wide ? [PAPER[choice.paper][1], PAPER[choice.paper][0]] : PAPER[choice.paper], W = PW - 2 * MARGIN, k = 1000 / SCALE[choice.inch], out = $('printsheets'); out.replaceChildren(); clips = 0;
    const name = lang === 'en' ? `${v.villageName} (${latinHint(v.villageName ?? '')})` : v.villageName ?? '', signs = !!trace && choice.signs, most = PH - (choice.wide ? 72 + (signs ? 30 : 0) : choice.paper === 'A4' ? 132 : 155);
    const pages: { body: HTMLElement; foot: HTMLElement }[] = [];
    const page = () => {
      const body = h('div', { class: 'pbody' }), foot = h('span', {});
      out.append(h('div', { class: 'psheet', style: `width:${PW}mm;height:${PH}mm;font-size:${pt}pt` },
        h('div', { class: 'phead' }, h('div', {}, trace && h('div', {}, h('b', {}, t('TRACE MAP', 'ଟ୍ରେସ୍ ନକ୍ସା')), trace.line && ` · ${trace.line}`), h('strong', {}, `${heading()}, ${name}`), h('div', {}, input.place), input.hint && h('div', {}, input.hint)), h('div', { class: 'pscale' }, h('strong', {}, t(`${choice.inch} inch = 1 mile`, `${choice.inch} ଇଞ୍ଚ = ୧ ମାଇଲ`)), h('div', {}, `1:${SCALE[choice.inch]} · ${choice.paper}`))),
        body, h('div', { class: 'pfoot' }, foot, h('span', { class: 'pcheck' }, t('Print check: 50 mm', 'ପ୍ରିଣ୍ଟ ଯାଞ୍ଚ: 50 mm')))));
      pages.push({ body, foot }); return body;
    };
    let body = page(); const full = () => body.scrollHeight > body.clientHeight + 1;
    /** Adds an element, on a new page when it does not fit. */
    const put = (e: HTMLElement | SVGElement) => { body.append(e); if (full() && body.childElementCount > 1) { e.remove(); body = page(); body.append(e); } };
    /** Adds a table; what does not fit goes on over the pages. `whole` starts it on a new page if that keeps it together. */
    const flow = (rows: HTMLElement[], heads: Child[], caption: string, whole: boolean) => {
      const table = (more: boolean) => { const tb = h('tbody'), el = h('div', { class: 'ptable' }, caption && h('h3', {}, caption, more && ` (${t('continued', 'ଜାରି')})`), h('table', {}, h('thead', {}, h('tr', {}, ...heads.map(x => h('th', {}, x)))), tb)); return { tb, el }; };
      let now = table(false); now.tb.append(...rows); body.append(now.el); if (!full()) return;
      now.el.remove(); if (whole) body = page(); now = table(false); body.append(now.el);
      for (const r of rows) { now.tb.append(r); if (!full()) continue; r.remove(); if (!now.tb.childElementCount) now.el.remove(); body = page(); now = table(true); body.append(now.el); now.tb.append(r); }
    };

    // ----- The maps
    const cols = Math.round(W / 91), cell = (W - 4 * (cols - 1)) / cols, CELL = 90;
    let list = groups(k, W - 24 - 12, most - 12); if (list.length > 1) list = groups(k, cell - 16, CELL - 16);
    const fits = (g: Group) => (g.box[2] - g.box[0]) * k <= cell - 8 && (g.box[3] - g.box[1]) * k <= CELL - 8;
    const many = list.length > 1, order = [...list.filter(g => !fits(g)), ...list.filter(fits)], big: string[] = [];
    order.forEach((g, i) => { g.letter = i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + i % 26)}`; });
    const draw1 = (g: Group, ...a: [number, number, number, boolean?]) => { const m = mapArt(g, k, ...a); if (m.cut) big.push(...g.mains.map(s => s.plot)); return m.el; };
    const maps = () => {
      if (!many) { put(draw1(order[0], W, choice.near ? 80 : 45, most)); put(bars(k, W)); return; }
      const titled = (g: Group, el: SVGElement) => h('div', {}, h('h3', {}, `${g.letter}: ${t(g.mains.length > 1 ? 'plots' : 'plot', 'ପ୍ଲଟ')} ${[...new Set(g.mains.map(s => s.plot))].join(', ')}`), el);
      const row = (e: HTMLElement) => { const had = body.querySelector('.pbars'); if (!had) body.append(bars(k, W)); body.append(e); if (full() && body.childElementCount > 2) { e.remove(); if (!had) body.lastElementChild!.remove(); body = page(); body.append(bars(k, W), e); } };
      order.filter(g => !fits(g)).forEach(g => row(h('div', { class: 'pmaps' }, titled(g, draw1(g, W, 50, most)))));
      chunks(order.filter(fits), cols).forEach(({ items }) => {
        const H = Math.min(CELL, Math.max(50, ...items.map(g => { const x = span([...g.mains, ...g.touch]), y = (x[3] - x[1]) * k + 8; return y <= CELL ? y : 76; }), ...items.map(g => (g.box[3] - g.box[1]) * k + 8)));
        row(h('div', { class: 'pmaps' }, ...items.map(g => titled(g, draw1(g, cell, H, H, true)))));
      });
    };

    // ----- The chosen plots
    const own1 = (r: Row, what = '') => chunks(people(r), 12).map(p => h('p', { class: 'pown' }, !p.from && h('b', {}, `${t('Tenants', 'ରୟତ')}${what}: `), names(p.items, p.from)));
    if (khata) {
      const rows = khata.record.rows, at = new Map(order.flatMap(g => g.mains.map(s => [s.plot, g.letter] as const))), off = [...new Set(rows.map(x => x.plot).filter(p => !at.has(p)))], lettered = many || off.length > 0;
      const heads = () => [t('Plot', 'ପ୍ଲଟ'), lettered && t('Map', 'ମାନଚିତ୍ର'), choice.mine && t('Kisam', 'କିସମ'), choice.mine && t('Area (acre)', 'ରକବା (ଏକର)')].filter((x): x is string => !!x);
      const cells = (x?: RoRRecord['rows'][number]) => x ? [h('td', {}, h('b', {}, x.plot)), lettered && h('td', {}, at.get(x.plot) ? many ? at.get(x.plot)! : t('yes', 'ଅଛି') : '—'), choice.mine && h('td', { lang: 'or' }, x.kisam || '—'), choice.mine && h('td', {}, x.area)] : heads().map(() => h('td'));
      const sum = choice.mine && totalArea(khata.record), room = many ? 10 * Math.max(1, Math.floor((W - 66) / 58)) : 0, first = rows.slice(0, room), rest = rows.slice(room);
      const after = () => {
        const per = Math.max(1, Math.floor(W / 58)); if (rest.length) flow(chunks(rest, per).map(({ items }) => h('tr', {}, ...Array.from({ length: per }, (_, i) => cells(items[i])).flat())), Array.from({ length: per }, heads).flat(), many ? '' : `${t('Plots of khata', 'ଖତିୟାନର ପ୍ଲଟ')} ${khata.no}`, false);
        put(h('p', {}, h('b', {}, `${rows.length} ${t(rows.length > 1 ? 'plots' : 'plot', 'ଟି ପ୍ଲଟ')}`), sum && h('b', {}, `, ${t('total', 'ମୋଟ')} ${sum} ${t('acre', 'ଏକର')}`), off.length > 0 && ` · ${t(`Not on the map: ${off.join(', ')}`, `ମାନଚିତ୍ରରେ ନାହିଁ: ${off.join(', ')}`)}`, !khata.record.complete && ` · ${t('Some plot rows could not be read; check the official RoR.', 'କିଛି ପ୍ଲଟ ପଢ଼ିହେଲା ନାହିଁ; ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।')}`));
        if (choice.mineTenants) { const text = khata.record.recordedTenantsText ?? ''; own1({ khata: khata.no, kisam: '', area: '', text, tenants: parseRecordedTenants(text, v.villageName ?? '') }).forEach(put); }
      };
      if (many) {
        const cols2 = chunks(first, 10), lines = cols2[0].items.map((_, i) => h('tr', {}, ...cols2.map(c => cells(c.items[i])).flat()));
        put(h('div', { class: 'pmine' }, guide(order), h('div', { class: 'ptable' }, h('table', {}, h('thead', {}, h('tr', {}, ...cols2.flatMap(heads).map(x => h('th', {}, x)))), h('tbody', {}, ...lines)))));
        after(); maps();
      } else { maps(); after(); }
      if (choice.sides) chunks(mains, Math.floor(W / 66)).forEach(({ items, from }) => put(h('div', {}, !from && h('h3', {}, t('Side lengths (not to scale)', 'ପାର୍ଶ୍ୱ ଲମ୍ବ (ସ୍କେଲରେ ନୁହେଁ)')), h('div', { class: 'pmaps' }, ...items.map(s => sideArt(s, true))))));
    } else {
      maps(); const told = new Map<string, string>(), fact = (a: string, x: string, or = false) => h('div', {}, h('small', {}, a), h('b', { lang: or ? 'or' : null }, x));
      if (choice.mine || choice.sides || choice.mineTenants) for (const p of numbers()) {
        const d = details.get(p), khatas = d?.state === 'ok' ? [...new Map(d.rows.map(r => [r.khata, r])).values()] : [];
        const facts = !choice.mine ? [] : d?.state === 'ok' ? d.rows.map(r => h('div', { class: 'pfacts' }, fact(t('Khata', 'ଖତିୟାନ'), r.khata), fact(t('Kisam', 'କିସମ'), r.kisam, true), fact(t('Area (acre)', 'ରକବା (ଏକର)'), r.area))) : [h('p', {}, `${t('Khata, kisam and area', 'ଖତିୟାନ, କିସମ ଓ ରକବା')}: ${word(d)}`)];
        // In short pieces, so that a long list can go on over the page
        const mine = !choice.mineTenants ? [] : khatas.length ? khatas.flatMap(r => {
          const before = told.get(r.khata), what = khatas.length > 1 ? ` (${t('Khata', 'ଖତିୟାନ')} ${r.khata})` : ''; if (!before) { told.set(r.khata, p); return own1(r, what); }
          return [h('p', { class: 'pown' }, h('b', {}, `${t('Tenants', 'ରୟତ')}${what}: `), h('i', {}, t(`same as plot ${before}`, `ପ୍ଲଟ ${before} ପରି`)))];
        }) : [h('p', { class: 'pown' }, h('b', {}, `${t('Tenants', 'ରୟତ')}: `), word(d))];
        const beside = choice.sides ? mine.splice(0, 1) : [], drawn = mains.filter(s => s.plot === p).sort((a, c) => (c.box[2] - c.box[0]) * (c.box[3] - c.box[1]) - (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]))[0];
        put(h('div', { class: 'pmine' }, h('div', {}, h('h3', {}, `${t('Plot', 'ପ୍ଲଟ')} ${p}`), ...facts, ...beside), choice.sides && sideArt(drawn))); mine.forEach(put);
      }
    }
    if (choice.others || choice.othersTenants) {
      const rows = boundaryRows();
      if (rows.length) flow(rows, [t('Plot', 'ପ୍ଲଟ'), ...(choice.others ? [t('Khata', 'ଖତିୟାନ'), t('Kisam', 'କିସମ'), t('Area (acre)', 'ରକବା (ଏକର)')] : []), ...(choice.othersTenants ? [t('Tenants', 'ରୟତ')] : [])], t('Boundary plots', 'ଚଉହଦି ପ୍ଲଟ'), true);
      else if (!edge) put(h('p', {}, t('No boundary plots found on the map.', 'ମାନଚିତ୍ରରେ ଚଉହଦି ପ୍ଲଟ ମିଳିଲା ନାହିଁ।')));
    }
    if (trace?.missing.length) put(h('p', {}, h('b', {}, t(`Not on the map: plot ${trace.missing.join(', ')}`, `ମାନଚିତ୍ରରେ ନାହିଁ: ପ୍ଲଟ ${trace.missing.join(', ')}`))));
    // The signature space keeps together and stands at the foot of the last page
    if (signs) { const e = h('div', { class: choice.wide ? 'psigns' : 'psigns tall' }, ...trace.signers.map(who => h('div', {}, who))); put(e); body.classList.add('signed'); }
    pages.forEach((p, i) => p.foot.append(trace ? t('Drawn from the ORSAC 4K GEO map. Check with the official village map.', 'ORSAC 4K GEO ମାନଚିତ୍ରରୁ ଅଙ୍କିତ। ସରକାରୀ ଗ୍ରାମ ନକ୍ସା ସହ ମିଳାନ୍ତୁ।') : t('Reference only. Not an official record; not for demarcation.', 'କେବଳ ସୂଚନା ପାଇଁ। ସରକାରୀ ରେକର୍ଡ ନୁହେଁ; ସୀମାନିର୍ଦ୍ଧାରଣ ପାଇଁ ନୁହେଁ।'), pages.length > 1 ? ` ${t(`Page ${i + 1} of ${pages.length}`, `ପୃଷ୍ଠା ${i + 1}/${pages.length}`)}` : ''));
    pageStyle ??= document.head.appendChild(document.createElement('style')); pageStyle.textContent = `@page{size:${PW}mm ${PH}mm;margin:0}`;
    shrink(); if (!big.length) return '';
    const which = and([...new Set(big)]);
    return choice.inch === 32 || choice.paper === 'A4' ? t(`Larger than the map space: plot ${which}. Choose 16 inch, A3 or the other page direction.`, `ମାନଚିତ୍ର ସ୍ଥାନଠାରୁ ବଡ଼: ପ୍ଲଟ ${which}। ୧୬ ଇଞ୍ଚ, A3 ବା ଅନ୍ୟ ପୃଷ୍ଠା ଦିଗ ବାଛନ୍ତୁ।`) : t(`Larger than the map space, so the ends are cut: plot ${which}.`, `ମାନଚିତ୍ର ସ୍ଥାନଠାରୁ ବଡ଼, ତେଣୁ ଶେଷ ଅଂଶ କଟିଯାଇଛି: ପ୍ଲଟ ${which}।`);
  }
  /** On a small screen the sheet is only shown smaller; the print keeps its true size. */
  const shrink = () => { const out = $('printsheets'), s = out.querySelector<HTMLElement>('.psheet'); if (!s) return; out.style.setProperty('--z', '1'); out.style.setProperty('--z', String(Math.min(1, out.clientWidth / s.offsetWidth).toFixed(4))); };

  // ---------- The choices ----------
  let warning = '', note = '';
  function drawStatus() {
    const busy = !!reading || edge === 'loading';
    $('printstatus').replaceChildren(...[
      reading && h('div', { class: 'busy' }, h('span', { role: 'status' }, t('Reading details from Bhulekh…', 'ଭୂଲେଖରୁ ବିବରଣୀ ପଢ଼ୁଛି…'), reading.total > 0 && ` ${reading.done}/${reading.total}`), h('progress', { max: reading.total || 1, value: reading.done, 'aria-label': t('Reading', 'ପଢ଼ୁଛି') })),
      edge === 'loading' && h('p', { role: 'status' }, t('Loading plots of the next village…', 'ପାଖ ଗ୍ରାମର ପ୍ଲଟ ଆସୁଛି…')),
      edge === 'failed' && h('p', { class: 'warn', role: 'status' }, t('Plots of the next village did not load, so some boundary plots may be missing. ', 'ପାଖ ଗ୍ରାମର ପ୍ଲଟ ଆସିଲା ନାହିଁ; କିଛି ଚଉହଦି ପ୍ଲଟ ନଥାଇପାରେ। '), h('button', { type: 'button', class: 'link', onclick: () => void readEdge() }, t('Try again', 'ପୁଣି ଚେଷ୍ଟା'))),
      failed && h('p', { class: 'warn', role: 'status' }, t('Some details could not be read. ', 'କିଛି ବିବରଣୀ ପଢ଼ିହେଲା ନାହିଁ। '), h('button', { type: 'button', class: 'link', onclick: () => void readDetails() }, t('Try again', 'ପୁଣି ଚେଷ୍ଟା'))),
      warning && h('p', { class: 'warn', role: 'status' }, warning),
      sheets > 1 && !busy && h('p', { role: 'status' }, t(`This print has ${sheets} pages.`, `ଏହି ପ୍ରିଣ୍ଟରେ ${sheets} ପୃଷ୍ଠା ଅଛି।`))].filter((x): x is HTMLElement => !!x));
    ($('printgo') as HTMLButtonElement).disabled = busy; $('printgo').textContent = busy ? t('Please wait…', 'ଦୟାକରି ଅପେକ୍ଷା କରନ୍ତୁ…') : t('Print or save as PDF', 'ପ୍ରିଣ୍ଟ ବା PDF ସେଭ୍');
  }
  function draw() { if (life.signal.aborted) return; warning = drawSheets(); drawStatus(); }

  /** Another plot of the same village, typed by its number. */
  function add() {
    const box = $<HTMLInputElement>('p-add'), no = normalizeNumber(box.value).replace(/\s+/g, ''); if (!no) return;
    const found = village.filter(s => s.plot === no);
    note = numbers().includes(no) ? t(`Plot ${no} is already chosen.`, `ପ୍ଲଟ ${no} ଆଗରୁ ବଛାଯାଇଛି।`) : found.length ? '' : t(`Plot ${no} is not on this village map.`, `ପ୍ଲଟ ${no} ଏହି ଗ୍ରାମ ନକ୍ସାରେ ନାହିଁ।`);
    if (note) { drawExtra(); $('p-add').focus(); return; }
    change([...mains, ...found]); $('p-add')?.focus();
  }
  function change(list: Shape[]) { mains = list; note = ''; edgeCall.abort(); edge = ''; beyond = []; measure(); setTitle(); drawExtra(); draw(); void readEdge().then(readDetails); }
  function drawExtra() {
    const list = numbers();
    $('p-extra').replaceChildren(...(list.length > 1 ? [h('ul', { class: 'pchosen' }, ...list.map(p => h('li', {}, `${t('Plot', 'ପ୍ଲଟ')} ${p}`, h('button', { type: 'button', class: 'link', 'aria-label': `${t('Remove plot', 'ପ୍ଲଟ କାଢ଼ନ୍ତୁ')} ${p}`, onclick: () => { change(mains.filter(s => s.plot !== p)); $('p-add')?.focus(); } }, t('Remove', 'କାଢ଼ନ୍ତୁ')))))] : []),
      ...(list.length < MOST ? [h('label', { class: 'pick', for: 'p-add' }, t('Add another plot', 'ଆଉ ଏକ ପ୍ଲଟ ଯୋଡ଼ନ୍ତୁ')), h('div', { class: 'padd' }, h('input', { id: 'p-add', type: 'text', inputmode: 'text', autocomplete: 'off', placeholder: t('Plot number', 'ପ୍ଲଟ ନମ୍ବର'), onkeydown: (e: Event) => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); add(); } } }), h('button', { type: 'button', class: 'small', onclick: add }, t('Add', 'ଯୋଡ଼ନ୍ତୁ')))] : []),
      ...(note ? [h('p', { class: 'warn', role: 'status' }, note)] : []));
  }

  function panel() {
    const tick = (key: 'mine' | 'mineTenants' | 'sides' | 'others' | 'othersTenants' | 'signs', text: string) => h('label', {}, h('input', { type: 'checkbox', id: `p-${key}`, checked: choice[key], onchange: (e: Event) => { choice[key] = (e.target as HTMLInputElement).checked; if (key === 'sides' || key === 'signs') draw(); else void readDetails(); } }), text);
    const inch = (n: 16 | 32) => h('label', {}, h('input', { type: 'radio', name: 'inch', value: n, checked: choice.inch === n, onchange: () => { choice.inch = n; draw(); } }), t(`${n} inch = 1 mile`, `${n} ଇଞ୍ଚ = ୧ ମାଇଲ`));
    const pick = (id: string, text: string, value: string, list: [string, string][], on: (x: string) => void) => { const s = h('select', { id, onchange: (e: Event) => { on((e.target as HTMLSelectElement).value); draw(); } }, ...list.map(([a, x]) => h('option', { value: a }, x))) as HTMLSelectElement; s.value = value; return h('label', { class: 'pick' }, text, s); };
    return h('form', { id: 'printpanel', onsubmit: (e: Event) => { e.preventDefault(); print(); } },
      h('button', { type: 'button', class: 'link', id: 'printback', onclick: () => history.back() }, t('← Back', '← ଫେରନ୍ତୁ')), h('h2', {}, trace ? t('Print trace', 'ଟ୍ରେସ୍ ପ୍ରିଣ୍ଟ') : t('Print to scale', 'ସ୍କେଲରେ ପ୍ରିଣ୍ଟ')),
      trace && h('fieldset', {}, h('legend', {}, t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')), tick('signs', t('Signature space', 'ଦସ୍ତଖତ ସ୍ଥାନ'))),
      h('fieldset', {}, h('legend', {}, t('Scale', 'ସ୍କେଲ')), inch(16), inch(32)),
      h('fieldset', {}, h('legend', {}, khata ? t('This khata', 'ଏହି ଖତିୟାନ') : t('This plot', 'ଏହି ପ୍ଲଟ')), !khata && h('div', { id: 'p-extra' }), tick('mine', khata ? t('Kisam and area', 'କିସମ ଓ ରକବା') : t('Khata, kisam and area', 'ଖତିୟାନ, କିସମ ଓ ରକବା')), tick('mineTenants', t('Tenants', 'ରୟତ')), tick('sides', t('Side lengths', 'ପାର୍ଶ୍ୱ ଲମ୍ବ'))),
      h('fieldset', {}, h('legend', {}, t('Boundary plots', 'ଚଉହଦି ପ୍ଲଟ')), tick('others', t('Khata, kisam and area', 'ଖତିୟାନ, କିସମ ଓ ରକବା')), tick('othersTenants', t('Tenants', 'ରୟତ'))),
      h('fieldset', {}, pick('p-near', t('Other plots on the map', 'ମାନଚିତ୍ରରେ ଅନ୍ୟ ପ୍ଲଟ'), String(choice.near), [['0', t('None', 'ନାହିଁ')], ['20', t('A few nearby', 'କିଛି ପାଖ ପ୍ଲଟ')], ['60', t('More', 'ଅଧିକ')]], x => { choice.near = +x; }), pick('p-paper', t('Paper', 'କାଗଜ'), choice.paper, [['A4', 'A4'], ['A3', 'A3']], x => { choice.paper = x as 'A4' | 'A3'; }), pick('p-turn', t('Page direction', 'ପୃଷ୍ଠାର ଦିଗ'), choice.wide ? 'l' : 'p', [['p', t('Portrait (upright)', 'ପୋର୍ଟ୍ରେଟ୍ (ଲମ୍ବ)')], ['l', t('Landscape (sideways)', 'ଲ୍ୟାଣ୍ଡସ୍କେପ୍ (ଆଡ଼)')]], x => { choice.wide = x === 'l'; })),
      h('div', { id: 'printstatus' }), h('button', { type: 'submit', class: 'main', id: 'printgo' }),
      h('p', { class: 'hint' }, t('In the print window choose 100% or "Actual size", not "Fit to page". The check line on the paper must measure 50 mm.', 'ପ୍ରିଣ୍ଟ ୱିଣ୍ଡୋରେ 100% ବା "Actual size" ବାଛନ୍ତୁ, "Fit to page" ନୁହେଁ। କାଗଜରେ ଯାଞ୍ଚ ରେଖା 50 mm ହେବା ଦରକାର।')));
  }

  const setTitle = () => { document.title = `${khata ? `Khata ${khata.no}` : `Plot ${numbers().join(' ')}`} ${latinHint(v.villageName ?? '')}`.replace(/\//g, '-'); };
  const view = h('section', { id: 'printview', lang }, panel(), h('div', { id: 'printsheets' }));
  document.body.append(view); document.body.classList.add('scale-printing'); setTitle(); if (!khata) drawExtra(); scrollTo(0, 0); $('printback').focus({ preventScroll: true });
  const close = () => { if (life.signal.aborted) return; life.abort(); removeEventListener('popstate', close); removeEventListener('resize', shrink); view.remove(); pageStyle?.remove(); document.body.classList.remove('scale-printing'); document.title = title; dispatchEvent(new Event('resize')); scrollTo(0, scroll); onClose(); };
  // The app keeps its screens in the history (lib/navigation): remember the place on the page, and add an entry for the same screen
  const at = history.state as { riNav?: object } | null; if (at?.riNav) history.replaceState({ ...at, riNav: { ...at.riNav, scroll } }, '');
  history.pushState(history.state, '', location.href); addEventListener('popstate', close); addEventListener('resize', shrink);
  draw(); void document.fonts?.ready.then(draw);
  void readEdge().then(readDetails);
  return close;
}
