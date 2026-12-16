import type { ReactNode } from 'react';
import type { LetterDate } from '../../services/dispatchRegister';
import type { SuggestedDate } from '../../utils/letterDates';
import { displayDate } from '../../utils/reportSnapshot';

const dateField = 'mt-1 w-full rounded-lg border border-emerald-900/20 bg-white px-2 py-1.5 text-sm';

/**
 * "Dates in this letter": events and reminders a letter fixes, each with a date, time, what and place. Dates found
 * in the letter text are offered as one-click chips. Used by Dispatch Compose and the inward letter form.
 */
export function LetterDatesEditor({ id, dates, onChange, suggestions, intro, t, children }: {
  id: string;
  dates: LetterDate[];
  onChange: (dates: LetterDate[]) => void;
  suggestions: SuggestedDate[];
  intro: string;
  t: (en: string, or: string) => string;
  /** Extra fields under the chips (Dispatch: the recipient's reply-due date). */
  children?: ReactNode;
}) {
  const offered = suggestions.filter(item => !dates.some(date => date.date === item.date));
  const addDate = (item: Partial<LetterDate> = {}) => onChange([...dates,
    { id: crypto.randomUUID(), kind: 'event', date: '', time: '', title: '', place: '', ...item }]);
  return <section aria-labelledby={id} className="grid gap-3 rounded-xl border border-emerald-900/15 bg-white p-3">
    <h3 id={id} className="font-semibold">{t('Dates in this letter', 'ଏହି ପତ୍ରର ତାରିଖ')}
      <span className="block text-sm font-normal text-slate-600">{intro}</span></h3>
    {offered.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label={t('Dates found in the letter', 'ପତ୍ରରେ ମିଳିଥିବା ତାରିଖ')}>
      <span className="text-slate-600">{t('Found in the letter:', 'ପତ୍ରରେ ମିଳିଲା:')}</span>
      {offered.map(item => <button key={item.date} type="button" title={item.text} className="rounded-full border border-emerald-700 bg-emerald-50 px-3 py-1 text-emerald-900"
        onClick={() => addDate({ kind: item.kind, date: item.date, time: item.time, title: item.title, place: item.place })}>
        + {displayDate(item.date)}{item.time ? ` ${item.time}` : ''} · {item.title || t('event', 'କାର୍ଯ୍ୟକ୍ରମ')}{item.place ? ` · ${item.place}` : ''}
      </button>)}
    </div>}
    {children}
    {dates.map((item, index) => {
      const change = (patch: Partial<LetterDate>) => onChange(dates.map(other => other.id === item.id ? { ...other, ...patch } : other));
      const incomplete = !item.date || !item.title.trim();
      return <fieldset key={item.id} className={`grid gap-2 rounded-lg border p-2 sm:grid-cols-[8rem_10rem_6rem_minmax(0,1fr)] ${incomplete ? 'border-amber-300' : 'border-emerald-900/15'}`}>
        <legend className="sr-only">{t(`Date ${index + 1}`, `ତାରିଖ ${index + 1}`)}</legend>
        <label className="text-xs">{t('Kind', 'ପ୍ରକାର')}<select className={dateField} value={item.kind} onChange={event => change({ kind: event.target.value as LetterDate['kind'] })}>
          <option value="event">{t('Event', 'କାର୍ଯ୍ୟକ୍ରମ')}</option><option value="reminder">{t('Reminder', 'ସ୍ମାରକ')}</option>
        </select></label>
        <label className="text-xs">{t('Date', 'ତାରିଖ')}<input className={dateField} type="date" value={item.date} onChange={event => change({ date: event.target.value })} /></label>
        <label className="text-xs">{t('Time', 'ସମୟ')}<input className={dateField} type="time" value={item.time} onChange={event => change({ time: event.target.value })} /></label>
        <label className="text-xs">{t('What', 'କ’ଣ')}<input className={dateField} value={item.title} maxLength={80} placeholder={t('Demarcation', 'ସୀମା ନିର୍ଦ୍ଧାରଣ')} onChange={event => change({ title: event.target.value })} /></label>
        <label className="text-xs sm:col-span-3">{t('Place (optional)', 'ସ୍ଥାନ (ଇଚ୍ଛାଧୀନ)')}<input className={dateField} value={item.place} maxLength={80} onChange={event => change({ place: event.target.value })} /></label>
        <button type="button" className="self-end text-sm text-rose-800 underline" onClick={() => onChange(dates.filter(other => other.id !== item.id))}>{t('Remove', 'ହଟାନ୍ତୁ')}</button>
        {incomplete && <p className="text-xs text-amber-900 sm:col-span-4">{t('Needs a date and what it is, or it is not saved.', 'ତାରିଖ ଓ ବିବରଣୀ ଦରକାର, ନହେଲେ ସଂରକ୍ଷଣ ହେବ ନାହିଁ।')}</p>}
      </fieldset>;
    })}
    <button type="button" className="justify-self-start text-sm font-semibold text-emerald-900 underline" onClick={() => addDate()}>{t('+ Add a date (event or reminder)', '+ ତାରିଖ ଯୋଡ଼ନ୍ତୁ (କାର୍ଯ୍ୟକ୍ରମ ବା ସ୍ମାରକ)')}</button>
  </section>;
}

export const dateFieldClass = dateField;
