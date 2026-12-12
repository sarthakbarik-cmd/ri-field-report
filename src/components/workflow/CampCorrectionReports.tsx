import { useEffect, useMemo, useRef, useState } from 'react';
import type { CaseData, Column2CampRecord } from '../../types';
import { useAuth } from '../../lib/AuthContext';
import { useIssuedReport } from '../common/ReportPreviewAction';
import { Step6ReviewReport } from './Step6ReviewReport';
import { buildCampCorrection, campDifferences, caseIntoRecord } from '../../utils/campCorrection';
import { fetchColumn2Record, saveCloudColumn2CampRecord } from '../../services/cloudSyncService';
import { saveFamiliesFromCompletedCase } from '../../services/saveCaseFamilies';

/** Compares two cases as saved (key order and undefined values ignored; updatedAt left out). */
function sameCase(a: CaseData, b: CaseData) {
  const stable = (value: unknown): unknown => Array.isArray(value) ? value.map(stable)
    : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value as object).sort()
      .filter(key => key !== 'updatedAt' && (value as Record<string, unknown>)[key] !== undefined)
      .map(key => [key, stable((value as Record<string, unknown>)[key])])) : value;
  return JSON.stringify(stable(JSON.parse(JSON.stringify(a)))) === JSON.stringify(stable(JSON.parse(JSON.stringify(b))));
}

/**
 * The offline correction reports of a Column 2 record. Until the case is issued (or while a revision is open)
 * the case is rebuilt from the record, so Annexure-II, Annexure-III and the other reports always agree with it.
 */
export function CampCorrectionReports({ caseData, language, onSave, onEditInColumn2 }: {
  caseData: CaseData;
  language: 'en' | 'or';
  onSave: (updated: CaseData) => Promise<boolean>;
  onEditInColumn2: (record: Column2CampRecord) => void;
}) {
  const { user } = useAuth();
  const uid = user?.uid;
  const recordId = caseData.sourceCampRecordId!;
  const { locked, loaded, entry } = useIssuedReport('offline-correction', caseData.id);
  const [record, setRecord] = useState<Column2CampRecord | null>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState('');
  const saving = useRef(false);

  useEffect(() => {
    if (!uid) return;
    let current = true;
    setRecord(undefined);
    fetchColumn2Record(uid, recordId).then(found => { if (current) setRecord(found ?? null); },
      reason => { if (current) setError(reason instanceof Error ? reason.message : 'Could not load the Column 2 record.'); });
    return () => { current = false; };
  }, [uid, recordId]);

  const editable = loaded && !locked;
  const differences = useMemo(() => record && editable && !caseData.campSyncedAt ? campDifferences(record, caseData) : [],
    [record, editable, caseData]);
  const needsChoice = differences.length > 0;

  // Rebuild from the record (until issued). Cases made before this change ask first if they differ.
  useEffect(() => {
    if (!record || !editable || needsChoice || saving.current) return;
    const built = buildCampCorrection(record, caseData);
    const next = caseData.campSyncedAt ? built : { ...built, campSyncedAt: new Date().toISOString() };
    if (sameCase(next, caseData)) return;
    saving.current = true;
    void onSave(next).finally(() => { saving.current = false; });
  }, [record, editable, needsChoice, caseData, onSave]);

  const settle = async (useCase: boolean) => {
    if (!uid || !record || busy) return;
    setBusy(true);
    setError('');
    try {
      let source = record;
      if (useCase) {
        source = { ...caseIntoRecord(caseData, record), updatedAt: new Date().toISOString() };
        await saveCloudColumn2CampRecord(uid, source);
        setRecord(source);
      }
      await onSave({ ...buildCampCorrection(source, caseData), campSyncedAt: new Date().toISOString() });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save the choice.');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p role="alert" className="mx-auto my-4 max-w-5xl rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900">{error}</p>;
  if (record === undefined || !loaded) return <p className="mx-auto my-4 max-w-5xl p-3 text-sm text-slate-600">Loading the Column 2 record…</p>;

  if (needsChoice && record) return <section role="dialog" aria-label="Choose which details to keep"
    className="mx-auto my-4 max-w-3xl space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950">
    <h2 className="text-lg font-bold">This offline case differs from its Annexure-II</h2>
    <p>Reports are now made from the Column 2 record. This case was edited separately before, and these details differ:</p>
    <ul className="list-disc pl-5">{differences.map(item => <li key={item}>{item}</li>)}</ul>
    <p>Choose which version to keep. The other is replaced; nothing else changes.</p>
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} className="rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50" onClick={() => void settle(false)}>
        Use Annexure-II (recommended)</button>
      <button type="button" disabled={busy} className="rounded-lg border border-amber-400 bg-white px-4 py-2 font-semibold disabled:opacity-50" onClick={() => void settle(true)}>
        Copy the offline case's version into Annexure-II</button>
      <button type="button" disabled={busy} className="rounded-lg border px-4 py-2" onClick={() => onEditInColumn2(record)}>Open Annexure-II first</button>
    </div>
  </section>;

  return <div>
    {completeError && <p role="alert" className="mx-auto mb-3 max-w-5xl p-2 text-sm text-rose-800">{completeError}</p>}
    {record === null && <p role="alert" className="mx-auto mb-3 max-w-5xl rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
      The Column 2 record of this case was deleted. The reports show the case as last saved.</p>}
    {entry && <p className="mx-auto mb-3 max-w-5xl rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 print:hidden">
      {locked ? `Issued as Dispatch No. ${entry.number}. The issued reports stay as they are; use Revise to change them.`
        : `Revision open for Dispatch No. ${entry.number}. The reports follow the Column 2 record; save the revision on the report.`}</p>}
    <Step6ReviewReport
      caseData={caseData}
      locked={locked}
      completing={completing}
      language={language}
      onEditStep={() => { if (record) onEditInColumn2(record); }}
      onEditInColumn2={record ? () => onEditInColumn2(record) : undefined}
      onCompleteCase={async () => {
        if (completing || !uid) return;
        setCompleting(true);
        const now = new Date().toISOString();
        const completed = { ...caseData, status: 'Completed' as const, completedAt: caseData.completedAt || now, verifiedAt: caseData.verifiedAt || now };
        try {
          if (await onSave(completed)) await saveFamiliesFromCompletedCase(uid, { kind: 'KHANA_2', data: completed });
        } catch {
          setCompleteError('Case saved. The family Vault could not sync. Complete the case again to retry.');
        } finally {
          setCompleting(false);
        }
      }}
    />
  </div>;
}
