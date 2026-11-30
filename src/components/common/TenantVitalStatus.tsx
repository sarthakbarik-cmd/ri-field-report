import type { TenantVitalStatusValue } from '../../types';

export function TenantVitalStatus({ name, value, disabled, onChange }: {
  name: string;
  value?: string;
  disabled?: boolean;
  onChange: (status: TenantVitalStatusValue) => void;
}) {
  return <select aria-label={`ଜୀବିତ / ମୃତ · Alive or deceased · ${name}`} value={value ?? ''}
    disabled={disabled} className="rounded-md border border-slate-300 bg-white p-1.5 text-xs"
    onChange={event => {
      const status = event.target.value;
      if (status === 'Alive' || status === 'Deceased') onChange(status);
    }}>
    <option value="" disabled>ସ୍ଥିତି ବାଛନ୍ତୁ / Select status</option>
    <option value="Alive">ଜୀବିତ / Alive</option>
    <option value="Deceased">ମୃତ / Deceased</option>
  </select>;
}
