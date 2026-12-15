import { useId, useState } from 'react';
import { aadhaarDigits, aadhaarProblem, formatAadhaar, maskedAadhaar } from '../../utils/aadhaar';

/**
 * The one Aadhaar box used by every module. The full number is kept; on screen it is hidden as
 * "XXXX XXXX 1234" until the RI taps Show or starts editing, and prints show only the last 4 digits.
 * The number is checked as it is typed (12 digits and the Verhoeff check digit); Odia digits are accepted.
 * An older record may hold only the last 4 digits: it shows masked, and typing the full number replaces it.
 */
export function AadhaarInput({ value, onChange, label, language = 'en', compact = false }: {
  /** The stored digits: the full 12, or the last 4 on an older record. */
  value?: string;
  onChange: (digits: string) => void;
  label: string;
  language?: 'en' | 'or';
  compact?: boolean;
}) {
  const odia = language === 'or';
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const digits = aadhaarDigits(value ?? '');
  const onlyLast4 = digits.length === 4;
  const problem = digits && !onlyLast4 ? aadhaarProblem(digits, language) : '';
  const field = compact
    ? 'w-full min-w-0 rounded-lg border px-2.5 py-1.5 font-mono text-xs'
    : 'block w-full min-w-0 rounded-lg border bg-white px-3 py-2 font-mono text-sm';
  // A number with a problem stays visible, so the RI can see what to fix.
  const visible = editing || shown || problem || !digits ? formatAadhaar(digits) : maskedAadhaar(digits);
  const small = 'shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50';

  async function copy() {
    try {
      await navigator.clipboard.writeText(digits);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked: nothing to do */ }
  }

  const hint = problem
    || (onlyLast4 ? (odia ? 'କେବଳ ଶେଷ ୪ ଅଙ୍କ ସଞ୍ଚିତ। ପୂରା ନମ୍ବର ଲେଖି ବଦଳାନ୍ତୁ।' : 'Only the last 4 digits are saved. Type the full number to replace them.')
      : (compact ? '' : (odia ? 'ଛପାରେ କେବଳ ଶେଷ ୪ ଅଙ୍କ ଦେଖାଯାଏ।' : 'Prints show only the last 4 digits.')));

  return <div className="min-w-0" data-aadhaar-input>
    <label htmlFor={id} className={compact ? 'sr-only' : 'block'}>{label}</label>
    <div className="flex items-center gap-1.5">
      <input id={id} type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={24}
        value={visible} placeholder={odia ? '୧୨ ଅଙ୍କ' : '12 digits'}
        aria-invalid={problem ? true : undefined} aria-describedby={hint ? `${id}-hint` : undefined}
        onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
        onChange={event => onChange(aadhaarDigits(event.target.value).slice(0, 12))}
        className={`${field} ${problem ? 'border-rose-400' : 'border-slate-300'}`} />
      {digits && !onlyLast4 && <>
        <button type="button" className={small} aria-pressed={shown} aria-label={`${shown ? 'Hide' : 'Show'} Aadhaar · ${label}`}
          onClick={() => setShown(value => !value)}>{shown ? (odia ? 'ଲୁଚାନ୍ତୁ' : 'Hide') : (odia ? 'ଦେଖନ୍ତୁ' : 'Show')}</button>
        <button type="button" className={small} aria-label={`Copy Aadhaar · ${label}`} onClick={() => void copy()}>
          {copied ? '✓' : (odia ? 'କପି' : 'Copy')}</button>
      </>}
    </div>
    {hint && <p id={`${id}-hint`} className={`mt-0.5 text-[11px] ${problem ? 'text-rose-700' : 'text-slate-500'}`} role={problem ? 'alert' : undefined}>{hint}</p>}
  </div>;
}

/** A stored Aadhaar shown hidden, with Show and Copy, for lists and tables (not editable). */
export function AadhaarText({ value }: { value?: string }) {
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const digits = aadhaarDigits(value ?? '');
  if (!digits) return <span className="text-slate-400">—</span>;
  const full = digits.length === 12;
  return <span className="inline-flex items-center gap-1.5 font-mono">
    <span>{shown ? formatAadhaar(digits) : maskedAadhaar(digits)}</span>
    {full && <>
      <button type="button" className="rounded border border-slate-300 px-1.5 text-[10px] font-sans font-semibold" aria-pressed={shown}
        onClick={() => setShown(value => !value)}>{shown ? 'Hide' : 'Show'}</button>
      <button type="button" className="rounded border border-slate-300 px-1.5 text-[10px] font-sans font-semibold"
        onClick={() => { void navigator.clipboard.writeText(digits).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {}); }}>
        {copied ? '✓' : 'Copy'}</button>
    </>}
  </span>;
}
