import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { useAuth } from '../../lib/AuthContext';
import { db } from '../../lib/firebase';
import { saveRtGenealogy } from '../../services/rtGenealogyRegistryService';
import { downloadFile } from '../../services/dispatchRegister';
import { getRIProfile } from '../../utils/storage';
import { prepareReportPdf } from '../../utils/reportPdf';
import { BhulekhKhataLookup } from './BhulekhKhataLookup';
import { LrmsGenealogy } from './LrmsGenealogy';
import { printReportPdf } from '../common/PrintReport';
import { correlationKeys, emptyPreSettlement, matchKey, parsePreSettlement, plotKey, plotLabel, preSettlementForwarding, reviewLand, type PreSettlementCase, type Row } from '../../utils/preSettlementMutation';
import { PreSettlementReport } from './PreSettlementReport';

type Field = readonly [key: string, label: string, options?: readonly string[]];
const yes = ['Unverified', 'Yes', 'No'] as const;
const intake: Field[] = [
  ['caseNumber','Mutation case number'],['caseType','Case type'],['caseDate','Case date'],['applicant','Applicant'],
  ['parentLabel','LRMS parent/spouse label'],['parent','Name as shown in LRMS'],['contact','Contact number'],
  ['present','Present address'],['permanent','Permanent address'],['origin','Case origin',['Unverified','Fresh online','Transferred R.P. / CCMS']],
  ['rp','Original R.P. case number'],['institution','Institution date'],['rule','Rule cited'],['authority','Institution officer and designation'],
  ['tahasil','Tahasil'],['directionDate','RI direction date'],['circle','RI circle'],['direction','Direction to RI'],['rk','RK remark as pasted'],
];
const deedFields: Field[] = [
  ['type','Document type'],['number','Number'],['date','Date'],['seller','Vendor'],['buyer','Vendee'],['district','District'],
  ['office','Registration office'],['filename','Uploaded filename'],['inspected','Physical inspection',['Unverified','Inspected','Unavailable']],
  ['village','Deed mouza'],['khata','Deed khata'],['plot','Deed plot'],['area','Deed total area (Ac.)'],['extent','Extent sold (Ac.)'],
  ['kisam','Deed kisam'],['source','Schedule source'],['publicationComparison','Deed date vs evidenced final publication'],['notes','Verification notes and case-land link'],
];
const schedule: Field[] = [['village','Revenue village'],['khata','Khata'],['plot','Plot'],['area','Total area (Ac.)'],['kisam','Kisam'],['satwa','Satwa'],['tenants','Recorded tenants']];
const plotFields: Field[] = [['circle','RI circle'],...schedule.filter(row => ['village','khata','plot','kisam'].includes(row[0])),['acres','LRMS transacted area (Ac.)'],['hectares','LRMS transacted area (Ha.)']];
const halFields: Field[] = [...schedule,['reference','RoR reference'],['publication','Evidenced final publication date'],['origin','RoR source',['Unavailable','Retrieved','Pasted by officer']]];
const sources = ['SO/CO report','Plot Index','Yadast','RK report','Other official record','Unavailable'];
const linkFields: Field[] = [
  ['hal','Linked Hal plot(s) / portion(s); include identifiers'],...schedule,
  ['correlation','Correlation',['Unverified','Supported by cited record','Partly supported','Discrepancy found']],
  ['reference','Supporting record reference'],['date','Evidence date'],['discrepancy','Discrepancy / limitation'],
];
const titleFields: Field[] = [['basis','Basis of interest',['Unverified','Named vendee','Succession','Subsequent registered transfer','Other documented basis']],
  ['person','Person'],['role','Role'],['event','Event'],['date','Date'],['land','Land reference'],['reference','Supporting record']];
