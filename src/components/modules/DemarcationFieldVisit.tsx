import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { Demarcation } from '../../services/demarcations';
import type { FieldVisit } from '../../services/fieldVisit';
import { cleanFieldVisit, saveFieldVisit, startingVisit, writeDraft } from '../../services/fieldVisit';
import type { BoundaryCheck, ChainReading, FieldPoint, GpsReading } from '../../utils/fieldSurvey';
import { acres, chainLabel, chainMetres, checkBoundary, distanceMismatch, dmsLabel, gpsDistance, hectaresOf, metresLabel, parseCoordinate, recordedAcres, toDms } from '../../utils/fieldSurvey';

const field = 'block w-full rounded-lg border border-emerald-900/25 bg-white px-2 py-1.5 text-sm';
const outline = 'rounded-lg border border-emerald-900/20 bg-white px-3 py-1.5 text-sm disabled:opacity-50';
const chip = 'rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[13px] hover:bg-emerald-50 active:bg-emerald-100';

/**
 * Reads the phone's position for up to 15 s, keeping the most accurate reading; stops early at 5 m or better,
 * or when `stop` is called (then it keeps the best reading so far).
 */
export function readPosition(onProgress: (accuracy: number) => void, stopper?: { stop?: () => void }): Promise<GpsReading> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new Error('This browser cannot read the location.')); return; }
    let best: GeolocationPosition | undefined;
    const finish = () => {
      navigator.geolocation.clearWatch(watch); clearTimeout(timer);
      if (best) resolve({ lat: best.coords.latitude, lng: best.coords.longitude, accuracy: best.coords.accuracy, at: new Date(best.timestamp).toISOString() });
      else reject(new Error('No location yet. Check that location is on and allowed for this site, then try again.'));
    };
    const watch = navigator.geolocation.watchPosition(position => {
      if (!best || position.coords.accuracy < best.coords.accuracy) best = position;
      onProgress(best.coords.accuracy);
      if (best.coords.accuracy <= 5) finish();
    }, error => {
      if (best) { finish(); return; }
      navigator.geolocation.clearWatch(watch); clearTimeout(timer);
      reject(new Error(error.code === error.PERMISSION_DENIED ? 'Location is not allowed for this site. Allow it in the browser settings, then try again.'
        : 'Could not read the location. Step into the open and try again.'));
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    const timer = setTimeout(finish, 15000);
    if (stopper) stopper.stop = finish;
  });
}

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const area = document.createElement('textarea');
    area.value = text; area.style.position = 'fixed'; area.style.opacity = '0';
    document.body.appendChild(area); area.select();
    const ok = document.execCommand('copy'); area.remove();
    return ok;
  }
}

const percent = (value: number) => `${Math.abs(value) < 10 ? Math.abs(value).toFixed(1) : Math.round(Math.abs(value))}%`;

/** The area-check summary in plain words, shared by the screen, the copy-all text and the print. */
export function areaSummary(check: BoundaryCheck | undefined, recorded?: string) {
  if (!check?.closed || check.areaM2 === undefined) return '';
  const area = check.exactAreaM2 ?? check.areaM2;
  const parts = [`${acres(area).toFixed(3)} ac (${hectaresOf(area).toFixed(4)} ha)${check.exactAreaM2 !== undefined ? ' exact, by chain and diagonal' : ''}`];
  const record = recordedAcres(recorded);
  if (record) {
    const gap = (acres(area) - record) / record * 100;
    parts.push(`recorded ${record} ac, ${percent(gap)} ${gap < 0 ? 'less' : 'more'}`);
  }
  if (check.closingGap !== undefined) parts.push(`closing gap ${check.closingGap.toFixed(1)} m on ${check.perimeter.toFixed(0)} m (${percent(check.closingGap / (check.perimeter || 1) * 100)})`);
  return parts.join(' · ');
}

const fontSizeFor = (width: number) => width < 260 ? 9 : 11;

