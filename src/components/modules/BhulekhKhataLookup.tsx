import { fetchBhulekhKhatas } from '../../utils/bhulekhLocations.js';
import { useEffect, useRef, useState } from 'react';
import type { RIProfile } from '../../types';
import { bhulekhRoRSource, cacheRoR, fetchBrowserRoR, isFresh, normalizeNumber, readCachedRoR, rorCacheKey } from '../../utils/bhulekhRor.js';

type Plot = { plot: string; kisam: string; area: string };
type RoR = { khata: string; rows: Plot[]; complete: boolean; fetchedAt: number; recordedTenantsText?: string; thana?: string };
export type KhataSelection = { village: string; khata: string; recordedTenantsText: string; area: string };
export type CorrectionKhata = KhataSelection & { plots: Plot[]; source: string; thana: string };
const input = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2';

export function BhulekhKhataLookup({ uid, profile, onPlot, onKhata, onCorrection }: {
  uid: string; profile: RIProfile;
  onPlot?: (record: KhataSelection & Plot) => void;
  onKhata?: (record: KhataSelection) => void;
  onCorrection?: (record: CorrectionKhata) => void;
}) {
  const jurisdiction = profile.jurisdiction;
  const [village, setVillage] = useState('');
  const [khata, setKhata] = useState('');
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [record, setRecord] = useState<RoR>();
  const [plotIndex, setPlotIndex] = useState('');
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => request.current?.abort(), []);
  const [options, setOptions] = useState<string[]>([]);
  const [listState, setListState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [listRetry, setListRetry] = useState(0);
  const useDropdown = Boolean(onCorrection);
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
    setStatus('Reading the official Bhulekh RoR…');
    try {
      const cached = readCachedRoR(key);
      const useCache = !refresh && !onKhata && !onCorrection && isFresh(cached) && cached.khata === number && !cached.manual;
      const result: RoR = useCache ? cached : await fetchBrowserRoR(link, controller.signal, useDropdown);
      if (controller.signal.aborted) return;
      if (result.khata !== number) throw new Error('The returned RoR has a different khata number.');
      if (!useCache && result.rows.length) cacheRoR(key, result);
      setRecord(result);
      const date = new Date(result.fetchedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' });
      setStatus(`${result.rows.length} plot rows · ${useCache ? 'Saved RoR' : 'Bhulekh RoR'} · ${date}${result.complete ? '' : ' · Some plot rows could not be read.'}`);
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

  return <fieldset className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50 p-3">
    <legend className="px-1 font-semibold">Bhulekh Khata / ଭୂଲେଖ ଖତିୟାନ</legend>
    <p className="text-sm">{profile.district} · {profile.tahasil} · {profile.riCircle}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label>Village / ମୌଜା
        <select className={input} value={village} onChange={event => { clear(); if (useDropdown) setKhata(''); setVillage(event.target.value); }}>
          <option value="">Select village</option>
          {jurisdiction.villages.map(option => <option key={option.code} value={option.code}>{option.name}</option>)}
        </select>
      </label>
      <label>Khata / ଖତିୟାନ
        {useDropdown ? <select className={input} value={khata} disabled={!village || listState !== 'ready'}
          onChange={event => { clear(); setKhata(event.target.value); }}>
          <option value="">{listState === 'loading' ? 'Loading khatas…' : 'Select khata / ଖତିୟାନ ବାଛନ୍ତୁ'}</option>
          {options.map(number => <option key={number} value={number}>{number}</option>)}
        </select> : <input className={input} value={khata} maxLength={24} onChange={event => { clear(); setKhata(event.target.value); }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!pending) void search(); } }} />}
      </label>
    </div>
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={pending || !village || !khata.trim()} onClick={() => void search()} className="text-indigo-800 underline disabled:opacity-50">Fetch Bhulekh RoR</button>
      {source && <a href={source} target="_blank" rel="noopener" className="text-indigo-800 underline">Open official RoR</a>}
      {source && <button type="button" disabled={pending} onClick={() => void search(true)} className="text-indigo-800 underline">Refresh RoR</button>}
    </div>
    {useDropdown && village && listState === 'error' && <p role="status" className="text-sm">
      Bhulekh’s khata list could not be loaded. <button type="button" className="underline" onClick={() => setListRetry(value => value + 1)}>Retry</button>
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
      {(onKhata || onCorrection) && <>
        {result.recordedTenantsText && <p className="whitespace-pre-wrap text-sm">{result.recordedTenantsText}</p>}
        <p className="text-sm">{result.area ? `Total of RoR plot rows: ${result.area} acres.` : 'Review the area in the official RoR before entering it.'}</p>
        <button type="button" className="text-indigo-800 underline" onClick={() => {
          if (onCorrection) onCorrection({ ...result, plots: record.rows, source, thana: record.thana ?? '' });
          else onKhata?.(result);
        }}>Use khata details</button>
      </>}
    </>}
  </fieldset>;
}
