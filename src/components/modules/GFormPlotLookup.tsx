import { useEffect, useRef, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import type { RIProfile } from '../../types';
import { app } from '../../lib/firebase';
import { compareRoR } from '../../../functions/ror-fields.js';
import { bhulekhRoRSource, cacheRoR, fetchBrowserRoR, isFresh, normalizeNumber, readCachedRoR, rorCacheKey } from '../../utils/bhulekhRor.js';

const fields = ['District', 'Tahasil', 'RI circle', 'Village / Mouza'];
const input = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2';
type Option = { code: string; name: string };
type Verification = ReturnType<typeof compareRoR>;
type PlotResponse = { plot: string; khata: string; fullArea: string; rorVerification?: Verification | null };
export type VerifiedPlot = { district: string; tahasil: string; circle: string; village: string; plot: string; khata: string; fullArea: string; kisam: string };
const lookup = httpsCallable<{ action: string; levels: string; plot?: string; verifyRoR?: boolean; refreshRoR?: boolean }, Option[] | PlotResponse>(
  getFunctions(app, 'asia-south1'), 'bhunakshaLookup', { timeout: 57000 },
);

export function GFormPlotLookup({ uid, profile, onMatch, onPending }: { uid: string; profile: RIProfile; onMatch: (plot: VerifiedPlot) => void; onPending: (pending: boolean) => void }) {
  const jurisdiction = profile.jurisdiction;
  function fixedLocation(): Option[] {
    if (!jurisdiction) return [];
    return [
      { code: jurisdiction.districtCode, name: profile.district ?? '' },
      { code: jurisdiction.tahasilCode, name: profile.tahasil ?? '' },
      { code: jurisdiction.circleCode, name: profile.riCircle },
    ];
  }
  const [options, setOptions] = useState<Option[][]>(() => jurisdiction ? [...fixedLocation().map(option => [option]), jurisdiction.villages] : []);
  const [selected, setSelected] = useState<Option[]>(fixedLocation);
  const [plot, setPlot] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const request = useRef<AbortController | undefined>(undefined);

  function begin(message: string) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setStatus(message);
    setSource('');
    return controller.signal;
  }

  async function loadLocations(selection: Option[]) {
    const signal = begin('Loading BhuNaksha locations…');
    setCanRetry(false);
    try {
      const { data } = await lookup({ action: 'locations', levels: selection.map(item => item.code).join(',') });
      if (!signal.aborted) setOptions(previous => [...previous.slice(0, selection.length), data as Option[]]);
    } catch {
      if (!signal.aborted) {
        setStatus('Could not load BhuNaksha locations. Try again or enter the land particulars manually.');
        setCanRetry(true);
      }
      return;
    } finally {
      if (!signal.aborted) setLoading(false);
    }
    if (!signal.aborted) setStatus('');
  }

  useEffect(() => {
    if (!jurisdiction) void loadLocations([]);
    return () => { request.current?.abort(); onPending(false); };
  }, [uid]);

  function choose(index: number, code: string) {
    const choice = options[index].find(item => item.code === code);
    const selection = selected.slice(0, index);
    if (choice) selection.push(choice);
    setSelected(selection);
    setOptions(previous => previous.slice(0, index + 1));
    request.current?.abort();
    setLoading(false);
    setStatus('');
    setSource('');
    setCanRetry(false);
    if (choice && selection.length < fields.length) void loadLocations(selection);
  }

  async function fetchPlot(refresh = false) {
    const number = normalizeNumber(plot);
    if (!/^\d+(?:\/\d+)*$/.test(number)) {
      setStatus('Enter a valid plot number, including any slash suffix.');
      return;
    }
    const signal = begin('Fetching and verifying land particulars…');
    onPending(true);
    const codes = selected.map(item => item.code);
    try {
      const { data } = await lookup({ action: 'plot', levels: codes.join(','), plot: number, verifyRoR: true, refreshRoR: refresh });
      if (signal.aborted) return;
      const result = data as PlotResponse;
      if (result.plot !== number || !result.khata) throw new Error('BhuNaksha did not return the selected plot and khata.');
      const link = bhulekhRoRSource(codes, result.khata);
      setSource(link);
      let verification = result.rorVerification;
      if (!verification) {
        const expected = { khata: normalizeNumber(result.khata), plot: number, area: normalizeNumber(result.fullArea) };
        const key = rorCacheKey(codes, expected.khata, uid);
        let record = readCachedRoR(key);
        if (refresh || !isFresh(record) || record.manual || !record.complete || !record.rows.some(row => row.plot === number)) {
          record = await fetchBrowserRoR(link, signal);
          if (signal.aborted) return;
          if (record.khata === expected.khata) cacheRoR(key, record);
        }
        verification = compareRoR(record, expected);
      }
      if (verification.issues.length || !verification.row) {
        setStatus(`Check the Bhulekh RoR. ${verification.issues.join(' ')} BhuNaksha: khata ${result.khata}, ${result.fullArea || '—'} acres. Bhulekh: khata ${verification.khata}, ${verification.row?.area || '—'} acres.`);
        return;
      }
      const [district, tahasil, circle, village] = selected.map(item => item.name);
      onMatch({ district, tahasil, circle, village, plot: number, khata: result.khata, fullArea: result.fullArea, kisam: verification.row.kisam });
      setStatus(`Verified against Bhulekh RoR for plot ${number}. Enter the field-measured occupied area.`);
    } catch (error) {
      if (!signal.aborted) setStatus(`Could not complete verification. ${error instanceof Error ? error.message : ''} You can check the official RoR and enter the particulars manually.`);
    } finally {
      if (!signal.aborted) {
        setLoading(false);
        onPending(false);
      }
    }
  }

  return <fieldset className="mb-4 space-y-3 rounded-lg border border-indigo-100 bg-indigo-50 p-3">
    <legend className="px-1 font-semibold">Fetch verified land particulars</legend>
    {jurisdiction && <p className="text-sm">Location follows your RI profile. {jurisdiction.villages.length} verified villages.</p>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map((label, index) => <label key={label}>{label}
        <select className={input} value={selected[index]?.code ?? ''} disabled={loading || !options[index]?.length || Boolean(jurisdiction && index < 3)}
          onChange={event => choose(index, event.target.value)}>
          <option value="">Select</option>
          {options[index]?.map(option => <option key={option.code} value={option.code}>{option.name}</option>)}
        </select>
      </label>)}
      <label>Plot number to look up
        <input className={input} value={plot} maxLength={24} disabled={loading} onChange={event => {
          setPlot(event.target.value);
          setSource('');
          setStatus('');
        }} onKeyDown={event => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          if (!loading && selected.length === fields.length && plot.trim()) void fetchPlot();
        }} />
      </label>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="rounded-lg bg-indigo-700 px-3 py-2 text-white disabled:opacity-50"
        disabled={loading || selected.length !== fields.length || !plot.trim()} onClick={() => void fetchPlot()}>Fetch particulars</button>
      {canRetry && <button type="button" onClick={() => void loadLocations(selected)}>Retry locations</button>}
      {source && <><a className="text-indigo-800 underline" href={source} target="_blank" rel="noopener">Open Bhulekh RoR</a>
        <button type="button" className="text-indigo-800 underline" disabled={loading} onClick={() => void fetchPlot(true)}>Refresh RoR</button></>}
    </div>
    {status && <p className="text-sm" role="status">{status}</p>}
  </fieldset>;
}
