import React, { useState, useEffect, useMemo } from 'react';
import {
  getAllSavedGenealogies,
  getVaultReviewIds,
  normalizeRtName,
  deleteSavedGenealogy,
  getMergedGenealogies,
  getPossibleDuplicateGroups,
  mergeGenealogies,
  undoGenealogyMerge,
} from '../../services/rtGenealogyRegistryService';
import { useAuth } from '../../lib/AuthContext';
import { SavedRtGenealogy } from '../../types';
import {
  Users,
  Search,
  Trash2,
  MapPin,
  X,
  Sparkles,
  GitBranch,
  Merge,
  Undo2,
} from 'lucide-react';

interface RtGenealogyVaultModalProps {
  isOpen: boolean;
  language: 'en' | 'or';
  onClose: () => void;
  onSelectGenealogy?: (saved: SavedRtGenealogy) => void;
  currentRtName?: string;
}

export const RtGenealogyVaultModal: React.FC<RtGenealogyVaultModalProps> = ({
  isOpen,
  language,
  onClose,
  onSelectGenealogy,
  currentRtName,
}) => {
  const or = language === 'or';
  const t = (english: string, odia: string) => or ? odia : english;
  const title = t('RT Genealogy Vault', 'ଖାତା ରୟତଙ୍କ ବଂଶାବଳୀ ଭଣ୍ଡାର');
  const close = t('Close', 'ବନ୍ଦ କରନ୍ତୁ');
  const [reviewOnly, setReviewOnly] = useState(false);
  const [genealogies, setGenealogies] = useState<SavedRtGenealogy[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedRecord, setSelectedRecord] = useState<SavedRtGenealogy | null>(null);
  const [duplicatesView, setDuplicatesView] = useState(false);
  const [merged, setMerged] = useState<SavedRtGenealogy[]>([]);
  const [keepChoice, setKeepChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const { user } = useAuth();
  const owner = user?.uid ?? 'guest';
  const [loadedOwner, setLoadedOwner] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoadedOwner('');
    setLoading(true);
    setError('');
    setSearchQuery(currentRtName ?? '');
    setReviewOnly(false);
    setDuplicatesView(false);
    setNotice('');
    void Promise.all([getAllSavedGenealogies(), getMergedGenealogies().catch(() => [])]).then(([data, hidden]) => {
      if (!active) return;
      setGenealogies(data);
      setMerged(hidden);
      setSelectedRecord(data[0] ?? null);
      setLoadedOwner(owner);
    }).catch(() => {
      if (active) setError('read');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isOpen, currentRtName, owner]);

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(t('Remove this saved genealogy from the Vault?', 'ଏହି ବଂଶାବଳୀକୁ ଭଣ୍ଡାରରୁ ହଟାଇବେ କି?'))) return;
    try {
      await deleteSavedGenealogy(id);
      setSelectedRecord(previous => previous?.id === id ? null : previous);
      // Families merged into a deleted family come back into the Vault, so read it again.
      await reload().catch(() => setGenealogies(previous => previous.filter(record => record.id !== id)));
    } catch {
      setError('delete');
    }
  };

  const reviewIds = useMemo(() => getVaultReviewIds(genealogies), [genealogies]);
  const duplicateGroups = useMemo(() => getPossibleDuplicateGroups(genealogies), [genealogies]);
  const nameOf = (id?: string) => genealogies.find(record => record.id === id)?.rtName ?? t('another family', 'ଅନ୍ୟ ଏକ ପରିବାର');

  const reload = async () => {
    const [data, hidden] = await Promise.all([getAllSavedGenealogies(), getMergedGenealogies()]);
    setGenealogies(data);
    setMerged(hidden);
    setSelectedRecord(previous => data.find(record => record.id === previous?.id) ?? null);
  };

  const handleMerge = async (group: SavedRtGenealogy[], keepId: string) => {
    const keep = group.find(record => record.id === keepId);
    const others = group.filter(record => record.id !== keepId);
    if (!keep || !others.length) return;
    if (!window.confirm(t(
      `Keep the family of ${keep.rtName} (${keep.totalHeirsCount} heirs) and hide ${others.length} other ${others.length === 1 ? 'copy' : 'copies'}?\n\nCases that used the hidden copies will save into the kept family. Nothing is deleted, and you can undo this.`,
      `${keep.rtName}ଙ୍କ ପରିବାର (${keep.totalHeirsCount} ଉତ୍ତରାଧିକାରୀ) ରଖି ଅନ୍ୟ ${others.length}ଟି ପ୍ରତିଲିପି ଲୁଚାଇବେ କି?\n\nଲୁଚାଯାଇଥିବା ପ୍ରତିଲିପି ବ୍ୟବହାର କରୁଥିବା ମାମଲା ରଖାଯାଇଥିବା ପରିବାରରେ ସଂରକ୍ଷିତ ହେବ। କିଛି ବିଲୋପ ହେବ ନାହିଁ, ଏବଂ ଏହାକୁ ପୂର୍ବାବସ୍ଥାକୁ ଫେରାଇହେବ।`,
    ))) return;
    setBusy(true);
    setNotice('');
    try {
      await mergeGenealogies(keepId, others.map(record => record.id));
      await reload();
      setNotice(t(`Merged ${others.length + 1} copies of ${keep.rtName} into one family.`, `${keep.rtName}ଙ୍କ ${others.length + 1}ଟି ପ୍ରତିଲିପି ଗୋଟିଏ ପରିବାରରେ ମିଶାଗଲା।`));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t('Could not merge these families.', 'ଏହି ପରିବାରଗୁଡ଼ିକୁ ମିଶାଇହେଲା ନାହିଁ।'));
    } finally {
      setBusy(false);
    }
  };

  const handleUndoMerge = async (record: SavedRtGenealogy) => {
    setBusy(true);
    setNotice('');
    try {
      await undoGenealogyMerge(record.id);
      await reload();
      setNotice(t(`The family of ${record.rtName} is back in the Vault.`, `${record.rtName}ଙ୍କ ପରିବାର ଭଣ୍ଡାରକୁ ଫେରିଲା।`));
    } catch (err) {
      setNotice(err instanceof Error ? err.message : t('Could not undo this merge.', 'ଏହି ମିଶ୍ରଣକୁ ପୂର୍ବାବସ୍ଥାକୁ ଫେରାଇହେଲା ନାହିଁ।'));
    } finally {
      setBusy(false);
    }
  };

  const errorMessage = error === 'read' ? t('Could not read the family Vault.', 'ବଂଶାବଳୀ ଭଣ୍ଡାର ଖୋଲିହେଲା ନାହିଁ।')
    : error === 'delete' ? t('Could not remove this family.', 'ଏହି ବଂଶାବଳୀକୁ ହଟାଇହେଲା ନାହିଁ।') : '';
  const filteredGenealogies = genealogies.filter((g) => {
    if (reviewOnly && !reviewIds.has(g.id)) return false;
    const q = normalizeRtName(searchQuery);
    if (!q) return true;
    return (
      normalizeRtName(g.rtName).includes(q) ||
      normalizeRtName(g.rtFatherOrHusbandName).includes(q) ||
      (g.mouza || '').toLowerCase().includes(q) ||
      (g.village || '').toLowerCase().includes(q) ||
      (g.tahasil || '').toLowerCase().includes(q) ||
      g.heirs.some((h) => (h.name || '').toLowerCase().includes(q))
    );
  });

  if (!isOpen) return null;
  if (loadedOwner !== owner) return <div role="dialog" aria-label={title} className="fixed inset-0 z-50 grid place-items-center bg-slate-900/60">
    <div className="rounded-lg bg-white p-4">
      <p role="status">{errorMessage || t('Loading the family Vault…', 'ବଂଶାବଳୀ ଭଣ୍ଡାର ଖୋଲାଯାଉଛି…')}</p>
      <button type="button" className="mt-2 text-indigo-800 underline" onClick={onClose}>{close}</button>
    </div>
  </div>;

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        {errorMessage && <p role="status" className="p-2 text-sm text-rose-800">{errorMessage}</p>}
        {notice && <p role="status" className="p-2 text-sm text-indigo-900 bg-indigo-50">{notice}</p>}
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-gradient-to-r from-slate-900 to-indigo-950 text-white">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-bold shadow-md">
              <Users className="w-5 h-5" />
            </div>
            <h3 className="font-bold text-lg leading-snug">{title}</h3>
          </div>

          <button
            onClick={onClose}
            aria-label={close}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body: Left List + Right Detail Preview */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          {/* Left Panel: Search & List */}
          <div className="w-full md:w-5/12 border-r border-slate-200 flex flex-col bg-slate-50">
            {/* Search Input */}
            <div className="p-3 border-b border-slate-200 bg-white">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label={t('Search the Vault', 'ଭଣ୍ଡାରରେ ଖୋଜନ୍ତୁ')}
                  placeholder={t('Search tenant, relative, or heir', 'ରୟତ, ପିତା/ସ୍ୱାମୀ କିମ୍ବା ଉତ୍ତରାଧିକାରୀ ଖୋଜନ୍ତୁ')}
                  className="w-full pl-9 pr-8 py-2 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-700">
                <span>{filteredGenealogies.length} {t('records', 'ରେକର୍ଡ')}</span>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={reviewOnly} onChange={event => {
                    setReviewOnly(event.target.checked);
                    setSelectedRecord(null);
                  }} />
                  {t('Needs review', 'ଯାଞ୍ଚ ଆବଶ୍ୟକ')} ({reviewIds.size})
                </label>
                <button type="button" aria-pressed={duplicatesView}
                  className={`rounded-lg border px-2 py-0.5 font-semibold ${duplicatesView ? 'border-amber-600 bg-amber-100 text-amber-950' : 'border-slate-300 bg-white text-slate-800'}`}
                  onClick={() => { setDuplicatesView(value => !value); setSelectedRecord(null); }}>
                  {t('Possible duplicates', 'ସମ୍ଭାବ୍ୟ ଦ୍ୱିତୀୟ ପ୍ରତିଲିପି')} ({duplicateGroups.length})
                </button>
              </div>
              {reviewOnly && <p className="mt-2 text-xs text-slate-600">{t(
                'Compare the source case, location and heirs before choosing a record.',
                'ରେକର୍ଡ ବାଛିବା ପୂର୍ବରୁ ମୂଳ ମାମଲା, ସ୍ଥାନ ଓ ଉତ୍ତରାଧିକାରୀଙ୍କ ତଥ୍ୟ ତୁଳନା କରନ୍ତୁ।'
              )}</p>}
            </div>

            {/* List View */}
            {duplicatesView ? (
              <div className="flex-1 overflow-y-auto p-2 space-y-3">
                <p className="px-1 text-xs text-slate-700">{t(
                  'Families with the same RT name, father/husband name and mouza. Tap a family to see its heirs, choose the one to keep, then merge. Hidden copies are not deleted.',
                  'ସମାନ ରୟତ ନାମ, ପିତା/ସ୍ୱାମୀ ନାମ ଓ ମୌଜା ଥିବା ପରିବାର। ଉତ୍ତରାଧିକାରୀ ଦେଖିବାକୁ ପରିବାର ଉପରେ ଟାପ୍ କରନ୍ତୁ, ରଖିବାକୁ ଥିବାଟି ବାଛନ୍ତୁ, ତାପରେ ମିଶାନ୍ତୁ। ଲୁଚାଯାଇଥିବା ପ୍ରତିଲିପି ବିଲୋପ ହୁଏ ନାହିଁ।'
                )}</p>
                {duplicateGroups.length === 0 && <p className="p-6 text-center text-xs font-semibold text-slate-500">
                  {t('No possible duplicates found.', 'କୌଣସି ସମ୍ଭାବ୍ୟ ଦ୍ୱିତୀୟ ପ୍ରତିଲିପି ମିଳିଲା ନାହିଁ।')}
                </p>}
                {duplicateGroups.map(group => {
                  const groupKey = group.map(record => record.id).join('|');
                  const keepId = keepChoice[groupKey] ?? group[0].id;
                  return (
                    <fieldset key={groupKey} className="rounded-xl border border-amber-300 bg-white p-2.5">
                      <legend className="px-1 text-xs font-bold text-slate-900">
                        {group[0].rtName} · {group[0].rtFatherOrHusbandName || '---'}{(group[0].mouza || group[0].village) && ` · ${group[0].mouza || group[0].village}`}
                        <span className="ml-1 font-normal text-slate-600">({group.length} {t('copies', 'ପ୍ରତିଲିପି')})</span>
                      </legend>
                      <div className="space-y-1">
                        {group.map(record => (
                          <div key={record.id} className={`flex items-start gap-2 rounded-lg border p-2 text-xs ${selectedRecord?.id === record.id ? 'border-indigo-500 bg-indigo-50/80' : 'border-slate-200'}`}>
                            <input type="radio" className="mt-0.5" name={`keep-${groupKey}`} checked={keepId === record.id}
                              aria-label={t(`Keep this copy (${record.totalHeirsCount} heirs)`, `ଏହି ପ୍ରତିଲିପି ରଖନ୍ତୁ (${record.totalHeirsCount} ଉତ୍ତରାଧିକାରୀ)`)}
                              onChange={() => setKeepChoice(previous => ({ ...previous, [groupKey]: record.id }))} />
                            <button type="button" className="flex-1 text-left" onClick={() => setSelectedRecord(record)}>
                              <span className="font-semibold text-slate-900">{record.totalHeirsCount} {t('heirs', 'ଉତ୍ତରାଧିକାରୀ')} ({record.livingHeirsCount} {t('living', 'ଜୀବିତ')})</span>
                              <span className="block text-[11px] text-slate-600">
                                {record.sourceModule}{record.sourceCaseId && ` · ${t('Case', 'ମାମଲା')} ${record.sourceCaseId}`}
                                {' · '}{t('Updated', 'ଅଦ୍ୟତନ')} {new Date(record.updatedAt).toLocaleDateString(or ? 'or-IN' : 'en-IN')}
                              </span>
                              <span className="block truncate text-[11px] text-slate-500">{record.heirs.map(heir => heir.name).join(', ')}</span>
                            </button>
                          </div>
                        ))}
                      </div>
                      <button type="button" disabled={busy} onClick={() => void handleMerge(group, keepId)}
                        className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50">
                        <Merge className="h-3.5 w-3.5" />
                        {t('Keep selected, merge the others', 'ବଛାଯାଇଥିବାଟି ରଖି ଅନ୍ୟଗୁଡ଼ିକ ମିଶାନ୍ତୁ')}
                      </button>
                    </fieldset>
                  );
                })}
                {merged.length > 0 && <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                  <h4 className="text-xs font-bold text-slate-900">{t('Merged families', 'ମିଶାଯାଇଥିବା ପରିବାର')} ({merged.length})</h4>
                  <ul className="mt-1 space-y-1">
                    {merged.map(record => (
                      <li key={record.id} className="flex items-center justify-between gap-2 text-xs text-slate-700">
                        <span>
                          {record.rtName} · {record.totalHeirsCount} {t('heirs', 'ଉତ୍ତରାଧିକାରୀ')} → {t('merged into', 'ମିଶାଯାଇଛି')} {nameOf(record.mergedInto)}
                          {record.mergedAt && ` · ${new Date(record.mergedAt).toLocaleDateString(or ? 'or-IN' : 'en-IN')}`}
                        </span>
                        <button type="button" disabled={busy} onClick={() => void handleUndoMerge(record)}
                          className="inline-flex shrink-0 items-center gap-1 text-indigo-800 underline disabled:opacity-50">
                          <Undo2 className="h-3 w-3" /> {t('Undo', 'ପୂର୍ବାବସ୍ଥା')}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>}
              </div>
            ) : (
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {loading ? (
                <div className="p-8 text-center text-xs text-slate-400">{t('Loading saved trees…', 'ସଂରକ୍ଷିତ ବଂଶାବଳୀ ଖୋଲାଯାଉଛି…')}</div>
              ) : filteredGenealogies.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <GitBranch className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-xs text-slate-500 font-semibold">{t('No matching records', 'ମେଳ ଖାଉଥିବା ରେକର୍ଡ ମିଳିଲା ନାହିଁ')}</p>
                </div>
              ) : (
                filteredGenealogies.map((rec) => {
                  const isSelected = selectedRecord?.id === rec.id;
                  return (
                    <div
                      key={rec.id}
                      onClick={() => setSelectedRecord(rec)}
                      className={`p-3 rounded-xl cursor-pointer border transition text-left relative ${
                        isSelected
                          ? 'bg-indigo-50/80 border-indigo-500 shadow-xs'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/80'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <h4 className="font-bold text-xs sm:text-sm text-slate-900 leading-tight">
                            {rec.rtName}
                          </h4>
                          <p className="text-[11px] text-slate-600">
                            ପିତା/ସ୍ୱାମୀ: {rec.rtFatherOrHusbandName || '---'}
                          </p>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            rec.sourceModule === 'PPAS'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {rec.sourceModule}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 mt-2 text-[10px] text-slate-500 font-medium">
                        <span className="flex items-center gap-1">
                          <Users className="w-3 h-3 text-indigo-500" />
                          {rec.totalHeirsCount} {t('heirs', 'ଉତ୍ତରାଧିକାରୀ')} ({rec.livingHeirsCount} {t('living', 'ଜୀବିତ')})
                        </span>
                        {rec.mouza && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            {rec.mouza}
                          </span>
                        )}
                      </div>

                      {reviewIds.has(rec.id) && <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 text-xs text-amber-900">
                        {t('Needs review', 'ଯାଞ୍ଚ ଆବଶ୍ୟକ')}
                      </span>}
                      <button
                        onClick={(e) => handleDelete(rec.id, e)}
                        className="absolute right-2 bottom-2 p-1.5 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition"
                        title={t('Remove from Vault', 'ଭଣ୍ଡାରରୁ ହଟାନ୍ତୁ')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            )}
          </div>

          {/* Right Panel: Selected Record Preview & Quick Import */}
          <div className="w-full md:w-7/12 flex flex-col bg-white overflow-hidden">
            {selectedRecord ? (
              <div className="flex-1 flex flex-col h-full overflow-hidden">
                {/* Preview Header */}
                <div className="p-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-base text-slate-900">
                        {selectedRecord.rtName}
                      </h4>
                      <span className="px-2 py-0.5 bg-slate-200 text-slate-800 text-[10px] font-bold rounded">
                        [ମୃତ ଖାତା ରୟତ]
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      ପିତା / ସ୍ୱାମୀ: <strong>{selectedRecord.rtFatherOrHusbandName || '---'}</strong>
                      {selectedRecord.mouza && ` · ${t('Mouza', 'ମୌଜା')} ${selectedRecord.mouza}`}
                      {selectedRecord.tahasil && ` · ${t('Tahasil', 'ତହସିଲ')} ${selectedRecord.tahasil}`}
                    </p>
                    <p className="mt-1 break-all text-xs text-slate-600">
                      {t('Source', 'ଉତ୍ସ')} · {selectedRecord.sourceModule}
                      {selectedRecord.sourceCaseId && ` · ${t('Case', 'ମାମଲା')} ${selectedRecord.sourceCaseId}`}
                      {selectedRecord.sourceTenantId && ` · ${t('Tenant', 'ରୟତ')} ${selectedRecord.sourceTenantId}`}
                    </p>
                    {(Boolean(selectedRecord.sources && selectedRecord.sources.length > 1) || Boolean(selectedRecord.mergedFrom?.length)) && <p className="text-xs text-slate-600">
                      {selectedRecord.sources && selectedRecord.sources.length > 1 && t(`Used in ${selectedRecord.sources.length} cases`, `${selectedRecord.sources.length}ଟି ମାମଲାରେ ବ୍ୟବହୃତ`)}
                      {selectedRecord.sources && selectedRecord.sources.length > 1 && Boolean(selectedRecord.mergedFrom?.length) && ' · '}
                      {Boolean(selectedRecord.mergedFrom?.length) && t(`${selectedRecord.mergedFrom!.length} duplicate ${selectedRecord.mergedFrom!.length === 1 ? 'copy' : 'copies'} merged in`, `${selectedRecord.mergedFrom!.length}ଟି ପ୍ରତିଲିପି ମିଶାଯାଇଛି`)}
                    </p>}
                  </div>

                  {onSelectGenealogy && (
                    <button
                      onClick={() => {
                        onSelectGenealogy(selectedRecord);
                        onClose();
                      }}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-1.5 transition active:scale-95 shrink-0"
                    >
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>{t('Use this family tree', 'ଏହି ବଂଶାବଳୀ ବ୍ୟବହାର କରନ୍ତୁ')}</span>
                    </button>
                  )}
                </div>

                {/* Heir List Details */}
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                      {t('Family members', 'ପରିବାର ସଦସ୍ୟ')} ({selectedRecord.heirs.length})
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {t('Updated', 'ଅଦ୍ୟତନ')} {new Date(selectedRecord.updatedAt).toLocaleDateString(or ? 'or-IN' : 'en-IN')}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {selectedRecord.heirs.map((heir, idx) => {
                      const parentHeir = heir.parentHeirId
                        ? selectedRecord.heirs.find((p) => p.id === heir.parentHeirId)
                        : null;

                      return (
                        <div
                          key={heir.id || idx}
                          className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                            heir.isDeceased
                              ? 'bg-slate-100/90 border-slate-300 text-slate-600'
                              : 'bg-white border-slate-200 text-slate-900 shadow-2xs'
                          }`}
                        >
                          <div className="flex items-center space-x-2.5">
                            <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <div>
                              <div className="font-bold flex items-center gap-1.5">
                                <span>{heir.name}</span>
                                {heir.isDeceased ? (
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-100 text-rose-800 border border-rose-200">
                                    {t('Deceased', 'ମୃତ')}
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                    {t('Living', 'ଜୀବିତ')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {t('Relationship', 'ସମ୍ପର୍କ')} · <strong className="text-slate-700">{heir.relationship}</strong>
                                {parentHeir && (
                                  <span className="text-indigo-600 font-semibold ml-1">
                                    ({t('through', 'ଶାଖା')} {parentHeir.name})
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="text-right text-[11px] text-slate-500">
                            {heir.phone && <span className="block font-mono">📱 {heir.phone}</span>}
                            {heir.address && (
                              <span className="block text-[10px] text-slate-400 truncate max-w-[180px]">
                                {heir.address}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
                <Users className="w-12 h-12 text-slate-200 mb-2" />
                <p className="text-xs font-semibold text-slate-500">{t('Select a record to compare the family details', 'ପରିବାର ତଥ୍ୟ ତୁଳନା ପାଇଁ ଏକ ରେକର୍ଡ ବାଛନ୍ତୁ')}</p>

              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end text-xs text-slate-500">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold rounded-lg transition"
          >
            {close}
          </button>
        </div>
      </div>
    </div>
  );
};
