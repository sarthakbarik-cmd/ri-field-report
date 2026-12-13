import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, FlaskConical, Map as MapIcon, MapPin, Search, Square, UserSearch, Hash } from 'lucide-react';
import type { RIProfile } from '../../../types';
import { districts } from '../../../utils/bhulekhLocations.js';
import { hasOdia, latinHint, matchScore } from '../../../lib/landSearch/odiaMatch';
import {
  cachedOwners, cachedPlots, fetchKhataPlots, fetchOwnersOfKhata, loadVillageOwners, loadVillagePlots, relationLabel, rorUrl,
  tahasilsOf, villagesOf, type Holder, type KhataOwners, type Progress, type VillageRef,
} from '../../../lib/landSearch/bhulekhIndex';
import { areaAcres, bhulekhCodes, cleanVillageName, findPlot, tahasilBox, type PlotFeature } from '../../../lib/landSearch/orsac';

const LandMap = lazy(() => import('./LandMap'));

type Lang = 'en' | 'or';
type Tab = 'name' | 'village' | 'plot' | 'map';
const useT = (language: Lang) => (en: string, or: string) => language === 'or' ? or : en;
const field = 'w-full rounded-lg border bg-white px-3 py-2';
const primary = 'inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'inline-flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-800';
const isAbort = (error: unknown) => (error as Error)?.name === 'AbortError';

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

function HolderLine({ holder, language }: { holder: Holder; language: Lang }) {
  return <span>
    <span lang="or" className="font-semibold">{holder.name}</span>
    {language === 'en' && <span className="text-slate-500"> ({latinHint(holder.name)})</span>}
    {holder.relative && <span className="text-slate-700"> · {relationLabel(holder.relation, language)} <span lang="or">{holder.relative}</span></span>}
  </span>;
}

