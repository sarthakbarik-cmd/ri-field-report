import { useLeaveGuard, useNavKey, useUnsaved } from '../../lib/navigation';
import { printReportPdf, PrintReportButton } from '../common/PrintReport';
import { captureReportPage, printSnapshot } from '../../utils/reportSnapshot';
import { normalizeNumber } from '../../utils/bhulekhRor.js';
import { GFormPlotLookup } from './GFormPlotLookup';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { RIProfile } from '../../types';
import { useAuth } from '../../lib/AuthContext';
import { dispatchDate, downloadFile } from '../../services/dispatchRegister';
import {
  changeGStart, deleteGDraft, downloadGForm, saveGDraft, watchGDrafts, readGFormPage, readGFormPdf, saveGFormPage, financialYear, followUpFields, gSerial, issueGForm,
  occupiedLandAssessment, occupationModes, occupationOdia, registerColumns, registerIvLabels, saveGFollowUp, watchGCounter, watchGEntries,
} from '../../services/encroachmentRegister';
import type { FollowUp, GDraft, GEntry, GForm } from '../../services/encroachmentRegister';

const EncroachmentReportPreview = lazy(() => import('./EncroachmentReportPreview'));

const input = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2';
const button = 'rounded-lg bg-indigo-700 px-4 py-2 font-medium text-white disabled:opacity-50';
const outline = 'rounded-lg border border-slate-300 px-4 py-2 font-medium disabled:opacity-50';

function emptyForm(profile: RIProfile): GForm {
  return {
    format: 'odia',
    circle: profile.riCircle || 'Chimila', tahasil: profile.tahasil || 'Champua',
    subdivision: 'Champua', district: profile.district || 'Kendujhar',
    village: '', name: '', father: '', address: '', mobile: '', category: '',
    khata: '', plot: '', fullArea: '', occupiedArea: '', kisam: '', landClass: '',
    areaType: 'Rural', municipalHouse: '', municipalUse: '', municipalReserved: '',
    landless: '', ownLand: 'N/A', familyLand: 'N/A', homestead: 'N/A', income: '', occupation: '',
    inspectionDate: dispatchDate(), previousCase: 'N/A', taram: '', comparable: 'N/A', occupiedAssessment: '',
    remarks: 'ଅବରୋଧକାରୀଙ୍କ ଠାରୁ ଜମି ଜୋରିମାନା ଆଦାୟ କରାଯାଇ କେସଭୁକ୍ତ ବୃତ୍ତିରୁ ଅବରୋଧକାରୀଙ୍କୁ ଉଚ୍ଛେଦ କରାଯିବା ସହିତ ବିହିତ କାର୍ଯ୍ୟାନୁଷ୍ଠାନ ନିମନ୍ତେ ଜଣାଉଛି।', officer: profile.riName || 'Revenue Inspector',
  };
}

interface FieldProps {
  field: keyof GForm;
  label: string;
  options?: readonly string[];
  optional?: boolean;
  kind?: 'number' | 'date' | 'textarea' | 'tel';
}

const yesNo = ['Yes', 'No', 'Not verified'];
const abadaJogya = 'ଆବାଦ ଯୋଗ୍ୟ ଅନାବାଦୀ';
const landClasses = ['ପତିତ', 'ଉନ୍ନୟନ ଯୋଜନାଯୋଗ୍ୟ', 'ବସତିଯୋଗ୍ୟ', 'ଜଙ୍ଗଲ', 'ଗୋଚର', 'ନଦୀବନ୍ଧ', 'ରାସ୍ତା', abadaJogya,
  'କେନାଲ', 'ରକ୍ଷିତ', 'ସର୍ବସାଧାରଣ', 'ମନ୍ଦିର ସ୍ଥଳ', 'ଅନ୍ୟାନ୍ୟ'];
const landHoldingFields = [
  { field: 'ownLand', label: 'Own land excluding homestead (acres)' },
  { field: 'familyLand', label: 'Family land in common mess (acres)' },
  { field: 'homestead', label: 'Own homestead (acres)' },
] as const satisfies readonly FieldProps[];
const acreageOrNA = /^(?:n\/?a|\d+(?:\.\d*)?|\.\d+)$/i;