const possessionFields: Field[] = [
  ['plot','Plot / portion'],['person','Person in possession'],['area','Extent occupied (Ac.)'],
  ['peaceful','Peaceful possession',['Unverified','Yes','No','Disputed']],
  ['use','Land use',['Unverified','Agriculture','Residential','Vacant','Mixed','Other']],
  ['nature','Nature and character'],['boundaries','Boundaries and site identification'],['thirdParty','Third-party occupation'],
  ['source','Source / how established'],['notes','Evidence / explanation'],
];
const checks: Field[] = [
  ['scst','10. SC/ST land transfer check',yes],['permission','10. Competent-authority permission',['Unverified','Verified','Required but not produced','Not required']],
  ['permissionRef','10. Authority, order number and date'],
  ['olrApplies','11. OLR Act, 1960 applies',yes],['olr','11. OLR Act, 1960 contravened',yes],
  ['regulationApplies','11. Regulation 2 of 1956 applies',yes],['regulation','11. Regulation 2 of 1956 contravened',yes],
  ['otherApplies','11. Other provision applies',yes],['otherLaw','11. Other provision contravened',yes],
  ['objections','12. Site objections or disputes'],['titleStatus','13. Flow of title',['Unverified','Established on cited evidence','Partly established','Could not be verified']],
  ['extent','14. Case land extent',['Unverified','Whole plot','Part of plot']],['measurement','14. Measurement undertaken',yes],
  ['subdivision','14. Subdivision required',yes],['mapCorrection','14. Map correction required',yes],
  ['map','15. Map copy status',['Unverified','Attached','Required but unavailable','Not required']],
  ['traceMap','15. Trace-map status and reference'],['views','16. RI’s factual conclusion'],
];
const input = 'block w-full rounded-lg border border-slate-300 bg-white p-2';
const button = 'rounded-lg border border-slate-400 px-3 py-2 disabled:opacity-50';
const targetId = 'pre-settlement-annexure-a';

function Fields({ fields, row, update }: { fields: Field[]; row: Row; update: (row: Row) => void }) {
  return <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{fields.map(([key,label,options]) =>
    <label key={key} className="text-sm">{label}
      {options ? <select className={input} value={row[key] || options[0]} onChange={event => update({ ...row, [key]: event.target.value })}>
        {options.map(option => <option key={option}>{option}</option>)}</select>
        : <input className={input} value={row[key] ?? ''} onChange={event => update({ ...row, [key]: event.target.value })} />}
    </label>)}</div>;
}

function Rows({ title, rows, fields, update, more }: {
  title: string; rows: Row[]; fields: Field[]; update: (rows: Row[]) => void;
  more?: (row: Row, update: (row: Row) => void) => ReactNode;
}) {
  return <section className="space-y-3"><h3 className="font-semibold">{title}</h3>
    {rows.map((row, index) => {
      const change = (next: Row) => update(rows.map((current, i) => i === index ? next : current));
      return <fieldset key={index} className="space-y-2 rounded border p-3"><legend>{index + 1}</legend>
        <Fields fields={fields} row={row} update={change} />{more?.(row, change)}
        <button type="button" className={button} onClick={() => {
          if (window.confirm('Remove this row?')) update(rows.filter((_, i) => i !== index));
        }}>Remove row</button>
      </fieldset>;
    })}
    <button type="button" className={button} onClick={() => update([...rows, {}])}>Add row</button>
  </section>;
}

