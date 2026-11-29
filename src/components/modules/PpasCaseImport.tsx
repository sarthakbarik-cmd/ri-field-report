import { useEffect, useState } from 'react';
import { fetchCloudFarmerCases } from '../../services/cloudSyncService';
import type { FarmerVerificationCase, Column2CampRecord } from '../../types';

const fields = [
  { key: 'mouza', label: 'Mouza' },
  { key: 'khataNo', label: 'Khata number' },
  { key: 'recordedTenantsText', label: 'Recorded tenant text' },
  { key: 'areaAcres', label: 'Whole-khata area (acres)' },
] as const;
type FieldKey = typeof fields[number]['key'];
type Import = Pick<Partial<Column2CampRecord>, FieldKey | 'areaHectares'>;
type Source = NonNullable<Column2CampRecord['ppasSource']>;

export function PpasCaseImport({ uid, onImport }: { uid: string; onImport: (values: Import, source: Source) => void }) {
  const [open, setOpen] = useState(false);
  const [cases, setCases] = useState<FarmerVerificationCase[]>([]);
  const [chosen, setChosen] = useState('');
  const [fieldsToUse, setFieldsToUse] = useState<FieldKey[]>([]);
  const [status, setStatus] = useState('');
  const current = cases.find(entry => entry.id === chosen);
  const acres = current?.totalKhataAreaAcres ?? (current?.isMultiRtKhata ? undefined : current?.totalLandAreaAcres);
  const values: Record<FieldKey, string> = {
    mouza: current?.mouza || current?.village || '',
    khataNo: current?.khataNo || '',
    recordedTenantsText: current ? [current.recordedTenantName, current.recordedTenantFather].filter(Boolean).join(' / ') : '',
    areaAcres: typeof acres === 'number' && Number.isFinite(acres) && acres > 0 ? String(acres) : '',
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    setStatus('Loading your saved PPAS cases…');
    void fetchCloudFarmerCases(uid).then(entries => {
      if (active) {
        setCases(entries);
        setStatus(entries.length ? '' : 'No cloud-saved PPAS cases found for this account.');
      }
    }).catch(() => { if (active) setStatus('Could not load your PPAS cases.'); });
    return () => { active = false; };
  }, [open, uid]);

  return <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 print:hidden">
    <button type="button" className="text-sm font-semibold text-indigo-800 underline" onClick={() => setOpen(value => !value)}>
      {open ? 'Close PPAS import' : 'Import from PPAS case'}
    </button>
    {open && <>
      {status && <p role="status" className="text-xs">{status}</p>}
      {cases.length > 0 && <label className="block text-sm">Saved PPAS case
        <select className="mt-1 w-full rounded border p-2" value={chosen} onChange={event => {
          setChosen(event.target.value); setFieldsToUse([]);
        }}>
          <option value="">Select case</option>
          {cases.map(entry => <option key={entry.id} value={entry.id}>
            {[entry.recordedTenantName, entry.mouza || entry.village, entry.khataNo && `Khata ${entry.khataNo}`, entry.updatedAt?.slice(0, 10)].filter(Boolean).join(' · ')}
          </option>)}
        </select>
      </label>}
      {current && <>
        <p className="text-xs">Earlier PPAS case particulars. Tick the fields you want to bring into this case, then check them against Bhulekh.</p>
        <div className="space-y-1">
          {fields.map(({ key, label }) => <label key={key} className="block text-sm">
            <input type="checkbox" className="mr-2" disabled={!values[key]} checked={fieldsToUse.includes(key)}
              onChange={event => setFieldsToUse(previous => event.target.checked ? [...previous, key] : previous.filter(field => field !== key))} />
            {label}: {values[key] || '—'}
          </label>)}
        </div>
        <p className="text-xs">PPAS plot references: {current.plotNos || '—'} · PPAS share: {current.selectedRtShareFraction || '—'}</p>
        <button type="button" className="rounded bg-indigo-700 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={!fieldsToUse.length}
          onClick={() => {
            const data: Import = Object.fromEntries(fieldsToUse.map(key => [key, values[key]]));
            if (data.areaAcres) data.areaHectares = (Number(data.areaAcres) * 0.404686).toFixed(4);
            onImport(data, { caseId: current.id, updatedAt: current.updatedAt ?? '', plotNos: current.plotNos || '', share: current.selectedRtShareFraction || '' });
            setOpen(false); setChosen(''); setFieldsToUse([]);
          }}>Apply selected particulars</button>
      </>}
    </>}
  </div>;
}
