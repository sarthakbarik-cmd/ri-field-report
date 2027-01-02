// The one land lookup used across the site: Land Search page and every module that needs Bhulekh.
// Tabs: 1 Khata · 2 Plot · 3 Village · 4 Owner name · 5 Map. Every tab ends in a khata, shown in one result card.
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ExternalLink, Hash, Highlighter, Map as MapIcon, MapPin, RefreshCw, Search, Square, UserSearch, FileText } from 'lucide-react';
import type { RecordedTenant, RIProfile } from '../../types';
import { fetchBhulekhKhatas } from '../../utils/bhulekhLocations.js';
import { readBhulekhTenants } from '../../utils/bhulekhCorrection';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { odiaProfileLabels } from '../../utils/profileOdia';
import { hasOdia, latinHint, matchScore } from '../../lib/landSearch/odiaMatch';
import {
  cachedOwners, cachedPlots, fetchRoR, loadVillageOwners, loadVillagePlots, relationLabel, totalArea,
  type Holder, type KhataOwners, type Progress, type RoRRecord, type VillageRef,
} from '../../lib/landSearch/bhulekhIndex';
import { areaAcres, bhulekhCodes, cleanVillageName, liveVillageSheet, villageSheet, villageSheetInfo, type PlotFeature } from '../../lib/landSearch/orsac';
import { landMapHref } from '../../lib/landSearch/links';
import { ScalePrintButton } from './ScalePrintButton';

const LandMap = lazy(() => import('./LandMap'));

type Lang = 'en' | 'or';
export type LandTab = 'khata' | 'plot' | 'village' | 'owner' | 'map';
type Plot = { plot: string; kisam: string; area: string };
export type KhataSelection = { village: string; khata: string; recordedTenantsText: string; area: string };
export type CorrectionKhata = KhataSelection & { plots: Plot[]; source: string; thana: string; tenants: RecordedTenant[] };
export type VerifiedPlot = { district: string; tahasil: string; circle: string; village: string; plot: string; khata: string; fullArea: string; kisam: string;
  /** The khata's recorded name in the RoR (for government land e.g. ରକ୍ଷିତ, ସର୍ବ ସାଧାରଣ). */
  khataName: string };
export type LandPurpose = 'reference' | 'khata' | 'correction' | 'plot' | 'verifiedPlot';

const useT = (language: Lang) => (en: string, or: string) => language === 'or' ? or : en;
const field = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2';
const primary = 'inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'inline-flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800 disabled:opacity-50';
const isAbort = (error: unknown) => (error as Error)?.name === 'AbortError';
const cleanPlot = (value: string) => normalizeNumber(value).replace(/\s+/g, '');
const validNumber = (value: string) => /^\d+(?:\/\d+)*$/.test(value);

/** A search row that never submits a surrounding form (the G-form wraps this lookup in its own form).
 *  Enter in a text box runs the search here and is stopped from reaching the outer form. */
function SearchRow({ onRun, children }: { onRun: () => void; children: unknown }) {
  return <div role="search" className="flex flex-wrap items-end gap-2" onKeyDown={event => {
    if (event.key === 'Enter' && (event.target as HTMLElement).tagName === 'INPUT') { event.preventDefault(); event.stopPropagation(); onRun(); }
  }}>{children}</div>;
}

function ProgressBar({ progress, label, onStop, language }: { progress: Progress; label: string; onStop: () => void; language: Lang }) {
  const t = useT(language);
  const percent = progress.total ? Math.round(progress.done / progress.total * 100) : 0;
  return <div className="space-y-1.5 rounded-xl border bg-white/80 p-3" role="status">
    <div className="flex items-center justify-between gap-2 text-sm">
      <span>{label} {t(`${progress.done} of ${progress.total}`, `${progress.total} ରୁ ${progress.done}`)}{progress.failed ? t(` · ${progress.failed} failed`, ` · ${progress.failed} ବିଫଳ`) : ''}</span>
      <button type="button" className={secondary} onClick={onStop}><Square aria-hidden="true" className="h-3.5 w-3.5" />{t('Stop', 'ବନ୍ଦ')}</button>
    </div>
    <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-600 transition-all" style={{ width: `${percent}%` }} /></div>
  </div>;
}

function OwnerLine({ holder, language }: { holder: Holder; language: Lang; key?: string | number }) {
  return <span>
    <span lang="or" className="font-semibold">{holder.name}</span>
    {language === 'en' && <span className="text-slate-500"> ({latinHint(holder.name)})</span>}
    {holder.relative && <span className="text-slate-700"> · {relationLabel(holder, language)} <span lang="or">{holder.relative.name}</span></span>}
  </span>;
}

/** The plot table, or the same table inside a closed "Plots (N)" section that opens with one click. */
function PlotRows({ collapsed, count, summary, highlighted, children }: {
  collapsed: boolean; count: number; summary: string; highlighted: boolean; children: ReactNode;
}) {
  if (!collapsed) return <>{children}</>;
  return <details data-plot-rows className="group rounded-lg border bg-white" open={highlighted || undefined}>
    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-2 text-sm font-semibold">
      <span>{summary} ({count})</span>
      <span aria-hidden="true" className="transition group-open:rotate-90">▸</span>
    </summary>
    <div className="border-t">{children}</div>
  </details>;
}

interface LandLookupProps {
  uid?: string; profile: RIProfile; language: Lang; purpose: LandPurpose;
  /** Full page (Land Search) or a panel inside a module form. */
  page?: boolean;
  initialVillage?: string; initialKhata?: string; initialPlot?: string; initialTab?: LandTab;
  onKhata?: (record: KhataSelection) => void;
  onCorrection?: (record: CorrectionKhata) => void;
  onPlot?: (record: KhataSelection & Plot) => void;
  onMatch?: (plot: VerifiedPlot) => void;
  onPending?: (pending: boolean) => void;
  onProfile?: () => void;
  /** Show the plot rows closed, one click to open (Column 2 Annexure-II entry). */
  collapsePlots?: boolean;
  /** Put the cursor in the plot number box (G Form: next form, same village). */
  focusPlot?: boolean;
}