/** The boundary drawn to scale: corners numbered, sides labelled in chains-links and metres, north up. */
export function PlotSketch({ check, width = 320, height = 240, className = '' }: { check: BoundaryCheck; width?: number; height?: number; className?: string }) {
  const padX = Math.round(width * 0.22), padY = fontSizeFor(width) * 2 + 4;
  const fontSize = fontSizeFor(width);
  const xs = check.corners.map(corner => corner.x), ys = check.corners.map(corner => corner.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((width - 2 * padX) / Math.max(maxX - minX, 1), (height - 2 * padY) / Math.max(maxY - minY, 1));
  const offX = (width - (maxX - minX) * scale) / 2, offY = (height - (maxY - minY) * scale) / 2;
  const at = (corner: { x: number; y: number }) => ({ x: offX + (corner.x - minX) * scale, y: height - offY - (corner.y - minY) * scale });
  const screen = check.corners.map(at);
  const centre = { x: screen.reduce((sum, p) => sum + p.x, 0) / screen.length, y: screen.reduce((sum, p) => sum + p.y, 0) / screen.length };
  const path = screen.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  return <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className={className} role="img" aria-label="Plot sketch" data-plot-sketch>
    {check.closed ? <polygon points={path} fill="#10b981" fillOpacity="0.12" stroke="#047857" strokeWidth="1.5" />
      : <polyline points={path} fill="none" stroke="#047857" strokeWidth="1.5" />}
    {check.sides.map((side, index) => {
      const a = screen[side.from - 1], b = screen[side.to - 1] ?? screen[0];
      if (!a || !b) return null;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const away = { x: mid.x - centre.x, y: mid.y - centre.y }; const norm = Math.hypot(away.x, away.y) || 1;
      const label = [side.label, side.length !== undefined ? `${side.length.toFixed(1)} m` : ''].filter(Boolean).join(' · ');
      // Labels sit outside the side: beside it for an upright side, above or below for a flat one, and never past the edge.
      const upright = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
      const anchor = upright ? (away.x >= 0 ? 'start' : 'end') : 'middle';
      const x = Math.min(width - 4, Math.max(4, mid.x + (upright ? Math.sign(away.x || 1) * 12 : 0)));
      const y = Math.min(height - 4, Math.max(11, upright ? mid.y + 4 : mid.y + (away.y >= 0 ? 16 : -8)));
      return <text key={index} x={x} y={y} textAnchor={anchor} fontSize={fontSize} fill={side.mismatch ? '#b45309' : '#1e293b'}>
        {upright ? <><tspan x={x} dy="-0.3em">{side.label}</tspan><tspan x={x} dy="1.15em">{side.length !== undefined ? `${side.length.toFixed(1)} m` : ''}</tspan></> : label}</text>;
    })}
    {screen.map((p, index) => <g key={index}><circle cx={p.x} cy={p.y} r="8" fill="#ecfdf5" stroke="#047857" /><text x={p.x} y={p.y + 4} textAnchor="middle" fontSize="10" fill="#064e3b">{index + 1}</text></g>)}
    <g transform={`translate(${width - 10},6)`}><line x1="0" y1="22" x2="0" y2="2" stroke="#334155" strokeWidth="1.2" /><path d="M-4,7 L0,0 L4,7" fill="none" stroke="#334155" strokeWidth="1.2" /><text x="0" y="34" textAnchor="middle" fontSize="10" fill="#334155">N</text></g>
  </svg>;
}

type Busy = { target: 'reference' | number; accuracy?: number };

export function DemarcationFieldVisit({ uid, item, language, onClose }: { uid: string; item: Demarcation; language: 'en' | 'or'; onClose: () => void }) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const start = useMemo(() => startingVisit(uid, item.id, item.fieldVisit), [uid, item.id]);
  const [visit, setVisit] = useState<FieldVisit>(start.visit);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'waiting' | 'error'>(start.unsent ? 'waiting' : 'saved');
  const [busy, setBusy] = useState<Busy>();
  const [notice, setNotice] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(visit);
  const stopper = useRef<{ stop?: () => void }>({});

  const send = (next: FieldVisit) => {
    setSaveState(navigator.onLine ? 'saving' : 'waiting');
    saveFieldVisit(uid, item.id, next).then(() => { if (latest.current.updatedAt === next.updatedAt) setSaveState('saved'); })
      .catch(() => setSaveState('error'));
  };
  useEffect(() => {
    if (start.unsent) send(start.visit);
    const online = () => { if (saveState !== 'saved') send(latest.current); };
    window.addEventListener('online', online);
    return () => { window.removeEventListener('online', online); clearTimeout(timer.current); };
  }, []);

  const update = (change: (current: FieldVisit) => FieldVisit) => setVisit(current => {
    const next = { ...change(current), updatedAt: new Date().toISOString() };
    latest.current = next;
    writeDraft(uid, item.id, cleanFieldVisit(next), false);
    setSaveState(navigator.onLine ? 'saving' : 'waiting');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => send(next), 1200);
    return next;
  });
  const setPoint = (index: number, change: (point: FieldPoint) => FieldPoint) =>
    update(current => ({ ...current, points: current.points.map((point, at) => at === index ? change(point) : point) }));

  const flash = (text: string) => { setNotice(text); setTimeout(() => setNotice(current => current === text ? '' : current), 1800); };
  const copy = async (text: string, what: string) => { if (text && await copyText(text)) flash(t(`Copied ${what}`, `${what} କପି ହେଲା`)); };

  const read = async (target: Busy['target']) => {
    if (busy) { if (busy.target === target) stopper.current.stop?.(); return; }
    setBusy({ target });
    try {
      stopper.current = {};
      const reading = await readPosition(accuracy => setBusy({ target, accuracy }), stopper.current);
      if (target === 'reference') update(current => ({ ...current, reference: reading }));
      else setPoint(target, point => ({ ...point, gps: reading }));
      if ((reading.accuracy ?? 0) > 10) flash(t(`Only ±${Math.round(reading.accuracy!)} m. Read again in the open if you can.`, `କେବଳ ±${Math.round(reading.accuracy!)} ମି.। ସମ୍ଭବ ହେଲେ ଖୋଲା ଜାଗାରେ ପୁଣି ପଢନ୍ତୁ।`));
    } catch (error) { flash(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(undefined); }
  };

  const points = visit.points;
  const last = points[points.length - 1];
  const closed = Boolean(last?.closing);
  const check = useMemo(() => checkBoundary(points, visit.diagonal), [points, visit.diagonal]);
  const summary = areaSummary(check, item.area);
  const fourCorners = check?.closed && check.corners.length === 4;

  const gpsLine = (reading?: GpsReading) => reading ? `${dmsLabel(reading.lat, 'lat')}, ${dmsLabel(reading.lng, 'lng')}${reading.accuracy ? ` (±${Math.round(reading.accuracy)} m)` : ''}` : '';
  const allText = () => {
    const lines = [`Demarcation field visit — ${[item.liCaseNo && `LI ${item.liCaseNo}`, item.village].filter(Boolean).join(', ')}`];
    if (visit.status) lines.push(`Status: ${visit.status === 'done' ? 'Demarcation done' : `Demarcation not possible — ${visit.reason ?? ''}`}`);
    if (visit.reference) lines.push(`Reference point: ${gpsLine(visit.reference)}`);
    points.forEach((point, index) => {
      const metres = chainMetres(point.distance);
      const from = index === 0 ? 'from reference point' : `from point ${index}`;
      lines.push(`Point ${index + 1}${point.closing ? ' (closing point)' : ''}: ${gpsLine(point.gps) || '—'}${metres !== undefined ? ` · ${from} ${metresLabel(metres)} m (${chainLabel(point.distance)})` : ''}`);
    });
    if (summary) lines.push(`Area check: ${summary}`);
    if (visit.remarks?.trim()) lines.push(`Remarks: ${visit.remarks.trim()}`);
    lines.push(`Geotagged photos: ${visit.photosTaken ? visit.photoCount ?? 'yes' : 'no'} · Trace map: ${visit.traceMap ? 'yes' : 'no'} · Annexure-2 signed: ${visit.annexureSigned ? 'yes' : 'no'} · Marks shown: ${visit.marksShown ? 'yes' : 'no'}`);
    return lines.join('\n');
  };

  const saveLabel = { saved: t('Saved', 'ସଂରକ୍ଷିତ'), saving: t('Saving…', 'ସଂରକ୍ଷଣ ହେଉଛି…'),
    waiting: t('Kept on this phone; will send when there is signal', 'ଏହି ଫୋନରେ ରଖାଗଲା; ସିଗନାଲ ଆସିଲେ ପଠାଯିବ'), error: t('Not saved yet. It will retry.', 'ସଂରକ୍ଷିତ ହୋଇନାହିଁ। ପୁଣି ଚେଷ୍ଟା ହେବ।') }[saveState];

  return <section className="space-y-4 rounded-2xl border border-emerald-900/15 bg-white p-3 sm:p-4" data-field-visit>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="font-bold text-emerald-950">{t('Field visit', 'ଫିଲ୍ଡ ଭିଜିଟ')}</h2>
        <p className="text-xs text-slate-600">{[item.liCaseNo && `LI ${item.liCaseNo}`, item.village, item.khata && `Khata ${item.khata}`, item.plot && `Plot ${item.plot}`].filter(Boolean).join(' · ')}</p></div>
      <div className="flex items-center gap-2"><span className={`text-xs ${saveState === 'saved' ? 'text-emerald-800' : 'text-amber-800'}`} data-save-state={saveState}>{saveLabel}</span>
        <button type="button" className={outline} onClick={() => void copy(allText(), t('everything', 'ସବୁକିଛି'))}>{t('Copy all', 'ସବୁ କପି')}</button>
        <button type="button" className={outline} onClick={onClose}>{t('Close', 'ବନ୍ଦ')}</button></div>
    </header>
    {notice && <p className="sticky top-20 z-10 rounded-lg bg-emerald-900 px-3 py-1.5 text-sm text-white" role="status">{notice}</p>}

    <Block title={t('1. Demarcation status', '୧. ସୀମା ନିର୍ଦ୍ଧାରଣ ସ୍ଥିତି')}>
      <div className="flex flex-wrap gap-2">
        {(['done', 'not-possible'] as const).map(status => <button key={status} type="button" aria-pressed={visit.status === status}
          className={`${outline} ${visit.status === status ? '!border-emerald-700 !bg-emerald-50 font-semibold text-emerald-900' : ''}`}
          onClick={() => update(current => ({ ...current, status: current.status === status ? undefined : status }))}>
          {status === 'done' ? t('Demarcation done', 'ସୀମା ନିର୍ଦ୍ଧାରଣ ହେଲା') : t('Not possible', 'ସମ୍ଭବ ହେଲା ନାହିଁ')}</button>)}
      </div>
      {visit.status === 'not-possible' && <label className="mt-2 block text-sm">{t('Reason', 'କାରଣ')}
        <div className="flex gap-2"><textarea className={field} rows={2} value={visit.reason ?? ''} onChange={event => update(current => ({ ...current, reason: event.target.value }))} />
          <CopyButton onClick={() => void copy(visit.reason ?? '', t('reason', 'କାରଣ'))} /></div></label>}
    </Block>

    <Block title={t('2. Reference point (bi-junction / tri-junction)', '୨. ସନ୍ଦର୍ଭ ବିନ୍ଦୁ (ଦ୍ୱି/ତ୍ରି-ସଂଯୋଗ)')}>
      <GpsBox reading={visit.reference} busy={busy?.target === 'reference' ? busy : undefined} disabled={Boolean(busy)} language={language}
        onRead={() => void read('reference')} onSet={reading => update(current => ({ ...current, reference: reading }))} onCopy={copy} />
    </Block>

    <Block title={t('3. Points of the plot', '୩. ପ୍ଲଟର ବିନ୍ଦୁ')}>
      <p className="text-xs text-slate-600">{t('Walk the boundary in order. At each corner: Use my location, then enter the chain reading from the previous point. Tick Closing point at the last one, back at point 1.',
        'କ୍ରମରେ ସୀମା ବୁଲନ୍ତୁ। ପ୍ରତି କୋଣରେ: ମୋ ଅବସ୍ଥାନ ନିଅନ୍ତୁ, ତା’ପରେ ପୂର୍ବ ବିନ୍ଦୁରୁ ଚେନ ମାପ ଲେଖନ୍ତୁ। ଶେଷରେ ବିନ୍ଦୁ ୧ ପାଖରେ Closing point ଟିକ୍ କରନ୍ତୁ।')}</p>
      <ol className="mt-2 space-y-2">{points.map((point, index) => {
        const previous = index === 0 ? visit.reference : points[index - 1].gps;
        const metres = chainMetres(point.distance);
        const gps = gpsDistance(previous, point.gps);
        const mismatch = distanceMismatch(metres, gps, previous?.accuracy, point.gps?.accuracy);
        const isLast = index === points.length - 1;
        const backToStart = point.closing ? gpsDistance(points[0].gps, point.gps) : undefined;
        return <li key={index} className={`rounded-xl border p-2 ${point.closing ? 'border-emerald-700 bg-emerald-50/40' : 'border-slate-200'}`} data-point={index + 1}>
          <div className="flex items-center justify-between"><strong className="text-sm">{t('Point', 'ବିନ୍ଦୁ')} {index + 1}{point.closing ? ` · ${t('closing point', 'ଶେଷ ବିନ୍ଦୁ')}` : ''}</strong>
            {isLast && points.length > 1 && !point.gps && !point.distance && <button type="button" className="text-xs text-rose-800 underline" onClick={() => update(current => ({ ...current, points: current.points.slice(0, -1) }))}>{t('Remove', 'ହଟାନ୍ତୁ')}</button>}</div>
          <GpsBox reading={point.gps} busy={busy?.target === index ? busy : undefined} disabled={Boolean(busy)} language={language}
            onRead={() => void read(index)} onSet={reading => setPoint(index, current => ({ ...current, gps: reading }))} onCopy={copy} />
          <ChainBox value={point.distance} language={language} label={index === 0 ? t('Distance from the reference point (optional)', 'ସନ୍ଦର୍ଭ ବିନ୍ଦୁରୁ ଦୂରତା (ଇଚ୍ଛାଧୀନ)') : t(`Distance from point ${index}`, `ବିନ୍ଦୁ ${index}ରୁ ଦୂରତା`)}
            onChange={distance => setPoint(index, current => ({ ...current, distance }))} onCopy={() => void copy(metresLabel(metres), t('metres', 'ମିଟର'))}
            note={gps !== undefined ? <span className={mismatch ? 'font-semibold text-amber-800' : 'text-slate-600'}>{t(`GPS says ${gps.toFixed(1)} m`, `GPS ଅନୁଯାୟୀ ${gps.toFixed(1)} ମି.`)}{mismatch ? t(' — check the chain reading or the corner', ' — ଚେନ ମାପ ବା କୋଣ ଯାଞ୍ଚ କରନ୍ତୁ') : ''}</span> : null} />
          {isLast && index >= 3 && <label className="mt-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(point.closing)}
            onChange={event => setPoint(index, current => ({ ...current, closing: event.target.checked }))} />{t('Closing point (back at point 1)', 'ଶେଷ ବିନ୍ଦୁ (ବିନ୍ଦୁ ୧ ପାଖକୁ ଫେରିଲେ)')}</label>}
          {backToStart !== undefined && <p className={`text-xs ${backToStart > 10 ? 'font-semibold text-amber-800' : 'text-slate-600'}`}>{t(`This reading is ${backToStart.toFixed(1)} m from point 1 by GPS.`, `GPS ଅନୁଯାୟୀ ଏହା ବିନ୍ଦୁ ୧ରୁ ${backToStart.toFixed(1)} ମି.।`)}</p>}
        </li>;
      })}</ol>
      {!closed && <button type="button" className={`${outline} mt-2`} onClick={() => update(current => ({ ...current, points: [...current.points, {}] }))}>+ {t('Add point', 'ବିନ୍ଦୁ ଯୋଡନ୍ତୁ')}</button>}
    </Block>

    {check && <Block title={t('Plot sketch and area check (not for the portal)', 'ପ୍ଲଟ ନକ୍ସା ଓ କ୍ଷେତ୍ରଫଳ ଯାଞ୍ଚ (ପୋର୍ଟାଲ ପାଇଁ ନୁହେଁ)')}>
      <div className="flex flex-wrap items-start gap-3" data-area-check>
        <PlotSketch check={check} className="max-w-full rounded-lg border border-slate-200 bg-slate-50" />
        <div className="min-w-0 flex-1 space-y-2 text-sm">
          {summary ? <p className="font-semibold text-emerald-950" data-area-summary>{summary}</p>
            : <p className="text-slate-600">{t('The area shows once the closing point is ticked.', 'Closing point ଟିକ୍ କଲେ କ୍ଷେତ୍ରଫଳ ଦେଖାଯିବ।')}</p>}
          {check.closed && !check.allChained && <p className="text-xs text-amber-800">{t('Some sides have no chain reading, so their GPS length is used.', 'କିଛି ପାର୍ଶ୍ୱର ଚେନ ମାପ ନାହିଁ, ତେଣୁ GPS ଦୈର୍ଘ୍ୟ ନିଆଗଲା।')}</p>}
          <p className="text-xs text-slate-600">{check.exactAreaM2 !== undefined ? t('Exact: four sides and the 1–3 diagonal, all by chain.', 'ସଠିକ: ଚାରି ପାର୍ଶ୍ୱ ଓ ୧–୩ କର୍ଣ୍ଣ, ସବୁ ଚେନରେ।')
            : t('A guide: chain lengths laid along the GPS directions. A small closing gap means the readings agree.', 'ଆନୁମାନିକ: GPS ଦିଗରେ ଚେନ ଦୈର୍ଘ୍ୟ। ଛୋଟ closing gap ଅର୍ଥ ମାପ ମେଳ ଖାଉଛି।')}</p>
          {fourCorners && <ChainBox value={visit.diagonal} language={language} label={t('Diagonal, point 1 to point 3 (optional, for the exact area)', 'କର୍ଣ୍ଣ, ବିନ୍ଦୁ ୧ରୁ ୩ (ଇଚ୍ଛାଧୀନ, ସଠିକ କ୍ଷେତ୍ରଫଳ ପାଇଁ)')}
            onChange={diagonal => update(current => ({ ...current, diagonal }))} />}
        </div>
      </div>
    </Block>}

    <Block title={t('4. Remarks / order sheet', '୪. ମନ୍ତବ୍ୟ / ଆଦେଶ ପତ୍ର')}>
      <textarea className={field} rows={4} value={visit.remarks ?? ''} onChange={event => update(current => ({ ...current, remarks: event.target.value }))} data-remarks />
      <button type="button" className={`${outline} mt-2`} onClick={() => void copy(visit.remarks ?? '', t('remarks', 'ମନ୍ତବ୍ୟ'))}>{t('Copy remarks', 'ମନ୍ତବ୍ୟ କପି')}</button>
    </Block>

    <Block title={t('5. Before leaving the field', '୫. ଫେରିବା ପୂର୍ବରୁ')}>
      <div className="grid gap-2 text-sm sm:grid-cols-2">
        <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(visit.photosTaken)} onChange={event => update(current => ({ ...current, photosTaken: event.target.checked }))} />{t('Geotagged photos taken', 'ଜିଓଟ୍ୟାଗ ଫଟୋ ନିଆଗଲା')}
          {visit.photosTaken && <input className={`${field} !w-20`} type="number" inputMode="numeric" min={1} aria-label={t('How many photos', 'କେତୋଟି ଫଟୋ')} placeholder={t('How many', 'କେତେ')}
            value={visit.photoCount ?? ''} onChange={event => update(current => ({ ...current, photoCount: event.target.value ? Number(event.target.value) : undefined }))} />}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(visit.traceMap)} onChange={event => update(current => ({ ...current, traceMap: event.target.checked }))} />{t('Trace map marked on the spot', 'ଘଟଣାସ୍ଥଳରେ ଟ୍ରେସ ମ୍ୟାପ')}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(visit.annexureSigned)} onChange={event => update(current => ({ ...current, annexureSigned: event.target.checked }))} />{t('Annexure-2 signed', 'Annexure-2 ସ୍ୱାକ୍ଷରିତ')}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(visit.marksShown)} onChange={event => update(current => ({ ...current, marksShown: event.target.checked }))} />{t('Boundary marks shown to parties', 'ପକ୍ଷଙ୍କୁ ସୀମା ଚିହ୍ନ ଦେଖାଗଲା')}</label>
      </div>
    </Block>
  </section>;
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <div><h3 className="mb-1.5 border-b border-slate-200 pb-1 text-sm font-semibold text-emerald-950">{title}</h3>{children}</div>;
}

