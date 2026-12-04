# RI Field Report development plan

Use signed-in RI jurisdiction, one shared family Vault, and official Bhulekh land
records across the portal. Use BhuNaksha to establish circle-to-village membership
and to find the khata when a lookup starts with a plot number. Bhulekh supplies
recorded particulars. Keep the recorded area and field-measured occupied area
separate. Keep the 30-day, account-specific RoR cache with dates and refresh.

## Column 2 / Khana-2
- Camp Mode prepares Annexure II for data collection and tracks entry into the
  official Column 2 portal.
- Offline Correction Mode preserves the existing Khana-2 heir entry, automatic
  family tree, application, enquiry, report and Annexure III workflow.
- Continue a camp case as a linked offline correction. Preserve the original
  camp record and its Annexure II. Camp prints Annexure II with genealogy and signatures. The Offline Correction dossier includes Annexure III after the cover letter, followed by genealogy, application, enquiry report and self-declaration.

## Shared family editor and Vault
- Keep Legal Heir Enquiry and PPAS separate. All three workspaces use the existing
  Khana-2 heir-entry and automatic-tree behavior as the model.
- A verified save in any workspace can establish a family, even before a khata is
  known. Link cases deliberately. Do not merge on a name alone. Review competing
  Vault revisions. Issued reports retain their own snapshots.
- Column 2 can reuse a family and separately import reviewed PPAS particulars,
  with the PPAS source and date. Retain report-specific findings and calculations
  within the case.
- Verify both directions between Legal Heir and Column 2, and PPAS to Column 2
  with Annexure II. Test multiple recorded tenants and deceased branches.

## Access, signatures, Odia, and offline
- Scope the Vault and RI signatures to the signed-in account. The one-time
  legacy and saved-case imports were retired after migration.
- Manage English and Odia RI signatures in Profile Settings. Choose by document
  language, preview and confirm before applying. Keep issued signatures intact.
- Complete the Odia interface; support Odia and English input, normalized digit
  processing and original official names. Keep report language independent.
- Offline reading, drafts, and conflict resolution are deferred. Use the portal online for this phase.

## Current rollout
The jurisdiction pilot, Bhulekh lookups, shared signatures for Dispatch, G Form
and Column 2, account-scoped Vault storage, and PPAS case import are implemented.
Unified workspace navigation and a linked Camp-to-Offline handoff are live. New handoffs carry the original Camp case and tenant IDs so both workflows reuse one Vault entry. Older entries without explicit source links are preserved for review.
Completed Khana-2, Column 2, PPAS, and Legal Heir case flows now populate
missing Vault entries automatically. Existing entries are preserved. The first shared heir-editor increment aligns direct-heir and deceased-branch controls across the four existing editors. Khana-2 and Legal Heir use cycle-safe branch selection. Shared inputs now handle names across all four editors, with Odia digit support for the existing heir mobile and age fields. All four editors share a bilingual relationship selector and preserve each workflow’s existing saved values. The document-mode audit,
and full Odia/offline support are pending.

Completed Offline Correction dossiers and Legal Heir Enquiry reports use profile signatures and the single annual Dispatch Register series. Case issuance archives the PDF and number together. Legal Heir’s online application reference is optional.

The Vault highlights potential duplicate records for manual comparison. The Vault and dashboard workspace cards follow the interface language.

## Work Desk and OneDrive rollout

Agreed on 4 December 2026. Implement one step at a time.

1. Work Desk under the existing sign-in. Start with shared calendar, manual tasks, in-app deadlines and citizen grievances. Evaluate the existing separate calendar when its source is available. Keep scheduled, due, and completed dates distinct.
2. Connect work history to issued Legal Heir enquiries, completed Column 2 camps and completed Khana-2 corrections. Use stable source IDs and recorded completion evidence. An overdue date never completes an item. Link Annexure III and follow-up work separately.
3. Pilot private OneDrive filing for incoming letters and outgoing PDFs, keeping Firebase as the index and annual dispatch counter. Preview and rename incoming PDFs, add follow-ups, and match references by sender/date when ambiguous. Keep the incoming link internal. Retry a failed upload under the same dispatch number. Existing archives remain accessible.
4. Verify older work history and add a manual register export. Skip scheduled PDF backups if direct OneDrive filing works. Consider email reminders separately.

### OneDrive incoming-letter pilot setup

Register a Microsoft Entra application that supports the Microsoft account you will use. Add `https://revenue.shopodisha.in/onedrive-auth.html` as a **Single-page application** redirect URI and grant Microsoft Graph delegated `Files.ReadWrite.AppFolder`. Set the public application (client) ID as the repository Actions variable `VITE_ONEDRIVE_CLIENT_ID` and rerun GitHub Pages. The SPA uses MSAL popup authentication with no client secret. To resume a pending upload, select the same Microsoft account and the original PDF.

### Google Drive incoming-letter pilot

Google Drive replaces OneDrive for new incoming letters during the pilot. Connect from **Work Desk → Incoming Letters** and use the same Google account as RI Field Report. The Firebase Google provider requests the per-file `drive.file` scope in a reauthentication popup. Enable **Google Drive API** in the Firebase project's associated Google Cloud project (`osrfoa-b23ae`). If the Google OAuth consent screen is in Testing, add the pilot account as a test user if prompted. The app creates a private folder in My Drive and stores only the incoming index and file link in Firestore. Existing OneDrive links remain readable. Outgoing dispatch storage and incoming-reference matching are separate rollout steps.

New letters issued or numbered in Dispatch use the private **RI Field Report - Dispatch Letters** Drive folder. The dispatch transaction reserves the annual number and temporarily stages the PDF for retries. The app removes the temporary PDF parts only after recording the confirmed Drive file link. Existing archives remain accessible. Incoming-reference links are internal register metadata and are excluded from the outgoing letter.