export function LandLookup(props: LandLookupProps) {
  const { profile, language, purpose, page = false, initialVillage = '', initialKhata = '', initialPlot = '', onProfile } = props;
  const t = useT(language);
  const jurisdiction = profile.jurisdiction;
  const villages = jurisdiction?.villages ?? [];
  const labels = language === 'or' ? odiaProfileLabels(profile) : { district: profile.district, tahasil: profile.tahasil, circle: profile.riCircle };
  const [village, setVillage] = useState(villages.some(v => v.code === initialVillage) ? initialVillage : '');
  const [tab, setTab] = useState<LandTab>(props.initialTab ?? (purpose === 'verifiedPlot' ? 'plot' : 'khata'));
  // The khata to show in the result card, from whichever tab found it.
  const [chosen, setChosen] = useState<{ village: string; khata: string; plot?: string; auto: boolean } | null>(null);
  const [mapFocus, setMapFocus] = useState<{ village: string; plot?: string; khata?: RoRRecord } | null>(initialPlot && village ? { village, plot: initialPlot } : null);

  if (!jurisdiction) return <div className="rounded-xl border bg-white/80 p-3 text-sm">
    {onProfile ? <button type="button" className="font-semibold underline" onClick={onProfile}>{t('Set your RI circle in Profile Settings to search land', 'ଜମି ଖୋଜିବାକୁ ପ୍ରୋଫାଇଲରେ ରାଜସ୍ୱ ମଣ୍ଡଳ ବାଛନ୍ତୁ')}</button>
      : t('Set your RI circle in Profile Settings to search land.', 'ଜମି ଖୋଜିବାକୁ ପ୍ରୋଫାଇଲରେ ରାଜସ୍ୱ ମଣ୍ଡଳ ବାଛନ୍ତୁ।')}
  </div>;

  const ref = (code: string): VillageRef => ({ district: jurisdiction.districtCode, tahasil: jurisdiction.tahasilCode, village: code, villageName: villages.find(v => v.code === code)?.name });
  const current = village ? ref(village) : null;
  const choose = (code: string, khata: string, plot?: string) => { setVillage(code); setChosen({ village: code, khata, plot, auto: true }); setTab('khata'); };
  const showOnMap = (code: string, plot?: string) => {
    if (page) { setVillage(code); setMapFocus({ village: code, plot }); setTab('map'); }
    else window.open(landMapHref({ district: jurisdiction.districtCode, tahasil: jurisdiction.tahasilCode, village: code, plot }), '_blank', 'noopener');
  };

  const showKhataOnMap = (code: string, khata: RoRRecord) => { setVillage(code); setMapFocus({ village: code, khata }); setTab('map'); };

  const tabs: [LandTab, string, typeof Search][] = [
    ['khata', t('Khata', 'ଖତିୟାନ'), FileText], ['plot', t('Plot', 'ପ୍ଲଟ'), Hash], ['village', t('Village', 'ଗ୍ରାମ'), MapPin],
    ['owner', t('Owner name', 'ମାଲିକଙ୍କ ନାମ'), UserSearch], ['map', t('Map', 'ମାନଚିତ୍ର'), MapIcon],
  ];

  return <div className={page ? 'space-y-4' : 'space-y-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-3'}>
    {!page && <p className="flex items-center gap-2 font-semibold"><Search aria-hidden="true" className="h-4 w-4" />{t('Find land in Bhulekh', 'ଭୂଲେଖରେ ଜମି ଖୋଜନ୍ତୁ')}</p>}
    <div className="grid gap-3 sm:grid-cols-[1fr_1fr]">
      <p className="self-end text-sm text-slate-700">{labels.district} · {labels.tahasil} · {labels.circle}<br />
        <span className="text-xs text-slate-600">{t(`${villages.length} villages in your RI circle`, `ଆପଣଙ୍କ ମଣ୍ଡଳରେ ${villages.length}ଟି ଗ୍ରାମ`)}</span></p>
      <label className="text-sm font-semibold">{t('Village', 'ମୌଜା')}
        <select className={field} value={village} onChange={event => { setVillage(event.target.value); setChosen(null); }}>
          <option value="">{t('Select village', 'ମୌଜା ବାଛନ୍ତୁ')}</option>
          {villages.map(v => <option key={v.code} value={v.code}>{v.name}{language === 'en' ? ` (${latinHint(v.name)})` : ''}</option>)}
        </select>
      </label>
    </div>

    <div className="no-scrollbar flex gap-2 overflow-x-auto" role="tablist">
      {tabs.map(([id, label, Icon], index) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold ${tab === id ? 'bg-emerald-700 text-white' : 'bg-white text-slate-800'}`}>
        <Icon aria-hidden="true" className="h-4 w-4" /><span className="sr-only">{index + 1}. </span>{label}</button>)}
    </div>

    <div role="tabpanel">
      {tab === 'khata' && <KhataTab {...props} current={current} chosen={chosen} initialKhata={initialKhata} showOnMap={showOnMap} showKhataOnMap={showKhataOnMap} />}
      {tab === 'plot' && <PlotTab current={current} language={language} initialPlot={initialPlot} autoFocus={props.focusPlot && !!village} onChoose={choose} onPending={purpose === 'verifiedPlot' ? props.onPending : undefined} />}
      {tab === 'village' && <VillageTab villages={villages} language={language} onPick={code => { setVillage(code); setChosen(null); setTab('khata'); }} />}
      {tab === 'owner' && <OwnerTab current={current} circle={villages.map(v => ref(v.code))} language={language} onChoose={choose} />}
      {tab === 'map' && <MapTab district={jurisdiction.districtCode} tahasil={jurisdiction.tahasilCode} current={current} circle={villages} profile={profile}
        focusPlot={mapFocus?.village === village ? mapFocus.plot : undefined} focusKhata={mapFocus?.village === village ? mapFocus.khata : undefined} language={language} onChoose={choose} />}
    </div>
  </div>;
}

/** Tab 1: village + khata → the result card. Other tabs hand their khata here. */
function KhataTab(props: LandLookupProps & {
  current: VillageRef | null; chosen: { village: string; khata: string; plot?: string; auto: boolean } | null; initialKhata: string;
  showOnMap: (village: string, plot?: string) => void;
  showKhataOnMap: (village: string, khata: RoRRecord) => void;
}) {
  const { current, chosen, language, purpose } = props;
  const t = useT(language);
  const [khata, setKhata] = useState(chosen?.khata ?? props.initialKhata);
  const [typed, setTyped] = useState(false);
  const [options, setOptions] = useState<string[]>([]);
  const [listState, setListState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [retry, setRetry] = useState(0);
  const [record, setRecord] = useState<RoRRecord | null>(null);
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    setOptions([]); setListState('idle');
    if (!current) return;
    const controller = new AbortController();
    setListState('loading');
    fetchBhulekhKhatas(current.district, current.tahasil, current.village, controller.signal)
      .then(list => { if (!controller.signal.aborted) { setOptions(list); setListState('ready'); } })
      .catch(() => { if (!controller.signal.aborted) { setListState('error'); setTyped(true); } });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.village, retry]);

  const read = async (number = khata) => {
    request.current?.abort();
    setRecord(null);
    setFailed(false);
    const wanted = normalizeNumber(number);
    if (!current || !validNumber(wanted)) { setStatus(t('Select a village and a valid khata number.', 'ମୌଜା ଓ ଠିକ୍ ଖତିୟାନ ନମ୍ବର ବାଛନ୍ତୁ।')); return; }
    const controller = new AbortController();
    request.current = controller;
    setPending(true); props.onPending?.(true);
    setStatus(t('Reading the official Bhulekh RoR…', 'ସରକାରୀ ଭୂଲେଖ ଖତିୟାନ ପଢ଼ାଯାଉଛି…'));
    try {
      // Owners from the front page are shown even if the plot rows (back page) do not load; the card then offers Refresh.
      const result = await fetchRoR(current, wanted, controller.signal, true);
      if (controller.signal.aborted) return;
      setRecord(result);
      const date = new Date(result.fetchedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
      setStatus(t(`${result.rows.length} plot rows · Bhulekh RoR · ${date}${result.complete ? '' : ' · Some plot rows could not be read.'}`, `${result.rows.length} ପ୍ଲଟ · ଭୂଲେଖ · ${date}`));
    } catch (error) {
      if (!controller.signal.aborted) {
        setFailed(true);
        const reason = (error as Error)?.name === 'TimeoutError' ? t('Bhulekh took too long to answer.', 'ଭୂଲେଖ ଉତ୍ତର ଦେବାରେ ବିଳମ୍ବ କଲା।')
          : error instanceof Error ? error.message : t('Could not read the Bhulekh RoR.', 'ଭୂଲେଖ ଖତିୟାନ ପଢ଼ିହେଲା ନାହିଁ।');
        setStatus(`${reason} ${t('Try again in a moment.', 'କିଛି ସମୟ ପରେ ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।')}`);
      }
    } finally {
      if (!controller.signal.aborted) { setPending(false); props.onPending?.(false); }
    }
  };

  // A khata handed over from the Plot, Owner or Map tab opens straight away.
  useEffect(() => {
    if (chosen?.auto && current && chosen.village === current.village) { setKhata(chosen.khata); void read(chosen.khata); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen]);

  if (!current) return <p className="text-sm">{t('Select a village above, or find one in the Village tab.', 'ଉପରେ ମୌଜା ବାଛନ୍ତୁ, କିମ୍ବା ଗ୍ରାମ ଟ୍ୟାବରେ ଖୋଜନ୍ତୁ।')}</p>;
  return <div className="space-y-3">
    <SearchRow onRun={() => { if (!pending && khata.trim()) void read(); }}>
      <label className="min-w-40 flex-1 text-sm font-semibold">{t('Khata', 'ଖତିୟାନ')}
        {typed ? <input className={field} value={khata} maxLength={24} inputMode="numeric" onChange={event => { setKhata(event.target.value); setRecord(null); }} />
          : <select className={field} value={khata} disabled={listState !== 'ready'} onChange={event => { setKhata(event.target.value); setRecord(null); }}>
            <option value="">{listState === 'loading' ? t('Loading khatas…', 'ଖତିୟାନ ତାଲିକା ଆସୁଛି…') : t('Select khata', 'ଖତିୟାନ ବାଛନ୍ତୁ')}</option>
            {options.map(number => <option key={number} value={number}>{number}</option>)}
            {khata && !options.includes(khata) && listState === 'ready' && <option value={khata}>{khata}</option>}
          </select>}
      </label>
      <button type="button" className={primary} disabled={pending || !khata.trim()} onClick={() => void read()}><Search aria-hidden="true" className="h-4 w-4" />{t('Fetch RoR', 'ଖତିୟାନ ଆଣନ୍ତୁ')}</button>
      <button type="button" className="text-sm text-emerald-900 underline" onClick={() => setTyped(value => !value)}>{typed ? t('Choose from list', 'ତାଲିକାରୁ ବାଛନ୍ତୁ') : t('Type the number', 'ନମ୍ବର ଲେଖନ୍ତୁ')}</button>
    </SearchRow>
    {listState === 'error' && <p className="text-sm" role="status">{t('Bhulekh’s khata list could not be loaded; type the khata number.', 'ଭୂଲେଖ ଖତିୟାନ ତାଲିକା ଆସିଲା ନାହିଁ; ନମ୍ବର ଲେଖନ୍ତୁ।')}
      {' '}<button type="button" className="underline" onClick={() => setRetry(value => value + 1)}>{t('Retry', 'ପୁଣି ଚେଷ୍ଟା')}</button></p>}
    {listState === 'ready' && !options.length && <p className="text-sm" role="status">{t('Bhulekh returned no khatas for this village.', 'ଏହି ମୌଜାରେ ଭୂଲେଖ କୌଣସି ଖତିୟାନ ଦେଲା ନାହିଁ।')}</p>}
    {status && <p className={`text-sm ${failed ? 'text-red-700' : ''}`} role="status">{status}
      {failed && !pending && <> <button type="button" className="font-semibold underline" onClick={() => void read()}>{t('Retry', 'ପୁଣି ଚେଷ୍ଟା')}</button></>}</p>}
    {record && <ResultCard {...props} village={current} record={record} highlightPlot={chosen?.khata === record.khata ? chosen?.plot : undefined}
      pending={pending} onRefresh={() => void read(record.khata)} />}
  </div>;
}

/** The one result card: owners, plot table with map links, and the module's "use" action. */
function ResultCard(props: LandLookupProps & {
  village: VillageRef; record: RoRRecord; highlightPlot?: string; pending: boolean; onRefresh: () => void;
  showOnMap: (village: string, plot?: string) => void;
  showKhataOnMap: (village: string, khata: RoRRecord) => void;
}) {
  const { village, record, highlightPlot, language, purpose, profile } = props;
  const t = useT(language);
  const villageName = village.villageName ?? '';
  const parsed = useMemo(() => readBhulekhTenants(record.recordedTenantsText ?? '', villageName), [record, villageName]);
  const [edited, setEdited] = useState<RecordedTenant[]>();
  const [message, setMessage] = useState('');
  const tenants = edited ?? parsed;
  const area = totalArea(record);
  const selection: KhataSelection = { village: villageName, khata: record.khata, recordedTenantsText: record.recordedTenantsText ?? '', area };
  const update = (id: string, changes: Partial<RecordedTenant>) => setEdited(tenants.map(row => row.id === id ? { ...row, ...changes, isManuallyEdited: true } : row));

  const usePlot = (row: Plot) => {
    const same = record.rows.filter(r => r.plot === row.plot);
    if (same.length !== 1) { setMessage(t('More than one RoR row has this plot number; check the official RoR.', 'ଏହି ପ୍ଲଟ ନମ୍ବର ଏକାଧିକ ଥର ଅଛି; ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।')); return; }
    if (!row.kisam) { setMessage(t('Kisam is blank in the RoR for this plot.', 'ଏହି ପ୍ଲଟର କିସମ ଖତିୟାନରେ ଖାଲି ଅଛି।')); return; }
    setMessage('');
    if (purpose === 'plot') props.onPlot?.({ ...selection, ...row });
    if (purpose === 'verifiedPlot') {
      props.onMatch?.({ district: profile.district ?? '', tahasil: profile.tahasil ?? '', circle: profile.riCircle, village: villageName, plot: row.plot, khata: record.khata, fullArea: row.area, kisam: row.kisam, khataName: (record.recordedTenantsText ?? '').trim() });
      setMessage(t(`Plot ${row.plot} filled from the Bhulekh RoR. Enter the field-measured occupied area.`, `ପ୍ଲଟ ${row.plot} ଭୂଲେଖରୁ ଭରାଗଲା। ମାପ ଅନୁସାରେ ଦଖଲ ରକବା ଲେଖନ୍ତୁ।`));
    }
  };
  const plotUse = purpose === 'plot' || purpose === 'verifiedPlot';

  // G-form: a plot search shows just that plot's card; the khata's full list stays one tap away.
  const [focus, setFocus] = useState(purpose === 'verifiedPlot' ? highlightPlot : undefined);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => { setFocus(purpose === 'verifiedPlot' ? highlightPlot : undefined); setShowAll(false); setMessage(''); }, [record, highlightPlot, purpose]);
  // G-form: a plot found by its number fills the form at once (one RoR row with a kisam); the card stays on screen to check.
  const autoUsed = useRef<{ record: RoRRecord; plot: string }>(undefined);
  useEffect(() => {
    if (purpose !== 'verifiedPlot' || !highlightPlot) return;
    if (autoUsed.current?.record === record && autoUsed.current.plot === highlightPlot) return;
    const rows = record.rows.filter(r => r.plot === highlightPlot);
    if (rows.length !== 1 || !rows[0].kisam) return;
    autoUsed.current = { record, plot: highlightPlot };
    usePlot(rows[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record, highlightPlot, purpose]);
  if (purpose === 'verifiedPlot' && focus && !showAll) {
    const rows = record.rows.filter(r => r.plot === focus);
    const row = rows[0];
    const problem = !record.rows.length ? t('The plot rows (kisam and area) could not be read from Bhulekh just now. Press Refresh to try again.', 'ପ୍ଲଟ ବିବରଣୀ (କିସମ ଓ ରକବା) ବର୍ତ୍ତମାନ ଭୂଲେଖରୁ ପଢ଼ିହେଲା ନାହିଁ। ପୁଣି ଆଣନ୍ତୁ ଦବାନ୍ତୁ।')
      : !row ? t(`Plot ${focus} is not in this khata's RoR. Choose from all plots below.`, `ପ୍ଲଟ ${focus} ଏହି ଖତିୟାନରେ ନାହିଁ। ତଳ ତାଲିକାରୁ ବାଛନ୍ତୁ।`)
      : rows.length > 1 ? t('More than one RoR row has this plot number; check the official RoR.', 'ଏହି ପ୍ଲଟ ନମ୍ବର ଏକାଧିକ ଥର ଅଛି; ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।')
      : !row.kisam ? t('Kisam is blank in the RoR for this plot.', 'ଏହି ପ୍ଲଟର କିସମ ଖତିୟାନରେ ଖାଲି ଅଛି।') : '';
    const owner = (row: RecordedTenant) => <p key={row.id}><OwnerLine language={language}
      holder={{ name: row.name, ...(row.fatherOrHusbandName ? { relative: { kind: row.relativeKind ?? 'father', name: row.fatherOrHusbandName } } : {}) }} /></p>;
    return <div className="space-y-3 rounded-xl border-2 border-emerald-600 bg-white p-3">
      <p className="text-lg font-bold">{t('Plot', 'ପ୍ଲଟ')} {focus} · <span lang="or">{villageName}</span> · {t('Khata', 'ଖତିୟାନ')} {record.khata}</p>
      <div className="text-sm">
        <p className="font-semibold">{t('Recorded tenant (RT)', 'ଖାତା ରୟତ')}</p>
        {tenants.length ? <>{tenants.slice(0, 2).map(owner)}
          {tenants.length > 2 && <details><summary className="cursor-pointer text-emerald-900 underline">{t(`+ ${tenants.length - 2} more`, `+ ଆଉ ${tenants.length - 2} ଜଣ`)}</summary>{tenants.slice(2).map(owner)}</details>}</>
          : <p className="whitespace-pre-wrap">{record.recordedTenantsText || '—'}</p>}
      </div>
      {row && <dl className="grid grid-cols-2 gap-2 text-sm sm:max-w-md">
        <div><dt className="text-slate-600">{t('Kisam', 'କିସମ')}</dt><dd lang="or" className="font-semibold">{row.kisam || '—'}</dd></div>
        <div><dt className="text-slate-600">{t('Area (acres)', 'ରକବା (ଏକର)')}</dt><dd className="font-semibold">{row.area || '—'}</dd></div>
      </dl>}
      <div className="flex flex-wrap gap-2">
        <a className={secondary} href={record.source} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />{t('Open official RoR', 'ସରକାରୀ ଖତିୟାନ ଖୋଲନ୍ତୁ')}</a>
        <button type="button" className={secondary} onClick={() => props.showOnMap(village.village, focus)}><MapIcon aria-hidden="true" className="h-3.5 w-3.5" />{t('Map', 'ମାନଚିତ୍ର')} ↗</button>
        <button type="button" className={secondary} disabled={props.pending} onClick={props.onRefresh}><RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />{t('Refresh', 'ପୁଣି ଆଣନ୍ତୁ')}</button>
      </div>
      {problem && <p className="text-sm text-amber-800" role="status">{problem}</p>}
      <button type="button" className={primary} disabled={!!problem} onClick={() => row && usePlot(row)}>{t('Use these details', 'ଏହି ତଥ୍ୟ ନିଅନ୍ତୁ')}</button>
      {message && <p className="text-sm text-emerald-900" role="status">{message}</p>}
      {record.rows.length > 1 && <p><button type="button" className="text-sm text-emerald-900 underline" onClick={() => setShowAll(true)}>
        {t(`Show all ${record.rows.length} plots of this khata`, `ଏହି ଖତିୟାନର ସମସ୍ତ ${record.rows.length}ଟି ପ୍ଲଟ ଦେଖନ୍ତୁ`)}</button></p>}
    </div>;
  }

  return <div className="space-y-3 rounded-xl border bg-white/90 p-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <p className="font-bold"><span lang="or">{villageName}</span> · {t('Khata', 'ଖତିୟାନ')} {record.khata}{record.thana ? <span className="font-normal text-slate-600"> · {t('Thana', 'ଥାନା')} {record.thana}</span> : null}</p>
      <div className="flex flex-wrap gap-2">
        <a className={secondary} href={record.source} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />{t('Open official RoR', 'ସରକାରୀ ଖତିୟାନ ଖୋଲନ୍ତୁ')}</a>
        <button type="button" className={secondary} disabled={props.pending} onClick={props.onRefresh}><RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />{t('Refresh', 'ପୁଣି ଆଣନ୍ତୁ')}</button>
      </div>
    </div>

    {purpose === 'correction' ? tenants.length > 0 && <div className="space-y-2 rounded-lg border bg-white p-2">
      <p className="font-semibold">{t('Review the owner details before using them', 'ନେବା ପୂର୍ବରୁ ରୟତଙ୍କ ତଥ୍ୟ ଯାଞ୍ଚ କରନ୍ତୁ')}</p>
      {tenants.map(row => <div key={row.id} className="grid gap-2 border-t pt-2 text-sm sm:grid-cols-3 lg:grid-cols-5">
        <label>{t('Name', 'ନାମ')}<input className={field} value={row.name} onChange={event => update(row.id, { name: event.target.value })} /></label>
        <label>{t('Relationship', 'ସମ୍ପର୍କ')}<select className={field} value={row.relativeKind ?? ''} onChange={event => {
          const value = event.target.value;
          update(row.id, { relativeKind: value === 'father' || value === 'husband' ? value : undefined });
        }}><option value="">{t('Unspecified', 'ଉଲ୍ଲେଖ ନାହିଁ')}</option><option value="father">{t('Father', 'ପିତା')}</option><option value="husband">{t('Husband', 'ସ୍ୱାମୀ')}</option></select></label>
        <label>{t('Relative’s name', 'ସମ୍ପର୍କୀୟଙ୍କ ନାମ')}<input className={field} value={row.fatherOrHusbandName} onChange={event => update(row.id, { fatherOrHusbandName: event.target.value })} /></label>
        <label>{t('Caste as recorded', 'ରେକର୍ଡ ଅନୁଯାୟୀ ଜାତି')}<input className={field} value={row.caste ?? ''} onChange={event => update(row.id, { caste: event.target.value })} /></label>
        <label>{t('Village', 'ଗ୍ରାମ')}<input className={field} value={row.village ?? ''} onChange={event => update(row.id, { village: event.target.value })} /></label>
      </div>)}
    </div> : tenants.length > 0 && <div className="space-y-1 text-sm">
      <p className="font-semibold">{t('Recorded owners', 'ଖାତା ରୟତ')}</p>
      {tenants.map(row => <p key={row.id}><OwnerLine language={language}
        holder={{ name: row.name, ...(row.fatherOrHusbandName ? { relative: { kind: row.relativeKind ?? 'father', name: row.fatherOrHusbandName } } : {}) }} /></p>)}
    </div>}
    {!tenants.length && record.recordedTenantsText && <p className="whitespace-pre-wrap text-sm">{record.recordedTenantsText}</p>}

    {record.rows.length > 0 && <PlotRows collapsed={Boolean(props.collapsePlots)} count={record.rows.length} summary={t('Plots', 'ପ୍ଲଟ')}
      highlighted={Boolean(highlightPlot && record.rows.some(row => row.plot === highlightPlot))}><div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead><tr>{[t('Plot', 'ପ୍ଲଟ'), t('Kisam', 'କିସମ'), t('Area (acres)', 'ରକବା (ଏକର)'), ''].map((label, index) =>
        <th key={index} scope="col" className="p-2">{label}</th>)}</tr></thead>
      <tbody>{record.rows.map((row, index) => <tr key={index} className={`border-t ${row.plot === highlightPlot ? 'bg-amber-50 font-semibold' : ''}`}>
        <td className="p-2">{row.plot}</td><td className="p-2">{row.kisam}</td><td className="p-2">{row.area}</td>
        <td className="p-2"><div className="flex flex-wrap justify-end gap-1.5">
          <button type="button" className={secondary} onClick={() => props.showOnMap(village.village, row.plot)}><MapIcon aria-hidden="true" className="h-3.5 w-3.5" />{t('Map', 'ମାନଚିତ୍ର')}</button>
          {purpose === 'verifiedPlot' ? <button type="button" className={primary} onClick={() => { setFocus(row.plot); setShowAll(false); setMessage(''); }}>{t('Choose', 'ବାଛନ୍ତୁ')}</button>
            : plotUse && <button type="button" className={primary} onClick={() => usePlot(row)}>{t('Use this plot', 'ଏହି ପ୍ଲଟ ନିଅନ୍ତୁ')}</button>}
        </div></td>
      </tr>)}</tbody>
    </table></div></PlotRows>}
    {area && <p className="text-sm">{t('Total of plot rows (acres)', 'ପ୍ଲଟଗୁଡ଼ିକର ମୋଟ ରକବା (ଏକର)')} · {area}</p>}
    {props.page && record.rows.length > 0 && <div className="flex flex-wrap gap-2">
      <ScalePrintButton profile={profile} language={language} village={village} plots={[...new Set(record.rows.map(row => row.plot))]} khata={{ no: record.khata, record }}
        label={t('Print all plots of this khata', 'ଏହି ଖତିୟାନର ସମସ୍ତ ପ୍ଲଟ ପ୍ରିଣ୍ଟ')} className={secondary} />
      <button type="button" className={secondary} onClick={() => props.showKhataOnMap(village.village, record)}><MapIcon aria-hidden="true" className="h-3.5 w-3.5" />{t('Show all plots on map', 'ସମସ୍ତ ପ୍ଲଟ ମାନଚିତ୍ରରେ ଦେଖନ୍ତୁ')}</button></div>}
    {plotUse && !record.rows.length && <p className="text-sm text-amber-800" role="status">{t('The plot rows (kisam and area) could not be read from Bhulekh just now. Press Refresh to try again.', 'ପ୍ଲଟ ବିବରଣୀ (କିସମ ଓ ରକବା) ବର୍ତ୍ତମାନ ଭୂଲେଖରୁ ପଢ଼ିହେଲା ନାହିଁ। ପୁଣି ଆଣନ୍ତୁ ଦବାନ୍ତୁ।')}</p>}
    {!record.complete && record.rows.length > 0 && <p className="text-sm text-amber-800">{t('Check the official RoR for any missing plot particulars.', 'ଅନୁପଲବ୍ଧ ପ୍ଲଟ ବିବରଣୀ ପାଇଁ ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।')}</p>}
    {message && <p className="text-sm text-emerald-900" role="status">{message}</p>}

    {(purpose === 'khata' || purpose === 'correction') && <button type="button" className={primary} onClick={() => {
      if (purpose === 'correction') props.onCorrection?.({
        ...selection, plots: record.rows, source: record.source, thana: record.thana ?? '',
        tenants: tenants.filter(row => row.name.trim()).map(({ relativeKind, caste, village: home, ...row }) => ({
          ...row, name: row.name.trim(), fatherOrHusbandName: row.fatherOrHusbandName.trim(),
          ...(relativeKind ? { relativeKind } : {}), ...(caste?.trim() ? { caste: caste.trim() } : {}), ...(home?.trim() ? { village: home.trim() } : {}),
        })),
      });
      else props.onKhata?.(selection);
      setMessage(t('Khata details added to the form.', 'ଖତିୟାନ ତଥ୍ୟ ଫର୍ମରେ ଯୋଡ଼ାଗଲା।'));
    }}>{t('Use khata details', 'ଖତିୟାନ ତଥ୍ୟ ନିଅନ୍ତୁ')}</button>}
  </div>;
}

/** Tab 2: plot number → khata, from Bhulekh's plot lists for the village. */
function PlotTab({ current, language, initialPlot, autoFocus, onChoose, onPending }: {
  current: VillageRef | null; language: Lang; initialPlot: string; autoFocus?: boolean; onChoose: (village: string, khata: string, plot: string) => void; onPending?: (pending: boolean) => void;
}) {
  const t = useT(language);
  const [plot, setPlot] = useState(initialPlot);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [found, setFound] = useState<{ plot: string; khatas: string[]; failed: number } | null>(null);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  if (!current) return <p className="text-sm">{t('Select a village above first.', 'ପ୍ରଥମେ ଉପରେ ମୌଜା ବାଛନ୍ତୁ।')}</p>;
  const find = async () => {
    const wanted = cleanPlot(plot);
    if (!validNumber(wanted)) { setMessage(t('Enter a plot number such as 125 or 125/2.', '୧୨୫ ବା ୧୨୫/୨ ପରି ପ୍ଲଟ ନମ୍ବର ଦିଅନ୍ତୁ।')); return; }
    setMessage(''); setFound(null);
    controller.current?.abort();
    const c = new AbortController(); controller.current = c;
    onPending?.(true);
    try {
      const entry = cachedPlots(current) ?? await loadVillagePlots(current, c.signal, setProgress);
      const khatas = entry.plots.get(wanted) ?? [];
      setFound({ plot: wanted, khatas, failed: entry.failed.length });
      if (khatas.length === 1) onChoose(current.village, khatas[0], wanted);
    } catch (e) { setMessage(isAbort(e) ? t('Stopped.', 'ବନ୍ଦ କରାଗଲା।') : (e as Error).message); } finally { setProgress(null); onPending?.(false); }
  };
  return <div className="space-y-3">
    <SearchRow onRun={() => { if (!progress) void find(); }}>
      <label className="text-sm font-semibold">{t('Plot number', 'ପ୍ଲଟ ନମ୍ବର')}
        <input className={field} inputMode="numeric" value={plot} onChange={e => setPlot(e.target.value)} placeholder="125" autoFocus={autoFocus} /></label>
      <button type="button" className={primary} disabled={!!progress} onClick={() => void find()}><Search aria-hidden="true" className="h-4 w-4" />{t('Find khata', 'ଖତିୟାନ ଖୋଜନ୍ତୁ')}</button>
    </SearchRow>
    {!cachedPlots(current) && !progress && <p className="text-xs text-slate-600">{t("The first search reads the village's plot lists from Bhulekh (about 15–30 seconds); later searches are instant.",
      'ପ୍ରଥମ ଥର ଗ୍ରାମର ପ୍ଲଟ ତାଲିକା ଭୂଲେଖରୁ ପଢ଼ାଯାଏ (ପ୍ରାୟ ୧୫–୩୦ ସେକେଣ୍ଡ); ପରେ ତୁରନ୍ତ ମିଳେ।')}</p>}
    {progress && <ProgressBar progress={progress} label={t('Reading plot lists', 'ପ୍ଲଟ ତାଲିକା ପଢ଼ୁଛି')} language={language} onStop={() => controller.current?.abort()} />}
    {message && <p className="text-sm text-red-700">{message}</p>}
    {found && found.khatas.length === 0 && <p className="text-sm">{t(`Plot ${found.plot} was not found in this village's khata lists.`, `ଏହି ଗ୍ରାମରେ ପ୍ଲଟ ${found.plot} ମିଳିଲା ନାହିଁ।`)}</p>}
    {found && found.khatas.length > 1 && <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>{t(`Plot ${found.plot} appears in ${found.khatas.length} khatas:`, `ପ୍ଲଟ ${found.plot} ${found.khatas.length}ଟି ଖତିୟାନରେ ଅଛି:`)}</span>
      {found.khatas.map(k => <button key={k} type="button" className={secondary} onClick={() => onChoose(current.village, k, found.plot)}>{t('Khata', 'ଖତିୟାନ')} {k}</button>)}
    </div>}
    {found && found.failed > 0 && <p className="text-sm text-amber-800">{t(`${found.failed} khata could not be read, so the list may be incomplete.`, `${found.failed}ଟି ଖତିୟାନ ପଢ଼ିହେଲା ନାହିଁ, ତାଲିକା ଅସମ୍ପୂର୍ଣ୍ଣ ହୋଇପାରେ।`)}</p>}
  </div>;
}

/** Tab 3: find a village of the circle by name, in English or Odia. */
function VillageTab({ villages, language, onPick }: { villages: { code: string; name: string }[]; language: Lang; onPick: (code: string) => void }) {
  const t = useT(language);
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const q = query.trim();
    if (!q) return villages.map(v => ({ v, score: 0 }));
    return villages.map(v => ({ v, score: matchScore(q, v.name) })).filter(x => x.score).sort((a, b) => b.score - a.score);
  }, [query, villages]);
  return <div className="space-y-3">
    <label className="block text-sm font-semibold">{t('Village name (English or Odia)', 'ଗ୍ରାମ ନାମ (ଇଂରାଜୀ ବା ଓଡ଼ିଆ)')}
      <input className={field} value={query} onChange={e => setQuery(e.target.value)} placeholder={t('e.g. Kamanda or କମଣ୍ଡ', 'ଯେପରି କମଣ୍ଡ ବା Kamanda')} autoComplete="off" />
    </label>
    {results.length ? <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {results.map(({ v }) => <li key={v.code}><button type="button" className="w-full rounded-xl border bg-white/90 p-3 text-left text-sm hover:border-emerald-600" onClick={() => onPick(v.code)}>
        <span lang="or" className="font-bold">{v.name}</span>{language === 'en' && <span className="text-slate-500"> ({latinHint(v.name)})</span>}
      </button></li>)}
    </ul> : <p className="text-sm">{t('No matching village in your circle.', 'ଆପଣଙ୍କ ମଣ୍ଡଳରେ ଏହି ନାମର ଗ୍ରାମ ନାହିଁ।')}</p>}
  </div>;
}