/** Answers that usually stay the same from one form to the next in a village; copied from the day's last form. */
const carriedFields = ['category', 'areaType', 'municipalHouse', 'municipalUse', 'municipalReserved', 'landless',
  'ownLand', 'familyLand', 'homestead', 'income', 'occupation', 'previousCase', 'comparable', 'remarks'] as const;
type Carried = { from: GForm; values: Partial<GForm> };

/** The rate on the latest form for this village and kisam, if it had a numeric Taram. */
/** A saved land class as the form shows it: a listed class, or "Other" with the text. Older forms typed Abada Jogya Anabadi under Other. */
function landClassChoice(saved: string) {
  const value = /ବାଦ\s*ଯୋଗ୍ୟ\s*ଅନାବାଦ/.test(saved) ? abadaJogya : saved.trim();
  return landClasses.includes(value) ? { landClass: value, other: '' } : { landClass: 'ଅନ୍ୟାନ୍ୟ', other: value };
}
const plainName = (name = '') => name.replace(/[।|.\s]/g, '');

/**
 * The land class to suggest for a plot. Fixed rules first: a jungle kisam is ଜଙ୍ଗଲ (it wins on a ରକ୍ଷିତ khata),
 * and a khata recorded as ରକ୍ଷିତ is ରକ୍ଷିତ. Otherwise the RI's latest form with the same khata name and kisam,
 * then with the same kisam. Nothing is suggested for a kisam not seen before.
 */
function suggestedLandClass(rows: GEntry[], khataName: string, kisam: string) {
  if (/ଜଙ୍ଗଲ/.test(kisam)) return { landClass: 'ଜଙ୍ଗଲ', other: '', why: 'jungle kisam' };
  if (plainName(khataName) === 'ରକ୍ଷିତ') return { landClass: 'ରକ୍ଷିତ', other: '', why: 'ରକ୍ଷିତ khata' };
  const latest = [...rows].reverse();
  const sameKhata = khataName ? latest.find(row => row.kisam === kisam && plainName(row.khataName) === plainName(khataName) && row.landClass) : undefined;
  if (sameKhata) return { ...landClassChoice(sameKhata.landClass), why: `as on ${gSerial(sameKhata)}, same khata name and kisam` };
  const sameKisam = latest.find(row => row.kisam === kisam && row.landClass);
  if (sameKisam) return { ...landClassChoice(sameKisam.landClass), why: `as on ${gSerial(sameKisam)}, same kisam` };
  return undefined;
}

function rememberedTaram(rows: GEntry[], village: string, kisam: string) {
  if (!village || !kisam) return undefined;
  return [...rows].reverse().find(row => row.village === village && row.kisam === kisam && /^\d+(\.\d+)?$/.test(row.taram.trim()));
}
const groups: { name: string; fields: FieldProps[] }[] = [
  { name: 'Office and inspection', fields: [
    { field: 'circle', label: 'RI circle' }, { field: 'tahasil', label: 'Tahasil' },
    { field: 'subdivision', label: 'Sub-division' }, { field: 'district', label: 'District' },
    { field: 'inspectionDate', label: 'Date of inspection', kind: 'date' }, { field: 'officer', label: 'Reporting officer' },
  ] },
  // Plot first, as on a field visit: the plot search fills the village, khata, kisam and area.
  { name: 'Plot details', fields: [
    { field: 'village', label: 'Village / Mouza' }, { field: 'khata', label: 'Khata / holding no.' },
    { field: 'plot', label: 'Plot no.' }, { field: 'kisam', label: 'Kisam' },
    { field: 'fullArea', label: 'Full plot area (acres)', kind: 'number' }, { field: 'occupiedArea', label: 'Occupied area (acres)', kind: 'number' },
    { field: 'landClass', label: 'Class or reserved use of land', options: landClasses },
    { field: 'areaType', label: 'Area type', options: ['Rural', 'Municipality', 'Notified area', 'Urban'] },
  ] },
  { name: 'Person in occupation', fields: [
    { field: 'name', label: 'Name' }, { field: 'father', label: 'Father’s name' },
    { field: 'address', label: 'Address' },
    { field: 'mobile', label: 'Mobile number (optional, not printed)', kind: 'tel', optional: true }, { field: 'category', label: 'ST / SC category', options: ['ST', 'SC', 'Neither', 'Not verified'] },
  ] },
  { name: 'Enquiry and assessment', fields: [
    { field: 'landless', label: 'Whether landless', options: yesNo },
    { field: 'income', label: 'Person and household income from all sources' },
    { field: 'occupation', label: 'ଜମିର ବ୍ୟବହାର (Mode of occupation)', options: occupationModes },
    { field: 'previousCase', label: 'Previous encroachment case no. and year, if any' },
    { field: 'taram', label: 'Taram rate per acre', optional: true },
    { field: 'comparable', label: 'Comparable rate per acre if unassessed', optional: true },
    { field: 'occupiedAssessment', label: 'Assessment of occupied extent (calculated)' },
    { field: 'remarks', label: 'RI remarks', kind: 'textarea' },
  ] },
];

