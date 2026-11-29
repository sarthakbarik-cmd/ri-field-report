import { useEffect, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '../lib/firebase';
import { districts, fetchBhulekhLocations } from '../utils/bhulekhLocations.js';
import type { RIJurisdiction } from '../types';

type Option = { code: string; name: string };
export type RIJurisdictionSelection = { jurisdiction: RIJurisdiction; district: string; tahasil: string; circle: string };
const locations = httpsCallable<{ action: 'locations'; levels: string }, Option[]>(
  getFunctions(app, 'asia-south1'), 'bhunakshaLookup', { timeout: 20000 },
);
const districtOptions = districts.map(([code, name]) => ({ code, name }));
const optionList = (entries: string[][]): Option[] => entries.map(([code, name]) => ({ code, name }));

export function RIJurisdictionPicker({ initial, onSelect }: {
  initial?: RIJurisdiction; onSelect: (selection: RIJurisdictionSelection | undefined) => void;
}) {
  const [districtCode, setDistrict] = useState(initial?.districtCode ?? '');
  const [tahasilCode, setTahasil] = useState(initial?.tahasilCode ?? '');
  const [circleCode, setCircle] = useState(initial?.circleCode ?? '');
  const [tahasils, setTahasils] = useState<Option[]>([]);
  const [circles, setCircles] = useState<Option[]>([]);
  const [status, setStatus] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    onSelect(undefined);
    if (!districtCode) { setStatus(''); setLoading(false); return; }
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setStatus('Loading official jurisdiction lists…');
    async function load() {
      const tahasilList = optionList(await fetchBhulekhLocations(districtCode, '', signal));
      if (signal.aborted) return;
      setTahasils(tahasilList);
      const tahasil = tahasilList.find(option => option.code === tahasilCode);
      if (!tahasil) { setStatus(''); return; }
      const { data: circleList } = await locations({ action: 'locations', levels: `${districtCode},${tahasilCode}` });
      if (signal.aborted) return;
      setCircles(circleList);
      const circle = circleList.find(option => option.code === circleCode);
      if (!circle) { setStatus(''); return; }
      const [{ data: mapped }, official] = await Promise.all([
        locations({ action: 'locations', levels: `${districtCode},${tahasilCode},${circleCode}` }),
        fetchBhulekhLocations(districtCode, tahasilCode, signal),
      ]);
      if (signal.aborted) return;
      const byCode = new Map(optionList(official).map(option => [option.code, option.name]));
      const villages = mapped.filter(option => byCode.get(option.code)?.normalize('NFC').trim() === option.name.normalize('NFC').trim());
      if (!villages.length || villages.length !== mapped.length || new Set(villages.map(option => option.code)).size !== villages.length) {
        setStatus(`Verified ${villages.length} of ${mapped.length} village entries. Review this circle’s source mapping before saving.`);
        return;
      }
      const district = districtOptions.find(option => option.code === districtCode);
      if (!district) return;
      onSelect({ jurisdiction: { districtCode, tahasilCode, circleCode, villages, verifiedAt: Date.now() },
        district: district.name, tahasil: tahasil.name, circle: circle.name });
      setStatus(`${villages.length} villages matched BhuNaksha and Bhulekh.`);
    }
    void load().catch(() => {
      if (!signal.aborted) setStatus('Could not verify the location lists. Retry or choose another location.');
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [districtCode, tahasilCode, circleCode, retry, onSelect]);

  return <div className="space-y-2">
    <div className="grid gap-3 sm:grid-cols-3">
      {[
        { label: 'District / ଜିଲ୍ଲା', value: districtCode, options: districtOptions,
          change: (value: string) => { setDistrict(value); setTahasil(''); setCircle(''); setTahasils([]); setCircles([]); } },
        { label: 'Tahasil / ତହସିଲ', value: tahasilCode, options: tahasils,
          change: (value: string) => { setTahasil(value); setCircle(''); setCircles([]); } },
        { label: 'RI Circle / ଆର୍‌ଆଇ ସର୍କଲ', value: circleCode, options: circles, change: setCircle },
      ].map(({ label, value, options, change }) => <label className="text-xs font-bold" key={label}>{label}
        <select required value={value} disabled={!options.length} onChange={event => change(event.target.value)}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
          <option value="">Select / ବାଛନ୍ତୁ</option>
          {options.map(option => <option key={option.code} value={option.code}>{option.name}</option>)}
        </select>
      </label>)}
    </div>
    {status && <p className="text-xs" role="status">{status}</p>}
    {districtCode && !loading && <button type="button" className="text-xs text-indigo-800 underline" onClick={() => setRetry(value => value + 1)}>Refresh jurisdiction lists</button>}
  </div>;
}