/** Tab 4: owner name search over the village's (or circle's) RoRs, held in memory only. */
function OwnerTab({ current, circle, language, onChoose }: {
  current: VillageRef | null; circle: VillageRef[]; language: Lang; onChoose: (village: string, khata: string) => void;
}) {
  const t = useT(language);
  const [scope, setScope] = useState<'village' | 'circle'>('village');
  const [query, setQuery] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [step, setStep] = useState('');
  const [note, setNote] = useState('');
  const [, setVersion] = useState(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const useCircle = scope === 'circle' || !current;
  const targets = useCircle ? circle : [current as VillageRef];
  const loaded = targets.map(v => ({ v, entry: cachedOwners(v) })).filter(x => x.entry) as { v: VillageRef; entry: { owners: KhataOwners[]; failed: string[] } }[];
  const missing = targets.filter(v => !cachedOwners(v));

  const load = async (retry = false) => {
    controller.current?.abort();
    const c = new AbortController(); controller.current = c;
    setNote('');
    let failed = 0;
    try {
      const list = retry ? targets.filter(v => cachedOwners(v)?.failed.length) : missing;
      for (const [index, v] of list.entries()) {
        setStep(list.length > 1 ? t(`Village ${index + 1} of ${list.length}: reading khata`, `${list.length} ରୁ ${index + 1} ନଂ ଗ୍ରାମ: ଖତିୟାନ ପଢ଼ୁଛି`) : t('Reading khata', 'ଖତିୟାନ ପଢ଼ୁଛି'));
        failed += (await loadVillageOwners(v, c.signal, setProgress, retry)).failed.length;
        setVersion(n => n + 1);
      }
      if (failed) setNote(t(`${failed} khata could not be read from Bhulekh.`, `${failed}ଟି ଖତିୟାନ ଭୂଲେଖରୁ ପଢ଼ିହେଲା ନାହିଁ।`));
    } catch (e) {
      setNote(isAbort(e) ? t('Stopped. Villages already read are kept.', 'ବନ୍ଦ କରାଗଲା। ପଢ଼ାସରିଥିବା ଗ୍ରାମ ରହିଛି।') : (e as Error).message);
    } finally { setProgress(null); setVersion(n => n + 1); }
  };

  const results = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return [];
    const hits: { v: VillageRef; khata: string; holder: Holder; score: number }[] = [];
    for (const { v, entry } of loaded) for (const { khata, holders } of entry.owners) for (const holder of holders) {
      const own = matchScore(q, holder.name);
      const withRelative = holder.relative ? matchScore(q, `${holder.name} ${holder.relative.name}`) : 0;
      const score = Math.max(own * 1.2, withRelative);
      if (score > 0) hits.push({ v, khata, holder, score });
    }
    return hits.sort((a, b) => b.score - a.score || a.khata.localeCompare(b.khata, 'en', { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, loaded.length, progress === null]);

  const khatas = loaded.reduce((sum, x) => sum + x.entry.owners.length, 0);
  const anyFailed = loaded.some(x => x.entry.failed.length);
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-4 text-sm">
      <label className="flex items-center gap-2"><input type="radio" checked={!useCircle} onChange={() => setScope('village')} disabled={!current} />{t('Selected village', 'ବଛା ଗ୍ରାମ')}</label>
      <label className="flex items-center gap-2"><input type="radio" checked={useCircle} onChange={() => setScope('circle')} />{t(`All ${circle.length} villages in my circle`, `ମୋ ମଣ୍ଡଳର ସମସ୍ତ ${circle.length}ଟି ଗ୍ରାମ`)}</label>
    </div>
    {progress ? <ProgressBar progress={progress} label={step} language={language} onStop={() => controller.current?.abort()} />
      : missing.length > 0 && <div className="space-y-1">
        <button type="button" className={primary} onClick={() => load()}><UserSearch aria-hidden="true" className="h-4 w-4" />
          {missing.length > 1 ? t(`Load owner lists for ${missing.length} villages`, `${missing.length}ଟି ଗ୍ରାମର ମାଲିକ ତାଲିକା ଆଣନ୍ତୁ`) : t('Load owner list for this village', 'ଏହି ଗ୍ରାମର ମାଲିକ ତାଲିକା ଆଣନ୍ତୁ')}</button>
        <p className="text-xs text-slate-600">{t('Reads every khata from Bhulekh: about 20–30 seconds per village. Names stay only while this page is open.',
          'ଭୂଲେଖରୁ ପ୍ରତ୍ୟେକ ଖତିୟାନ ପଢ଼େ: ଗ୍ରାମ ପିଛା ପ୍ରାୟ ୨୦–୩୦ ସେକେଣ୍ଡ। ନାମ କେବଳ ଏହି ପୃଷ୍ଠା ଖୋଲା ଥିବା ବେଳେ ରହେ।')}</p>
      </div>}
    {note && <p className="text-sm text-amber-800">{note} {anyFailed && !progress && <button type="button" className="underline" onClick={() => load(true)}>{t('Retry those', 'ପୁଣି ଚେଷ୍ଟା')}</button>}</p>}
    {loaded.length > 0 && <>
      <label className="block text-sm font-semibold">{t('Owner name (English or Odia)', 'ମାଲିକଙ୍କ ନାମ (ଇଂରାଜୀ ବା ଓଡ଼ିଆ)')}
        <input className={field} value={query} onChange={e => setQuery(e.target.value)} placeholder={t('e.g. Rama Behera or ରାମ ବେହେରା', 'ଯେପରି ରାମ ବେହେରା ବା Rama Behera')} autoComplete="off" />
      </label>
      <p className="text-xs text-slate-600">{t(`${khatas} khata loaded from ${loaded.length} village(s). Add the father's name to narrow results.`, `${loaded.length}ଟି ଗ୍ରାମରୁ ${khatas}ଟି ଖତିୟାନ ଆସିଛି। ଫଳାଫଳ କମାଇବାକୁ ପିତାଙ୍କ ନାମ ଯୋଡ଼ନ୍ତୁ।`)}
        {!hasOdia(query) && query.trim().length > 1 && t(' English is matched by sound, so check the Odia name.', '')}</p>
      {query.trim().length >= 2 && results.length > 80 && <p className="text-sm text-slate-700">{t(`Showing the best 80 of ${results.length} matches. Add the first name or father's name to narrow them.`, `${results.length}ଟି ମଧ୍ୟରୁ ଶ୍ରେଷ୍ଠ ୮୦ଟି ଦେଖାଯାଉଛି। ନାମ ବା ପିତାଙ୍କ ନାମ ଯୋଡ଼ନ୍ତୁ।`)}</p>}
      {query.trim().length >= 2 && (results.length ? <ul className="space-y-2">
        {results.slice(0, 80).map((r, index) => <li key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white/90 p-3 text-sm">
          <span><span className="font-bold"><span lang="or">{r.v.villageName}</span> · {t('Khata', 'ଖତିୟାନ')} {r.khata}</span><br /><OwnerLine holder={r.holder} language={language} /></span>
          <button type="button" className={secondary} onClick={() => onChoose(r.v.village, r.khata)}><FileText aria-hidden="true" className="h-3.5 w-3.5" />{t('Open khata', 'ଖତିୟାନ ଖୋଲନ୍ତୁ')}</button>
        </li>)}
      </ul> : <p className="text-sm">{t('No matching owner. Try a shorter or different spelling.', 'କୌଣସି ମାଲିକ ମିଳିଲେ ନାହିଁ। ଅନ୍ୟ ବନାନରେ ଚେଷ୍ଟା କରନ୍ତୁ।')}</p>)}
    </>}
    <p className="text-xs text-slate-600">{t('Not working? Use ', 'କାମ କରୁନାହିଁ? ')}<a className="underline" href="https://bhulekh.ori.nic.in/RoRView.aspx" target="_blank" rel="noreferrer">{t("Bhulekh's own Tenant search", 'ଭୂଲେଖର ରୟତ ଖୋଜା')}</a>{t(', then open the khata in the Khata tab.', ' ବ୍ୟବହାର କରି ଖତିୟାନ ଟ୍ୟାବରେ ଖୋଲନ୍ତୁ।')}</p>
  </div>;
}

/** Tab 5: map with the selected village's sheet. Choosing a plot (tap or search) shows its khata, owners,
 *  kisam, area and the official RoR link straight away. The village's plot lists load in the background
 *  when its sheet opens, so later taps only need one RoR read. */
type PlotIndex = { plots: Map<string, string[]>; failed: string[] };
type PlotDetail = { khata: string; record: RoRRecord; row?: Plot; rows: number };
type KhataOnMap = { village: VillageRef; record: RoRRecord; features: PlotFeature[]; state: 'loading' | 'ready' | 'error' };
const noPlots: PlotFeature[] = [];
const sameVillage = (a: VillageRef, b: VillageRef) => a.district === b.district && a.tahasil === b.tahasil && a.village === b.village;
const plotNumbers = (record: RoRRecord) => [...new Set(record.rows.map(row => row.plot))];
function MapTab({ district, tahasil, current, circle, profile, focusPlot, focusKhata, language, onChoose }: {
  profile: RIProfile; district: string; tahasil: string; current: VillageRef | null; circle: { code: string; name: string }[]; focusPlot?: string; focusKhata?: RoRRecord; language: Lang;
  onChoose: (village: string, khata: string, plot: string) => void;
}) {
  const t = useT(language);
  const [sheet, setSheet] = useState<PlotFeature[]>([]);
  const [sheetState, setSheetState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [sheetTry, setSheetTry] = useState(0);
  const [sheetFrom, setSheetFrom] = useState<{ date: string; live: boolean } | null>(null);
  const [checking, setChecking] = useState<'busy' | 'failed' | ''>('');
  const sheetCall = useRef<AbortController | null>(null);
  const [plot, setPlot] = useState(focusPlot ?? '');
  const [highlight, setHighlight] = useState<PlotFeature[]>([]);
  const [picked, setPicked] = useState<PlotFeature | null>(null);
  const [khata, setKhata] = useState<KhataOnMap | null>(null);
  const khataCall = useRef(0);
  const mapBox = useRef<HTMLDivElement>(null);
  const [indexProgress, setIndexProgress] = useState<(Progress & { village: string }) | null>(null);
  const [details, setDetails] = useState<{ state: 'loading' | 'ready' | 'error'; items: PlotDetail[]; message?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [note, setNote] = useState('');
  // Plot-list loads shared by background preloading and plot taps; stopped when the tab closes.
  const loads = useRef(new Map<string, Promise<PlotIndex>>());
  const rorCache = useRef(new Map<string, RoRRecord>());
  const life = useRef(new AbortController());
  useEffect(() => {
    // React's development double mount stops the first controller; start a fresh one.
    if (life.current.signal.aborted) life.current = new AbortController();
    return () => life.current.abort();
  }, []);

  const plotIndex = (v: VillageRef): Promise<PlotIndex> => {
    const cached = cachedPlots(v);
    if (cached) return Promise.resolve(cached);
    const key = `${v.district}/${v.tahasil}/${v.village}`;
    let load = loads.current.get(key);
    if (!load) {
      load = loadVillagePlots(v, life.current.signal, progress => setIndexProgress({ ...progress, village: v.village }))
        .finally(() => setIndexProgress(value => value?.village === v.village ? null : value));
      load.catch(() => loads.current.delete(key));
      loads.current.set(key, load);
    }
    return load;
  };

  const findOnSheet = (features: PlotFeature[], number: string) => {
    const wanted = cleanPlot(number);
    const hits = features.filter(f => f.properties.revenue_plot === wanted);
    setHighlight(hits); setPicked(hits[0] ?? null);
    setNote(hits.length ? '' : t(`Plot ${wanted} is not on this village sheet.`, `ପ୍ଲଟ ${wanted} ଏହି ଗ୍ରାମ ନକ୍ସାରେ ନାହିଁ।`));
  };

  const clearKhata = () => { khataCall.current++; setKhata(null); };
  /** Colours every plot of a khata. The plot may be in a village whose sheet is not open yet, so its sheet is read here. */
  const showKhata = async (v: VillageRef, record: RoRRecord) => {
    const call = ++khataCall.current;
    const show = (state: KhataOnMap['state'], features = noPlots) => {
      if (call === khataCall.current && !life.current.signal.aborted) setKhata({ village: v, record, features, state });
    };
    show('loading');
    mapBox.current?.scrollIntoView({ block: 'nearest' });
    try {
      const wanted = new Set(plotNumbers(record));
      show('ready', (await villageSheet(v.district, v.tahasil, v.village, life.current.signal)).filter(f => wanted.has(f.properties.revenue_plot ?? '')));
    } catch { show('error'); }
  };

  useEffect(() => {
    setSheet([]); setHighlight([]); setPicked(null); setNote(''); clearKhata();
    if (!current) { setSheetState('idle'); return; }
    const c = new AbortController();
    sheetCall.current = c;
    setSheetFrom(null); setChecking('');
    setSheetState('loading');
    plotIndex(current).catch(() => undefined);
    villageSheetInfo(current.district, current.tahasil, current.village, c.signal).then(({ features, date, live }) => {
      if (c.signal.aborted) return;
      setSheet(features); setSheetFrom({ date, live }); setSheetState('ready');
      if (!features.length) setNote(t('This village is not in the 4kGeo map yet.', 'ଏହି ଗ୍ରାମ 4kGeo ମାନଚିତ୍ରରେ ନାହିଁ।'));
      else if (focusKhata) void showKhata(current, focusKhata);
      else if (focusPlot) findOnSheet(features, focusPlot);
    }).catch(e => { if (!isAbort(e)) setSheetState('error'); });
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.village, sheetTry]);

  /** Reads the chosen village from 4kGeo itself, e.g. after a plot was divided. The sheet on screen stays if that fails. */
  const checkLive = async () => {
    const signal = sheetCall.current?.signal;
    if (!current || !signal) return;
    setChecking('busy');
    try {
      const { features, date, live } = await liveVillageSheet(current.district, current.tahasil, current.village, signal);
      if (signal.aborted) return;
      if (!features.length) { setChecking('failed'); return; }
      setSheet(features); setSheetFrom({ date, live }); setChecking(''); setHighlight([]); setPicked(null); clearKhata();
      setNote(t(`Read from 4kGeo now: ${features.length} plots.`, `4kGeo ରୁ ଏବେ ପଢ଼ାଗଲା: ${features.length}ଟି ପ୍ଲଟ।`));
    } catch (e) { if (!signal.aborted && !isAbort(e)) setChecking('failed'); }
  };

  const codes = bhulekhCodes(picked?.properties.revenue_village_code);
  const circleVillage = codes && codes.district === String(Number(district)) && codes.tahasil === String(Number(tahasil))
    ? circle.find(v => v.code === codes.village) : undefined;
  const plotNo = picked?.properties.revenue_plot ?? '';
  const villageRef: VillageRef | null = codes && circleVillage ? { ...codes, villageName: circleVillage.name } : null;

  // Every newly chosen plot inside the circle: plot → khata(s) → RoR, shown in the card below the map.
  useEffect(() => {
    setDetails(null);
    if (!villageRef || !plotNo) return;
    const c = new AbortController();
    const signal = AbortSignal.any([c.signal, life.current.signal]);
    setDetails({ state: 'loading', items: [] });
    (async () => {
      const index = await plotIndex(villageRef);
      if (signal.aborted) return;
      const khatas = index.plots.get(plotNo) ?? [];
      if (!khatas.length) {
        setDetails({ state: 'error', items: [], message: index.failed.length
          ? t(`Plot ${plotNo} was not found; ${index.failed.length} khata lists could not be read.`, `ପ୍ଲଟ ${plotNo} ମିଳିଲା ନାହିଁ; ${index.failed.length}ଟି ଖତିୟାନ ତାଲିକା ପଢ଼ିହେଲା ନାହିଁ।`)
          : t('Bhulekh has no khata listing this plot number.', 'ଭୂଲେଖରେ ଏହି ପ୍ଲଟ ନମ୍ବର ଥିବା ଖତିୟାନ ନାହିଁ।') });
        return;
      }
      const items: PlotDetail[] = [];
      for (const khata of khatas.slice(0, 4)) {
        const key = `${villageRef.village}/${khata}`;
        const record = rorCache.current.get(key) ?? await fetchRoR(villageRef, khata, signal, true);
        rorCache.current.set(key, record);
        const rows = record.rows.filter(r => r.plot === plotNo);
        items.push({ khata, record, row: rows[0], rows: rows.length });
      }
      if (!signal.aborted) setDetails({ state: 'ready', items });
    })().catch(error => {
      if (!signal.aborted) setDetails({ state: 'error', items: [], message: (error as Error)?.name === 'TimeoutError'
        ? t('Bhulekh took too long to answer.', 'ଭୂଲେଖ ଉତ୍ତର ଦେବାରେ ବିଳମ୍ବ କଲା।') : (error as Error).message || t('Could not read Bhulekh.', 'ଭୂଲେଖ ପଢ଼ିହେଲା ନାହିଁ।') });
    });
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [villageRef?.village, plotNo, retry]);

  const p = picked?.properties;
  const waitingForIndex = details?.state === 'loading' && indexProgress && indexProgress.village === villageRef?.village;
  return <div className="space-y-3">
    {current ? <SearchRow onRun={() => { if (plot.trim() && sheet.length) findOnSheet(sheet, plot); }}>
      <label className="text-sm font-semibold">{t('Plot on this village sheet', 'ଏହି ଗ୍ରାମ ନକ୍ସାରେ ପ୍ଲଟ')}
        <input className={field} inputMode="numeric" value={plot} onChange={e => setPlot(e.target.value)} placeholder="125" /></label>
      <button type="button" className={primary} disabled={sheetState !== 'ready' || !sheet.length || !plot.trim()} onClick={() => findOnSheet(sheet, plot)}><Search aria-hidden="true" className="h-4 w-4" />{t('Show plot', 'ପ୍ଲଟ ଦେଖନ୍ତୁ')}</button>
      {sheetState === 'loading' && <span className="text-sm text-slate-700" role="status">{t('Loading the village sheet… The map service is sometimes busy; this can take up to a minute and a half.', 'ଗ୍ରାମ ନକ୍ସା ଆସୁଛି… ମାନଚିତ୍ର ସେବା ବେଳେବେଳେ ବ୍ୟସ୍ତ ଥାଏ; ଦେଢ଼ ମିନିଟ ପର୍ଯ୍ୟନ୍ତ ଲାଗିପାରେ।')}</span>}
      {sheetState === 'error' && <span className="text-sm text-red-700" role="status">{t('The map service (4kGeo) is not answering just now, so the village sheet could not be loaded.', 'ମାନଚିତ୍ର ସେବା (4kGeo) ବର୍ତ୍ତମାନ ଉତ୍ତର ଦେଉନାହିଁ, ତେଣୁ ଗ୍ରାମ ନକ୍ସା ଆସିଲା ନାହିଁ।')}{' '}
        <button type="button" className="font-semibold underline" onClick={() => setSheetTry(n => n + 1)}>{t('Retry', 'ପୁଣି ଚେଷ୍ଟା')}</button></span>}
      {sheetState === 'ready' && sheet.length > 0 && <span className="text-sm text-slate-700">{t(`${sheet.length} plots on the sheet`, `ନକ୍ସାରେ ${sheet.length}ଟି ପ୍ଲଟ`)}</span>}
    </SearchRow> : <p className="text-sm">{t('Select a village above to open its sheet, or tap anywhere on the map.', 'ଗ୍ରାମ ନକ୍ସା ପାଇଁ ଉପରେ ମୌଜା ବାଛନ୍ତୁ, କିମ୍ବା ମାନଚିତ୍ରରେ ଟାପ୍ କରନ୍ତୁ।')}</p>}
    {sheetState === 'ready' && sheet.length > 0 && sheetFrom && <p className="text-sm text-slate-700">{sheetFrom.live ? t('Read from 4kGeo on', '4kGeo ରୁ ପଢ଼ା ତାରିଖ') : t('Our map copy of', 'ଆମ ନକ୍ସା ନକଲର ତାରିଖ')} {sheetFrom.date.split('-').reverse().join('.')} · {checking === 'busy'
      ? <span role="status">{t('Checking 4kGeo… this can take a minute and a half.', '4kGeo ଯାଞ୍ଚ ହେଉଛି… ଦେଢ଼ ମିନିଟ ଲାଗିପାରେ।')}</span>
      : <button type="button" className="font-semibold underline" onClick={() => void checkLive()}>{t('Check 4kGeo now', 'ଏବେ 4kGeo ଦେଖନ୍ତୁ')}</button>}
      {checking === 'failed' && <span className="text-red-700" role="status"> {t('4kGeo did not answer; the map shown is unchanged.', '4kGeo ଉତ୍ତର ଦେଲା ନାହିଁ; ନକ୍ସା ପୂର୍ବ ପରି ଅଛି।')}</span>}</p>}
    {note && <p className="text-sm text-amber-800" role="status">{note}</p>}
    <div ref={mapBox} className="scroll-mt-24"><Suspense fallback={<p className="text-sm">{t('Loading map…', 'ମାନଚିତ୍ର ଆସୁଛି…')}</p>}>
      <LandMap district={district} tahasil={tahasil} sheet={sheet} highlight={highlight} khata={khata?.features ?? noPlots} language={language}
        onPick={feature => { setPicked(feature); setHighlight(feature ? [feature] : []); setNote(''); }} />
    </Suspense></div>
    {khata && <KhataOnMapCard khata={khata} profile={profile} language={language} onClear={clearKhata} onRetry={() => void showKhata(khata.village, khata.record)} />}
    {p && <div className="space-y-3 rounded-xl border-2 border-emerald-600 bg-white p-3 text-sm" aria-live="polite">
      <div>
        <p className="text-base font-bold">{t('Plot', 'ପ୍ଲଟ')} {p.revenue_plot} · {villageRef ? <span lang="or">{villageRef.villageName}</span> : cleanVillageName(p.revenue_village_name)}</p>
        <p className="text-slate-700">{[p.grampanchayat_name && `GP ${p.grampanchayat_name}`, p.tehsil_name && `${p.tehsil_name} ${t('tahasil', 'ତହସିଲ')}`, p.district_name].filter(Boolean).join(' · ')}
          {' · '}{t('map area', 'ମାନଚିତ୍ର ପରିମାଣ')} ≈ {areaAcres(picked as PlotFeature).toFixed(3)} {t('ac', 'ଏକର')}</p>
      </div>
      {!villageRef ? <p className="text-amber-800">{t('Outside your RI circle: khata and owners are not shown.', 'ଆପଣଙ୍କ ମଣ୍ଡଳ ବାହାରେ: ଖତିୟାନ ଓ ମାଲିକ ଦେଖାଯିବ ନାହିଁ।')}</p>
        : details?.state === 'loading' ? <div className="space-y-1" role="status">
          <p>{waitingForIndex ? t(`Reading this village's plot lists from Bhulekh (first time only): ${indexProgress.done} of ${indexProgress.total}`, `ଏହି ଗ୍ରାମର ପ୍ଲଟ ତାଲିକା ପଢ଼ୁଛି (କେବଳ ପ୍ରଥମ ଥର): ${indexProgress.total} ରୁ ${indexProgress.done}`)
            : t('Reading the khata from Bhulekh… (a large khata can take up to a minute)', 'ଭୂଲେଖରୁ ଖତିୟାନ ପଢ଼ୁଛି… (ବଡ଼ ଖତିୟାନ ପାଇଁ ଏକ ମିନିଟ ଲାଗିପାରେ)')}</p>
          {waitingForIndex && <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-600 transition-all" style={{ width: `${indexProgress.total ? Math.round(indexProgress.done / indexProgress.total * 100) : 0}%` }} /></div>}
        </div>
        : details?.state === 'error' ? <p className="text-red-700" role="status">{details.message}{' '}
          <button type="button" className="font-semibold underline" onClick={() => setRetry(n => n + 1)}>{t('Retry', 'ପୁଣି ଚେଷ୍ଟା')}</button></p>
        : details?.items.map(item => <PlotKhataDetail key={item.khata} item={item} village={villageRef} plot={plotNo} language={language} many={details.items.length > 1}
          onOpen={() => onChoose(villageRef.village, item.khata, plotNo)}
          shown={khata?.record.khata === item.khata && sameVillage(khata.village, villageRef)}
          onHighlight={() => void showKhata(villageRef, item.record)} onClear={clearKhata} />)}
      {villageRef && plotNo && picked && details && details.state !== 'loading' && <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <span className="font-semibold">{t('Print to scale:', 'ସ୍କେଲରେ ପ୍ରିଣ୍ଟ:')}</span>
        <ScalePrintButton profile={profile} language={language} village={villageRef} plots={picked} known={details.items}
          label={t('Print this plot', 'ଏହି ପ୍ଲଟ ପ୍ରିଣ୍ଟ')} className={primary} />
        {details.items.map(({ khata: no, record }) => {
          const numbers = plotNumbers(record);
          return numbers.length > 1 && <span key={no} className="contents"><ScalePrintButton profile={profile} language={language} village={villageRef} plots={numbers} khata={{ no, record }} className={primary}
            label={details.items.length > 1 ? t(`Print all plots of khata ${no} (${numbers.length})`, `ଖତିୟାନ ${no}ର ସମସ୍ତ ପ୍ଲଟ ପ୍ରିଣ୍ଟ (${numbers.length})`) : t(`Print all plots (${numbers.length})`, `ସମସ୍ତ ପ୍ଲଟ ପ୍ରିଣ୍ଟ (${numbers.length})`)} /></span>;
        })}</div>}
    </div>}
  </div>;
}

/** What the blue plots are: the khata, its count and area, and the plots the map does not have. */
function KhataOnMapCard({ khata: { village, record, features, state }, profile, language, onClear, onRetry }: {
  khata: KhataOnMap; profile: RIProfile; language: Lang; onClear: () => void; onRetry: () => void;
}) {
  const t = useT(language);
  const numbers = plotNumbers(record);
  const onMap = new Set(features.map(f => f.properties.revenue_plot));
  const missing = numbers.filter(number => !onMap.has(number));
  const found = numbers.length - missing.length;
  const area = totalArea(record);
  return <div className="space-y-2 rounded-xl border-2 border-sky-500 bg-white p-3 text-sm" data-khata-map>
    <p className="text-base font-bold"><span aria-hidden="true" className="mr-2 inline-block h-3.5 w-3.5 rounded-sm border-2 border-sky-400 bg-blue-600/50 align-[-1px]" />
      {t('Khata', 'ଖତିୟାନ')} {record.khata} · <span lang="or">{village.villageName}</span></p>
    <p>{t(`${numbers.length} plot${numbers.length === 1 ? '' : 's'} in the RoR`, `ଖତିୟାନରେ ${numbers.length}ଟି ପ୍ଲଟ`)}{area && ` · ${area} ${t('acres', 'ଏକର')}`}</p>
    <div role="status">
      {state === 'loading' ? <p>{t('Loading the village sheet…', 'ଗ୍ରାମ ନକ୍ସା ଆସୁଛି…')}</p>
        : state === 'error' ? <p className="text-red-700">{t('The village sheet could not be loaded from 4kGeo.', '4kGeo ରୁ ଗ୍ରାମ ନକ୍ସା ଆସିଲା ନାହିଁ।')}{' '}
          <button type="button" className="font-semibold underline" onClick={onRetry}>{t('Retry', 'ପୁଣି ଚେଷ୍ଟା')}</button></p>
        : <>
          <p>{found ? t(`${found} shown in blue on the map.`, `${found}ଟି ମାନଚିତ୍ରରେ ନୀଳ ରଙ୍ଗରେ ଅଛି।`) : t('None of the plots of this khata are on the 4kGeo map.', 'ଏହି ଖତିୟାନର କୌଣସି ପ୍ଲଟ 4kGeo ମାନଚିତ୍ରରେ ନାହିଁ।')}</p>
          {found > 0 && missing.length > 0 && <p className="text-amber-800">{t('Not on the map: ', 'ମାନଚିତ୍ରରେ ନାହିଁ: ')}{missing.slice(0, 30).join(', ')}
            {missing.length > 30 && t(` and ${missing.length - 30} more`, ` ଓ ଆଉ ${missing.length - 30}ଟି`)}</p>}
        </>}
    </div>
    {!record.complete && <p className="text-amber-800">{t('Check the official RoR for any missing plot particulars.', 'ଅନୁପଲବ୍ଧ ପ୍ଲଟ ବିବରଣୀ ପାଇଁ ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।')}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" className={secondary} onClick={onClear}>{t('Clear highlight', 'ରଙ୍ଗ ହଟାନ୍ତୁ')}</button>
      {found > 0 && <ScalePrintButton profile={profile} language={language} village={village} plots={numbers} khata={{ no: record.khata, record }}
        label={t('Print all plots of this khata', 'ଏହି ଖତିୟାନର ସମସ୍ତ ପ୍ଲଟ ପ୍ରିଣ୍ଟ')} className={secondary} />}
    </div>
  </div>;
}

function PlotKhataDetail({ item, village, plot, language, many, onOpen, shown, onHighlight, onClear }: {
  item: PlotDetail; village: VillageRef; plot: string; language: Lang; many: boolean; onOpen: () => void; key?: string;
  /** This khata is the one coloured on the map. */
  shown: boolean; onHighlight: () => void; onClear: () => void;
}) {
  const t = useT(language);
  const tenants = useMemo(() => readBhulekhTenants(item.record.recordedTenantsText ?? '', village.villageName ?? ''), [item.record, village.villageName]);
  const owner = (row: RecordedTenant) => <p key={row.id}><OwnerLine language={language}
    holder={{ name: row.name, ...(row.fatherOrHusbandName ? { relative: { kind: row.relativeKind ?? 'father', name: row.fatherOrHusbandName } } : {}) }} /></p>;
  return <div className={`space-y-2 ${many ? 'border-t pt-2' : ''}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-base font-bold">{t('Khata', 'ଖତିୟାନ')} {item.khata}{item.record.thana ? <span className="font-normal text-slate-600"> · {t('Thana', 'ଥାନା')} {item.record.thana}</span> : null}</p>
      <div className="flex flex-wrap gap-2">
        <a className={secondary} href={item.record.source} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />{t('Open official RoR', 'ସରକାରୀ ଖତିୟାନ ଖୋଲନ୍ତୁ')}</a>
        <button type="button" className={secondary} onClick={onOpen}><FileText aria-hidden="true" className="h-3.5 w-3.5" />{t(`All ${item.record.rows.length} plots of this khata`, `ଏହି ଖତିୟାନର ସମସ୍ତ ${item.record.rows.length}ଟି ପ୍ଲଟ`)}</button>
      </div>
    </div>
    {plotNumbers(item.record).length > 1 && <button type="button" className={secondary} onClick={shown ? onClear : onHighlight}>
      <Highlighter aria-hidden="true" className="h-3.5 w-3.5 text-blue-700" />{shown ? t('Clear highlight', 'ରଙ୍ଗ ହଟାନ୍ତୁ')
        : t(`Highlight all plots of khata ${item.khata} on the map`, `ଖତିୟାନ ${item.khata}ର ସମସ୍ତ ପ୍ଲଟ ମାନଚିତ୍ରରେ ଦେଖାନ୍ତୁ`)}</button>}
    <div>
      <p className="font-semibold">{t('Recorded tenant (RT)', 'ଖାତା ରୟତ')}</p>
      {tenants.length ? <>{tenants.slice(0, 3).map(owner)}
        {tenants.length > 3 && <details><summary className="cursor-pointer text-emerald-900 underline">{t(`+ ${tenants.length - 3} more`, `+ ଆଉ ${tenants.length - 3} ଜଣ`)}</summary>{tenants.slice(3).map(owner)}</details>}</>
        : <p className="whitespace-pre-wrap">{item.record.recordedTenantsText || '—'}</p>}
    </div>
    {item.row ? <dl className="grid grid-cols-2 gap-2 sm:max-w-md">
      <div><dt className="text-slate-600">{t('Kisam', 'କିସମ')}</dt><dd lang="or" className="font-semibold">{item.row.kisam || '—'}</dd></div>
      <div><dt className="text-slate-600">{t('Area (acres, RoR)', 'ରକବା (ଏକର, ଖତିୟାନ)')}</dt><dd className="font-semibold">{item.row.area || '—'}</dd></div>
    </dl> : <p className="text-amber-800">{item.record.rows.length
      ? t(`Plot ${plot} is not in this RoR's plot rows; check the official RoR.`, `ପ୍ଲଟ ${plot} ଏହି ଖତିୟାନର ପ୍ଲଟ ତାଲିକାରେ ନାହିଁ; ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।`)
      : t('Kisam and area could not be read from Bhulekh just now; open the official RoR.', 'କିସମ ଓ ରକବା ବର୍ତ୍ତମାନ ଭୂଲେଖରୁ ପଢ଼ିହେଲା ନାହିଁ; ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।')}</p>}
    {item.rows > 1 && <p className="text-amber-800">{t('This plot number appears more than once in the RoR; check the official RoR.', 'ଏହି ପ୍ଲଟ ନମ୍ବର ଖତିୟାନରେ ଏକାଧିକ ଥର ଅଛି; ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।')}</p>}
  </div>;
}
