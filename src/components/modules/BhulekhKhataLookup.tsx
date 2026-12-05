import { readBhulekhTenants } from '../../utils/bhulekhCorrection';
import { odiaProfileLabels } from '../../utils/profileOdia';
import { fetchBhulekhKhatas } from '../../utils/bhulekhLocations.js';
import { useEffect, useRef, useState } from 'react';
import type { RecordedTenant, RIProfile } from '../../types';
import { bhulekhRoRSource, cacheRoR, fetchBrowserRoR, isFresh, normalizeNumber, readCachedRoR, rorCacheKey } from '../../utils/bhulekhRor.js';

type Plot = { plot: string; kisam: string; area: string };
type RoR = { khata: string; rows: Plot[]; complete: boolean; fetchedAt: number; recordedTenantsText?: string; thana?: string };
export type KhataSelection = { village: string; khata: string; recordedTenantsText: string; area: string };
export type CorrectionKhata = KhataSelection & { plots: Plot[]; source: string; thana: string; tenants: RecordedTenant[] };
const input = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2';

export function BhulekhKhataLookup({ uid, profile, onPlot, onKhata, onCorrection, referenceOnly = false, initialVillage = '', initialKhata = '', language = 'en' }: {
  uid: string; profile: RIProfile; referenceOnly?: boolean; language?: 'en' | 'or';
  initialVillage?: string; initialKhata?: string;
  onPlot?: (record: KhataSelection & Plot) => void;
  onKhata?: (record: KhataSelection) => void;
  onCorrection?: (record: CorrectionKhata) => void;
}) {
  const t = (en: string, or: string) => language === 'or' ? or : en;
  const labels = language === 'or' ? odiaProfileLabels(profile) : { district: profile.district, tahasil: profile.tahasil, circle: profile.riCircle };
  const jurisdiction = profile.jurisdiction;
  const [village, setVillage] = useState(initialVillage);
  const [khata, setKhata] = useState(initialKhata);
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [editedTenants, setEditedTenants] = useState<RecordedTenant[]>();
  const [record, setRecord] = useState<RoR>();
  const [plotIndex, setPlotIndex] = useState('');
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  const [options, setOptions] = useState<string[]>([]);
  const [listState, setListState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [listRetry, setListRetry] = useState(0);
  const useDropdown = Boolean(onCorrection || referenceOnly);
  useEffect(() => {
    if (!useDropdown || !jurisdiction || !village) return;
    const controller = new AbortController();
    setListState('loading');
    setOptions([]);
    void fetchBhulekhKhatas(jurisdiction.districtCode, jurisdiction.tahasilCode, village, controller.signal)
      .then(numbers => {
        if (controller.signal.aborted) return;
        setOptions(numbers);
        setListState('ready');
      }).catch(() => {
        if (!controller.signal.aborted) setListState('error');
      });
    return () => controller.abort();
  }, [jurisdiction?.districtCode, jurisdiction?.tahasilCode, village, useDropdown, listRetry]);

  if (!jurisdiction) return null;

  function clear() {
    request.current?.abort();
    setRecord(undefined);
    setEditedTenants(undefined);
    setPlotIndex('');
    setStatus('');
    setSource('');
    setPending(false);
  }

  async function search(refresh = false) {
    clear();
    const number = normalizeNumber(khata);
    if (!jurisdiction || !jurisdiction.villages.some(option => option.code === village) || !/^\d+(?:\/\d+)*$/.test(number)) {
      setStatus('Select a village and enter a valid khata number.');
      return;
    }
    const codes = [jurisdiction.districtCode, jurisdiction.tahasilCode, jurisdiction.circleCode, village];
    const link = bhulekhRoRSource(codes, number);
    const key = rorCacheKey(codes, number, uid);
    const controller = new AbortController();
    request.current = controller;
    setSource(link);
    setPending(true);
    setStatus(t('Reading the official Bhulekh RoR…', 'ସରକାରୀ ଭୂଲେଖ ଖତିୟାନ ପଢ଼ାଯାଉଛି…'));
    try {
      const cached = readCachedRoR(key);
      const useCache = !refresh && !onKhata && !useDropdown && isFresh(cached) && cached.khata === number && !cached.manual;
      const result: RoR = useCache ? cached : await fetchBrowserRoR(link, controller.signal, useDropdown);
      if (controller.signal.aborted) return;
      if (result.khata !== number) throw new Error('The returned RoR has a different khata number.');
      if (!useCache && result.rows.length) cacheRoR(key, result);
      setRecord(result);
      const date = new Date(result.fetchedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
      setStatus(language === 'or' ? `${result.rows.length} ପ୍ଲଟ · ଭୂଲେଖ · ${date}` : `${result.rows.length} plot rows · ${useCache ? 'Saved RoR' : 'Bhulekh RoR'} · ${date}${result.complete ? '' : ' · Some plot rows could not be read.'}`);
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : 'Could not read the Bhulekh RoR.');
    } finally {
      if (!controller.signal.aborted) setPending(false);
    }
  }

  const selectedPlot = record && plotIndex !== '' ? record.rows[Number(plotIndex)] : undefined;
  const result = record ? {
    village: jurisdiction.villages.find(option => option.code === village)?.name ?? '',
    khata: record.khata,
    recordedTenantsText: record.recordedTenantsText ?? '',
    area: record.complete && new Set(record.rows.map(row => row.plot)).size === record.rows.length
      ? (record.rows.reduce((sum, row) => sum + Math.round(Number(row.area) * 10000), 0) / 10000).toFixed(4) : '',
  } : undefined;

  const tenants = editedTenants ?? (result ? readBhulekhTenants(result.recordedTenantsText, result.village) : []);
  function updateTenant(id: string, changes: Partial<RecordedTenant>) {
    setEditedTenants(tenants.map(row => row.id === id ? { ...row, ...changes, isManuallyEdited: true } : row));
  }

  return <fieldset className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50 p-3">
    <legend className="px-1 font-semibold">{t('Bhulekh Khata / ଭୂଲେଖ ଖତିୟାନ', 'ଭୂଲେଖ ଖତିୟାନ' )}</legend>
    <p className="text-sm">{labels.district} · {labels.tahasil} · {labels.circle}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label>{t('Village / ମୌଜା', 'ମୌଜା' )}
        <select className={input} value={village} onChange={event => { clear(); if (useDropdown) setKhata(''); setVillage(event.target.value); }}>
          <option value="">{t('Select village', 'ମୌଜା ବାଛନ୍ତୁ' )}</option>
          {jurisdiction.villages.map(option => <option key={option.code} value={option.code}>{option.name}</option>)}
        </select>
      </label>
      <label>{t('Khata / ଖତିୟାନ', 'ଖତିୟାନ' )}
        {useDropdown ? <select className={input} value={khata} disabled={!village || listState !== 'ready'}
          onChange={event => { clear(); setKhata(event.target.value); }}>
          <option value="">{listState === 'loading' ? t('Loading khatas…', 'ଖତିୟାନ ତାଲିକା ଆସୁଛି…') : t('Select khata', 'ଖତିୟାନ ବାଛନ୍ତୁ')}</option>
          {options.map(number => <option key={number} value={number}>{number}</option>)}
        </select> : <input className={input} value={khata} maxLength={24} onChange={event => { clear(); setKhata(event.target.value); }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!pending) void search(); } }} />}
      </label>
    </div>
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={pending || !village || !khata.trim()} onClick={() => void search()} className="text-indigo-800 underline disabled:opacity-50">{t('Fetch Bhulekh RoR', 'ଭୂଲେଖ ଖତିୟାନ ଆଣନ୍ତୁ' )}</button>
      {source && <a href={source} target="_blank" rel="noopener" className="text-indigo-800 underline">{t('Open official RoR', 'ସରକାରୀ ଖତିୟାନ ଖୋଲନ୍ତୁ' )}</a>}
      {source && <button type="button" disabled={pending} onClick={() => void search(true)} className="text-indigo-800 underline">{t('Refresh RoR', 'ଖତିୟାନ ପୁଣି ଆଣନ୍ତୁ' )}</button>}
    </div>
    {useDropdown && village && listState === 'error' && <p role="status" className="text-sm">
      Bhulekh’s khata list could not be loaded. <button type="button" className="underline" onClick={() => setListRetry(value => value + 1)}>{t('Retry', 'ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ' )}</button>
    </p>}
    {useDropdown && village && listState === 'ready' && !options.length && <p role="status" className="text-sm">Bhulekh returned no khatas for this village.</p>}
    {status && <p className="text-sm" role="status">{status}</p>}
    {record && result && <>
      {onPlot && <div className="space-y-2">
        <label>RoR plot / ପ୍ଲଟ
          <select className={input} value={plotIndex} onChange={event => setPlotIndex(event.target.value)}>
            <option value="">Select plot</option>
            {record.rows.map((row, index) => <option key={index} value={index}>{row.plot} · {row.kisam} · {row.area} acres</option>)}
          </select>
        </label>
        <button type="button" className="text-indigo-800 underline disabled:opacity-50"
          disabled={!selectedPlot?.kisam || record.rows.filter(row => row.plot === selectedPlot?.plot).length !== 1}
          onClick={() => { if (selectedPlot) onPlot({ ...result, ...selectedPlot }); }}>Use selected plot</button>
      </div>}
      {referenceOnly && <>
        {result.recordedTenantsText && <div className="space-y-1">
          <p className="font-semibold">{t('Recorded tenants', 'ଖାତା ରୟତ')}</p>
          <p className="whitespace-pre-wrap text-sm">{result.recordedTenantsText}</p>
        </div>}
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead><tr>{[t('Plot', 'ପ୍ଲଟ'), t('Kisam', 'କିସମ'), t('Area (acres)', 'ରକବା (ଏକର)')].map(label =>
            <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
          <tbody>{record.rows.map((row, index) => <tr key={index} className="border-t">
            <td className="p-2">{row.plot}</td><td className="p-2">{row.kisam}</td><td className="p-2">{row.area}</td>
          </tr>)}</tbody>
        </table></div>
        {result.area && <p>{t('Total of plot rows (acres)', 'ପ୍ଲଟଗୁଡ଼ିକର ମୋଟ ରକବା (ଏକର)')} · {result.area}</p>}
        {!record.complete && <p>{t('Check the official RoR for any missing plot particulars.', 'ଅନୁପଲବ୍ଧ ପ୍ଲଟ ବିବରଣୀ ପାଇଁ ସରକାରୀ ଖତିୟାନ ଦେଖନ୍ତୁ।')}</p>}
      </>}
      {(onKhata || onCorrection) && <>
        {result.recordedTenantsText && <p className="whitespace-pre-wrap text-sm">{result.recordedTenantsText}</p>}
        {onCorrection && tenants.length > 0 && <div className="space-y-2 rounded border bg-white p-2">
          <p className="font-semibold">{t('Review extracted tenant details before applying', 'ନେବା ପୂର୍ବରୁ ଖତିୟାନରୁ ମିଳିଥିବା ରୟତଙ୍କ ତଥ୍ୟ ଯାଞ୍ଚ କରନ୍ତୁ')}</p>
          {tenants.map(row => <div key={row.id} className="grid gap-2 border-t pt-2 text-sm sm:grid-cols-3 lg:grid-cols-5">
            <label>{t('Name', 'ନାମ')}<input className={input} value={row.name} onChange={event => updateTenant(row.id, { name: event.target.value })} /></label>
            <label>{t('Relationship', 'ସମ୍ପର୍କ')}<select className={input} value={row.relativeKind ?? ''} onChange={event => {
              const value = event.target.value;
              updateTenant(row.id, { relativeKind: value === 'father' || value === 'husband' ? value : undefined });
            }}><option value="">{t('Unspecified', 'ଉଲ୍ଲେଖ ନାହିଁ')}</option><option value="father">{t('Father', 'ପିତା')}</option><option value="husband">{t('Husband', 'ସ୍ୱାମୀ')}</option></select></label>
            <label>{t('Relative’s name', 'ସମ୍ପର୍କୀୟଙ୍କ ନାମ')}<input className={input} value={row.fatherOrHusbandName} onChange={event => updateTenant(row.id, { fatherOrHusbandName: event.target.value })} /></label>
            <label>{t('Caste as recorded', 'ରେକର୍ଡ ଅନୁଯାୟୀ ଜାତି')}<input className={input} value={row.caste ?? ''} onChange={event => updateTenant(row.id, { caste: event.target.value })} /></label>
            <label>{t('Village', 'ଗ୍ରାମ')}<input className={input} value={row.village ?? ''} onChange={event => updateTenant(row.id, { village: event.target.value })} /></label>
          </div>)}
        </div>}
        <p className="text-sm">{result.area ? `Total of RoR plot rows: ${result.area} acres.` : 'Review the area in the official RoR before entering it.'}</p>
        <button type="button" className="text-indigo-800 underline" onClick={() => {
          if (onCorrection) onCorrection({ ...result, plots: record.rows, source, thana: record.thana ?? '', tenants: tenants.filter(row => row.name.trim()).map(({ relativeKind, caste, village, ...row }) => ({
            ...row, name: row.name.trim(), fatherOrHusbandName: row.fatherOrHusbandName.trim(),
            ...(relativeKind ? { relativeKind } : {}), ...(caste?.trim() ? { caste: caste.trim() } : {}), ...(village?.trim() ? { village: village.trim() } : {}),
          })) });
          else onKhata?.(result);
        }}>Use khata details</button>
      </>}
    </>}
  </fieldset>;
}