function CopyButton({ onClick, label = 'Copy' }: { onClick: () => void; label?: string }) {
  return <button type="button" className="shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs" onClick={onClick}>{label}</button>;
}

/** A GPS reading in degrees, minutes, seconds: tap a number to copy just that part, or Copy for the whole value. */
function GpsBox({ reading, busy, disabled, language, onRead, onSet, onCopy }: {
  reading?: GpsReading; busy?: Busy; disabled: boolean; language: 'en' | 'or';
  onRead: () => void; onSet: (reading: GpsReading) => void; onCopy: (text: string, what: string) => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const [typing, setTyping] = useState<{ lat: string; lng: string; error: string }>();
  const accuracy = reading?.accuracy;
  const axis = (key: 'lat' | 'lng') => {
    if (!reading) return null;
    const dms = toDms(reading[key], key);
    const name = key === 'lat' ? t('Latitude', 'ଅକ୍ଷାଂଶ') : t('Longitude', 'ଦ୍ରାଘିମା');
    return <div className="flex flex-wrap items-center gap-1" data-axis={key}>
      <span className="w-20 text-xs text-slate-600">{name}</span>
      <button type="button" className={chip} onClick={() => onCopy(String(dms.degrees), t('degrees', 'ଡିଗ୍ରୀ'))}>{dms.degrees}°</button>
      <button type="button" className={chip} onClick={() => onCopy(String(dms.minutes), t('minutes', 'ମିନିଟ'))}>{dms.minutes}′</button>
      <button type="button" className={chip} onClick={() => onCopy(dms.seconds, t('seconds', 'ସେକେଣ୍ଡ'))}>{dms.seconds}″</button>
      <span className="text-xs">{dms.hemisphere}</span>
      <CopyButton label={t('Copy', 'କପି')} onClick={() => onCopy(dmsLabel(reading[key], key), name)} />
    </div>;
  };
  return <div className="space-y-1.5">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="rounded-lg bg-emerald-800 px-3 py-1.5 text-sm text-white disabled:opacity-60" disabled={disabled && !busy} onClick={onRead}>
        {busy ? t(`Reading…${busy.accuracy ? ` ±${Math.round(busy.accuracy)} m · tap to use` : ''}`, `ପଢୁଛି…${busy.accuracy ? ` ±${Math.round(busy.accuracy)} ମି. · ବ୍ୟବହାର ପାଇଁ ଛୁଅନ୍ତୁ` : ''}`)
          : reading ? t('Read again', 'ପୁଣି ପଢନ୍ତୁ') : t('Use my location', 'ମୋ ଅବସ୍ଥାନ')}</button>
      {accuracy !== undefined && <span className={`text-xs ${accuracy > 10 ? 'font-semibold text-amber-800' : 'text-emerald-800'}`}>±{Math.round(accuracy)} m{accuracy > 10 ? ` · ${t('try again in the open', 'ଖୋଲା ଜାଗାରେ ପୁଣି ଚେଷ୍ଟା')}` : ''}</span>}
      {reading?.manual && <span className="text-xs text-slate-600">{t('typed', 'ଲିଖିତ')}</span>}
      <button type="button" className="text-xs text-emerald-900 underline" onClick={() => setTyping(typing ? undefined : { lat: reading ? dmsLabel(reading.lat, 'lat') : '', lng: reading ? dmsLabel(reading.lng, 'lng') : '', error: '' })}>
        {typing ? t('Cancel typing', 'ଲେଖିବା ବାତିଲ') : t('Type instead', 'ହାତରେ ଲେଖନ୍ତୁ')}</button>
    </div>
    {typing && <form className="grid gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={event => {
      event.preventDefault();
      const lat = parseCoordinate(typing.lat, 'lat'), lng = parseCoordinate(typing.lng, 'lng');
      if (lat === undefined || lng === undefined) { setTyping({ ...typing, error: t('Enter degrees minutes seconds, like 21 38 2.86', 'ଡିଗ୍ରୀ ମିନିଟ ସେକେଣ୍ଡ ଲେଖନ୍ତୁ, ଯଥା 21 38 2.86') }); return; }
      onSet({ lat, lng, manual: true, at: new Date().toISOString() }); setTyping(undefined);
    }}>
      <input className={field} aria-label={t('Latitude', 'ଅକ୍ଷାଂଶ')} placeholder="21 38 2.86" value={typing.lat} onChange={event => setTyping({ ...typing, lat: event.target.value, error: '' })} />
      <input className={field} aria-label={t('Longitude', 'ଦ୍ରାଘିମା')} placeholder="85 34 55.0" value={typing.lng} onChange={event => setTyping({ ...typing, lng: event.target.value, error: '' })} />
      <button type="submit" className={outline}>{t('Set', 'ରଖନ୍ତୁ')}</button>
      {typing.error && <p className="text-xs text-rose-800 sm:col-span-3">{typing.error}</p>}
    </form>}
    {axis('lat')}{axis('lng')}
  </div>;
}

