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

## Pending work agreed on 5 December 2026

Implementation of these items follows review and approval of each workflow.

1. **Work Desk and Google Calendar.** Connect the Google account used to sign
   into RI Field Report through a separate Calendar consent prompt. Start with an
   opt-in sync of selected scheduled work and deadlines to a dedicated calendar.
   Store Google event IDs so edits and retries update the same event. Use
   Asia/Kolkata for local dates and reminders. Keep Work Desk as the source of
   completion status. Keep citizen names, phone numbers and case documents out of
   Google event details by default. Leave the in-app calendar usable when Google
   authorization is unavailable.
2. **Google Tasks feasibility.** Evaluate Google Tasks for optional sync of
   Work Desk to-dos, using its own consent scope and task IDs. Check how due
   dates, completion and reopening map to Work Desk. Keep timed reminders in
   Calendar where needed. Start with one-way sync to avoid conflicting edits.
3. **LRMS Mutation consent form (Sahamati Patra).** Add a separate printable
   consent form when one recorded co-sharer executes the deed and other recorded
   tenants remain. Reuse the reviewed tenant list and land schedule, identify the
   executing seller, and provide signature space for each consenting co-sharer.
   Preserve consent status as a separate case finding. Review the official
   wording and layout before implementation. Use the shared HTML preview and
   Print / Save as PDF flow.
4. **eDistrict Certificate Forwarding.** Add a separate workspace for editable,
   copy-ready online forwarding drafts. Start by reviewing a real portal
   extract and a sample draft for the first certificate type. Capture the
   application reference and confirmed enquiry findings. Reuse the existing
   Bhulekh lookup for certificate types that require land particulars.
5. **Work Desk grievance intake.** Add a citizen mobile field and a village
   dropdown populated from the signed-in RI's configured jurisdiction. Store
   the selected village ID and display name. Keep older grievances readable
   when these fields are absent and confirm which fields should be mandatory
   before implementation.

### Earlier items still open

- Finish the sitewide Odia interface and document-mode audit. Check remaining
  labels, official names, font shaping, pagination and signature placement in
  the HTML preview and printed PDFs.
- Review legacy work history coverage and add the planned Work Desk register
  export. Confirm how older cases without reliable completion evidence should
  appear. Existing case history already covers supported source workspaces.
- Evaluate email reminders separately from Google Calendar reminders. Direct
  Google Drive filing is in use, so scheduled PDF backups are deferred.
- Offline reading, drafts and conflict resolution remain deferred while the
  portal operates online.

## Revenue Work account link rollout

The calendar uses its existing Firebase project for personal events. The new
`revenueCalendar` HTTP function runs in `osrfoa-b23ae` and verifies calendar ID
tokens from `odisha-calendar-staging` independently of RI Field Report tokens.
Account linking requires both sign-ins and explicit approval of a short-lived
request. The endpoint reads the current Work Desk records on demand and returns
only the calendar display title, event kind, dates, and completion state.
The web calendar refreshes while visible and on focus. No companion window or
replicated event records are needed.

Deploy the function before publishing either updated front end:

```sh
npx -y --package=node@22 --package=firebase-tools@latest \
  -c 'firebase deploy --only functions:revenueCalendar --project osrfoa-b23ae'
```

Verify that signed-out calls return 401, then test the account-link flow with
two authorized accounts and different emails. Verify unlinking and edits with
the link page closed. The mobile app can reuse the same authenticated endpoint
with its Odisha Calendar ID token. Verify its source and app-return link before
publishing an app update.

## Workspace activity in Work Desk

- Current priority: Disaster / House Damage. In the Damage Register, save the
  verification completion date on the individual record. Work Done uses that
  date and links back to the record. Existing cases can be dated from the
  register when the actual completion date is known.
- G Form entries already appear in Work Desk by report date. The Revenue Work
  feed changes for G Form and House Damage require the Firebase function deploy.
- Defer Farmer Verification / PPAS, LRMS Mutation, and eDistrict Certificate
  Forwarding activity integration.

## Work to do · 10 December 2026

- **Dispatch → Compose → Paste full letter.** Remove manual letter-type
  selection from the pasted-letter tab. Keep this item for later review.
- **Genealogy Vault duplicate saves.** Save each verified family once. When
  another case reuses an existing Vault entry, keep the link to that entry and
  skip creating a duplicate. Check the existing case and family links before
  saving. Use verified identity details to distinguish families with the same
  name. Review existing duplicates separately before merging any records.

## Dispatch storage and signing · for discussion

- Remove the portal signature panel and saved-signature application after review.
  The portal assigns numbers and dates, and officers sign the printed copies by hand.
- Replace new Google Drive uploads with private cloud storage for the project.
  Compare Firebase and Supabase free-plan storage, bandwidth, and download limits
  against the expected PDF volume before choosing. Review access controls and the
  treatment of existing Drive archives as part of the migration plan.
- Add an annual backup option for the dispatch register and associated PDFs.
  Review the export format, verification, and restore process before implementation.
