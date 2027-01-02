# RI Field Report: plan

Last updated: 31 Dec 2026. Items are in the order we plan to build them.
We go one item at a time: finish one, then plan the next. Every plan lives in this file.
Tick `[x]` when an item is live on revenue.shopodisha.in. `[~]` = built and committed, not yet live.

## 1. Genealogy tree lines (top priority)
- The tree is shared, so one fix changes it on every screen: Legal heir, Column 2, PPAS / Farmer verification, LRMS, Pre-settlement.
- Agreed 21 Dec from your two hand-drawn examples. Live 21 Dec (959e57d):
  - [x] **Couples:** the wife's (or husband's) box sits under the person, joined by a short line. The children hang from the bar below the wife. The same applies to every generation, e.g. a married son with his wife under him and their children below.
  - [x] **Small families:** children in one straight row, all at the same height.
  - [x] **Large families:** when one row doesn't fit the page, the drops alternate short and long, so neighbouring boxes sit at two heights and overlap sideways without touching. A child's own family hangs below that child.
  - [x] **Very large families** (even alternating doesn't fit): first names only, with the family surname printed once above the tree; anyone with a different surname keeps the full name.
  - [x] **Look:** solid boxes for the living, dashed boxes for the dead; dead people get a tick mark with a dot low in the V before the name (replaces †).
  - [x] **Box text:** only the name and the relationship. No [ମୃତ] / [ଜୀବିତ], no father's name, no year of death. The applicant keeps a coloured border without the [ଆବେଦନ] word; "verification pending" shows on screen only, never on print.

## 2. Demarcation: unfinished parts
- [x] Part A: own workspace linked to the Office Desk (live 16 Dec)
- [x] **Part B** (agreed 21 Dec, revised after reading the SOP). Live 21 Dec:
  - Source: Revenue & DM Dept SOP for demarcation, No. RDM-CHS-PLAN-0001-2025, dated 15 Oct 2025. Your two files, "Demarcation Guidelines" and "demarcation sop", are the same document.
  - **Spot report = an exact copy of SOP Annexure-2, ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀ** (agreed 21 Dec): same title, "Annexure-2" at top right, the same 8 numbered items in the same order and the same Odia wording, the same land table columns, the ଘୋଷଣାନାମା declaration word for word, and the same signature lines. The app only writes the case details into the blanks; anything it doesn't know stays a dotted blank to fill by hand:
    1. case no.;
    2. applicant's name, father's / husband's name, caste and address;
    3. subject / reference;
    4. boundary tenants present, East / West / North / South, with signature space;
    5. land schedule table: mouza, tenant, khata, plot, area, kisam, remarks;
    6. date of enquiry;
    7. full description box (left blank to write on the spot);
    then the declaration, signatures of applicant, boundary tenants and witnesses, map attached, officer's name and designation (RI), department officer / police, and Tahasildar.
  - ~~Field-day slip~~ dropped 21 Dec: the field-day paper is Annexure-2 only.
  - [x] **Portal entry sheet** (agreed 22 Dec, built 22 Dec): printed after Annexure-2 in the same field-day PDF, in the order of the portal's Demarcation Field Visit screen. Filled from the case: LI case no. (= portal case no.), name, father/husband, contact no., present and permanent address, slot date and no., district, tahasil, village, khata, plot, acres and hectares (worked out), boundary tenants by direction with address, mobile and email where entered. Blank to fill at the field: status (done / not possible + reason), reference point lat/long, 6 plot points (lat, long, distance, closing point), remarks/order sheet, and checks: geotagged photos taken (number), trace map, Annexure-2 signed, boundary marks shown. Note: each upload a PDF of at most 200 KB. New case boxes: contact no., permanent address, slot date, slot no., tenants' address/mobile/email per direction.
  - [x] **Field visit on the phone** (approved and built 22 Dec): the portal entry sheet becomes a screen on the case that the RI fills on the phone at the field, then copies into the portal.
    - Opens from the case as **Field visit**; same order as the portal: status, reference point, points, remarks, checks.
    - **Use my location** for the reference point and each corner: reads the phone's GPS (high accuracy) and shows it in **degrees, minutes, seconds** (seconds to 2 decimals, about 0.3 m), with the accuracy in metres; warns if worse than 10 m and offers to try again. Can be typed or corrected by hand.
    - Points: as many as needed; adding stops when **Closing point** is ticked (the last side then runs back to point 1).
    - **Chain reading per side**: chains and links (Gunter's chain, 66 ft = 20.1168 m, 100 links); the app converts it to metres for the portal, and cross-checks it against the GPS distance (flags a big difference).
    - **Area check (not for the portal)**: area worked out from the corners, using the chain lengths for the sides and the GPS for the directions; shown in acres and hectares next to the recorded area, with the gap in %, and the closing error (how far the measured boundary misses point 1).
    - **Plot sketch**: the boundary drawn on screen automatically, corners numbered, each side labelled in chains-links and metres, north arrow, closing gap shown dotted. Helps explain to the parties.
    - Status: Done / Not possible + reason. Remarks / order sheet: a text box.
    - Before leaving: geotagged photos taken (and how many), trace map, Annexure-2 signed, marks shown.
    - **Copy** beside every value (each coordinate, each side in metres, remarks), plus **Copy all** as plain text.
    - Saved to the case; also kept on the phone as a draft while there is no signal, and sent when the signal is back.
    - Print (changed 22 Dec): the Field-day report prints Annexure-2 only. A tick box, off each time, adds the portal entry sheet for no-network areas; it stays the blank hand-fill version (case details in sections 1–3, sections 4–8 blank, no sketch or area check).
    - Not in this step: photos, the sketch on a satellite map, uploading to the portal (stays manual).
  - **Choose letter formats:** pick which saved format each of the 3 letters uses, remembered.
  - Dropped: print pack button, receipt sheet, printing all slips for a day.
  - Added from the SOP (agreed 21 Dec):
    - boundary tenants by direction (East / West / North / South) instead of a plain list;
    - applicant's father's / husband's name and caste;
    - why the case came: application on the portal / court order / police requisition / other department / other (SOP 1a–e);
    - stop checks on the case page before the field day (Done is blocked if either is yes): a court prohibitory or injunction order, or a police report of breach of peace, means no demarcation (SOP 4);
    - ~~SOP field checklist on the slip~~ (dropped with the slip): three fixed points (bi-/tri-junction, Mustakil Chanda) with their coordinates, recorded vs measured area of the abutting plots, the parties' statements, geo-tagged photos, trace map signed by all, countersigned by the Revenue Supervisor; upload on the NIC app (SOP 5, 7).
- [x] **Demarcation letters: layout and wording** (raised 21 Dec; drafts approved 21 Dec; live 21 Dec):
  - Layout problems now: "Yours faithfully" prints on the left but the signature on the right; the footer comes straight after the text instead of at the page bottom; the page isn't filled.
  - Agreed layout, every letter on one full A4 page:
    - letterhead, then letter no. and date on one line;
    - To / Sub / Ref (Tahasildar's letter, LI case no., our SL);
    - body at 12 pt, 1.5 line spacing, justified; the land as a small table;
    - sign-off block kept together on the right: ଆପଣଙ୍କ ବିଶ୍ୱସ୍ତ / Yours faithfully, signature space, ରାଜସ୍ୱ ନିରୀକ୍ଷକ, circle;
    - footer always at the bottom of the page;
    - no "Memo No. / Copy forwarded to" block.
  - Agreed: both notices say the demarcation goes ahead if someone is absent; the boundary tenants notice has a receipt table to sign.
  - Wording: "ଚୌହଦୀ ପ୍ରଜା" (the SOP's term) instead of "ଚକଦାର".
  - **Draft wording (Odia; English mirrors it). Please correct:**
    - Land table in every letter: ମୌଜା | ଖାତା ନଂ | ପ୍ଲଟ ନଂ | ରକବା | କିସମ
    - Ref line in every letter: ସୂତ୍ର: ତହସିଲଦାର, {ତହସିଲ}ଙ୍କ ପତ୍ର ନଂ {ref}, LI ମାମଲା ନଂ {li} (ଆମ କ୍ର.ନଂ {sl})

    **1. Police intimation**
    > ପ୍ରତି, ଭାରପ୍ରାପ୍ତ ଅଧିକାରୀ, {ଥାନା} ଥାନା
    > ବିଷୟ: ସୀମା ନିର୍ଦ୍ଧାରଣ ସମୟରେ ଶାନ୍ତିଶୃଙ୍ଖଳା ରକ୍ଷା ପାଇଁ ପୋଲିସ ସହାୟତା।
    > ମହାଶୟ,
    > ଉପରୋକ୍ତ ବିଷୟ ଓ ସୂତ୍ର ପ୍ରତି ଆପଣଙ୍କ ଦୃଷ୍ଟି ଆକର୍ଷଣ କରାଯାଉଛି। ତହସିଲଦାରଙ୍କ ଆଦେଶ କ୍ରମେ {ଆବେଦନକାରୀ}ଙ୍କ ଆବେଦିତ ନିମ୍ନଲିଖିତ ଜମିର ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ {date} ସମୟ {time}ରେ ଘଟଣାସ୍ଥଳରେ କରାଯିବ।
    > [land table]
    > ସୀମା ନିର୍ଦ୍ଧାରଣ ଶାନ୍ତିପୂର୍ଣ୍ଣ ଭାବେ ସମ୍ପନ୍ନ କରିବା ପାଇଁ ଉକ୍ତ ତାରିଖ ଓ ସମୟରେ ଘଟଣାସ୍ଥଳକୁ ଆବଶ୍ୟକ ପୋଲିସ କର୍ମଚାରୀ ପଠାଇବା ପାଇଁ ଅନୁରୋଧ। ଉକ୍ତ ଜମିରେ ଶାନ୍ତିଭଙ୍ଗର ଆଶଙ୍କା ଥିଲେ ତାହା ନିର୍ଦ୍ଧାରିତ ତାରିଖ ପୂର୍ବରୁ ନିମ୍ନସ୍ୱାକ୍ଷରକାରୀଙ୍କୁ ଜଣାଇବାକୁ ଅନୁରୋଧ, କାରଣ ସେପରି ସ୍ଥଳେ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯାଇପାରିବ ନାହିଁ।

    **2. Notice to the applicant**
    > ପ୍ରତି, {ଆବେଦନକାରୀ}, ପିତା/ସ୍ୱାମୀ {ନାମ}, {ଠିକଣା}
    > ବିଷୟ: ଜମି ସୀମା ନିର୍ଦ୍ଧାରଣ ନୋଟିସ।
    > ଏତଦ୍ୱାରା ଆପଣଙ୍କୁ ଜଣାଯାଉଛି ଯେ, ଆପଣଙ୍କ ଆବେଦନ ଓ ତହସିଲଦାରଙ୍କ ଆଦେଶ କ୍ରମେ ନିମ୍ନଲିଖିତ ଜମିର ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ {date} ସମୟ {time}ରେ ଘଟଣାସ୍ଥଳରେ କରାଯିବ।
    > [land table]
    > ଉକ୍ତ ଦିନ ନିମ୍ନଲିଖିତ କାଗଜପତ୍ର ସହ ଘଟଣାସ୍ଥଳରେ ଉପସ୍ଥିତ ରହିବେ:
    > ୧. ହାଲ ଖତିୟାନର ନକଲ
    > ୨. ବନ୍ଦୋବସ୍ତ ନକ୍ସା ବା ପଞ୍ଜୀକୃତ ଦଲିଲ ସହ ସଂଲଗ୍ନ ଟ୍ରେସ ନକ୍ସା
    > ୩. ପଞ୍ଜୀକୃତ ଦଲିଲ (ଯଦି ଥାଏ)
    > ଚୌହଦୀ ପ୍ରଜାମାନଙ୍କୁ ମଧ୍ୟ ଏ ବିଷୟରେ ଜଣାଇବାକୁ ଅନୁରୋଧ। ଅନୁପସ୍ଥିତ ରହିଲେ ମଧ୍ୟ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯିବ ଏବଂ ଅନୁପସ୍ଥିତି ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀରେ ଲିପିବଦ୍ଧ କରାଯିବ। ସୀମା ନିର୍ଦ୍ଧାରଣ ପରେ ତଦନ୍ତ ବିବରଣୀ ଓ ଟ୍ରେସ ନକ୍ସାରେ ଉପସ୍ଥିତ ପକ୍ଷମାନଙ୍କ ଦସ୍ତଖତ ନିଆଯିବ।

    **3. Notice to boundary tenants** (one Dispatch number for all)
    > ପ୍ରତି, ନିମ୍ନ ସାରଣୀରେ ଲିଖିତ ଚୌହଦୀ ପ୍ରଜାମାନେ, ମୌଜା {village}
    > ବିଷୟ: ଜମି ସୀମା ନିର୍ଦ୍ଧାରଣ ନୋଟିସ (ଚୌହଦୀ ପ୍ରଜାଙ୍କ ପାଇଁ)।
    > ଏତଦ୍ୱାରା ଜଣାଯାଉଛି ଯେ, {ଆବେଦନକାରୀ}ଙ୍କ ଆବେଦନ ଓ ତହସିଲଦାରଙ୍କ ଆଦେଶ କ୍ରମେ ନିମ୍ନଲିଖିତ ଜମିର ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ {date} ସମୟ {time}ରେ ଘଟଣାସ୍ଥଳରେ କରାଯିବ।
    > [land table]
    > ଆପଣମାନଙ୍କ ଜମି ଉକ୍ତ ଜମି ସହ ଲାଗିଥିବାରୁ, ନିଜ ଖତିୟାନ ବା କାଗଜପତ୍ର ସହ ଉପସ୍ଥିତ ରହି ଆପଣଙ୍କ ସମ୍ମୁଖରେ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଇବାକୁ ଅନୁରୋଧ। ଅନୁପସ୍ଥିତ ରହିଲେ ମଧ୍ୟ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯିବ ଏବଂ ଅନୁପସ୍ଥିତି ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀରେ ଲିପିବଦ୍ଧ କରାଯିବ।
    > ନୋଟିସ ପ୍ରାପ୍ତି: କ୍ର.ନଂ | ଦିଗ (ପୂର୍ବ/ପଶ୍ଚିମ/ଉତ୍ତର/ଦକ୍ଷିଣ) | ଚୌହଦୀ ପ୍ରଜାଙ୍କ ନାମ | ଦସ୍ତଖତ / ଟିପଚିହ୍ନ | ପ୍ରାପ୍ତି ତାରିଖ

- [x] **Part C: Bhulekh** (revised 21 Dec; live 21 Dec):
  - **Land check:** one button on the case page reads the khata from Bhulekh and compares it with the application: the plot is on that khata, the area, the kisam, and the recorded tenant against the applicant. Each shows ✓ or ⚠ in the "Before issuing the notices" box; when all match, "Checked with the record" is ticked with the date. If Bhulekh can't be reached, the case page says so and you tick it by hand as now.
  - **Map for reference only:** an "Open on map" button shows the case plot on the village map (the Land Search map the app already has), so you can see the plots around it. Boundary tenants are still typed by hand into the four direction boxes.
  - Dropped 21 Dec: finding boundary tenants automatically from the map and Bhulekh.

- [ ] **Polish after your check** (started 21 Dec; you are checking the whole section and sending notes):
  - [x] Land schedule in the police letter and both notices as the Tahasildar's "Schedule of Lands" table: Sl. No. | Mouza | Khata No. | Plot No. | Kissam | Area (in acres) | Name of R.T. (live 21 Dec)

## 3. Office Desk: compose, formats and letter scans (agreed 21 Dec; 3a, 3c, 3d built 21 Dec)
Make composing smooth, formats your own, and keep every incoming scan. Each part is drawn for your approval before it is built.

**3a. Compose cleanup**
- [x] Remove the predefined formats: the built-in Birth and Death enquiry letters, the "Predefined formats" button and the suggested format names.
- [x] Compose is one screen: paste or type the letter, with a "Start from" row (Blank letter + your own formats).
- [x] Register keeps only Letter No., Date, To (outgoing) / From (incoming), Subject, plus a Category tag. The other register fields go (Language detected from the text; Type replaced by Category; Enclosures, Incoming memo box, "Reply to a received PDF" removed; the inward-letter picker stays for replies).
- [x] To and Subject show as one line with an Edit link; it opens by itself only when something needed is missing.
- [x] "Manual letter (number only)" stays as a small link.
- Still open: whether the Demarcation workspace's own three letters stay built in or come only from your tagged formats.

**3b. Gemini reads both ways** (no reply suggestions; built 21 Dec, live once the function is deployed)
- [x] Incoming: From, Subject, Reference (their letter no. and date), Category.
- [x] Outgoing (when a letter is pasted): To, Subject, Reference (the incoming letter it answers), Category.
- [x] Category comes from one list shared by incoming and outgoing: your format names and categories used before. A new one is suggested and you confirm it once.
- [x] If Gemini fails or the daily limit is reached, the app's own reading of the text fills the fields.
- [x] Daily Gemini limit raised from 50 to 100 (Cloud Function change: built 21 Dec, deploy asked separately).
- [x] Format improvement A: Gemini suggests a format's blanks (until then the app's rules suggest them and fixed words are highlighted yellow).

**3c. Formats from your own letters**
- [x] "Use as format" on any letter in the register (incoming or outgoing) opens the format maker on that letter.
- [x] Error-free blanks: the app suggests blanks and highlights each one; you confirm, rename or remove each, or select text to make a blank. It won't save a blank without a name, or the same text blanked in one place and left in another without your choice.
- [x] Test fill before saving: fill once, read the finished letter, then save.
- [x] "Refine" on a saved format reopens it the same way.
- [x] **Formats tab in Office Desk** (next to Inward and Outward): every format by Category, each with a preview and its blanks highlighted; Use (opens Compose with it), Refine, Rename/Category, Delete (asks first); shows which register letter it was made from and how many letters used it.
- [x] Where formats are picked: the Compose "Start from" row (grouped by Category, search, recent first, ଓଡ଼ିଆ | English switch); Reply on an inward letter (suggests that letter's category first); workspace letter steps (e.g. Demarcation "Write from"); the Formats tab.
- Format improvements A–G (agreed 21 Dec):
  - [x] A. (built in 3b) Gemini suggests the blanks when a format is made or refined; you confirm each; anything not blanked is highlighted as "stays the same in every letter".
  - [x] B. Each blank knows its source: the inward letter (no., date, sender, subject), the workspace case (e.g. demarcation applicant, khata, plot, area, kisam, tenants), the Vault family, your profile, today's date, or typed by hand. Sourced blanks fill themselves.
  - [x] C. Clear blank names ("Applicant", "Applicant's father", "Boundary tenant (East)"); a blank used in many places is filled once.
  - [x] D. Table rows can be marked "repeats" (plots, tenants, heirs): add rows when filling, or take them from the case.
  - [x] E. Paragraphs can be marked "include if needed", with a tick box when filling.
  - [x] F. Refine any time, from the Formats tab or "Use as format"; issued letters never change.
  - [x] G. Formats belong to a Category, with English and Odia versions of one format kept together.

**3d. Family tree block in letters and reports**
- [x] "Insert family tree" in Compose: search RT Vault by name or khata, pick the family; the tree is drawn by the approved tree drawing.
- [x] Formats can have a "family tree" blank; using the format asks only which family.
- [x] The tree is frozen into the issued copy; later Vault changes never alter an old letter. New letters draw the latest family.
- [ ] Which reports get the block: you to name them (Legal Heir report already has the tree).

**3e. Incoming scans in Google Drive, for everyone** (no Firebase Storage, nothing to pay)
- [x] One-time "Connect Google Drive" (permission: only files this app creates). The server keeps the connection, so no hourly reconnects.
- [x] Each scan is shrunk (about 300 to 500 KB) and saved to "RI Office / Incoming letters / <year>", named like "Inward 45-2026 · Tahasildar 4878.pdf".
- [x] "View scan" opens without sign-in (anyone with the link); "Stop link" turns a letter's link off, "New link" makes a fresh one.
- [x] If Drive is unreachable or full, the letter is saved at once and the scan waits on the device, retried automatically ("Scan waiting for Drive"). Nothing is lost.
- ~~Gemini's text copy is kept alongside~~ — replaced by 3f (no text copy).
- [x] Outgoing letters stay as saved pages in the app (no Drive copy).
- [x] Letters filed since 12 Dec stay text-only; a scan can be attached by hand.
- Code built and committed 2026-12-21 (e5b0f8a), tested with made-up data; not live yet.
- Cloud check 2026-12-21 (read only): Drive API already on; consent screen already "In production"; drive.file is a non-sensitive permission, so no Google review.
- Cloud setup still to do, each step asked first:
  - [x] Added https://revenue.shopodisha.in and https://osrfoa-b23ae.web.app to the sign-in client's JavaScript origins (2026-12-21).
  - [ ] Optional: list the drive.file permission under Data access.
  - [x] New client secret stored as DRIVE_CLIENT_SECRET by the user (2026-12-21).
  - [x] driveScans deployed and app pushed (2026-12-21).

**3f. Inward letters: no Next action, no text copy** (agreed 2026-12-21)
- [x] Gemini reads only sender, reference, letter date, subject, deadline, category (plus a short summary and the meeting/hearing dates the letter fixes, offered for the calendar). No Next action, no transcription.
- [x] Inward form: Next action box and text-copy box removed.
- [x] The Drive scan is the letter's copy: View scan / Scan waiting for Drive; other screens open the scan.
- [x] "Use as format" only on old letters that have a text copy; old text copies stay viewable and printable, nothing deleted.
- [x] Tasks from new inward letters have no outcome line.
- Built and committed 2026-12-21, tested with made-up data. readIncomingLetter re-deployed and app pushed 2026-12-21.

**Order:** 3a → 3c → 3d (no cloud changes), then 3b (Gemini function update), then 3e (Drive setup).

## 4. Legal heir and Column 2 fixes (one batch)
Checked 30 Dec: the seven points were already live since 14–15 Dec (24f4a4d, ddd27ce, 278f227).
- [x] Aadhaar optional. Column 2 keeps its Mobile & Aadhaar reminder, because Annexure-III needs one heir's Aadhaar (decided 30 Dec).
- [x] Report fits on one page / clean page break
- [x] Heir classes: Legal heir only; never printed on Annexure-II (decided 30 Dec)
- [x] Add father / mother / wife / son / daughter buttons that fill in sex and relationship
- [x] Column 2: "death without heir" option
- [x] Column 2: update only some tenants of a khata, tagged "Partial"
- [x] Column 2: Annexure 2 plot details folded by default
- Legal heir print touch-ups (agreed 30 Dec, live 30 Dec):
  - [x] Aadhaar of the applicant and heirs is not printed unless ticked under "Details shown here"; the witnesses' Aadhaar column stays.
  - [x] The Remark counts living heirs only, also when the deceased's name is typed after the heirs.
  - [x] Up to 9 heirs with a family tree and 3 witnesses fit on one page (without printed Aadhaar).
  - [x] Relationship words in the report's family tree are all in Odia.

## 5. Checks
- [x] Death certificate check for legal heir cases (live since 14 Dec: certificate QR to the official CRS record, or a manual check with a note)
- [ ] Aadhaar or voter ID verification
- First find which public ways to check exist. No getting around any portal's sign-in or blocks.

## 6. Map
- [x] Trace the plot map and print the map or trace to scale from the data the app gets (live 29 Dec)
- Builds on Demarcation Part C (same map and Bhulekh pieces).
- **Print to scale** (agreed 29 Dec; the same print as on the public map, map.shopodisha.in, built inside the workspace):
  - Land Search, map: **Print to scale** under the chosen plot. Land Search, khata: **Print all plots of this khata**. Not on the G Form and Column 2 screens.
  - Demarcation case: **Print trace** beside "Open on map", with all the case's plots chosen. The sheet adds "TRACE MAP", the LI case no., our SL and the khata, and a signature space (applicant, a boundary tenant on each side, RI; roles only, no names). A tick box takes the signature space off.
  - Same start as the public page: 16 inch, A4 portrait, boundary details and side lengths off; up to 6 plots.
  - Only villages of the RI circle. Neighbouring plots of other villages are drawn with their number, without khata or tenants.
  - The trace's footer says "Drawn from the ORSAC 4K GEO map. Check with the official village map." (the public page's "not for demarcation" would not fit here).
  - The print code is kept in two places (`src/lib/scalePrint` here, `search/` in champua-map): make later changes in both.
- [ ] **Mark points on the map, get the area, print the trace** (asked 31 Dec; design to be discussed before building):
  - mark points on the village map;
  - the app works out the area they enclose;
  - the printed trace shows the marked points and boundary, to scale.
  - To decide: whether points can also come from the field visit's GPS readings or typed coordinates, whether they snap to plot corners, and whether the marking is saved on the demarcation case.
- [x] **Highlight all plots of a khata on the map** (live 2 Jan 2027):
  - by khata number, as shown on Bhulekh; an owner's other khatas are not joined to it;
  - tapped plot: "Highlight all plots of khata N" under its details; khata page: "Show all plots on map";
  - tapped plot stays orange, the khata's other plots get a second colour, the map zooms out to fit them all;
  - a line with the number of plots and total area, and the plot numbers that are not on the map; "Clear" removes the colour;
  - in Land Search here first; the public map (map.shopodisha.in) has its own code, so a separate yes.
- [x] **Print all plots of this khata** on the tapped plot too, as on the public map (live 2 Jan 2027). One khata at a time is enough (RI, 2 Jan): no joining of an owner's several khatas.
- [x] **"The village sheet could not be loaded from 4kGeo"** (reported, fixed and live 2 Jan 2027). Cause: the government map service is busy on and off (the same village took over 20 s, then 1–3 s a few minutes later), and the app gave up after one 20 s try.
  - now waits 45 s and tries a second time by itself; Retry button if it still fails;
  - each village's plot outlines (no owner names) are kept in the browser for 30 days, so it opens at once next time; an older copy is used if the service is down;
  - the public map (map.shopodisha.in) still has the old 20 s single try.
- [x] **Our own copy of the village maps, Champua** (agreed, built and live 2 Jan 2027; RI confirms a copy of the 4K GEO outlines, refreshed monthly, is allowed):
  - **RI workspace only** (RI, 2 Jan): kept in `public/plots` on revenue.shopodisha.in. The public map (map.shopodisha.in) keeps reading 4kGeo directly;
  - 150 villages, 201,998 of 202,008 plots, about 18 MB to download in all (0703198 has no plots on 4K GEO itself); outlines, plot numbers, village and GP names, no owner names;
  - village sheets, taps, nearby outlines and plot numbers, and the print's village edge come from the copy; 4kGeo only when the copy lacks the village or cannot be reached; the map shows the copy's date and "Check 4kGeo now";
  - refreshed on the night of the 1st by `.github/workflows/plots.yml` (`tools/copy_plots.mjs`); a village is replaced only by a complete answer. Pull before working in the repo: the job commits to main.
  - All Odisha would be about 44 million plots, about 3.5 GB: too big for GitHub, not planned.
- [x] **Land Search map, small refinements** (agreed, built and live 2 Jan 2027):
  - print buttons together under the tapped plot: "Print this plot" and, when the khata has more than one plot, "Print all plots (n)";
  - only the chosen village's plots and numbers show; "Show side villages" brings back the others (lines and numbers), off again for each village. With no village chosen, all show. The print still draws the touching plots of the next village.
- Parked 2 Jan (RI: discuss after the khata highlight): put the faster letter-reading settings on the server and rerun the three test letters.

## 7. Office Desk replaced by four sections
**Final (RI, 31 Dec):** Office Desk goes away. Four sections of their own on Home, as ordinary workspace cards that can be rearranged (RI, 2 Jan: no separate "Office" row). Draw, agree and build them one at a time. Letters is live (31 Dec).

- [ ] **1. Letters** (ପତ୍ର ପଞ୍ଜି) (live 31 Dec): register of received and sent letters; no writing here.
  - Takes over: Inward, the Outward register, and the list of finished cases waiting for a dispatch number (top of Sent).
  - Sent letters fill in by themselves. A received paper letter is added once.
  - **Inbox style, final (RI, 31 Dec):**
    - Folders with counts: All, Pending, Overdue, Done.
    - Overdue red, Pending yellow, Done plain with a green "Done"; the word always shows with the colour.
    - Opening a letter changes nothing. It turns Done only when a reply is issued or "Mark done" is pressed; Undo brings it back.
    - A demarcation letter stays pending until its case is finished.
    - Order: overdue, pending, done; newest first in each.
    - Letters already saved: Done if replied to or their due date is marked done; one button marks the other older ones done.
    - The same colours in Office diary and Calendar. Sent letters: only "Waiting for reply" where an answer is due by a date.
  - **Add received letter, final (RI, 31 Dec):** one page, letter preview beside the form (above it on a phone, with a hide button).
    - Choose a PDF or photo: the preview opens on the device, with zoom, rotate and pages. Nothing is sent just to show it. A file is optional.
    - "Read with Gemini" fills the form, or type while looking at the letter. If reading fails, the same form stays open for typing and the file is kept.
    - Three dates only: letter date (optional), received date (today by default), due date. No separate meetings and hearings box here.
    - Due date: the one in the letter, otherwise 7 working days from the day after receipt, skipping Sundays, 2nd and 4th Saturdays and government holidays (optional holidays count as working days). It says when it was set automatically and can be changed.
    - "For information only": no due date, straight to Done.
    - Only the due date shows as work on the calendar; the daily received and sent counts stay.
    - Gemini: one fixed stable Flash model (3.8 Flash suggested), a second stable one if it is busy, then typing. Compare them on made-up Odia letters first. No Pro model for now (preview, paid only).
    - The holiday list covers 2026 and 2027 only: add 2028 when it is notified.
  - Confirmed (RI, 31 Dec) and built: one search box on both lists with year, category and dates under "Filter"; changing the due date after filing; Sent list with cases waiting for a number and "Reserve a number"; Drive connection in settings, scan link buttons under "More".
- [ ] **2. Write a letter** (ପତ୍ର ଲେଖନ୍ତୁ): blank letter, sample and prefilled letters, drafts, print and issue; no registers here.
  - Takes over: Compose and Formats. Reply in Letters opens it with the reference filled in.
- [ ] **3. Office diary** (କାର୍ଯ୍ୟାଳୟ ଡାଏରୀ): grievances, visitors, manual work done outside the workspaces.
  - Takes over: Tasks & grievances. To discuss: what to record for a visitor.
- [ ] **4. Calendar** (କ୍ୟାଲେଣ୍ଡର): view only; what was done each day, what is coming, what is due.
  - Takes over: Calendar and Today (due and overdue work on top). Keep the present calendar.
  - Counts each day: Column 2, Column 2 camp, Demarcation, Legal Heir, G Form, disaster damage, letters, office diary.
  - Not needed: pre-settlement mutation, LRMS and eDistrict forwarding. Farmer Land Share: proposed to leave out.
  - Google Calendar: later.
- [ ] **Gemini only for received letters** (RI, 31 Dec; app and server live 31 Dec: Gemini 3.8 Flash, 3.6 Flash as backup; first test: 3.8 too slow, backup misread digits on a tilted photo; faster settings built, not deployed; model comparison on made-up Odia letters still to do): stop using it for pasted outgoing letters and for blanks in a new format; the app's own reading stays there.
- **Changing over:** Office Desk stays until its last section is ready; each old tab goes as its new section goes live. Old links open the matching new section. Saved letters, tasks and dates are not moved or deleted.

## 8. Later
- [ ] Column 2 "Probable khatas" leads:
  - take khata numbers from legal heir enquiries;
  - match the same name and father's name across the circle's RoRs;
  - correct them together or keep them as leads.
- [ ] Land revenue paid / unpaid on Bhulekh and BhuNaksha lookups, from the public land revenue portal, with a link to pay

## How we work
- You approve a plan, then I build, test with made-up data and commit.
- I ask before pushing live, changing cloud settings or deleting anything.
