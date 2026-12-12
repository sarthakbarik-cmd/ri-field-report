import { useCallback } from 'react';
import { odiaProfileLabels } from '../../utils/profileOdia';
import type { LegalHeirEnquiryCase } from '../../types';
import type { CaseDispatchKind, DispatchEntry, LetterDraft } from '../../services/dispatchRegister';
import { getRIProfile } from '../../utils/storage';
import { ReportPreviewAction } from './ReportPreviewAction';

/** What a report needs to know about its Dispatch issue: the entry, to show its number on screen. */
export type CaseReportPreview = { issued?: DispatchEntry; report?: LegalHeirEnquiryCase };

/**
 * Khana-2 and Legal Heir reports: issued with the next Dispatch number as a saved page, addressed to the
 * Tahasildar, and locked until revised. Signed in ink on the printed copy.
 */
export function CaseDispatchPanel({ kind, caseId, targetId, draft, language, blocked, beforeIssue, onHtmlPreview }: {
  kind: CaseDispatchKind;
  caseId: string;
  targetId: string;
  draft: LetterDraft;
  language: 'en' | 'or';
  blocked?: string;
  beforeIssue?: () => Promise<void>;
  /** Kept for callers; the report data itself is no longer stored at issue. */
  legalReport?: LegalHeirEnquiryCase;
  onHtmlPreview?: (value: CaseReportPreview) => void;
}) {
  const profile = getRIProfile();
  const recipient = profile.tahasil?.trim()
    ? draft.language === 'or' ? `ମାନନୀୟ ଶ୍ରୀଯୁକ୍ତ ତହସିଲଦାର, ${odiaProfileLabels(profile).tahasil}` : `The Tahasildar, ${profile.tahasil.trim()}`
    : draft.recipient;
  const onEntry = useCallback((entry: DispatchEntry | undefined) => onHtmlPreview?.({ issued: entry }), [onHtmlPreview]);
  return <div className="print:hidden">
    <ReportPreviewAction targetId={targetId} language={language} workspace={kind} caseId={caseId} subject={draft.subject}
      letter={{ type: draft.type, recipient, reference: draft.reference }} blocked={blocked} beforeIssue={beforeIssue} onEntry={onEntry} />
  </div>;
}
