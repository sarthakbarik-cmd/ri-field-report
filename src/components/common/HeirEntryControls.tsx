import { GitBranch, Plus, Skull } from 'lucide-react';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { lineageCandidates } from '../../utils/heirLineage';

export function DirectHeirActions({ onAdd }: { onAdd: (deceased: boolean) => void }) {
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" onClick={() => onAdd(false)}
      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800">
      <Plus className="h-4 w-4" aria-hidden="true" /> Living heir (ଜୀବିତ ଉତ୍ତରାଧିକାରୀ)
    </button>
    <button type="button" onClick={() => onAdd(true)}
      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700">
      <Skull className="h-4 w-4 text-rose-300" aria-hidden="true" /> Deceased branch (ମୃତ ଶାଖା)
    </button>
  </div>;
}

const branchLabels = {
  spouse: 'Widow / spouse (ବିଧବା / ସ୍ୱାମୀ ବା ସ୍ତ୍ରୀ)',
  son: 'Son / grandson (ପୁଅ / ନାତି)',
  daughter: 'Daughter / granddaughter (ଝିଅ / ନାତୁଣୀ)',
  child: 'Child / descendant (ସନ୍ତାନ)',
} as const;

export function HeirBranchActions({ name, actions }: {
  name?: string;
  actions: Partial<Record<keyof typeof branchLabels, () => void>>;
}) {
  return <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
    <span className="flex items-center gap-1.5 font-semibold text-slate-700">
      <GitBranch className="h-4 w-4" aria-hidden="true" /> Add heirs under {name || 'this deceased member'}
    </span>
    <div className="flex flex-wrap gap-1.5">
      {(Object.keys(branchLabels) as (keyof typeof branchLabels)[]).map(kind => actions[kind] && (
        <button key={kind} type="button" onClick={actions[kind]}
          className="rounded border border-indigo-200 bg-white px-2 py-1 font-semibold text-indigo-900 hover:bg-indigo-50">
          + {branchLabels[kind]}
        </button>
      ))}
    </div>
  </div>;
}

type Member = { id: string; name: string; relationship: string; parentHeirId?: string | null; isDeceased?: boolean };

export function HeirParentSelect<T extends Member>({ member, members, rootName, eligible, onChange }: {
  member: T; members: T[]; rootName: string; eligible?: (candidate: T) => boolean; onChange: (id: string) => void;
}) {
  const choices = lineageCandidates(members, member.id)
    .filter(candidate => candidate.name.trim() && (!eligible || eligible(candidate)));
  const current = member.parentHeirId || '';
  return <label className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
    <span className="font-semibold">Family branch / ଶାଖା ସମ୍ପର୍କ</span>
    <select value={current} onChange={event => onChange(event.target.value)}
      className="min-w-0 flex-1 rounded border border-slate-300 bg-white p-1">
      <option value="">Direct heir of {rootName || 'recorded tenant'}</option>
      {current && !choices.some(candidate => candidate.id === current) &&
        <option value={current} disabled>Saved branch · review this link</option>}
      {choices.map(candidate => <option key={candidate.id} value={candidate.id}>
        {candidate.isDeceased ? '† ' : ''}{candidate.name} ({candidate.relationship})
      </option>)}
    </select>
  </label>;
}

const heirFieldLabels = {
  name: 'Heir name (ଉତ୍ତରାଧିକାରୀଙ୍କ ନାମ)',
  firstName: 'Given name (ନାମ)',
  lastName: 'Surname (ସାଙ୍ଗିଆ)',
  relative: 'Father or husband (ପିତା ବା ସ୍ୱାମୀ)',
  mobile: 'Mobile number (ମୋବାଇଲ ନମ୍ବର)',
  age: 'Age (ବୟସ)',
};

export function heirMobileDigits(value: string) {
  return normalizeNumber(value).replace(/\D/g, '');
}

export function HeirInput({ field, value, onValueChange, placeholder, className }: {
  field: keyof typeof heirFieldLabels;
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  className: string;
}) {
  return (
    <input
      aria-label={heirFieldLabels[field]}
      type={field === 'mobile' ? 'tel' : 'text'}
      inputMode={field === 'mobile' || field === 'age' ? 'numeric' : undefined}
      value={value}
      onChange={(event) => {
        const entered = event.currentTarget.value;
        onValueChange(field === 'mobile' ? heirMobileDigits(entered).slice(0, 10)
          : field === 'age' ? entered.replace(/[୦-୯]/g, digit => normalizeNumber(digit))
          : entered);
      }}
      placeholder={placeholder}
      className={className}
    />
  );
}

const relationshipLabels: Record<string, string> = {
  Son: 'ପୁଅ (Son)',
  Daughter: 'ଝିଅ (Daughter)',
  Wife: 'ସ୍ତ୍ରୀ / ବିଧବା (Wife / Widow)',
  Husband: 'ସ୍ୱାମୀ (Husband)',
  'Daughter-in-law': 'ବୋହୂ (Daughter-in-law)',
  'Son-in-law': 'ଜ୍ୱାଇଁ (Son-in-law)',
  Grandson: 'ନାତି (Grandson)',
  Granddaughter: 'ନାତୁଣୀ (Granddaughter)',
  'Granddaughter-in-law': 'ନାତି ବୋହୂ (Granddaughter-in-law)',
  'Great-Grandson': 'ପଣନାତି (Great-Grandson)',
  'Great-Granddaughter': 'ପଣନାତୁଣୀ (Great-Granddaughter)',
  'Great-Granddaughter-in-law': 'ପଣନାତି ବୋହୂ (Great-Granddaughter-in-law)',
  Mother: 'ମାଆ (Mother)',
  Father: 'ବାପା (Father)',
  Brother: 'ଭାଇ (Brother)',
  Sister: 'ଭଉଣୀ (Sister)',
  Other: 'ଅନ୍ୟାନ୍ୟ (Other)',
  'ସ୍ତ୍ରୀ': 'ସ୍ତ୍ରୀ (Wife)',
  'ବିଧବା ପତ୍ନୀ': 'ବିଧବା ପତ୍ନୀ (Widow)',
};

const relationshipAliases = new Map([
  ['ପୁଅ', 'Son'],
  ['ଝିଅ', 'Daughter'],
  ['ସ୍ୱାମୀ', 'Husband'],
  ['ବୋହୂ', 'Daughter-in-law'],
  ['ନାତି', 'Grandson'],
  ['ନାତୁଣୀ', 'Granddaughter'],
  ['ମା', 'Mother'],
  ['ଭାଇ', 'Brother'],
  ['ଭଉଣୀ', 'Sister'],
]);

export function HeirRelationshipSelect<T extends string>({ value, options, onValueChange, className }: {
  value: string;
  options: readonly (T | { value: T; label: string })[];
  onValueChange: (value: T) => void;
  className: string;
}) {
  const choices = options.map(option => typeof option === 'string'
    ? { value: option, label: relationshipLabels[relationshipAliases.get(option) ?? option] ?? option }
    : option);
  return (
    <select aria-label="ସମ୍ପର୍କ (Relationship)" value={value} className={className}
      onChange={event => {
        const selected = choices.find(choice => choice.value === event.currentTarget.value);
        if (selected) onValueChange(selected.value);
      }}
    >
      {!choices.some(choice => choice.value === value) && (
        <option value={value} disabled>{value || 'ସମ୍ପର୍କ ବାଛନ୍ତୁ (Select relationship)'}</option>
      )}
      {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </select>
  );
}