/** A Gunter's chain reading (chains and links) and its length in metres for the portal. */
function ChainBox({ value, label, note, language, onChange, onCopy }: {
  value?: ChainReading; label: string; note?: ReactNode; language: 'en' | 'or'; onChange: (value?: ChainReading) => void; onCopy?: () => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const metres = chainMetres(value);
  const set = (key: 'chains' | 'links', text: string) => {
    const next = { ...value, [key]: text === '' ? undefined : Number(text) };
    onChange(next.chains || next.links ? next : undefined);
  };
  const tooManyLinks = Number(value?.links ?? 0) >= 100;
  return <div className="mt-2 text-sm" data-chain>
    <div className="text-xs text-slate-600">{label}</div>
    <div className="flex flex-wrap items-center gap-1.5">
      <input className={`${field} !w-20`} type="number" inputMode="decimal" min={0} step="any" aria-label={t('Chains', 'ଚେନ')} placeholder={t('chains', 'ଚେନ')}
        value={value?.chains ?? ''} onChange={event => set('chains', event.target.value)} />
      <span className="text-xs">{t('ch', 'ଚେ')}</span>
      <input className={`${field} !w-20`} type="number" inputMode="decimal" min={0} max={99.9} step="any" aria-label={t('Links', 'ଲିଙ୍କ')} placeholder={t('links', 'ଲିଙ୍କ')}
        value={value?.links ?? ''} onChange={event => set('links', event.target.value)} />
      <span className="text-xs">{t('links', 'ଲିଙ୍କ')}</span>
      {metres !== undefined && <><span className="font-mono font-semibold" data-metres>= {metresLabel(metres)} m</span>
        {onCopy && <CopyButton label={t('Copy m', 'ମି. କପି')} onClick={onCopy} />}</>}
    </div>
    {tooManyLinks && <p className="text-xs text-amber-800">{t('100 links make 1 chain: check the reading.', '୧୦୦ ଲିଙ୍କରେ ୧ ଚେନ: ମାପ ଯାଞ୍ଚ କରନ୍ତୁ।')}</p>}
    {note && <p className="text-xs">{note}</p>}
  </div>;
}
