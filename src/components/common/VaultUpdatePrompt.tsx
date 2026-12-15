import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { SavedRtGenealogy } from '../../types';
import { getVaultFamily } from '../../services/rtGenealogyRegistryService';
import { hasVaultUpdate, vaultChanges } from '../../utils/vaultUpdate';
import type { toPerson } from '../../utils/person';

type Heir = Parameters<typeof toPerson>[0];

const keptKey = (caseId: string, familyId: string) => `vault-kept:${caseId}:${familyId}`;

/**
 * "Vault has newer details — update?" for one family of a case. On open it reads that one family from the
 * Vault (the linked one, else the one this case saves to) and asks only when the Vault is newer than what the
 * case last matched and has details the case lacks. Update copies them in; Keep as is stops asking for that
 * version. Nothing changes without the RI's choice.
 */
export function VaultUpdatePrompt({ caseId, familyId, fallbackFamilyId, revision, caseUpdatedAt, heirs, asOf, onUpdate }: {
  caseId: string;
  /** The linked Vault family (vaultFamilyId). */
  familyId?: string;
  /** The family this case section saves to, when it has no link. */
  fallbackFamilyId?: string;
  /** vaultFamilyRevision: the version the case last matched. */
  revision?: number;
  caseUpdatedAt?: string;
  heirs: Heir[];
  asOf?: string;
  onUpdate: (saved: SavedRtGenealogy) => void;
}) {
  const [saved, setSaved] = useState<SavedRtGenealogy | null>(null);
  const [hidden, setHidden] = useState(false);
  const id = familyId || fallbackFamilyId;

  useEffect(() => {
    setSaved(null);
    setHidden(false);
    if (!id || !caseId) return;
    let live = true;
    getVaultFamily(id).then(record => { if (live) setSaved(record); })
      .catch(err => console.warn('Could not check the Vault for newer details:', err));
    return () => { live = false; };
  }, [id, caseId]);

  const changes = useMemo(() => saved ? vaultChanges(heirs, saved, asOf) : [], [saved, heirs, asOf]);
  if (!saved || hidden || !hasVaultUpdate(changes)) return null;
  const version = saved.revision ?? 1;
  const kept = Number(localStorage.getItem(keptKey(caseId, saved.id)) || 0);
  const newer = revision !== undefined ? version > revision
    : !caseUpdatedAt || (saved.updatedAt || '') > caseUpdatedAt;
  if (!newer || kept >= version) return null;

  const filled = changes.filter(change => change.kind !== 'missing');
  const missing = changes.filter(change => change.kind === 'missing');
  return <section role="region" aria-label="Vault has newer details" data-vault-update
    className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950">
    <p className="flex items-center gap-1.5 font-bold">
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      The RT Vault has newer details for this family. Update this case? (ଭଣ୍ଡାରରେ ନୂଆ ବିବରଣୀ ଅଛି)
    </p>
    <ul className="space-y-1">
      {filled.map((change, index) => <li key={index}>
        {change.kind === 'new' ? <><strong>New member:</strong> {change.name}</>
          : change.kind === 'changed' ? <><strong>{change.name}:</strong> {change.details.map(detail =>
            `${detail.label} ${detail.from ? `${detail.from} → ` : ''}${detail.to}`).join('; ')}</> : null}
      </li>)}
    </ul>
    {missing.length > 0 && <p className="text-indigo-800">
      Only in this case (kept): {missing.map(change => change.name).join(', ')}
    </p>}
    <p className="text-indigo-800">Nobody is removed. Applicant and contact choices stay. Reports already issued stay as they were.
      Keep as is: this case keeps its own details, and saving it leaves the Vault family unchanged.</p>
    <div className="flex flex-wrap gap-2 font-semibold">
      <button type="button" className="rounded-lg bg-indigo-700 px-3 py-1.5 text-white hover:bg-indigo-800"
        onClick={() => { onUpdate(saved); setHidden(true); }}>Update this case (ଅଦ୍ୟତନ)</button>
      <button type="button" className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 hover:bg-indigo-100"
        onClick={() => {
          try { localStorage.setItem(keptKey(caseId, saved.id), String(version)); } catch { /* the notice may show again */ }
          setHidden(true);
        }}>Keep as is (ଯେପରି ଅଛି)</button>
    </div>
  </section>;
}
