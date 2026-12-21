import { RevenueLineGenealogyTree } from './RevenueLineGenealogyTree';
import { useState, type ReactNode } from 'react';
import { GitBranch, Plus, SlidersHorizontal, Skull, Trash2 } from 'lucide-react';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { canonicalHeirRelationship, inferredBranch } from '../../utils/heirLineage';
import { AadhaarInput } from './AadhaarInput';
import { storedAadhaar } from '../../utils/aadhaar';
import { useHeirFields } from '../../lib/heirFields';
import { heirFieldDefaults, heirFieldLabels as heirDetailLabels, heirScreenNames, type HeirField, type HeirScreen } from '../../utils/heirFields';
import { ageOn, fromTypedAge, fromTypedBirthYear, withBirthYear, yearDigits } from '../../utils/person';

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
  son: 'Add child · Son (ପୁଅ)',
  daughter: 'Add child · Daughter (ଝିଅ)',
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

type Member = { id: string; name: string; relationship: string; parentHeirId?: string | null; isDeceased?: boolean; fatherOrHusbandName?: string; livingStatus?: string };

export function HeirBranchReview<T extends Member>({ member, members, rootName, onChange }: {
  member: T; members: T[]; rootName: string; onChange: (id: string) => void;
}) {
  const { needsBranch, choices } = inferredBranch<T>(members, member, rootName);
  if (!needsBranch || choices.length === 1) return null;
  return <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-950">
    {choices.length ? <label className="flex flex-wrap items-center gap-2">
      <span>Confirm family branch (ଶାଖା ବାଛନ୍ତୁ)</span>
      <select value="" onChange={event => { if (event.target.value) onChange(event.target.value); }}
        className="rounded border border-slate-300 bg-white p-1">
        <option value="">Select the matching person</option>
        {choices.map((candidate, index) => <option key={candidate.id} value={candidate.id}>
          {candidate.name} ({candidate.relationship}, {index + 1})
        </option>)}
      </select>
    </label> : <span>Verify branch: enter the deceased family member’s name in Father / Husband.</span>}
  </div>;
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

export function HeirInput({ field, value, onValueChange, onBlur, placeholder, className }: {
  field: keyof typeof heirFieldLabels;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  placeholder: string;
  className: string;
}) {
  return (
    <input
      aria-label={heirFieldLabels[field]}
      type={field === 'mobile' ? 'tel' : 'text'}
      inputMode={field === 'mobile' || field === 'age' ? 'numeric' : undefined}
      value={value}
      onBlur={onBlur}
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
  Widow: 'ବିଧବା ପତ୍ନୀ (Widow)',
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

/** A relationship as written in a letter's family tree: Odia (ପୁଅ) or English (Son). */
export function letterRelationship(value: string, odia: boolean) {
  const label = relationshipLabels[canonicalHeirRelationship(value)] ?? value;
  const found = label.match(/^(.*?)\s*\((.*)\)$/u);
  return found ? (odia ? found[1].split(' / ')[0] : found[2].split(' / ')[0]) : label;
}

export function HeirRelationshipSelect<T extends string>({ value, options, onValueChange, className }: {
  value: string;
  options: readonly (T | { value: T; label: string })[];
  onValueChange: (value: T) => void;
  className: string;
}) {
  const choices = options.map(option => typeof option === 'string'
    ? { value: option, label: relationshipLabels[canonicalHeirRelationship(option)] ?? option }
    : option);
  const current = choices.find(choice => choice.value === value)
    ?? choices.find(choice => canonicalHeirRelationship(choice.value) === canonicalHeirRelationship(value));
  return (
    <select aria-label="ସମ୍ପର୍କ (Relationship)" value={current?.value ?? value} className={className}
      onChange={event => {
        const selected = choices.find(choice => choice.value === event.currentTarget.value);
        if (selected) onValueChange(selected.value);
      }}
    >
      {!current && (
        <option value={value} disabled>{value || 'ସମ୍ପର୍କ ବାଛନ୍ତୁ (Select relationship)'}</option>
      )}
      {choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
    </select>
  );
}

type HeirDetails = { age?: string | number; birthYear?: string; birthYearApprox?: boolean; deathYear?: string; isDeceased?: boolean; aadhaarNo?: string; aadhaarLast4?: string; maritalStatus?: string; phone?: string; address?: string };
type CardMember = Member & HeirDetails & { isApplicant?: boolean; isPrimaryContact?: boolean };

const maritalOptions = [
  ['ବିବାହିତ', 'Married'], ['ଅବିବାହିତ', 'Unmarried'], ['ବିଧବା', 'Widow'], ['ବିପତ୍ନୀକ', 'Widower'],
] as const;

/**
 * Age and birth year: type either, the other fills in. A birth year worked out from an age is marked
 * approx. Old cases with only an age show the worked-out birth year straight away (saved with the case).
 */
function AgeFields({ member, asOf, deceased, onDetails, field, showAge, showDeath }: {
  member: CardMember; asOf?: string; deceased: boolean; onDetails: (value: HeirDetails) => void; field: string;
  showAge: boolean; showDeath: boolean;
}) {
  const aged = withBirthYear(member, asOf);
  // For a deceased member with a year of death, the age is the age at death.
  const atDeath = deceased && member.deathYear?.length === 4;
  const ageDate = atDeath ? member.deathYear : asOf;
  return <>
    {showAge && <>
    <label>{atDeath ? 'Age at death (ମୃତ୍ୟୁ ବେଳେ ବୟସ)' : deceased ? 'Age (ବୟସ)' : 'Age on enquiry date (ବୟସ)'}
      <HeirInput field="age" value={ageOn({ ...aged, isDeceased: deceased }, asOf) || String(member.age ?? '')}
        onValueChange={age => onDetails(fromTypedAge(age, ageDate))} placeholder="" className={field} />
    </label>
    <label>Birth year (ଜନ୍ମ ବର୍ଷ){aged.birthYear && aged.birthYearApprox &&
      <span className="ml-1 font-normal text-slate-600" data-birth-approx>approx. (ପ୍ରାୟ)</span>}
      <input aria-label="Birth year (ଜନ୍ମ ବର୍ଷ)" inputMode="numeric" maxLength={4} value={aged.birthYear ?? ''}
        onChange={event => onDetails(fromTypedBirthYear(yearDigits(event.target.value), asOf, { ...aged, isDeceased: deceased }))} className={field} />
    </label>
    </>}
    {deceased && showDeath && <label>Year of death (ମୃତ୍ୟୁ ବର୍ଷ)
      <input aria-label="Year of death (ମୃତ୍ୟୁ ବର୍ଷ)" inputMode="numeric" maxLength={4} value={member.deathYear ?? ''}
        onChange={event => {
          const deathYear = yearDigits(event.target.value);
          // Keep the stored age in step with the birth year (the age at death once the year is complete).
          // An old member's worked-out birth year is saved first, so the new age cannot move it.
          onDetails({ deathYear, ...(aged.birthYear ? {
            birthYear: aged.birthYear, birthYearApprox: Boolean(aged.birthYearApprox),
            age: ageOn({ ...aged, deathYear, isDeceased: true }, asOf),
          } : {}) });
        }} className={field} />
    </label>}
  </>;
}

export function HeirMemberCard<R extends string>({
  member, members, index, rootName, options, onName, onRelative, onRelationship,
  onDetails, onStatus, onBlur, onParent, onRemove, onApplicant, onContact, branch, extra, children, asOf, screen, language,
}: {
  /** The heir screen, for the details the RI chose to show there (Details shown here). */
  screen: HeirScreen;
  language?: 'en' | 'or';
  member: CardMember; members: CardMember[]; index: number; rootName: string;
  /** The case's enquiry date: a typed age is the age on this date. */
  asOf?: string;
  options: readonly (R | { value: R; label: string })[];
  onName: (value: string) => void; onRelative: (value: string) => void;
  onRelationship: (value: R) => void; onDetails: (value: HeirDetails) => void;
  onStatus: (value: boolean) => void; onBlur: () => void;
  onParent: (id: string) => void; onRemove: () => void;
  onApplicant: () => void; onContact: () => void;
  branch: Parameters<typeof HeirBranchActions>[0]['actions'];
  extra?: ReactNode; children?: ReactNode;
}) {
  const deceased = member.isDeceased || member.livingStatus === 'Deceased';
  const parent = members.find(candidate => candidate.id === member.parentHeirId);
  const { on: show } = useHeirFields(screen);
  const field = 'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
  const action = 'rounded border border-slate-200 bg-white px-2 py-1';
  return <article className={`min-w-0 space-y-3 rounded-xl border p-4 ${deceased
    ? 'border-dashed border-slate-400 bg-slate-100' : 'border-slate-200 bg-slate-50'}`}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-slate-700 px-2 py-1 font-bold text-white">{index}</span>
        <strong>{member.name || 'New member (ନୂଆ ସଦସ୍ୟ)'}</strong>
        <span className={deceased ? 'text-slate-700' : 'text-emerald-800'}>
          {deceased ? 'Deceased branch (ମୃତ ଶାଖା)' : 'Living heir (ଜୀବିତ ଉତ୍ତରାଧିକାରୀ)'}
        </span>
        {parent && <span className="text-slate-600">↳ {parent.name}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!deceased && <>
          <button type="button" className={action} aria-pressed={!!member.isApplicant} onClick={onApplicant}>
            {member.isApplicant ? '✓ ' : ''}Applicant (ଆବେଦନକାରୀ)
          </button>
          <button type="button" className={action} aria-pressed={!!member.isPrimaryContact} onClick={onContact}>
            {member.isPrimaryContact ? '✓ ' : ''}Primary contact (ମୁଖ୍ୟ ଯୋଗାଯୋଗ)
          </button>
        </>}
        <label className={action}><input type="checkbox" className="mr-1" checked={!!deceased}
          onChange={event => onStatus(event.target.checked)} />Mark as deceased (ମୃତ)</label>
        <button type="button" aria-label="Remove family member" className="rounded p-1 text-slate-600 hover:text-rose-700" onClick={onRemove}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
    <div className="grid gap-3 text-xs sm:grid-cols-3">
      <label>Full name (ପୂର୍ଣ୍ଣ ନାମ)
        <HeirInput field="name" value={member.name} onValueChange={onName} onBlur={onBlur} placeholder="" className={field} />
      </label>
      <label>Father / Husband (ପିତା / ସ୍ୱାମୀ)
        <HeirInput field="relative" value={member.fatherOrHusbandName ?? ''} onValueChange={onRelative} onBlur={onBlur} placeholder="" className={field} />
      </label>
      <label>Relationship (ସମ୍ପର୍କ)
        <HeirRelationshipSelect value={member.relationship} options={options} onValueChange={onRelationship} className={field} />
      </label>
    </div>
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold">Additional details (ଅତିରିକ୍ତ ବିବରଣୀ)</summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <AgeFields member={member} asOf={asOf} deceased={!!deceased} onDetails={onDetails} field={field}
          showAge={show('age')} showDeath={show('deathYear')} />
        {show('marital') && <label>Marital status (ବୈବାହିକ ସ୍ଥିତି)
          <select value={member.maritalStatus ?? ''} onChange={event => onDetails({ maritalStatus: event.target.value })} className={field}>
            <option value="">—</option>
            {member.maritalStatus && !maritalOptions.some(([value]) => value === member.maritalStatus) &&
              <option value={member.maritalStatus}>{member.maritalStatus}</option>}
            {maritalOptions.map(([value, label]) => <option key={value} value={value}>{value} ({label})</option>)}
          </select>
        </label>}
        {show('mobile') && <label>Mobile (ମୋବାଇଲ)
          <HeirInput field="mobile" value={member.phone ?? ''} onValueChange={phone => onDetails({ phone })} placeholder="" className={field} />
        </label>}
        {show('address') && <label>Address (ଠିକଣା)
          <input value={member.address ?? ''} onChange={event => onDetails({ address: event.target.value })} className={field} />
        </label>}
        {show('aadhaar') && <AadhaarInput language={language} label="Aadhaar (ଆଧାର)" value={storedAadhaar(member)}
          onChange={digits => onDetails({ aadhaarNo: digits, ...(member.aadhaarLast4 ? { aadhaarLast4: '' } : {}) })} />}
        {extra}
      </div>
    </details>
    <HeirBranchReview member={member} members={members} rootName={rootName} onChange={onParent} />
    {deceased && <HeirBranchActions name={member.name} actions={branch} />}
    {children}
  </article>;
}


/** The one relationship list for heir entry (labels in both languages come from the shared select). */
export const HEIR_RELATIONSHIPS = [
  'Wife', 'Husband', 'Son', 'Daughter', 'Father', 'Mother', 'Daughter-in-law', 'Son-in-law',
  'Grandson', 'Granddaughter', 'Granddaughter-in-law', 'Great-Grandson', 'Great-Granddaughter',
  'Great-Granddaughter-in-law', 'Brother', 'Sister', 'Other',
] as const;
export type HeirRelationship = typeof HEIR_RELATIONSHIPS[number];

export type DeceasedSex = 'Male' | 'Female';
export type QuickHeirKind = 'spouse' | 'son' | 'daughter' | 'father' | 'mother';

/**
 * The deceased's sex as Bhulekh suggests it: a tenant recorded with a husband is a woman. A tenant recorded
 * with a father is taken as a man, which the RI can change (unmarried women are also recorded with a father).
 */
export function inferDeceasedSex(relativeKind?: 'father' | 'husband'): DeceasedSex | undefined {
  return relativeKind === 'husband' ? 'Female' : relativeKind === 'father' ? 'Male' : undefined;
}

/** Relationship, marital status and father/husband name for a quick-added heir. */
export function quickHeirPreset(kind: QuickHeirKind, deceased: { sex?: DeceasedSex; name: string; relative?: string }): {
  relationship: HeirRelationship; maritalStatus?: string; fatherOrHusbandName: string;
} {
  const female = deceased.sex === 'Female';
  // A woman's recorded relative is her husband, the father of her children.
  const childFather = female ? (deceased.relative ?? '') : deceased.name;
  switch (kind) {
    case 'spouse': return female
      ? { relationship: 'Husband', maritalStatus: 'ବିପତ୍ନୀକ', fatherOrHusbandName: '' }
      : { relationship: 'Wife', maritalStatus: 'ବିଧବା', fatherOrHusbandName: deceased.name };
    case 'son': return { relationship: 'Son', fatherOrHusbandName: childFather };
    case 'daughter': return { relationship: 'Daughter', maritalStatus: 'ଅବିବାହିତ', fatherOrHusbandName: childFather };
    case 'father': return { relationship: 'Father', maritalStatus: 'ବିବାହିତ', fatherOrHusbandName: '' };
    case 'mother': return { relationship: 'Mother', maritalStatus: 'ବିବାହିତ', fatherOrHusbandName: female ? '' : (deceased.relative ?? '') };
  }
}

/**
 * "Details shown here": the heir details this screen shows and its print extras. Saved on the RI's profile,
 * so it applies to every case of this screen. Hidden details are still kept and shared through the Vault.
 */
export function HeirFieldsButton({ screen }: { screen: HeirScreen }) {
  const { on, set, canSave } = useHeirFields(screen);
  const [error, setError] = useState('');
  const fields = Object.keys(heirFieldDefaults[screen]) as HeirField[];
  return <details data-heir-fields className="relative text-xs">
    <summary className="cursor-pointer list-none rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50">
      <SlidersHorizontal className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />Details shown here (ଦେଖାଯିବା ବିବରଣୀ)
    </summary>
    <div className="absolute right-0 z-20 mt-1 w-72 max-w-[85vw] space-y-1.5 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
      <p className="font-semibold text-slate-800">{heirScreenNames[screen]}: heir details</p>
      {fields.map(field => <label key={field} className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5" checked={on(field)} disabled={!canSave}
          onChange={event => { setError(''); set(field, event.target.checked).catch(() => setError('Could not save. Check your connection.')); }} />
        <span>{heirDetailLabels[field]}</span>
      </label>)}
      <p className="text-[11px] text-slate-600">Hidden details are still kept and shared through the RT Vault. Applies to all your {heirScreenNames[screen]} cases.</p>
      {!canSave && <p className="text-[11px] text-amber-800">Sign in to change these.</p>}
      {error && <p role="alert" className="text-[11px] text-rose-700">{error}</p>}
    </div>
  </details>;
}

const sexChoices = [['Male', 'ପୁରୁଷ (Male)'], ['Female', 'ମହିଳା (Female)']] as const;

/**
 * The same add bar on every heir screen: quick-add Wife/Husband, Son, Daughter, Father, Mother, then any other
 * living heir or a deceased branch. Wife or husband follows the deceased's sex; where the screen lets the RI
 * set it (onDeceasedSex), a small Male / Female choice is shown, and the spouse button waits for it.
 */
export function HeirEntryHeader({ onAdd, onQuickAdd, deceasedSex, onDeceasedSex, disabled = false, screen }: {
  /** Shows the Details shown here button for this screen. */
  screen?: HeirScreen;
  onAdd: (deceased: boolean) => void;
  onQuickAdd?: (kind: QuickHeirKind) => void;
  deceasedSex?: DeceasedSex;
  onDeceasedSex?: (sex: DeceasedSex) => void;
  disabled?: boolean;
}) {
  const quick = ([
    ...(deceasedSex ? [['spouse', deceasedSex === 'Female' ? 'Add husband (ସ୍ୱାମୀ)' : 'Add wife (ସ୍ତ୍ରୀ)'] as const] : []),
    ['son', 'Add son (ପୁଅ)'], ['daughter', 'Add daughter (ଝିଅ)'], ['father', 'Add father (ବାପା)'], ['mother', 'Add mother (ମା)'],
  ] as const);
  return <div className="space-y-2 border-b border-slate-200 pb-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-bold text-slate-900">Family Tree Members &amp; Legal Heirs (ବଂଶାବଳୀ ଓ ଉତ୍ତରାଧିକାରୀ)</h3>
      {screen && <HeirFieldsButton screen={screen} />}
      {onDeceasedSex && <div role="radiogroup" aria-label="Deceased person's sex" data-deceased-sex
        className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="font-semibold text-slate-700">Deceased is (ମୃତ ବ୍ୟକ୍ତି):</span>
        {sexChoices.map(([value, text]) => <button key={value} type="button" role="radio" aria-checked={deceasedSex === value}
          onClick={() => onDeceasedSex(value)}
          className={`rounded-full border px-2.5 py-1 font-semibold ${deceasedSex === value
            ? 'border-slate-800 bg-slate-800 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{text}</button>)}
      </div>}
    </div>
    {onQuickAdd ? <div data-quick-add className="flex flex-wrap items-center gap-1.5 text-xs">
      {quick.map(([kind, text]) =>
        <button key={kind} type="button" disabled={disabled} onClick={() => onQuickAdd(kind)}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-2 font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-40">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />{text}
        </button>)}
      <button type="button" disabled={disabled} onClick={() => onAdd(false)}
        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-40">
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />Other living heir (ଅନ୍ୟ)
      </button>
      <button type="button" disabled={disabled} onClick={() => onAdd(true)}
        className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-2 font-semibold text-white hover:bg-slate-700 disabled:opacity-40">
        <Skull className="h-3.5 w-3.5 text-rose-300" aria-hidden="true" />Deceased branch (ମୃତ ଶାଖା)
      </button>
    </div> : <DirectHeirActions onAdd={onAdd} />}
    {onQuickAdd && onDeceasedSex && !deceasedSex &&
      <p className="text-[11px] text-slate-600">Choose the deceased's sex to add a wife or husband. (ସ୍ତ୍ରୀ ବା ସ୍ୱାମୀ ଯୋଡ଼ିବାକୁ ମୃତ ବ୍ୟକ୍ତିଙ୍କ ଲିଙ୍ଗ ବାଛନ୍ତୁ।)</p>}
  </div>;
}

export function HeirTreePreview({ rootName, members }: { rootName: string; members: CardMember[] }) {
  const nodes = members.filter(member => member.name.trim()).map(member => ({
    ...member, age: undefined, isDeceased: member.isDeceased || member.livingStatus === 'Deceased',
    relationship: relationshipLabels[canonicalHeirRelationship(member.relationship)] ?? member.relationship,
  }));
  const ids = new Set(nodes.map(node => node.id));
  const living = nodes.filter(node => !node.isDeceased);
  return <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-bold text-slate-900">Live Family Tree (ବଂଶାବଳୀ)</h3>
    {nodes.length ? <RevenueLineGenealogyTree rootName={rootName || 'Deceased person (ମୃତ ବ୍ୟକ୍ତି)'}
      rootSubtitle="(ମୃତ / Deceased)" nodes={nodes.map(node => ({
        ...node, parentHeirId: node.parentHeirId && ids.has(node.parentHeirId) ? node.parentHeirId : undefined,
      }))} /> : <p className="text-sm text-slate-600">Add a family member to start the tree.</p>}
    <p className="text-xs text-slate-600">
      Living legal heirs (ଜୀବିତ ଉତ୍ତରାଧିକାରୀ) · {living.length}
    </p>
    {living.length > 0 && <ul className="flex flex-wrap gap-2 text-xs">
      {living.map(node => <li key={node.id} className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-900">{node.name}</li>)}
    </ul>}
  </section>;
}

/** Saving a case saves its family to the Vault, so only browsing is offered here. */
export function HeirVaultActions({ onBrowse, note = 'Saving the case also saves this family to the Vault.' }: { onBrowse: () => void; note?: string }) {
  return <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
    <button type="button" className="rounded-lg border border-slate-300 bg-white px-3 py-2" onClick={onBrowse}>
      Browse RT Vault (ବଂଶାବଳୀ ଭଣ୍ଡାର)
    </button>
    <span className="font-normal text-slate-600">{note}</span>
  </div>;
}