export function PreSettlementMutation({ language }: { language: 'or' | 'en' }) {
  const { user } = useAuth();
  const uid = user?.uid;
  const profile = getRIProfile(uid);
  const [record, setRecord] = useState(emptyPreSettlement);
  const [saved, setSaved] = useState<PreSettlementCase[]>([]);
  const [notice, setNotice] = useState('');
  const [proposal, setProposal] = useState<ReturnType<typeof parsePreSettlement>>();
  const [note, setNote] = useState('');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [manualRoR, setManualRoR] = useState('');
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(collection(db, 'users', uid, 'preSettlementCases'),
      result => setSaved(result.docs.map(item => ({ ...item.data(), id: item.id } as PreSettlementCase))),
      error => setNotice(error.message));
  }, [uid]);

  function change(patch: Partial<PreSettlementCase>) {
    setRecord(current => ({ ...current, ...patch, reviewed: false }));
    setNote('');
  }
  function reopen(next: PreSettlementCase) {
    if ((record.details.caseNumber || record.landing || record.order) && !window.confirm('Open another case? Unsaved changes will be discarded.')) return;
    setRecord(next); setProposal(undefined); setNote(''); setManualRoR(''); setStep(0); setNotice('');
  }
  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setNotice('');
    try { await action(); } catch (error) { setNotice(error instanceof Error ? error.message : 'Unable to complete the action.'); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!uid || !record.details.caseNumber?.trim()) throw new Error('Sign in and enter the LRMS case number first.');
    await setDoc(doc(db, 'users', uid, 'preSettlementCases', record.id), JSON.parse(JSON.stringify(record)));
    setNotice('Case saved.');
  }

  function applyProposal(replace: boolean) {
    if (!proposal) return;
    const { details, deeds, plots } = proposal;
    const proposedCase = details.caseNumber;
    if (proposedCase && record.details.caseNumber && matchKey(proposedCase) !== matchKey(record.details.caseNumber)) {
      setNotice('This paste is for a different case. Open a new case before applying it.');
      return;
    }
    const extracted = Object.fromEntries(Object.entries(details).filter(([, value]) => value));
    const preferred = Object.fromEntries(Object.entries(record.details).filter(([, value]) => value));
    change({
      details: replace ? { ...record.details, ...extracted } : { ...extracted, ...preferred },
      deeds: [...record.deeds, ...deeds.filter(deed => !record.deeds.some(current =>
        matchKey(current.number) === matchKey(deed.number) && matchKey(current.date) === matchKey(deed.date)))],
      plots: plots.length && (replace || !record.plots.length) ? plots : record.plots,
      families: record.families.length ? record.families : (record.deeds.length ? record.deeds : deeds).flatMap(deed =>
        (['seller', 'buyer'] as const).filter(side => deed[side]).map(side => ({
          id: crypto.randomUUID(), side, tree: { root: deed[side], members: [] }, status: 'Unverified', deathDate: '', proof: '',
        }))).filter((item, index, all) => all.findIndex(other => other.side === item.side && matchKey(other.tree.root) === matchKey(item.tree.root)) === index),
    });
    setProposal(undefined);
    setNotice(record.deeds.length && deeds.length ? 'Reviewed deed rows and inspection findings kept. Newly identified deeds were added for review.' : 'Review the extracted details.');
  }

  const f = record.findings;
  const errors = [
    ...(!record.details.caseNumber?.trim() || !record.details.applicant?.trim() || !record.details.directionDate?.trim() ? ['Confirm the case, applicant and RI direction date.'] : []),
    ...(!f.visitDate || f.visitConfirmed !== 'Yes' ? ['Confirm the field visit date.'] : []),
    ...(!f.views?.trim() ? ['Enter and review the RI’s views.'] : []),
    ...(record.links.some(row => ['Supported by cited record','Partly supported'].includes(row.correlation) && (!row.reference?.trim() || !row.hal?.trim() || !row.sources?.trim() || row.sources === 'Unavailable')) ? ['Give a Hal link, supporting source and reference for each supported correlation.'] : []),
    ...(f.titleStatus === 'Established on cited evidence' && (!record.title.length || record.title.some(row => !row.person || !row.event || !row.reference)) ? ['Complete the evidenced title steps.'] : []),
    ...(checks.some(([key]) => ['Not required','Required but unavailable'].includes(f[key]) && !f[`${key}Note`]?.trim()) ? ['Record the reason for unavailable or inapplicable findings.'] : []),
  ];
  const submission = record.reviewed && !errors.length;
  const render = () => {
    const report = document.getElementById(targetId);
    if (!report) throw new Error('Open the Annexure-A preview.');
    return prepareReportPdf(report, undefined, 'or')();
  };
  const villageMatches = profile.jurisdiction?.villages.filter(village => matchKey(village.name) === matchKey(record.plots[0]?.village)) ?? [];
  const names = ['Paste & review','Hal / Sabik','Deed, family & title','RI field enquiry','Annexure-A & forwarding'];
  return <section className="mx-auto max-w-6xl space-y-4 p-4">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-bold">Pre-Settlement Deed Mutation · Rule 34(g)</h1>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => reopen(emptyPreSettlement())}>New case</button>
        {uid && <select aria-label="Reopen saved Rule 34(g) case" className="rounded border p-2" value="" onChange={event => {
          const existing = saved.find(item => item.id === event.target.value);
          if (existing) reopen(existing);
        }}><option value="">Reopen saved case</option>{saved.map(item => <option key={item.id} value={item.id}>{item.details.caseNumber} · {item.details.applicant}</option>)}</select>}
        {uid && <button type="button" className={button} disabled={busy} onClick={() => void perform(save)}>Save case</button>}
      </div>
    </header>
    <nav className="flex flex-wrap gap-2" aria-label="Rule 34(g) enquiry steps">{names.map((name, index) => <button key={name} type="button"
      className={button + (step === index ? ' bg-emerald-800 text-white' : '')} aria-current={step === index ? 'step' : undefined}
      onClick={() => setStep(index)}>{index + 1}. {name}</button>)}</nav>
    {notice && <p role="status" className="rounded bg-slate-100 p-2">{notice}</p>}
    {step === 0 && <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>LRMS Landing Page<textarea className={input} rows={7} value={record.landing} onChange={event => change({ landing: event.target.value })} /></label>
        <label>LRMS Order Sheet<textarea className={input} rows={7} value={record.order} onChange={event => change({ order: event.target.value })} /></label>
      </div>
      <button type="button" className={button} disabled={!record.landing.trim() && !record.order.trim()} onClick={() => setProposal(parsePreSettlement(record.landing, record.order))}>Review extracted values</button>
      {proposal && <div className="space-y-2 rounded border p-3">
        {proposal.conflicts.map(message => <p key={message} role="status">{message}</p>)}
        <dl className="grid gap-2 sm:grid-cols-2">{intake.filter(([key]) => proposal.details[key]).map(([key,label]) =>
          <div key={key}><dt className="font-semibold">{label}</dt><dd>{proposal.details[key]}{record.details[key] && record.details[key] !== proposal.details[key] && <p>Previously reviewed: {record.details[key]}</p>}</dd></div>)}</dl>
        <p>{proposal.deeds.length} document rows · {proposal.plots.length} schedule rows</p>
        {proposal.deeds.map((row, index) => <p key={index}>{[row.type, row.number, row.date, row.seller, row.buyer, row.office].filter(Boolean).join(' · ')}</p>)}
        {proposal.plots.map((row, index) => <p key={index}>{plotLabel(row)} · {row.kisam} · {row.acres} Ac. · {row.hectares} Ha.</p>)}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} onClick={() => applyProposal(false)}>Fill missing values</button>
          <button type="button" className={button} onClick={() => {
            if (window.confirm('Replace extracted case fields and LRMS schedule rows? Reviewed deeds and enquiry findings will be kept.')) applyProposal(true);
          }}>Apply revised intake</button>
          <button type="button" className={button} onClick={() => setProposal(undefined)}>Discard proposal</button>
        </div>
      </div>}
      <Fields fields={intake} row={record.details} update={details => change({ details })} />
      <Rows title="LRMS land schedule" rows={record.plots} fields={plotFields} update={plots => change({ plots })} />
    </div>}
    {step === 1 && <div className="space-y-4">
      <h2 className="font-bold">6–7. Hal RoR and corresponding Sabik land</h2>
      {uid && <BhulekhKhataLookup uid={uid} profile={profile} language={language}
        initialVillage={villageMatches.length === 1 ? villageMatches[0].code : undefined}
        initialKhata={record.plots[0]?.khata} onCorrection={result => {
          const relevant = record.plots.filter(row => matchKey(row.khata) === matchKey(result.khata));
          const candidates = result.plots.filter(plot => relevant.some(row => matchKey(row.plot) === matchKey(plot.plot)));
          if (!candidates.length) { setNotice('No reviewed LRMS plot matched this Khata. Review the selection or enter the RoR manually.'); return; }
          if (!window.confirm(`Apply ${candidates.length} plot(s) from ${result.village}, Khata ${result.khata}? Confirm this is the corresponding official RoR.`)) return;
          const additions = candidates.map(plot => ({ village: result.village, khata: result.khata, plot: plot.plot, kisam: plot.kisam,
            area: plot.area, tenants: result.recordedTenantsText, reference: result.source, origin: 'Retrieved',
            lrmsVillage: (() => {
              const villages = [...new Set(relevant.filter(row => matchKey(row.plot) === matchKey(plot.plot)).map(row => row.village).filter(Boolean))];
              return villages.length === 1 ? villages[0] : '';
            })(),
          }));
          change({ hal: [...record.hal.filter(row => !additions.some(item => matchKey(item.village) === matchKey(row.village) &&
            matchKey(item.khata) === matchKey(row.khata) && matchKey(item.plot) === matchKey(row.plot))), ...additions] });
        }} />}
      <label>RoR availability and limitation<input className={input} value={f.rorNote ?? ''} onChange={event => change({ findings: { ...f, rorNote: event.target.value } })} /></label>
      <label>Paste RoR text for manual transcription<textarea className={input} rows={3} value={manualRoR} onChange={event => setManualRoR(event.target.value)} /></label>
      <button type="button" className={button} disabled={!manualRoR.trim()} onClick={() => change({ hal: [...record.hal, { origin: 'Pasted by officer', reference: manualRoR }] })}>Add pasted RoR for review</button>
      <Rows title="Hal RoR plot rows" rows={record.hal} fields={halFields} update={hal => change({ hal })} />
      <div className="space-y-1" role="status">{reviewLand(record).map((flag, index) => <p key={index}>{flag}</p>)}</div>
      <Rows title="Corresponding Sabik particulars and evidence" rows={record.links} fields={linkFields} update={links => change({ links })}
        more={(row, update) => <>
          {record.hal.length > 0 && <fieldset className="flex flex-wrap gap-3"><legend>Link reviewed Hal plots</legend>
            {record.hal.map((hal, index) => {
              const key = plotKey(hal);
              const selected = correlationKeys(row);
              return <label key={index}><input type="checkbox" checked={selected.includes(key)} onChange={event => {
                const next = event.target.checked ? [...new Set([...selected, key])] : selected.filter(item => item !== key);
                update({ ...row, halKeys: JSON.stringify(next), hal: record.hal.filter(item => next.includes(plotKey(item))).map(plotLabel).join('; ') });
              }} /> {plotLabel(hal)}</label>;
            })}
          </fieldset>}
          <fieldset className="flex flex-wrap gap-3"><legend>Supporting sources</legend>{sources.map(source => {
          const chosen = (row.sources ?? '').split(' · ');
          return <label key={source}><input type="checkbox" checked={chosen.includes(source)} onChange={event => update({
            ...row, sources: (event.target.checked ? [...chosen.filter(Boolean),source] : chosen.filter(item => item !== source)).join(' · '),
          })} /> {source}</label>;
        })}</fieldset></>} />
      <label>Correlation limitation<input className={input} value={f.correlationNote ?? ''} onChange={event => change({ findings: { ...f, correlationNote: event.target.value } })} /></label>
    </div>}
    {step === 2 && <div className="space-y-4">
      <Rows title="8. Uploaded documents and separate deed inspection" rows={record.deeds} fields={deedFields} update={deeds => change({ deeds })} />
      <Fields fields={[[ 'sellerLink','9. Seller to Sabik / Hal tenant relationship, predecessor sale and evidence'],['buyerLink','Applicant to vendee relationship, basis and evidence']]}
        row={f} update={findings => change({ findings })} />
      <Rows title="8, 9 and 13. Basis of interest and title steps" rows={record.title} fields={titleFields} update={title => change({ title })} />
      {(['seller','buyer'] as const).map(side => <section key={side} className="space-y-2">
        <h3 className="font-semibold">{side === 'seller' ? 'Seller-side genealogy' : 'Buyer-side genealogy'}</h3>
        {record.families.filter(item => item.side === side).map(item => {
          const update = (patch: Partial<typeof item>) => change({ families: record.families.map(entry => entry.id === item.id ? { ...entry, ...patch } : entry) });
          return <div key={item.id} className="space-y-2 rounded border p-3">
            <Fields fields={[[ 'status','Root status',['Unverified','Alive','Deceased']],['deathDate','Verified date of death'],['proof','Supporting record']]}
              row={{ status: item.status, deathDate: item.deathDate, proof: item.proof }} update={update} />
            <LrmsGenealogy required evidence rootStatus={item.status} language={language} family={item.tree} onChange={tree => { if (tree) update({ tree }); }} />
            {uid && <button className={button} type="button" disabled={busy || !item.tree.root.trim() || !item.tree.members.some(member => member.name.trim())}
              onClick={() => void perform(async () => {
                if (!window.confirm('Save this reviewed family to the Genealogy Vault? Case-specific findings remain in LRMS.')) return;
                await saveRtGenealogy({
                  id: `pre-settlement-${record.id}-${item.id}`, rtName: item.tree.root, rtFatherOrHusbandName: '',
                  sourceModule: 'MANUAL', heirs: item.tree.members.filter(member => member.name.trim()).map(member => ({
                    ...member, isDeceased: Boolean(member.isDeceased && member.statusVerified),
                  })),
                });
                setNotice('Family saved to the Vault.');
              })}>Save reviewed family to Vault</button>}
            <button type="button" className={button} onClick={() => {
              if (window.confirm('Remove this family from the case?')) change({ families: record.families.filter(entry => entry.id !== item.id) });
            }}>Remove family</button>
          </div>;
        })}
        <button type="button" className={button} onClick={() => change({ families: [...record.families,
          { id: crypto.randomUUID(), side, tree: { root: '', members: [] }, status: 'Unverified', deathDate: '', proof: '' },
        ] })}>Add {side} family</button>
      </section>)}
    </div>}
    {step === 3 && <div className="space-y-4">
      <Fields fields={[[ 'ri','2. Enquiry officer'],['visitDate','4. Enquiry date'],['visitConfirmed','4. Date confirmed',yes],
        ['visitDateNote','4. Date limitation'],['place','4. Place'],['claim','5. Claim in gist']]} row={f} update={findings => change({ findings })} />
      <Rows title="Participants" rows={record.participants} fields={[[ 'role','Role',['Applicant','Interested party','Witness','Other']],['name','Name'],['father','Father’s name'],['address','Address']]}
        update={participants => change({ participants })} />
      <Rows title="12. Plot-wise possession" rows={record.possession} fields={possessionFields} update={possession => change({ possession })} />
      <label>Possession limitation<input className={input} value={f.possessionNote ?? ''} onChange={event => change({ findings: { ...f, possessionNote: event.target.value } })} /></label>
      {checks.map(field => <div className="grid gap-2 rounded border p-2 sm:grid-cols-2" key={field[0]}>
        <Fields fields={[field]} row={f} update={findings => change({ findings })} />
        <label className="text-sm">Evidence / source / reason for {field[1]}<input className={input} value={f[`${field[0]}Note`] ?? ''}
          onChange={event => change({ findings: { ...f, [`${field[0]}Note`]: event.target.value } })} /></label>
      </div>)}
    </div>}
    {step === 4 && <div className="space-y-3">
      <label className="flex gap-2"><input type="checkbox" checked={submission} disabled={Boolean(errors.length)}
        onChange={event => { setRecord({ ...record, reviewed: event.target.checked }); setNote(''); }} />
        I have reviewed the findings, limitations and RI’s views for submission.</label>
      {errors.map(error => <p key={error} className="text-sm">{error}</p>)}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy} onClick={() => void perform(() => printReportPdf(render))}>Print / Save as PDF</button>
        <button type="button" className={button} disabled={busy} onClick={() => void perform(async () => {
          downloadFile(new Blob([new Uint8Array(await render())], { type: 'application/pdf' }),
            `Annexure-A-${(record.details.caseNumber || 'case').replace(/[^\w-]/g, '-')}${submission ? '' : '-Draft'}.pdf`);
        })}>{submission ? 'Download submission PDF' : 'Download draft PDF'}</button>
        <button type="button" className={button} onClick={() => setNote(preSettlementForwarding(record, submission))}>Preview forwarding text</button>
      </div>
      {note && <><label>Editable English forwarding note<textarea className={input} rows={12} value={note} onChange={event => setNote(event.target.value)} /></label>
        <button type="button" className={button} onClick={() => void perform(async () => { await navigator.clipboard.writeText(note); setNotice('Forwarding text copied.'); })}>Copy to clipboard</button></>}
      <PreSettlementReport record={record} submission={submission} targetId={targetId} />
    </div>}
  </section>;
}
