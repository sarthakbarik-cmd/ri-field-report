import type { ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronRight } from 'lucide-react';
import { navigateBack, useLeaveDialog } from '../../lib/navigation';

/**
 * The same navigation controls on every screen: a Back button and breadcrumb at the top (PageBar), numbered
 * steps (StepTabs) and Previous / Next at the bottom of a step (StepFooter).
 */

const odia = (language?: 'en' | 'or') => language === 'or';

export function BackButton({ fallback, language, label, className = '' }: {
  /** Where Back goes when the screen was opened directly (no earlier screen in this app). */
  fallback?: () => void;
  language?: 'en' | 'or';
  /** Names the screen Back usually returns to, for screen readers and the tooltip. */
  label?: string;
  className?: string;
}) {
  const text = odia(language) ? 'ପଛକୁ' : 'Back';
  return <button type="button" data-nav-back onClick={() => navigateBack(fallback)} title={label ? `${text} · ${label}` : text}
    aria-label={label ? `${text} · ${label}` : text}
    className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 print:hidden ${className}`}>
    <ArrowLeft aria-hidden="true" className="h-4 w-4" />{text}
  </button>;
}

export type Crumb = { label: string; onClick?: () => void };

export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return <nav aria-label="Breadcrumb" className="min-w-0">
    <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-slate-600">
      {crumbs.map((crumb, index) => {
        const last = index === crumbs.length - 1;
        return <li key={index} className="flex min-w-0 items-center gap-1">
          {index > 0 && <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
          {crumb.onClick && !last
            ? <button type="button" className="truncate hover:text-slate-900 hover:underline" onClick={crumb.onClick}>{crumb.label}</button>
            : <span className={`truncate ${last ? 'font-semibold text-slate-900' : ''}`} aria-current={last ? 'page' : undefined}>{crumb.label}</span>}
        </li>;
      })}
    </ol>
  </nav>;
}

/** Top of a screen: Back, where you are, and the screen's own actions. */
export function PageBar({ crumbs, fallback, backLabel, language, actions, children, hideBack }: {
  crumbs: Crumb[];
  fallback?: () => void;
  backLabel?: string;
  language?: 'en' | 'or';
  actions?: ReactNode;
  /** Extra content under the breadcrumb (record number, status). */
  children?: ReactNode;
  hideBack?: boolean;
}) {
  return <div data-page-bar className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
    <div className="flex min-w-0 items-center gap-3">
      {!hideBack && <BackButton fallback={fallback} language={language} label={backLabel} />}
      <div className="min-w-0">
        <Breadcrumbs crumbs={crumbs} />
        {children}
      </div>
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>;
}

export type Step<T extends string> = { id: T; label: string; done?: boolean; disabled?: boolean; reason?: string };

/** Numbered steps; a step that cannot be opened yet says why in its tooltip. */
export function StepTabs<T extends string>({ steps, active, onChange, label = 'Steps' }: {
  steps: Step<T>[]; active: T; onChange: (id: T) => void; label?: string;
}) {
  return <nav aria-label={label} className="print:hidden">
    <ol className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
      {steps.map((step, index) => {
        const current = step.id === active;
        return <li key={step.id} className="shrink-0">
          <button type="button" data-step={step.id} aria-current={current ? 'step' : undefined} disabled={step.disabled}
            title={step.disabled ? step.reason : undefined} onClick={() => onChange(step.id)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              current ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}>
            <span aria-hidden="true" className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${
              step.done && !current ? 'bg-emerald-600 text-white' : current ? 'bg-blue-700 text-white' : 'bg-slate-300 text-slate-700'}`}>
              {step.done && !current ? <Check className="h-3 w-3" /> : index + 1}
            </span>
            {step.label}
          </button>
        </li>;
      })}
    </ol>
  </nav>;
}

/** Previous / Next at the bottom of a step. Next can be blocked with a reason shown beside it. */
export function StepFooter({ language, previous, next, middle }: {
  language?: 'en' | 'or';
  previous?: { label: string; onClick: () => void };
  next?: { label: string; onClick: () => void; disabled?: boolean; reason?: string; busy?: boolean };
  middle?: ReactNode;
}) {
  const or = odia(language);
  return <div data-step-footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 print:hidden">
    {previous ? <button type="button" data-step-previous onClick={previous.onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />{or ? 'ପୂର୍ବ' : 'Previous'}: {previous.label}
    </button> : <span />}
    {middle}
    {next && <div className="flex flex-wrap items-center justify-end gap-2">
      {next.disabled && next.reason && <span className="text-xs text-amber-800">{next.reason}</span>}
      <button type="button" data-step-next onClick={next.onClick} disabled={next.disabled || next.busy}
        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
        {or ? 'ପରବର୍ତ୍ତୀ' : 'Next'}: {next.label}<ArrowRight aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>}
  </div>;
}

/** "Leave without saving?" shown when Back or another workspace would drop unsaved changes. */
export function LeaveDialog({ language }: { language?: 'en' | 'or' }) {
  const dialog = useLeaveDialog();
  if (!dialog) return null;
  const or = odia(language);
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4 print:hidden">
    <div role="alertdialog" aria-modal="true" aria-labelledby="leave-title" className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl">
      <h2 id="leave-title" className="text-lg font-bold text-slate-900">{or ? 'ସଂରକ୍ଷଣ ନକରି ଛାଡ଼ିବେ?' : 'Leave without saving?'}</h2>
      <p className="text-sm text-slate-700">{or ? 'ଏହି ପୃଷ୍ଠାରେ ସଂରକ୍ଷଣ ହୋଇନଥିବା ପରିବର୍ତ୍ତନ ଅଛି।' : 'This screen has changes that are not saved.'}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={dialog.stay}>{or ? 'ରହନ୍ତୁ' : 'Stay'}</button>
        <button type="button" className="rounded-lg border border-rose-300 px-3 py-2 text-sm text-rose-800" onClick={dialog.leave}>{or ? 'ଛାଡ଼ନ୍ତୁ' : 'Leave'}</button>
        {dialog.canSave && <button type="button" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white"
          onClick={() => void dialog.saveAndLeave()}>{or ? 'ସଂରକ୍ଷଣ କରି ଛାଡ଼ନ୍ତୁ' : 'Save and leave'}</button>}
      </div>
    </div>
  </div>;
}
