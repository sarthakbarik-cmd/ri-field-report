import { useEffect, useMemo, useState } from 'react';
import { getAllSavedGenealogies, getVaultFamily } from '../../services/rtGenealogyRegistryService';
import type { SavedRtGenealogy } from '../../types';
import { RevenueLineGenealogyTree } from './RevenueLineGenealogyTree';
import { letterRelationship } from './HeirEntryControls';

/** Families already read on this page, so a letter's tree draws at once and is ready when the letter is issued. */
const loaded = new Map<string, SavedRtGenealogy | null>();
const waiting = new Map<string, Promise<SavedRtGenealogy | null>>();

export function loadFamily(id: string) {
  if (loaded.has(id)) return Promise.resolve(loaded.get(id) ?? null);
  if (!waiting.has(id)) waiting.set(id, getVaultFamily(id).then(record => { loaded.set(id, record); waiting.delete(id); return record; },
    () => { waiting.delete(id); return null; }));
  return waiting.get(id)!;
}
/** Whether every family a letter draws has been read (a letter is issued only once its trees are drawn). */
export const familiesReady = (ids: string[]) => ids.every(id => loaded.get(id));
export const familyName = (id: string) => loaded.get(id)?.rtName;

/**
 * A family tree from the RT Vault inside a letter, drawn the agreed way. The issued copy keeps the tree as drawn
 * that day; later changes in the Vault show only in new letters.
 */
export function FamilyTreeBlock({ id, odia }: { id: string; odia: boolean }) {
  const [family, setFamily] = useState<SavedRtGenealogy | null | undefined>(() => loaded.has(id) ? loaded.get(id) : undefined);
  useEffect(() => {
    let live = true;
    if (!loaded.has(id)) void loadFamily(id).then(record => { if (live) setFamily(record); });
    return () => { live = false; };
  }, [id]);
  if (family === undefined) return <p className="text-sm text-slate-600" data-family-tree-loading>{odia ? 'ବଂଶାବଳୀ ଲୋଡ୍ ହେଉଛି…' : 'Loading the family tree…'}</p>;
  if (!family) return <p className="text-sm text-rose-800">{odia ? 'ଏହି ବଂଶାବଳୀ RT Vaultରେ ମିଳିଲା ନାହିଁ।' : 'This family is not in the RT Vault.'}</p>;
  const ids = new Set(family.heirs.map(heir => heir.id));
  return <div className="break-inside-avoid rounded border border-slate-400 p-2" data-family-tree={id}>
    <RevenueLineGenealogyTree isPrintVersion rootName={family.rtName} rootState="deceased"
      nodes={family.heirs.filter(heir => heir.name.trim()).map(heir => ({
        id: heir.id, name: heir.name, relationship: letterRelationship(heir.relationship, odia), isDeceased: heir.isDeceased,
        parentHeirId: heir.parentHeirId && ids.has(heir.parentHeirId) ? heir.parentHeirId : null, isApplicant: heir.isApplicant,
      }))} />
  </div>;
}

/** Choose a family from the RT Vault: search by name, father's name, mouza or khata. */
export function FamilyPicker({ t, onPick, onClose }: { t: (en: string, or: string) => string; onPick: (family: SavedRtGenealogy) => void; onClose: () => void }) {
  const [families, setFamilies] = useState<SavedRtGenealogy[]>();
  const [search, setSearch] = useState('');
  const [failed, setFailed] = useState('');
  useEffect(() => {
    void getAllSavedGenealogies().then(rows => setFamilies(rows.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''))),
      error => setFailed(error instanceof Error ? error.message : String(error)));
  }, []);
  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (families ?? []).filter(family => !query || [family.rtName, family.rtFatherOrHusbandName, family.mouza, family.village]
      .some(value => value?.toLowerCase().includes(query))).slice(0, 30);
  }, [families, search]);
  return <section aria-labelledby="family-picker" className="space-y-2 rounded-xl border border-emerald-900/20 bg-white p-3" data-family-picker>
    <div className="flex items-center justify-between gap-2">
      <h3 id="family-picker" className="font-semibold">{t('Choose a family from the RT Vault', 'RT Vaultରୁ ପରିବାର ବାଛନ୍ତୁ')}</h3>
      <button type="button" className="text-sm underline" onClick={onClose}>{t('Close', 'ବନ୍ଦ')}</button>
    </div>
    <input className="w-full rounded-lg border border-emerald-900/20 px-2 py-1.5 text-sm" type="search" value={search} autoFocus
      placeholder={t('Name, father’s name or mouza', 'ନାମ, ପିତାଙ୍କ ନାମ ବା ମୌଜା')} onChange={event => setSearch(event.target.value)} />
    {failed && <p role="alert" className="text-sm text-rose-800">{failed}</p>}
    {!families && !failed && <p className="text-sm text-slate-600">{t('Reading the Vault…', 'Vault ପଢ଼ାଯାଉଛି…')}</p>}
    {families && !shown.length && <p className="text-sm text-slate-600">{t('No family matches.', 'କୌଣସି ପରିବାର ମେଳ ଖାଉନାହିଁ।')}</p>}
    <ul className="max-h-64 overflow-y-auto">{shown.map(family => <li key={family.id} className="border-t">
      <button type="button" className="w-full px-1 py-2 text-left text-sm hover:bg-emerald-50" onClick={() => { loaded.set(family.id, family); onPick(family); }}>
        <span className="font-medium">{family.rtName}</span>
        <span className="text-slate-600"> · {[family.rtFatherOrHusbandName, family.mouza || family.village, t(`${family.heirs.length} members`, `${family.heirs.length} ଜଣ`)].filter(Boolean).join(' · ')}</span>
      </button>
    </li>)}</ul>
  </section>;
}
