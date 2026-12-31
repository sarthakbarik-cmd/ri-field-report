import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, PlusCircle } from 'lucide-react';
import type { ModuleType } from '../types';
import { isOffice, modules as defaultModules, officeIds, type WorkspaceId, type WorkspaceModule } from '../modules';
import { useWorkspaceOrder } from '../lib/workspaceOrder';

/**
 * Home's workspace cards. "Rearrange" lets the RI move cards up and down; Done saves the order to their profile,
 * so Home and the header menu show it on every device. Arrows rather than dragging: they work the same with a
 * finger, a mouse and a keyboard.
 */
export function WorkspaceSection({ language, signedIn, onNewCase, onOpenVault, onSelectModule }: {
  language: 'en' | 'or';
  signedIn: boolean;
  onNewCase: () => void;
  onOpenVault: () => void;
  onSelectModule: (module: ModuleType) => void;
}) {
  const odia = language === 'or';
  const { modules, save, canSave } = useWorkspaceOrder();
  const [draft, setDraft] = useState<WorkspaceModule[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const arrowRefs = useRef(new Map<string, HTMLButtonElement>());
  const arranging = draft !== null;
  const shown = draft ?? [];

  const start = () => { setError(''); setDraft(modules.filter(module => !isOffice(module))); };
  const cancel = () => { setError(''); setDraft(null); };

  function move(id: WorkspaceId, step: -1 | 1) {
    if (!draft) return;
    const from = draft.findIndex(module => module.id === id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= draft.length) return;
    const next = [...draft];
    [next[from], next[to]] = [next[to], next[from]];
    setDraft(next);
    // Keep the keyboard on the card that moved; at the top or bottom, its other arrow.
    const edge = (step < 0 && to === 0) || (step > 0 && to === next.length - 1);
    const direction = edge ? (step < 0 ? 'down' : 'up') : (step < 0 ? 'up' : 'down');
    requestAnimationFrame(() => arrowRefs.current.get(`${id}:${direction}`)?.focus());
  }

  async function done() {
    if (!draft) return;
    setSaving(true);
    setError('');
    try {
      await save([...officeIds, ...draft.map(module => module.id)]);
      setDraft(null);
    } catch (err) {
      setError((odia ? 'କ୍ରମ ସଞ୍ଚୟ ହେଲା ନାହିଁ। ' : 'The order was not saved. ') + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSaving(false);
    }
  }

  const title = (module: WorkspaceModule) => odia ? module.odia : module.title;

  const cards = (list: WorkspaceModule[]) => (
        <div className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map(({ id, icon: Icon, title: english, odia: odiaTitle, description, odiaDescription }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectModule(id)}
              className="jade-glass jade-workspace group flex h-full min-w-0 flex-col items-start rounded-2xl p-5 text-left shadow-sm transition hover:border-blue-400 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-800">
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="text-base font-bold leading-snug text-slate-900">{odia ? odiaTitle : english}</span>
              {!odia && <span lang="or" className="mt-1 text-sm text-slate-600">{odiaTitle}</span>}
              <span className="mt-3 text-sm leading-relaxed text-slate-700">{odia ? odiaDescription : description}</span>
              <span className="mt-auto pt-4 text-sm font-semibold text-blue-800 group-hover:underline">{odia ? 'ଖୋଲନ୍ତୁ' : 'Open workspace'}</span>
            </button>
          ))}
        </div>
  );

  return (<>
    {!arranging && <section aria-labelledby="office-heading" className="space-y-4">
      <h2 id="office-heading" className="text-xl font-bold text-slate-900">{odia ? 'କାର୍ଯ୍ୟାଳୟ' : 'Office'}</h2>
      {cards(modules.filter(isOffice))}
    </section>}
    <section aria-labelledby="workspace-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="workspace-heading" className="text-xl font-bold text-slate-900">{odia ? 'କାର୍ଯ୍ୟ ବିଭାଗ' : 'Workspaces'}</h2>
        {!arranging && <div className="flex flex-wrap items-center gap-2">
          {canSave && <button type="button" onClick={start}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            <ArrowUpDown aria-hidden="true" className="h-4 w-4" />
            {odia ? 'କ୍ରମ ବଦଳାନ୍ତୁ' : 'Rearrange'}
          </button>}
          <button type="button" onClick={onNewCase}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm font-semibold text-indigo-800 hover:bg-indigo-50">
            <PlusCircle aria-hidden="true" className="h-4 w-4" />
            {odia ? 'ନୂଆ ଖାନା-୨ ମାମଲା' : 'New Column 2 Correction case'}
          </button>
          {signedIn && <button type="button" onClick={onOpenVault}
            className="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-800">
            {odia ? 'ଆର୍‌ଟି ବଂଶାବଳୀ ଭଣ୍ଡାର' : 'RT Genealogy Vault'}
          </button>}
        </div>}
      </div>

      {arranging && <div data-arrange-bar className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-blue-950">
          {odia ? '▲ ▼ ଦବାଇ କାର୍ଡ ଉପର ବା ତଳକୁ ନିଅନ୍ତୁ। ଏହି କ୍ରମ ଆପଣଙ୍କ ଖାତାରେ ସଞ୍ଚୟ ହେବ ଓ ସବୁ ଡିଭାଇସରେ ଦେଖାଯିବ।'
            : 'Use ▲ ▼ to move a card up or down. The order is saved to your account and shows on all your devices.'}
        </p>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" onClick={() => setDraft(defaultModules.filter(module => !isOffice(module)))} disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
            {odia ? 'ମୂଳ କ୍ରମ' : 'Reset to default'}
          </button>
          <button type="button" onClick={cancel} disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50">
            {odia ? 'ବାତିଲ' : 'Cancel'}
          </button>
          <button type="button" onClick={() => void done()} disabled={saving}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50">
            {saving ? (odia ? 'ସଞ୍ଚୟ ହେଉଛି…' : 'Saving…') : (odia ? 'ହୋଇଗଲା' : 'Done')}
          </button>
        </div>
      </div>}
      {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      {arranging ? (
        <ol aria-label={odia ? 'କାର୍ଯ୍ୟ ବିଭାଗର କ୍ରମ' : 'Workspace order'} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((module, index) => {
            const Icon = module.icon;
            return (
              <li key={module.id} data-arrange-card={module.id}
                className="jade-glass flex min-w-0 items-center gap-3 rounded-2xl border-2 border-dashed border-blue-300 p-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-700 text-sm font-bold text-white">{index + 1}</span>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-800">
                  <Icon aria-hidden="true" className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-slate-900">{title(module)}</span>
                <span className="flex shrink-0 gap-1">
                  <button type="button" data-move="up" disabled={index === 0 || saving} onClick={() => move(module.id, -1)}
                    ref={element => { if (element) arrowRefs.current.set(`${module.id}:up`, element); else arrowRefs.current.delete(`${module.id}:up`); }}
                    aria-label={`${odia ? 'ଉପରକୁ' : 'Move up'}: ${title(module)}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-30">
                    <ArrowUp aria-hidden="true" className="h-5 w-5" />
                  </button>
                  <button type="button" data-move="down" disabled={index === shown.length - 1 || saving} onClick={() => move(module.id, 1)}
                    ref={element => { if (element) arrowRefs.current.set(`${module.id}:down`, element); else arrowRefs.current.delete(`${module.id}:down`); }}
                    aria-label={`${odia ? 'ତଳକୁ' : 'Move down'}: ${title(module)}`}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-30">
                    <ArrowDown aria-hidden="true" className="h-5 w-5" />
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        cards(modules.filter(module => !isOffice(module)))
      )}
    </section>
  </>);
}
