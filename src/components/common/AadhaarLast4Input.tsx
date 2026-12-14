import { useId, useState } from 'react';
import { aadhaarDigits, isValidAadhaar, maskedAadhaar } from '../../utils/aadhaar';

/**
 * Optional Aadhaar entry that keeps only the last 4 digits. The RI types the full number; once it is a valid
 * 12-digit Aadhaar number the last 4 digits are passed on and the box is cleared, so the full number stays only
 * in this box while it is being typed. The RI may also type just the last 4 digits.
 */
export function AadhaarLast4Input({ value, onChange, label, language = 'en', compact = false }: {
  /** The stored last 4 digits ('' or undefined when none). */
  value?: string;
  onChange: (last4: string) => void;
  label: string;
  language?: 'en' | 'or';
  compact?: boolean;
}) {
  const odia = language === 'or';
  const id = useId();
  const [typing, setTyping] = useState('');
  const [error, setError] = useState('');
  const field = compact
    ? 'w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs'
    : 'block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm';

  function accept(text: string, final: boolean) {
    const digits = aadhaarDigits(text);
    if (!digits) { setError(''); return; }
    if (digits.length === 12) {
      if (isValidAadhaar(digits)) { onChange(digits.slice(-4)); setTyping(''); setError(''); }
      else setError(odia ? 'ଏହା ଠିକ୍ ଆଧାର ନମ୍ବର ନୁହେଁ। ପୁଣି ଯାଞ୍ଚ କରନ୍ତୁ।' : 'This is not a valid Aadhaar number. Check it again.');
      return;
    }
    if (!final) { setError(''); return; }
    if (digits.length === 4) { onChange(digits); setTyping(''); setError(''); return; }
    setError(odia ? 'ପୂରା ୧୨ ଅଙ୍କ ବା କେବଳ ଶେଷ ୪ ଅଙ୍କ ଲେଖନ୍ତୁ।' : 'Enter all 12 digits, or only the last 4.');
  }

  const masked = maskedAadhaar(value);
  return <div className="min-w-0">
    <label htmlFor={id} className={compact ? 'sr-only' : 'block'}>{label}</label>
    {masked && !typing ? <div className="flex items-center gap-2">
      <span data-aadhaar-masked className={`${field} bg-slate-50`}>{masked}</span>
      <button type="button" className="shrink-0 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
        aria-label={`${odia ? 'ଆଧାର ହଟାନ୍ତୁ' : 'Remove Aadhaar'} · ${label}`}
        onClick={() => { onChange(''); setError(''); }}>{odia ? 'ହଟାନ୍ତୁ' : 'Remove'}</button>
    </div> : <input id={id} type="text" inputMode="numeric" autoComplete="off" spellCheck={false}
      maxLength={16} value={typing} placeholder={odia ? '୧୨ ଅଙ୍କ (ଇଚ୍ଛାଧୀନ)' : '12 digits (optional)'}
      aria-invalid={error ? true : undefined} aria-describedby={error || !compact ? `${id}-hint` : undefined}
      onChange={event => { const text = event.target.value.replace(/[^\d୦-୯ ]/g, ''); setTyping(text); accept(text, false); }}
      onBlur={() => accept(typing, true)}
      className={field} />}
    {(error || !compact) && <p id={`${id}-hint`} className={`mt-0.5 text-[11px] ${error ? 'text-rose-700' : 'text-slate-500'}`} role={error ? 'alert' : undefined}>
      {error || (odia ? 'କେବଳ ଶେଷ ୪ ଅଙ୍କ ରଖାଯାଏ ଓ ଛପାଯାଏ।' : 'Only the last 4 digits are kept and printed.')}
    </p>}
  </div>;
}