export function EncroachmentModule({ language, profile, initialEntry }: { language: 'en' | 'or'; profile: RIProfile; initialEntry?: GEntry }) {
  const formName = language === 'or' ? 'ଖ ଫର୍ମ' : 'Form G';
  const { user, login } = useAuth();
  const uid = user?.uid;
  const today = dispatchDate();
  const currentYear = financialYear(today);
  const [year, setYear] = useState(initialEntry?.year ?? currentYear);
  const [form, setForm] = useState(() => emptyForm(profile));
  const [otherLandClass, setOtherLandClass] = useState('');
  const [id, setId] = useState(() => crypto.randomUUID());
  const [next, setNext] = useState<number>();
  const [start, setStart] = useState('');
  const [rows, setRows] = useState<GEntry[]>([]);
  const [active, setActive] = useState<GEntry>(initialEntry);
  const [showDraft, setShowDraft] = useState(false);
  const [showRegister, setShowRegister] = useState(false);
  const [followUp, setFollowUp] = useState<FollowUp>(initialEntry?.followUp ?? {});
  const [activeMobile, setActiveMobile] = useState(initialEntry?.mobile ?? '');
  const [drafts, setDrafts] = useState<GDraft[]>([]);
  const [deletingDraft, setDeletingDraft] = useState('');
  // The form saved last in this visit (issued or draft): the next form starts from it.
  const lastSaved = useRef<GForm>(undefined);
  const [busy, setBusy] = useState(false);
  const [lookingUpPlot, setLookingUpPlot] = useState(false);
  const [notice, setNotice] = useState('');
  // The G-form issued in this visit prints without a "Reprint" label.
  const [justIssued, setJustIssued] = useState('');
  // What the new form copied from the day's last form, and what was filled from the plot and earlier forms.
  const [carried, setCarried] = useState<Carried | null>(null);
  const [autoAddress, setAutoAddress] = useState('');
  const [autoTaram, setAutoTaram] = useState('');
  const [taramWarned, setTaramWarned] = useState('');
  const [autoLandClass, setAutoLandClass] = useState<{ landClass: string; other: string; why: string }>();
  // After issuing, the cursor goes to the next form's plot box once the form is free again (it is locked while saving).
  const [focusPlot, setFocusPlot] = useState(false);
  useEffect(() => {
    if (!focusPlot || busy) return;
    const box = document.querySelector<HTMLInputElement>('#g-form-plot-lookup input[placeholder="125"]');
    if (box) { box.focus(); setFocusPlot(false); }
  }, [focusPlot, busy, form]);
  // Back history: Back closes the preview, which opens below the form (the page stays where it is).
  useNavKey('gform.draft', showDraft, setShowDraft, true, true);
  useNavKey('gform.register', showRegister, setShowRegister);
  // A form being filled in is lost by leaving: ask first.
  const unsaved = useUnsaved([form, otherLandClass], id, !busy);
  // Leaving with unsaved typing offers to save it as a draft.
  useLeaveGuard(unsaved.dirty, () => saveDraft(), 'app.module');

  useEffect(() => {
    if (uid) return watchGDrafts(uid, setDrafts, error => setNotice(error.message));
  }, [uid]);

  // A new form starts from the day's last form: same village (the cursor waits in the plot box), its address, and the usual answers.
  const lastToday = year === currentYear ? rows.filter(row => row.reportDate === today).at(-1) : undefined;
  const carrySource: GForm | undefined = lastSaved.current ?? lastToday;
  const villageCode = carried ? profile.jurisdiction?.villages.find(v => v.name === carried.from.village)?.code : undefined;
  useEffect(() => {
    if (!carrySource || carried || otherLandClass) return;
    const blank = emptyForm(profile);
    if (JSON.stringify(form) !== JSON.stringify(blank)) return;
    const values: Partial<GForm> = {};
    for (const key of carriedFields) values[key] = carrySource[key] ?? blank[key];
    const next = { ...blank, ...values, village: carrySource.village, address: carrySource.village };
    setForm(next);
    setCarried({ from: carrySource, values });
    setAutoAddress(carrySource.village);
    // Copied answers are not unsaved work: leaving still asks only after something is typed.
    unsaved.markSaved([next, '']);
  }, [carrySource, carried, form, otherLandClass, profile, unsaved]);

  useEffect(() => {
    if (!uid) return;
    const stopCounter = watchGCounter(uid, currentYear, setNext, error => setNotice(error.message));
    return stopCounter;
  }, [uid, currentYear]);

  useEffect(() => {
    setRows([]);
    if (uid) return watchGEntries(uid, year, setRows, error => setNotice(error.message));
  }, [uid, year]);

  /** Saves the issued G-form page as shown in "View report" (the preview renders it from the entry). */
  async function saveIssuedPage(entry: GEntry) {
    if (!uid) throw new Error('Sign in to save the page.');
    for (let attempt = 0; attempt < 80; attempt++) {
      const page = document.querySelector<HTMLElement>(`#g-form-issued[data-entry-id="${entry.id}"]`);
      if (page) return saveGFormPage(uid, entry, await captureReportPage(page));
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('The G Form page did not open. Use "Save page now" on the entry.');
  }

  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    try {
      await action();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not complete the request.');
    } finally {
      setBusy(false);
    }
  }

  // Prefer the village rate. Use a numeric comparable rate only if Taram is unavailable.
  const rate = form.taram.trim();
  const assessment = occupiedLandAssessment(!rate || /^n\/?a$/i.test(rate) ? form.comparable : rate, form.occupiedArea);
  const finalizedForm = {
    ...form,
    landClass: form.landClass === 'ଅନ୍ୟାନ୍ୟ' ? otherLandClass.trim() : form.landClass,
    occupiedAssessment: assessment,
  };
  const municipal = /^(Municipality|Notified area)$/.test(form.areaType);
  // The rate used before for this village and kisam: a different one is checked before issuing (e.g. 200 typed for 20).
  const taramRef = rememberedTaram(rows, form.village, form.kisam);
  const taramDiffers = Boolean(taramRef && form.taram.trim() && Number(form.taram) !== Number(taramRef.taram));
  function field({ field, label, options, kind, optional }: FieldProps) {
    const props = {
      className: input, value: field === 'occupiedAssessment' ? assessment : form[field] ?? '', required: !optional,
      onChange: (event: { target: { value: string } }) => setForm(previous => ({ ...previous, [field]: kind === 'number' ? normalizeNumber(event.target.value)
        : kind === 'tel' ? event.target.value.replace(/\D/g, '').slice(0, 10) : event.target.value })),
    };
    const mark = field === 'address' && autoAddress && form.address === autoAddress ? 'from village'
      : field === 'taram' && autoTaram && form.taram === autoTaram ? 'from your last form here'
      : field === 'landClass' && autoLandClass && form.landClass === autoLandClass.landClass && otherLandClass === autoLandClass.other ? autoLandClass.why
      : carried && field in carried.values && form[field] === carried.values[field] ? 'from last form' : '';
    return <label key={field}>{label}
      {mark && <span className="ml-1 text-xs font-normal text-indigo-700">({mark})</span>}
      {options ? <select {...props}><option value="">Select</option>{options.map(option => <option key={option}>{field === 'occupation' ? occupationOdia[option] : option}</option>)}</select>
        : kind === 'textarea' ? <textarea {...props} rows={2} />
        : <input {...props} readOnly={field === 'occupiedAssessment'} type={kind === 'number' ? 'text' : kind ?? 'text'} inputMode={kind === 'number' ? 'decimal' : undefined}
          pattern={kind === 'number' ? '([0-9]+([.][0-9]*)?|[.][0-9]+)' : kind === 'tel' ? '[6-9][0-9]{9}' : undefined}
          title={kind === 'tel' ? '10-digit mobile number starting with 6, 7, 8 or 9' : undefined} max={kind === 'date' ? today : undefined} />}
    </label>;
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || lookingUpPlot) return;
    if (!uid) return void perform(async () => { await login(); });
    if (next === undefined) return setNotice('Wait until the financial-year counter has loaded.');
    const requiredText = [form.circle, form.tahasil, form.subdivision, form.district, form.officer, form.name, form.father,
      form.address, form.village, form.khata, form.plot, form.kisam, form.landClass, form.income,
      form.occupation, form.previousCase, form.remarks];
    if (requiredText.some(value => !value.trim())) return setNotice('Fill all required details before signing.');
    if (+form.occupiedArea <= 0 || +form.occupiedArea > +form.fullArea) return setNotice('Occupied area must be positive and cannot exceed the full plot area.');
    if (form.landClass === 'ଅନ୍ୟାନ୍ୟ' && !otherLandClass.trim()) return setNotice('Specify the other class or reserved use of land.');
    if (form.landless === 'No' && landHoldingFields.some(({ field }) => !acreageOrNA.test(form[field].trim()))) {
      return setNotice('Enter acreage or N/A in each of the three landholding fields.');
    }
    if (!assessment) return setNotice('Enter a numeric Taram or comparable rate and the occupied acreage to calculate the assessment.');
    if (taramDiffers && taramWarned !== form.taram) {
      setTaramWarned(form.taram);
      return setNotice(`Taram ${form.taram} is different from ${taramRef.taram} on ${formName} ${gSerial(taramRef)} for this village and kisam. Check it, then press Issue again to issue with ${form.taram}.`);
    }
    setNotice('');
    void signAndIssue();
  }

  /** A fresh form for the next plot, starting from the form just saved. */
  function startNextForm(saved: GForm) {
    lastSaved.current = saved;
    setShowDraft(false);
    setForm(emptyForm(profile));
    setOtherLandClass('');
    setCarried(null);
    setAutoAddress('');
    setAutoTaram('');
    setTaramWarned('');
    setAutoLandClass(undefined);
    setId(crypto.randomUUID());
    setFocusPlot(true);
  }

  /** Saves the form as it is, without a serial number. Returns false if it was not saved. */
  async function saveDraft() {
    if (!uid) { await perform(async () => { await login(); }); return false; }
    let saved = false;
    await perform(async () => {
      await saveGDraft(uid, { id, form, otherLandClass, savedAt: new Date().toISOString() });
      setNotice('Draft saved without a number. Open it from Drafts to finish and issue it.');
      startNextForm(form);
      saved = true;
    });
    return saved;
  }

  function openDraft(draft: GDraft) {
    if (unsaved.dirty) return setNotice('Save the form you are filling as a draft first, or issue it.');
    setShowDraft(false);
    setForm(draft.form);
    setOtherLandClass(draft.otherLandClass);
    setCarried({ from: draft.form, values: {} });
    setAutoAddress('');
    setAutoTaram('');
    setTaramWarned('');
    setAutoLandClass(undefined);
    setId(draft.id);
    setNotice(`Draft opened: ${draft.form.village || 'no village'} · plot ${draft.form.plot || '—'}.`);
    document.getElementById('g-form-top')?.scrollIntoView();
  }

  async function signAndIssue() {
    if (!uid) return;
    let toPrint: GEntry | undefined;
    await perform(async () => {
      const entry = await issueGForm(uid, id, finalizedForm);
      // A draft issued now leaves the Drafts list (same id).
      if (drafts.some(draft => draft.id === entry.id)) void deleteGDraft(uid, entry.id).catch(() => undefined);
      setYear(entry.year);
      setActive(entry);
      setFollowUp(entry.followUp);
      setActiveMobile(entry.mobile ?? '');
      startNextForm(finalizedForm);
      setJustIssued(entry.id);
      try {
        const pageParts = entry.pageParts || await saveIssuedPage(entry);
        const saved = { ...entry, pageParts };
        setActive(saved);
        setNotice(`${formName} ${gSerial(entry)} issued and saved. Print it and sign in ink.`);
        toPrint = saved;
      } catch (error) {
        setNotice(`${formName} ${gSerial(entry)} was issued. Save its page from the entry. ${error instanceof Error ? error.message : ''}`);
      }
    });
    // The print window opens by itself once the form is free again (the next form's plot box has the cursor);
    // "Print Form G" stays for another copy.
    if (!toPrint) return;
    try {
      await printSnapshot(await readGFormPage(uid, toPrint), '');
    } catch (error) {
      setNotice(`${formName} ${gSerial(toPrint)} issued and saved. Press "Print ${formName}" to print it. ${error instanceof Error ? error.message : ''}`);
    }
  }


  return <section className="mx-auto max-w-6xl space-y-5 p-4">
    <h1 className="text-2xl font-bold">{language === 'or' ? 'ଖ ଫର୍ମ ଓ ରେଜିଷ୍ଟର IV' : 'G Form & Register IV'}</h1>
    <p className="text-slate-700">One plot per {formName}. Create a separate report and serial for each additional plot.</p>
    {uid && <p className="text-sm">Next {formName} serial: <strong>{next === undefined ? 'Loading…' : `${next}/${currentYear}`}</strong>
      <a href="#g-form-numbering" onClick={event => { event.preventDefault(); document.getElementById('g-form-numbering')?.scrollIntoView(); }}
        className="ml-3 text-indigo-800 underline">Change next serial</a></p>}
    {uid && drafts.length > 0 && <section aria-labelledby="g-drafts" className="rounded-xl bg-white p-4 shadow-sm">
      <h2 id="g-drafts" className="font-semibold">Drafts ({drafts.length}) · not numbered</h2>
      <ul>{drafts.map(draft => <li key={draft.id} className="flex flex-wrap items-center gap-2 border-t py-2 text-sm">
        <span className="font-medium">{draft.form.village || 'No village'} · Plot {draft.form.plot || '—'} · {draft.form.name || 'No name'}</span>
        <span className="text-slate-600">saved {new Date(draft.savedAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Kolkata' })}</span>
        {draft.id === id ? <span className="text-indigo-800">(open below)</span>
          : deletingDraft === draft.id ? <>
            <span>Delete this draft?</span>
            <button type="button" className={outline} disabled={busy} onClick={() => void perform(async () => {
              await deleteGDraft(uid, draft.id); setDeletingDraft(''); setNotice('Draft deleted.');
            })}>Yes, delete</button>
            <button type="button" className={outline} onClick={() => setDeletingDraft('')}>No</button>
          </> : <>
            <button type="button" className={outline} disabled={busy} onClick={() => openDraft(draft)}>Open</button>
            <button type="button" className={outline} disabled={busy} onClick={() => setDeletingDraft(draft.id)}>Delete</button>
          </>}
      </li>)}</ul>
    </section>}
    <form id="g-form-top" onSubmit={review} className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-xl font-semibold">{formName}</h2>
      <fieldset disabled={busy} className="space-y-4">
        {groups.map(group => <section key={group.name} className="rounded-lg border border-slate-200 p-3">
          <h3 className="mb-2 font-semibold">{group.name}</h3>
          {group.name === 'Plot details' && uid && <div id="g-form-plot-lookup" key={`${uid}:${id}:${villageCode ?? ''}`}><GFormPlotLookup uid={uid} profile={profile}
            initialVillage={villageCode} onPending={setLookingUpPlot} onMatch={land => {
            const previous = form;
            const next: GForm = {
              ...previous,
              ...land,
              occupiedArea: previous.village === land.village && previous.plot === land.plot &&
                previous.khata === land.khata && previous.district === land.district && previous.tahasil === land.tahasil &&
                previous.circle === land.circle ? previous.occupiedArea : '',
            };
            // Address: the village, unless the RI has typed another.
            if (!previous.address.trim() || previous.address === autoAddress) next.address = land.village;
            setAutoAddress(land.village);
            // Another village: the copied answers go back to blank (the ones not changed by hand).
            if (carried && land.village !== carried.from.village && Object.keys(carried.values).length) {
              const blank = emptyForm(profile);
              for (const key of carriedFields) if (previous[key] === carried.values[key]) next[key] = blank[key];
              setCarried({ ...carried, values: {} });
            }
            // Taram: the rate from the last form for this village and kisam.
            const remembered = rememberedTaram(rows, land.village, land.kisam);
            if (remembered && (!previous.taram.trim() || previous.taram === autoTaram)) next.taram = remembered.taram.trim();
            setAutoTaram(remembered ? remembered.taram.trim() : '');
            // Land class from the khata name and kisam, unless the RI chose one by hand.
            const handChosen = previous.landClass && !(autoLandClass && previous.landClass === autoLandClass.landClass && otherLandClass === autoLandClass.other);
            if (!handChosen) {
              const suggestion = suggestedLandClass(rows, land.khataName, land.kisam);
              next.landClass = suggestion?.landClass ?? '';
              setOtherLandClass(suggestion?.other ?? '');
              setAutoLandClass(suggestion);
            }
            setForm(next);
          }} /></div>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{group.fields.map(field)}</div>
          {group.name === 'Plot details' && form.landClass === 'ଅନ୍ୟାନ୍ୟ' && <label className="mt-3 block">
            Specify land class or reserved use
            <input className={input} value={otherLandClass} required onChange={event => setOtherLandClass(event.target.value)} />
          </label>}
          {group.name === 'Plot details' && municipal && <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {field({ field: 'municipalHouse', label: 'House/site owned in this area?', options: yesNo })}
            {field({ field: 'municipalUse', label: 'Adjacent land needed for holding or residence?', options: yesNo })}
            {field({ field: 'municipalReserved', label: 'Reserved for government or development?', options: yesNo })}
          </div>}
          {group.name === 'Enquiry and assessment' && taramDiffers && taramRef && <p role="alert" className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
            Check the Taram rate: {formName} {gSerial(taramRef)} used {taramRef.taram} for this village and kisam, and this form has {form.taram}.</p>}
          {group.name === 'Enquiry and assessment' && <p className="mt-2 text-sm text-slate-700">Assessment = rate per acre × occupied acres. The comparable rate applies when Taram is unavailable.</p>}
          {group.name === 'Enquiry and assessment' && form.landless === 'No' && <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {landHoldingFields.map(field)}
          </div>}
        </section>)}
      </fieldset>
      {/* Save draft keeps it without a number; Issue gives the number shown on the button and opens the print window. */}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={outline} onClick={() => setShowDraft(current => !current)}>
          {showDraft ? 'Back to edit' : 'Preview'}
        </button>
        <button type="button" className={outline} disabled={busy} onClick={() => void saveDraft()}>Save draft</button>
        <button type="submit" className={button} disabled={busy || lookingUpPlot || (Boolean(uid) && next === undefined)}>
          {!uid ? `Sign in to issue ${formName}` : next === undefined ? 'Loading serial…' : `Issue No. ${next}/${currentYear} & Print`}
        </button>
      </div>
      {showDraft && <Suspense fallback={<p>Loading report…</p>}>
        <PrintReportButton targetId="g-form-draft" language={language} disabled={busy} />
        <EncroachmentReportPreview targetId="g-form-draft" entry={{ ...finalizedForm, id, year: currentYear, serial: 0,
          reportDate: today, followUp: {}, pdfParts: 0 }} />
      </Suspense>}
    </form>

    <p role="status" className="text-sm text-slate-700">{notice}</p>
    {active && uid && <form className="space-y-4 rounded-xl bg-white p-4 shadow-sm" onSubmit={event => {
      event.preventDefault();
      void perform(async () => {
        await saveGFollowUp(uid, active, followUp, activeMobile);
        setActive({ ...active, followUp, mobile: activeMobile });
        setNotice(`Follow-up saved for ${gSerial(active)}.`);
      });
    }}>
      <h2 className="text-xl font-semibold">{formName} {gSerial(active)}</h2>
      <p>{active.name} · {active.village} · Plot {active.plot}{active.mobile ? ` · Mobile ${active.mobile}` : ''}</p>
      <div className="flex flex-wrap gap-2">
        {active.pageParts ? <button type="button" className={button} disabled={busy} onClick={() => void perform(async () => {
          await printSnapshot(await readGFormPage(uid, active), justIssued === active.id ? '' : `Reprint · ${formName} ${gSerial(active)}`);
        })}>{justIssued === active.id ? `Print ${formName}` : `Reprint ${formName}`}</button>
          : active.pdfParts ? <>
            <button type="button" className={outline} disabled={busy}
              onClick={() => void perform(() => printReportPdf(() => readGFormPdf(uid, active)))}>Print archived PDF</button>
            <button type="button" className={outline} disabled={busy} onClick={() => void perform(() => downloadGForm(uid, active))}>Download archived PDF</button>
          </>
          : <button type="button" className={outline} disabled={busy} onClick={() => void perform(async () => {
            setActive({ ...active, pageParts: await saveIssuedPage(active) });
            setNotice(`Page saved for ${gSerial(active)}.`);
          })}>Save page now</button>}
      </div>
      <details>
        <summary>View report</summary>
        <Suspense fallback={<p>Loading report…</p>}>
          {/* Signed in ink on the printed form; saved signature images are no longer shown. */}
          <EncroachmentReportPreview targetId="g-form-issued" entry={active} />
        </Suspense>
      </details>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {followUpFields.map(([key, label]) => <label key={key}>{label}<input className={input} value={followUp[key] ?? ''}
          onChange={event => setFollowUp(previous => ({ ...previous, [key]: event.target.value }))} /></label>)}
        <label>Mobile number (optional, not printed)<input className={input} type="tel" inputMode="numeric" pattern="[6-9][0-9]{9}"
          title="10-digit mobile number starting with 6, 7, 8 or 9" value={activeMobile}
          onChange={event => setActiveMobile(event.target.value.replace(/\D/g, '').slice(0, 10))} /></label>
      </div>
      <button className={button} disabled={busy}>Save register follow-up</button>
    </form>}
    <section className="space-y-4 rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-xl font-semibold">Register IV · Encroachment cases</h2>
      {uid ? <>
        <form id="g-form-numbering" onSubmit={event => {
          event.preventDefault();
          void perform(async () => {
            await changeGStart(uid, currentYear, Number(start));
            setStart('');
            setNotice(`Next ${formName} serial updated.`);
          });
        }} className="flex flex-wrap items-end gap-2">
          <label>Next {formName} serial for {currentYear}<input className={input} type="number" min="1" step="1" required
            placeholder={String(next ?? '')} value={start} onChange={event => setStart(event.target.value)} /></label>
          <button className={outline} disabled={busy}>Set next serial</button>
        </form>
        <div className="flex flex-wrap items-end gap-2">
          <label>Financial year<select className={input} value={year} onChange={event => { setYear(event.target.value); setActive(undefined); }}>
            {Array.from({ length: 10 }, (_, index) => financialYear(`${Number(currentYear.slice(0, 4)) - index}-04-01`))
              .map(option => <option key={option}>{option}</option>)}
          </select></label>
          <button type="button" className={outline} disabled={busy || !rows.length} onClick={() => void perform(async () => {
            const { registerWorkbook } = await import('../../utils/registerWorkbook');
            const register = registerColumns(rows, { mobile: true });
            const bytes = registerWorkbook(register.headers, register.rows);
            downloadFile(new Blob([new Uint8Array(bytes)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Register-IV-${year}.xlsx`);
          })}>Export Excel</button>
          <button type="button" className={outline} disabled={busy || !rows.length} onClick={() => setShowRegister(value => !value)}>
            {showRegister ? 'Close register preview' : 'View Register IV for print'}
          </button>
        </div>
        {showRegister && rows.length > 0 && <Suspense fallback={<p>Loading register…</p>}>
          <PrintReportButton targetId="register-iv-print" language={language} />
          <EncroachmentReportPreview targetId="register-iv-print" register={{ rows, year }} />
        </Suspense>}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr>{[0, 1, 2, 3, 4, 6, 7, 9, 13, 14, 20].map(index => registerIvLabels[index]).map(label =>
              <th key={label} className="whitespace-nowrap p-2" scope="col">{label}</th>)}</tr></thead>
            <tbody>{rows.map(entry => <tr className="border-t border-slate-200" key={entry.id}>
              <td className="p-2"><button type="button" className="text-indigo-800 underline" onClick={() => {
                setActive(entry); setFollowUp(entry.followUp ?? {}); setActiveMobile(entry.mobile ?? '');
              }}>{gSerial(entry)}</button>{!entry.pdfParts && !entry.pageParts && <div>Page not saved</div>}</td>
              {[entry.reportDate, entry.village, entry.khata, entry.plot, entry.occupiedArea, [entry.name, entry.father, entry.address, entry.mobile].filter(Boolean).join(' / '), entry.followUp?.caseNo,
                entry.followUp?.backRent, entry.followUp?.penalty, entry.followUp?.jForm].map((value, index) =>
                <td className="p-2" key={index}>{value}</td>)}
            </tr>)}</tbody>
          </table>
        </div>
        {!rows.length && <p>No entries for this financial year.</p>}
      </> : <p>Sign in to view your register.</p>}
    </section>
  </section>;
}