/** One khata: owners (loaded on demand), plots, links to Bhulekh and the map. */
function KhataCard({ village, khata, holders: given, highlight, language, onMapPlot }: {
  village: VillageRef; khata: string; holders?: Holder[]; highlight?: Holder; language: Lang;
  onMapPlot: (village: VillageRef, plot: string) => void; key?: string;
}) {
  const t = useT(language);
  const [holders, setHolders] = useState<Holder[] | undefined>(given);
  const [plots, setPlots] = useState<string[] | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (given) return;
    const controller = new AbortController();
    fetchOwnersOfKhata(village, khata, controller.signal).then(setHolders)
      .catch(error => { if (!isAbort(error)) setMessage(t('Could not read the owners from Bhulekh.', 'ଭୂଲେଖରୁ ମାଲିକ ପଢ଼ିହେଲା ନାହିଁ।')); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [village.district, village.tahasil, village.village, khata]);
  const loadPlots = async () => {
    setMessage('');
    try { setPlots(await fetchKhataPlots(village, khata, new AbortController().signal)); } catch { setMessage(t('Could not read the plot list.', 'ପ୍ଲଟ ତାଲିକା ପଢ଼ିହେଲା ନାହିଁ।')); }
  };
  const shown = highlight ? [highlight] : holders ?? [];
  const others = highlight && holders ? holders.length - 1 : 0;
  return <li className="rounded-xl border bg-white/90 p-3">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0 space-y-1 text-sm">
        <p className="font-bold">{village.villageName && <span lang="or">{village.villageName} · </span>}{t('Khata', 'ଖତିୟାନ')} {khata}</p>
        {!holders && !given && !message && <p className="text-slate-600">{t('Reading owners…', 'ମାଲିକ ପଢ଼ୁଛି…')}</p>}
        {shown.map((holder, index) => <p key={index}><HolderLine holder={holder} language={language} /></p>)}
        {others > 0 && <p className="text-slate-600">{t(`+ ${others} more on this khata`, `ଏହି ଖତିୟାନରେ ଆଉ ${others} ଜଣ`)}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <a className={secondary} href={rorUrl(village, khata)} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />{t('Open RoR', 'RoR ଖୋଲନ୍ତୁ')}</a>
        {!plots && <button type="button" className={secondary} onClick={loadPlots}><Hash aria-hidden="true" className="h-3.5 w-3.5" />{t('Plots', 'ପ୍ଲଟ')}</button>}
      </div>
    </div>
    {plots && <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm">
      <span className="text-slate-600">{t('Plots (tap to see on map):', 'ପ୍ଲଟ (ମାନଚିତ୍ରରେ ଦେଖିବାକୁ ଟାପ୍ କରନ୍ତୁ):')}</span>
      {plots.length ? plots.map(plot => <button type="button" key={plot} className="rounded-md border bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-900"
        onClick={() => onMapPlot(village, plot)}>{plot}</button>) : <span>{t('None listed', 'କିଛି ନାହିଁ')}</span>}
    </div>}
    {message && <p className="mt-1 text-sm text-red-700">{message}</p>}
  </li>;
}

export function LandSearch({ uid, profile, language, onProfile }: {
  uid?: string; profile: RIProfile; language: Lang; onProfile?: () => void;
}) {
  const t = useT(language);
  const jurisdiction = profile.jurisdiction;
  const [district, setDistrict] = useState(jurisdiction?.districtCode ?? '');
  const [tahasil, setTahasil] = useState(jurisdiction?.tahasilCode ?? '');
  const [village, setVillage] = useState('');
  const [tahasils, setTahasils] = useState<[string, string][]>([]);
  const [villages, setVillages] = useState<[string, string][]>([]);
  const [tab, setTab] = useState<Tab>('name');
  const [error, setError] = useState('');
  const [focus, setFocus] = useState<PlotFeature[]>([]);
  const [mapMessage, setMapMessage] = useState('');

  useEffect(() => {
    setTahasils([]);
    if (!district) return;
    const controller = new AbortController();
    tahasilsOf(district, controller.signal).then(setTahasils).catch(e => { if (!isAbort(e)) setError(t('Bhulekh did not send the tahasil list.', 'ଭୂଲେଖ ତହସିଲ ତାଲିକା ଦେଲା ନାହିଁ।')); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district]);

  useEffect(() => {
    setVillages([]);
    if (!district || !tahasil) return;
    const controller = new AbortController();
    villagesOf(district, tahasil, controller.signal).then(setVillages).catch(e => { if (!isAbort(e)) setError(t('Bhulekh did not send the village list.', 'ଭୂଲେଖ ଗ୍ରାମ ତାଲିକା ଦେଲା ନାହିଁ।')); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district, tahasil]);

  const villageName = (code: string) => villages.find(([c]) => c === code)?.[1];
  const current: VillageRef | null = district && tahasil && village ? { district, tahasil, village, villageName: villageName(village) } : null;
  const circleVillages = jurisdiction && jurisdiction.districtCode === district && jurisdiction.tahasilCode === tahasil ? jurisdiction.villages : [];

  const pickVillage = (d: string, th: string, v: string) => { setDistrict(d); setTahasil(th); setVillage(v); setError(''); };

  const mapPlot = async (ref: VillageRef, plot: string) => {
    setTab('map'); setMapMessage(t(`Finding plot ${plot} on the map…`, `ମାନଚିତ୍ରରେ ପ୍ଲଟ ${plot} ଖୋଜୁଛି…`));
    try {
      const found = await findPlot(ref.district, ref.tahasil, ref.village, plot);
      setFocus(found);
      setMapMessage(found.length ? '' : t(`Plot ${plot} was not found in the 4kGeo map for this village.`, `ଏହି ଗ୍ରାମର 4kGeo ମାନଚିତ୍ରରେ ପ୍ଲଟ ${plot} ମିଳିଲା ନାହିଁ।`));
    } catch (e) { setMapMessage((e as Error).message); }
  };

  if (!uid) return <p>{t('Sign in to use Land Search.', 'ଜମି ଖୋଜା ବ୍ୟବହାର ପାଇଁ ଲଗ୍‌ଇନ୍ କରନ୍ତୁ।')}</p>;

  const tabs: [Tab, string, typeof Search][] = [
    ['name', t('Owner name', 'ମାଲିକଙ୍କ ନାମ'), UserSearch], ['village', t('Village', 'ଗ୍ରାମ'), MapPin],
    ['plot', t('Plot → khata', 'ପ୍ଲଟ → ଖତିୟାନ'), Hash], ['map', t('Map', 'ମାନଚିତ୍ର'), MapIcon],
  ];

  return <section className="jade-glass space-y-4 rounded-2xl p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="flex items-center gap-2 text-xl font-bold"><Search aria-hidden="true" className="h-5 w-5" />{t('Land Search', 'ଜମି ଖୋଜା')}
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900"><FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />Beta</span>
      </h1>
      {!jurisdiction && <button type="button" className="text-sm underline" onClick={onProfile}>{t('Set your RI circle in Profile for quicker search', 'ଶୀଘ୍ର ଖୋଜିବାକୁ ପ୍ରୋଫାଇଲରେ ରାଜସ୍ୱ ମଣ୍ଡଳ ବାଛନ୍ତୁ')}</button>}
    </div>
    <p className="text-sm text-slate-700">{t('Read live from Bhulekh and ORSAC 4kGeo in your browser. Owner names are kept only while this page is open and are never saved.',
      'ଭୂଲେଖ ଓ ORSAC 4kGeo ରୁ ସିଧାସଳଖ ପଢ଼ାଯାଏ। ମାଲିକଙ୍କ ନାମ କେବଳ ଏହି ପୃଷ୍ଠା ଖୋଲା ଥିବା ବେଳେ ରହେ, ସେଭ୍ ହୁଏ ନାହିଁ।')}</p>

    <div className="grid gap-3 sm:grid-cols-3">
      <label className="text-sm font-semibold">{t('District', 'ଜିଲ୍ଲା')}
        <select className={field} value={district} onChange={e => { setDistrict(e.target.value); setTahasil(''); setVillage(''); }}>
          <option value="">{t('Choose…', 'ବାଛନ୍ତୁ…')}</option>
          {districts.map(([code, name]) => <option key={code} value={code}>{name}{language === 'en' ? ` (${latinHint(name)})` : ''}</option>)}
        </select></label>
      <label className="text-sm font-semibold">{t('Tahasil', 'ତହସିଲ')}
        <select className={field} value={tahasil} disabled={!tahasils.length} onChange={e => { setTahasil(e.target.value); setVillage(''); }}>
          <option value="">{t('Choose…', 'ବାଛନ୍ତୁ…')}</option>
          {tahasils.map(([code, name]) => <option key={code} value={code}>{name}{language === 'en' ? ` (${latinHint(name)})` : ''}</option>)}
        </select></label>
      <label className="text-sm font-semibold">{t('Village', 'ଗ୍ରାମ')}
        <select className={field} value={village} disabled={!villages.length} onChange={e => setVillage(e.target.value)}>
          <option value="">{t('Choose…', 'ବାଛନ୍ତୁ…')}</option>
          {circleVillages.length > 0 && <optgroup label={t('My RI circle', 'ମୋ ରାଜସ୍ୱ ମଣ୍ଡଳ')}>
            {circleVillages.map(v => <option key={'c' + v.code} value={v.code}>{villageName(v.code) ?? v.name}</option>)}
          </optgroup>}
          <optgroup label={t('All villages in tahasil', 'ତହସିଲର ସମସ୍ତ ଗ୍ରାମ')}>
            {villages.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </optgroup>
        </select></label>
    </div>
    {error && <p className="text-sm text-red-700" role="alert">{error}</p>}

    <div className="no-scrollbar flex gap-2 overflow-x-auto" role="tablist">
      {tabs.map(([id, label, Icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold ${tab === id ? 'bg-emerald-700 text-white' : 'bg-white text-slate-800'}`}>
        <Icon aria-hidden="true" className="h-4 w-4" />{label}</button>)}
    </div>

    <div role="tabpanel">
      {tab === 'name' && <NameSearch current={current} circle={circleVillages.map(v => ({ district, tahasil, village: v.code, villageName: villageName(v.code) ?? v.name }))}
        language={language} onMapPlot={mapPlot} />}
      {tab === 'village' && <VillageSearch district={district} language={language} onPick={(d, th, v) => { pickVillage(d, th, v); setTab('name'); }} />}
      {tab === 'plot' && <PlotSearch current={current} language={language} onMapPlot={mapPlot} />}
      {tab === 'map' && <MapTab district={district} tahasil={tahasil} focus={focus} message={mapMessage} language={language}
        onFind={plot => current ? mapPlot(current, plot) : setMapMessage(t('Choose a village first.', 'ପ୍ରଥମେ ଗ୍ରାମ ବାଛନ୍ତୁ।'))} onMapPlot={mapPlot} />}
    </div>
  </section>;
}

function NameSearch({ current, circle, language, onMapPlot }: {
  current: VillageRef | null; circle: VillageRef[]; language: Lang; onMapPlot: (v: VillageRef, plot: string) => void;
}) {
  const t = useT(language);
  const [scope, setScope] = useState<'village' | 'circle'>('village');
  const [query, setQuery] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [step, setStep] = useState('');
  const [failedNote, setFailedNote] = useState('');
  const [, setVersion] = useState(0);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const useCircle = circle.length > 0 && (scope === 'circle' || !current);
  const targets = useCircle ? circle : current ? [current] : [];
  const loaded = targets.map(v => ({ v, entry: cachedOwners(v) })).filter(x => x.entry) as { v: VillageRef; entry: { owners: KhataOwners[]; failed: string[] } }[];
  const missing = targets.filter(v => !cachedOwners(v));

  const load = async (retry = false) => {
    controller.current?.abort();
    const c = new AbortController(); controller.current = c;
    setFailedNote('');
    let failed = 0;
    try {
      const list = retry ? targets.filter(v => cachedOwners(v)?.failed.length) : missing;
      for (const [index, v] of list.entries()) {
        setStep(list.length > 1 ? t(`Village ${index + 1} of ${list.length}: reading khata`, `${list.length} ରୁ ${index + 1} ନଂ ଗ୍ରାମ: ଖତିୟାନ ପଢ଼ୁଛି`) : t('Reading khata', 'ଖତିୟାନ ପଢ଼ୁଛି'));
        const entry = await loadVillageOwners(v, c.signal, setProgress, retry);
        failed += entry.failed.length;
        setVersion(n => n + 1);
      }
      if (failed) setFailedNote(t(`${failed} khata could not be read from Bhulekh.`, `${failed}ଟି ଖତିୟାନ ଭୂଲେଖରୁ ପଢ଼ିହେଲା ନାହିଁ।`));
    } catch (e) {
      setFailedNote(isAbort(e) ? t('Stopped. Villages already read are kept.', 'ବନ୍ଦ କରାଗଲା। ପଢ଼ାସରିଥିବା ଗ୍ରାମ ରହିଛି।') : (e as Error).message);
    } finally { setProgress(null); setVersion(n => n + 1); }
  };

  const results = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return [];
    const hits: { v: VillageRef; khata: string; holder: Holder; score: number }[] = [];
    for (const { v, entry } of loaded) for (const { khata, holders } of entry.owners) for (const holder of holders) {
      const own = matchScore(q, holder.name);
      const withRelative = holder.relative ? matchScore(q, `${holder.name} ${holder.relative}`) : 0;
      const score = Math.max(own * 1.2, withRelative);
      if (score > 0) hits.push({ v, khata, holder, score });
    }
    return hits.sort((a, b) => b.score - a.score || a.khata.localeCompare(b.khata, 'en', { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, loaded.length, progress === null]);

  if (!current && !circle.length) return <p className="text-sm">{t('Choose a district, tahasil and village above.', 'ଉପରେ ଜିଲ୍ଲା, ତହସିଲ ଓ ଗ୍ରାମ ବାଛନ୍ତୁ।')}</p>;
  const owners = loaded.reduce((sum, x) => sum + x.entry.owners.length, 0);
  const anyFailed = loaded.some(x => x.entry.failed.length);

  return <div className="space-y-3">
    {circle.length > 0 && <div className="flex flex-wrap gap-4 text-sm">
      <label className="flex items-center gap-2"><input type="radio" checked={!useCircle} onChange={() => setScope('village')} disabled={!current} />{t('This village', 'ଏହି ଗ୍ରାମ')}</label>
      <label className="flex items-center gap-2"><input type="radio" checked={useCircle} onChange={() => setScope('circle')} />{t(`All ${circle.length} villages in my RI circle`, `ମୋ ମଣ୍ଡଳର ସମସ୍ତ ${circle.length}ଟି ଗ୍ରାମ`)}</label>
    </div>}
    {progress ? <ProgressBar progress={progress} label={step} language={language} onStop={() => controller.current?.abort()} />
      : missing.length > 0 && <div className="space-y-1">
        <button type="button" className={primary} onClick={() => load()}><UserSearch aria-hidden="true" className="h-4 w-4" />
          {missing.length > 1 ? t(`Load owner lists for ${missing.length} villages`, `${missing.length}ଟି ଗ୍ରାମର ମାଲିକ ତାଲିକା ଆଣନ୍ତୁ`) : t('Load owner list for this village', 'ଏହି ଗ୍ରାମର ମାଲିକ ତାଲିକା ଆଣନ୍ତୁ')}</button>
        <p className="text-xs text-slate-600">{missing.length > 1 ? t('Reads every khata from Bhulekh: about 20–30 seconds per village.', 'ଭୂଲେଖରୁ ପ୍ରତ୍ୟେକ ଖତିୟାନ ପଢ଼େ: ଗ୍ରାମ ପିଛା ପ୍ରାୟ ୨୦–୩୦ ସେକେଣ୍ଡ।')
          : t('Reads every khata from Bhulekh: about 15–30 seconds.', 'ଭୂଲେଖରୁ ପ୍ରତ୍ୟେକ ଖତିୟାନ ପଢ଼େ: ପ୍ରାୟ ୧୫–୩୦ ସେକେଣ୍ଡ।')}</p>
      </div>}
    {failedNote && <p className="text-sm text-amber-800">{failedNote} {anyFailed && !progress && <button type="button" className="underline" onClick={() => load(true)}>{t('Retry those', 'ପୁଣି ଚେଷ୍ଟା')}</button>}</p>}
    {loaded.length > 0 && <>
      <label className="block text-sm font-semibold">{t('Owner name (English or Odia)', 'ମାଲିକଙ୍କ ନାମ (ଇଂରାଜୀ ବା ଓଡ଼ିଆ)')}
        <input className={field} value={query} onChange={e => setQuery(e.target.value)} placeholder={t('e.g. Rama Behera or ରାମ ବେହେରା', 'ଯେପରି ରାମ ବେହେରା ବା Rama Behera')} autoComplete="off" />
      </label>
      <p className="text-xs text-slate-600">{t(`${owners} khata loaded from ${loaded.length} village(s). Add the father's name to narrow results.`,
        `${loaded.length}ଟି ଗ୍ରାମରୁ ${owners}ଟି ଖତିୟାନ ଆସିଛି। ଫଳାଫଳ କମାଇବାକୁ ପିତାଙ୍କ ନାମ ଯୋଡ଼ନ୍ତୁ।`)}
        {!hasOdia(query) && query.trim().length > 1 && t(' English is matched by sound, so check the Odia name.', '')}</p>
      {query.trim().length >= 2 && results.length > 80 && <p className="text-sm text-slate-700">{t(`Showing the best 80 of ${results.length} matches. Add the first name or father's name to narrow them.`, `${results.length}ଟି ମଧ୍ୟରୁ ଶ୍ରେଷ୍ଠ ୮୦ଟି ଦେଖାଯାଉଛି। ନାମ ବା ପିତାଙ୍କ ନାମ ଯୋଡ଼ନ୍ତୁ।`)}</p>}
      {query.trim().length >= 2 && (results.length ? <ul className="space-y-2">
        {results.slice(0, 80).map(r => <KhataCard key={`${r.v.village}/${r.khata}/${r.holder.name}/${r.holder.relative}`} village={r.v} khata={r.khata} highlight={r.holder}
          holders={cachedOwners(r.v)?.owners.find(o => o.khata === r.khata)?.holders} language={language} onMapPlot={onMapPlot} />)}
      </ul> : <p className="text-sm">{t('No matching owner. Try a shorter or different spelling.', 'କୌଣସି ମାଲିକ ମିଳିଲେ ନାହିଁ। ଅନ୍ୟ ବନାନରେ ଚେଷ୍ଟା କରନ୍ତୁ।')}</p>)}
    </>}
    <p className="text-xs text-slate-600">{t('Not working? Use ', 'କାମ କରୁନାହିଁ? ')}<a className="underline" href="https://bhulekh.ori.nic.in/RoRView.aspx" target="_blank" rel="noreferrer">{t("Bhulekh's own Tenant search", 'ଭୂଲେଖର ରୟତ ଖୋଜା')}</a>{t(', then enter the khata number in Quick Land Lookup.', ' ବ୍ୟବହାର କରି ଖତିୟାନ ନମ୍ବର ଭୂଲେଖ ଖୋଜାରେ ଦିଅନ୍ତୁ।')}</p>
  </div>;
}

function VillageSearch({ district, language, onPick }: { district: string; language: Lang; onPick: (d: string, t: string, v: string) => void }) {
  const t = useT(language);
  const [all, setAll] = useState<{ tahasil: string; tahasilName: string; code: string; name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    setAll([]); setMessage('');
    if (!district) return;
    const controller = new AbortController();
    setLoading(true);
    (async () => {
      const list: typeof all = [];
      for (const [tahasil, tahasilName] of await tahasilsOf(district, controller.signal)) {
        try { for (const [code, name] of await villagesOf(district, tahasil, controller.signal)) list.push({ tahasil, tahasilName, code, name }); }
        catch (e) { if (isAbort(e)) throw e; }
        setAll([...list]);
      }
    })().catch(e => { if (!isAbort(e)) setMessage(t('Could not load village lists from Bhulekh.', 'ଭୂଲେଖରୁ ଗ୍ରାମ ତାଲିକା ଆସିଲା ନାହିଁ।')); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district]);
  const results = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return [];
    return all.map(v => ({ v, score: matchScore(q, v.name) })).filter(x => x.score).sort((a, b) => b.score - a.score).slice(0, 60);
  }, [query, all]);
  if (!district) return <p className="text-sm">{t('Choose a district above.', 'ଉପରେ ଜିଲ୍ଲା ବାଛନ୍ତୁ।')}</p>;
  return <div className="space-y-3">
    <label className="block text-sm font-semibold">{t('Village name in the district (English or Odia)', 'ଜିଲ୍ଲାର ଗ୍ରାମ ନାମ (ଇଂରାଜୀ ବା ଓଡ଼ିଆ)')}
      <input className={field} value={query} onChange={e => setQuery(e.target.value)} placeholder={t('e.g. Kamanda or କମଣ୍ଡ', 'ଯେପରି କମଣ୍ଡ ବା Kamanda')} autoComplete="off" />
    </label>
    <p className="text-xs text-slate-600" role="status">{loading ? t(`Loading village lists… ${all.length} so far`, `ଗ୍ରାମ ତାଲିକା ଆସୁଛି… ${all.length}`) : t(`${all.length} villages in this district`, `ଏହି ଜିଲ୍ଲାରେ ${all.length}ଟି ଗ୍ରାମ`)}</p>
    {message && <p className="text-sm text-red-700">{message}</p>}
    {query.trim().length >= 2 && (results.length ? <ul className="grid gap-2 sm:grid-cols-2">
      {results.map(({ v }) => <li key={v.tahasil + '/' + v.code}><button type="button" className="w-full rounded-xl border bg-white/90 p-3 text-left text-sm hover:border-emerald-600"
        onClick={() => onPick(district, v.tahasil, v.code)}>
        <span lang="or" className="font-bold">{v.name}</span>{language === 'en' && <span className="text-slate-500"> ({latinHint(v.name)})</span>}
        <span className="block text-slate-700"><span lang="or">{v.tahasilName}</span> {t('tahasil', 'ତହସିଲ')}</span>
      </button></li>)}
    </ul> : !loading && <p className="text-sm">{t('No matching village.', 'କୌଣସି ଗ୍ରାମ ମିଳିଲା ନାହିଁ।')}</p>)}
  </div>;
}

function PlotSearch({ current, language, onMapPlot }: { current: VillageRef | null; language: Lang; onMapPlot: (v: VillageRef, plot: string) => void }) {
  const t = useT(language);
  const [plot, setPlot] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [result, setResult] = useState<{ v: VillageRef; plot: string; khatas: string[]; failed: number } | null>(null);
  const [message, setMessage] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  if (!current) return <p className="text-sm">{t('Choose a district, tahasil and village above.', 'ଉପରେ ଜିଲ୍ଲା, ତହସିଲ ଓ ଗ୍ରାମ ବାଛନ୍ତୁ।')}</p>;
  const find = async () => {
    const wanted = plot.trim().replace(/[୦-୯]/g, d => String(d.charCodeAt(0) - 0x0b66)).replace(/\s*\/\s*/g, '/');
    if (!/^\d+(\/\d+)*$/.test(wanted)) { setMessage(t('Enter a plot number such as 125 or 125/2.', '୧୨୫ ବା ୧୨୫/୨ ପରି ପ୍ଲଟ ନମ୍ବର ଦିଅନ୍ତୁ।')); return; }
    setMessage(''); setResult(null);
    controller.current?.abort();
    const c = new AbortController(); controller.current = c;
    try {
      const entry = cachedPlots(current) ?? await loadVillagePlots(current, c.signal, setProgress);
      setResult({ v: current, plot: wanted, khatas: entry.plots.get(wanted) ?? [], failed: entry.failed.length });
    } catch (e) { setMessage(isAbort(e) ? t('Stopped.', 'ବନ୍ଦ କରାଗଲା।') : (e as Error).message); } finally { setProgress(null); }
  };
  return <div className="space-y-3">
    <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void find(); }}>
      <label className="text-sm font-semibold">{t('Plot number', 'ପ୍ଲଟ ନମ୍ବର')}
        <input className={field} inputMode="numeric" value={plot} onChange={e => setPlot(e.target.value)} placeholder="125" /></label>
      <button type="submit" className={primary} disabled={!!progress}><Search aria-hidden="true" className="h-4 w-4" />{t('Find khata', 'ଖତିୟାନ ଖୋଜନ୍ତୁ')}</button>
    </form>
    {!cachedPlots(current) && !progress && <p className="text-xs text-slate-600">{t("The first search reads the village's plot lists from Bhulekh (about 15–30 seconds); later searches are instant.",
      'ପ୍ରଥମ ଥର ଗ୍ରାମର ପ୍ଲଟ ତାଲିକା ଭୂଲେଖରୁ ପଢ଼ାଯାଏ (ପ୍ରାୟ ୧୫–୩୦ ସେକେଣ୍ଡ); ପରେ ତୁରନ୍ତ ମିଳେ।')}</p>}
    {progress && <ProgressBar progress={progress} label={t('Reading plot lists', 'ପ୍ଲଟ ତାଲିକା ପଢ଼ୁଛି')} language={language} onStop={() => controller.current?.abort()} />}
    {message && <p className="text-sm text-red-700">{message}</p>}
    {result && <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold">{result.khatas.length ? t(`Plot ${result.plot} is in khata ${result.khatas.join(', ')}`, `ପ୍ଲଟ ${result.plot} ଖତିୟାନ ${result.khatas.join(', ')} ରେ ଅଛି`)
          : t(`Plot ${result.plot} was not found in this village's khata lists.`, `ଏହି ଗ୍ରାମରେ ପ୍ଲଟ ${result.plot} ମିଳିଲା ନାହିଁ।`)}</p>
        <button type="button" className={secondary} onClick={() => onMapPlot(result.v, result.plot)}><MapIcon aria-hidden="true" className="h-3.5 w-3.5" />{t('Show on map', 'ମାନଚିତ୍ରରେ ଦେଖନ୍ତୁ')}</button>
      </div>
      {result.failed > 0 && <p className="text-sm text-amber-800">{t(`${result.failed} khata could not be read, so the list may be incomplete.`, `${result.failed}ଟି ଖତିୟାନ ପଢ଼ିହେଲା ନାହିଁ, ତାଲିକା ଅସମ୍ପୂର୍ଣ୍ଣ ହୋଇପାରେ।`)}</p>}
      <ul className="space-y-2">{result.khatas.map(khata => <KhataCard key={khata} village={result.v} khata={khata} language={language} onMapPlot={onMapPlot} />)}</ul>
    </div>}
  </div>;
}

function MapTab({ district, tahasil, focus, message, language, onFind, onMapPlot }: {
  district: string; tahasil: string; focus: PlotFeature[]; message: string; language: Lang;
  onFind: (plot: string) => void; onMapPlot: (v: VillageRef, plot: string) => void;
}) {
  const t = useT(language);
  const [plot, setPlot] = useState('');
  const [picked, setPicked] = useState<PlotFeature | null>(null);
  const [khatas, setKhatas] = useState<{ v: VillageRef; list: string[] } | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [note, setNote] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { if (focus[0]) { setPicked(focus[0]); setKhatas(null); setNote(''); } }, [focus]);
  const known = !district || !tahasil || !!tahasilBox(district, tahasil);

  const lookUpKhata = async () => {
    const codes = bhulekhCodes(picked?.properties.revenue_village_code);
    const plotNo = picked?.properties.revenue_plot;
    if (!codes || !plotNo) { setNote(t('This plot has no village code in the map data.', 'ଏହି ପ୍ଲଟର ଗ୍ରାମ କୋଡ୍ ମାନଚିତ୍ରରେ ନାହିଁ।')); return; }
    controller.current?.abort();
    const c = new AbortController(); controller.current = c;
    setNote('');
    try {
      const villageName = (await villagesOf(codes.district, codes.tahasil, c.signal)).find(([code]) => code === codes.village)?.[1];
      const v: VillageRef = { ...codes, villageName };
      const entry = cachedPlots(v) ?? await loadVillagePlots(v, c.signal, setProgress);
      const list = entry.plots.get(plotNo) ?? [];
      setKhatas({ v, list });
      if (!list.length) setNote(t('Bhulekh has no khata listing this plot number.', 'ଭୂଲେଖରେ ଏହି ପ୍ଲଟ ନମ୍ବର ଥିବା ଖତିୟାନ ନାହିଁ।'));
    } catch (e) { setNote(isAbort(e) ? t('Stopped.', 'ବନ୍ଦ କରାଗଲା।') : (e as Error).message); } finally { setProgress(null); }
  };

  const p = picked?.properties;
  return <div className="space-y-3">
    <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); if (plot.trim()) onFind(plot.trim()); }}>
      <label className="text-sm font-semibold">{t('Find a plot in the chosen village', 'ବଛା ଗ୍ରାମରେ ପ୍ଲଟ ଖୋଜନ୍ତୁ')}
        <input className={field} inputMode="numeric" value={plot} onChange={e => setPlot(e.target.value)} placeholder="125" /></label>
      <button type="submit" className={primary}><Search aria-hidden="true" className="h-4 w-4" />{t('Show plot', 'ପ୍ଲଟ ଦେଖନ୍ତୁ')}</button>
    </form>
    {!known && <p className="text-sm text-amber-800">{t('This tahasil is not in the 4kGeo map yet; you can still pan to it.', 'ଏହି ତହସିଲ 4kGeo ମାନଚିତ୍ରରେ ନାହିଁ।')}</p>}
    {message && <p className="text-sm text-slate-800" role="status">{message}</p>}
    <Suspense fallback={<p className="text-sm">{t('Loading map…', 'ମାନଚିତ୍ର ଆସୁଛି…')}</p>}>
      <LandMap district={district} tahasil={tahasil} focus={focus} language={language} onPlot={feature => { setPicked(feature); setKhatas(null); setNote(''); }} />
    </Suspense>
    {p && <div className="space-y-2 rounded-xl border bg-white/90 p-3 text-sm">
      <p className="font-bold">{t('Plot', 'ପ୍ଲଟ')} {p.revenue_plot} · {cleanVillageName(p.revenue_village_name)}</p>
      <p className="text-slate-700">{[p.grampanchayat_name && `GP ${p.grampanchayat_name}`, p.tehsil_name && `${p.tehsil_name} ${t('tahasil', 'ତହସିଲ')}`, p.district_name].filter(Boolean).join(' · ')}</p>
      <p className="text-slate-700">{t('Map area (approximate):', 'ମାନଚିତ୍ର ଅନୁସାରେ ପରିମାଣ (ଆନୁମାନିକ):')} {areaAcres(picked as PlotFeature).toFixed(3)} {t('acres', 'ଏକର')}</p>
      {!khatas && !progress && <button type="button" className={primary} onClick={lookUpKhata}><UserSearch aria-hidden="true" className="h-4 w-4" />{t('Find khata and owners', 'ଖତିୟାନ ଓ ମାଲିକ ଖୋଜନ୍ତୁ')}</button>}
      {progress && <ProgressBar progress={progress} label={t('Reading plot lists', 'ପ୍ଲଟ ତାଲିକା ପଢ଼ୁଛି')} language={language} onStop={() => controller.current?.abort()} />}
      {note && <p className="text-amber-800">{note}</p>}
      {khatas && khatas.list.length > 0 && <ul className="space-y-2">{khatas.list.map(khata => <KhataCard key={khata} village={khatas.v} khata={khata} language={language} onMapPlot={onMapPlot} />)}</ul>}
    </div>}
  </div>;
}
