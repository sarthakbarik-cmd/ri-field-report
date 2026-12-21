import type { ReactNode } from 'react';
import { RevenueLineGenealogyTree, genealogyRootState } from '../common/RevenueLineGenealogyTree';
import { correlationKeys, plotKey, plotLabel, type PreSettlementCase, type Row } from '../../utils/preSettlementMutation';

const unknown = 'ଯାଞ୍ଚ ହୋଇନାହିଁ';
const status: Record<string,string> = {
  Unverified: unknown, Yes: 'ହଁ', No: 'ନା', Disputed: 'ବିବାଦୀୟ', Unavailable: 'ଉପଲବ୍ଧ ନାହିଁ', Alive: 'ଜୀବିତ', Deceased: 'ମୃତ',
  Retrieved: 'ଭୂଲେଖରୁ ମିଳିଛି', 'Pasted by officer': 'ଅଧିକାରୀଙ୍କ ଦ୍ୱାରା ଦିଆଯାଇଛି', Inspected: 'ଦଲିଲ ଦେଖାଯାଇଛି',
  'Fresh online': 'ନୂତନ ଅନଲାଇନ ମାମଲା', 'Transferred R.P. / CCMS': 'ସ୍ଥାନାନ୍ତରିତ ଆର୍‌.ପି. / ସିସିଏମ୍‌ଏସ୍',
  'Supported by cited record': 'ଉଲ୍ଲେଖିତ ଦଲିଲ ଦ୍ୱାରା ସମର୍ଥିତ', 'Partly supported': 'ଆଂଶିକ ସମର୍ଥିତ', 'Discrepancy found': 'ଅସଙ୍ଗତି ମିଳିଛି',
  'Named vendee': 'ଦଲିଲରେ ଉଲ୍ଲେଖିତ କ୍ରେତା', Succession: 'ଉତ୍ତରାଧିକାର', 'Subsequent registered transfer': 'ପରବର୍ତ୍ତୀ ପଞ୍ଜୀକୃତ ହସ୍ତାନ୍ତର',
  'Other documented basis': 'ଅନ୍ୟ ଦଲିଲ ଆଧାର', Verified: 'ଯାଞ୍ଚ ହୋଇଛି', 'Required but not produced': 'ଆବଶ୍ୟକ, ଦାଖଲ ହୋଇନାହିଁ', 'Not required': 'ଆବଶ୍ୟକ ନାହିଁ',
  'Required but unavailable': 'ଆବଶ୍ୟକ, ଉପଲବ୍ଧ ନାହିଁ', Attached: 'ସଂଲଗ୍ନ', 'Whole plot': 'ସମଗ୍ର ପ୍ଲଟ', 'Part of plot': 'ଆଂଶିକ ପ୍ଲଟ',
  'Established on cited evidence': 'ଉଲ୍ଲେଖିତ ପ୍ରମାଣରେ ସ୍ଥାପିତ', 'Partly established': 'ଆଂଶିକ ସ୍ଥାପିତ', 'Could not be verified': 'ଯାଞ୍ଚ କରିହେଲା ନାହିଁ',
  Agriculture: 'କୃଷି', Residential: 'ବାସଗୃହ', Vacant: 'ଖାଲି', Mixed: 'ମିଶ୍ରିତ', Other: 'ଅନ୍ୟ',
  Applicant: 'ଆବେଦକ', 'Interested party': 'ସ୍ୱାର୍ଥସମ୍ପୃକ୍ତ ପକ୍ଷ', Witness: 'ସାକ୍ଷୀ',
  Son: 'ପୁତ୍ର', Daughter: 'କନ୍ୟା', Wife: 'ପତ୍ନୀ', Husband: 'ସ୍ୱାମୀ', Mother: 'ମାତା', Father: 'ପିତା',
  Grandson: 'ନାତି', Granddaughter: 'ନାତୁଣୀ', Brother: 'ଭାଇ', Sister: 'ଭଉଣୀ',
};
const value = (text?: string) => text?.trim() ? status[text] ?? text : unknown;
const joined = (...parts: (string | undefined)[]) => parts.filter(Boolean).map(value).join(' · ') || unknown;
const scheduleHeaders = ['କ୍ରମ','ରାଜସ୍ୱ ଗ୍ରାମ','ଖାତା','ପ୍ଲଟ','ମୋଟ ଏକର','କିସମ','ସ୍ୱତ୍ୱ','ରେକର୍ଡଭୁକ୍ତ ରୟତ'];
const schedule = (row?: Row, i?: number) => row ? [
  String((i ?? 0) + 1), value(row.village), value(row.khata), value(row.plot), value(row.area), value(row.kisam), value(row.satwa), value(row.tenants),
] : Array.from({length: 8}, () => '—');
const tableStyle = 'my-2 w-full border-collapse text-xs [&_td]:border [&_td]:p-1 [&_th]:border [&_th]:bg-slate-100 [&_th]:p-1';
function Table({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) {
  return <table className={tableStyle}><thead><tr>{headings.map((label, index) => <th key={index}>{label}</th>)}</tr></thead>
    <tbody>{(rows.length ? rows : [headings.map(() => '—')]).map((row,i) => <tr key={i}>{row.map((cell,j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table>;
}

export function PreSettlementReport({ record, submission, targetId }: { record: PreSettlementCase; submission: boolean; targetId: string }) {
  const { details: d, findings: f } = record;
  const finding = (key: string) => joined(f[key] || unknown, f[`${key}Note`]);
  const caption = <><h2 className="text-center font-bold">ପରିଶିଷ୍ଟ–କ (Annexure-A) · ବନ୍ଦୋବସ୍ତ ପୂର୍ବ ଦଲିଲ ଆଧାରିତ ଦାଖଲ ଖାରଜ</h2>
    <p className="text-center">୩୪(ଗ) · ଓଡ଼ିଶା ସର୍ଭେ ଓ ବନ୍ଦୋବସ୍ତ ନିୟମାବଳୀ, ୧୯୬୨ · ମାମଲା {value(d.caseNumber)}</p>
    {!submission && <p className="text-center">ଖସଡ଼ା · ଅଧିକାରୀଙ୍କ ସମୀକ୍ଷା ପାଇଁ</p>}</>;
  const linked = (row: Row, hal: Row) => {
    const keys = correlationKeys(row);
    return keys.length ? keys.includes(plotKey(hal)) : (row.hal ?? '').split(';').some(label => label.trim() === plotLabel(hal));
  };
  const pairs = record.links.flatMap((row, i) => {
    const matches = record.hal.filter(hal => linked(row, hal));
    return (matches.length ? matches : [undefined]).map(hal => [...schedule(hal, i), ...schedule(row, i)]);
  });
  const unpaired = record.hal.filter(hal => !record.links.some(link => linked(link, hal)));
  const rows = [...pairs, ...unpaired.map((row,i) => [...schedule(row,i), ...schedule()])];
  return <article id={targetId} lang="or" data-landscape-report className="space-y-5 bg-white p-3 text-sm text-slate-950">
    <section className="pdf-page space-y-2">{caption}
      <Table headings={['କ୍ରମ ଓ ବିବରଣୀ','ତଥ୍ୟ','କ୍ରମ ଓ ବିବରଣୀ','ତଥ୍ୟ']} rows={[
        ['୧. ମୂଳ ଆର୍‌.ପି. ମାମଲା ନଂ', d.rp || '—','ମାମଲାର ଉତ୍ପତ୍ତି', value(d.origin)],
        ['୨. ରାଜସ୍ୱ ନିରୀକ୍ଷକ',value(f.ri),'୩. ରାଜସ୍ୱ ନିରୀକ୍ଷକ ସର୍କଲ',value(d.circle)],
        ['୪. ତଦନ୍ତ ତାରିଖ ଓ ସ୍ଥାନ',joined(f.visitConfirmed === 'Yes' ? f.visitDate : unknown,f.place,f.visitDateNote),'ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କୁ ନିର୍ଦ୍ଦେଶ ତାରିଖ',value(d.directionDate)],
        ['ଆବେଦକ',value(d.applicant),'ପିତା / ସ୍ୱାମୀଙ୍କ ନାମ (LRMS)',joined(d.parent, d.parentLabel, d.parent ? 'ସମ୍ପର୍କ ଯାଞ୍ଚ ବାକି' : '')],
        ['ମାମଲା ତାରିଖ',value(d.caseDate),'ତହସିଲ',value(d.tahasil)],
      ]}/>
      <p>୫. ଆବେଦକଙ୍କ ଦାବିର ସାରାଂଶ: {value(f.claim)}</p>
      <table data-report-column-widths="18,41,28,28,36,38,29,*,18,41,28,28,36,38,29,*" className={tableStyle}><thead><tr><th colSpan={8}>୬. ହାଲ ଜମି ତଫସିଲ</th><th colSpan={8}>୭. ସମ୍ପୃକ୍ତ ସାବିକ ଜମି ତଫସିଲ</th></tr>
        <tr>{[...scheduleHeaders,...scheduleHeaders].map((h,i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>{(rows.length ? rows : [[...schedule(), ...schedule()]]).map((row,i) => <tr key={i}>{row.map((cell,j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table>
      <Table headings={['LRMS ଗ୍ରାମ','ଖାତା','ପ୍ଲଟ','କିସମ','ହସ୍ତାନ୍ତରିତ ଏକର','ହେକ୍ଟର']} rows={record.plots.map(row =>
        [row.village,row.khata,row.plot,row.kisam,row.acres,row.hectares].map(value))} />
      {record.hal.map((row,i) => <p key={i}>ହାଲ ଖତିୟାନ: {joined(row.village,row.khata,row.plot,row.origin,row.reference)} · ଚୂଡ଼ାନ୍ତ ପ୍ରକାଶନ: {value(row.publication)}</p>)}
      {record.links.map((row,i) => <p key={i}>ହାଲ–ସାବିକ ସମ୍ପର୍କ: {joined(row.hal,row.plot,row.correlation,row.sources,row.reference,row.date,row.discrepancy)}</p>)}
      {!record.links.length && <p>ହାଲ–ସାବିକ ସମ୍ପର୍କ: {joined(unknown,f.correlationNote)}</p>}
    </section>
    <section className="pdf-page space-y-2">{caption}
      <h3>୮. ଆବେଦକ କିପରି ସ୍ୱାର୍ଥ ଅର୍ଜନ କରିଛନ୍ତି</h3>
      <Table headings={['ଦଲିଲ ନଂ ଓ ତାରିଖ','ବିକ୍ରେତା','କ୍ରେତା','ମୂଳ ଦଲିଲର ଜମି ତଫସିଲ','ମୋଟ ଏକର / ବିକ୍ରୀ ଏକର','ଯାଞ୍ଚ ଓ ଆଧାର']}
        rows={record.deeds.map(row => [joined(row.type,row.number,row.date,row.office),value(row.seller),value(row.buyer),
          row.inspected === 'Inspected' ? joined(row.village,row.khata,row.plot,row.kisam) : unknown,
          row.inspected === 'Inspected' ? `${value(row.area)} / ${value(row.extent)}` : unknown,
          joined(row.inspected || unknown,row.source,row.publicationComparison,row.notes)])} />
      <p>୯. ବିକ୍ରେତା, ପୂର୍ବାଧିକାରୀ ଓ ହାଲ ରୟତଙ୍କ ସମ୍ପର୍କ: {finding('sellerLink')}</p>
      <p>ଆବେଦକ ଓ କ୍ରେତାଙ୍କ ସମ୍ପର୍କ ଏବଂ ଦାବିର ଆଧାର: {finding('buyerLink')}</p>
      <div className="grid grid-cols-2 gap-3" data-report-stacked-columns>
        {(['seller','buyer'] as const).map(side => <div key={side} data-report-svg-width="320" data-report-svg-height="130">
          <h3>{side === 'seller' ? 'ବିକ୍ରେତାଙ୍କ ବଂଶାବଳୀ' : 'କ୍ରେତାଙ୍କ ବଂଶାବଳୀ'}</h3>
          {record.families.filter(family => family.side === side).map(family => <div key={family.id}>
            <p>{joined(family.tree.root,family.status,family.status === 'Deceased' ? family.deathDate : '',family.proof)}</p>
            {family.tree.root.trim() && <RevenueLineGenealogyTree rootName={family.tree.root} rootSubtitle={value(family.status)} rootState={genealogyRootState(family.status)}
              nodes={family.tree.members.some(member => member.name.trim())
                ? family.tree.members.filter(member => member.name.trim()).map(member => ({ ...member, statusVerified: Boolean(member.statusVerified), age: Number(member.age) || undefined }))
                : [{ id: `${family.id}-blank`, name: '________', relationship: '—', statusVerified: false }]}
              isPrintVersion compact />}
            <Table headings={['ନାମ','ପିତା / ସ୍ୱାମୀ','ସମ୍ପର୍କ','ସ୍ଥିତି','ଠିକଣା','ପ୍ରମାଣ']}
              rows={family.tree.members.filter(member => member.name.trim()).map(member => [member.name, value(member.fatherOrHusbandName),
                value(member.relationship), member.statusVerified ? value(member.isDeceased ? 'Deceased' : 'Alive') : unknown, value(member.address),value(member.proofReference)])} />
          </div>)}
        </div>)}
      </div>
      <p>୧୦. ଅନୁସୂଚିତ ଜାତି / ଜନଜାତି ଜମି ଓ ଅନୁମତି: {finding('scst')} · {finding('permission')} · {finding('permissionRef')}</p>
      <p>୧୧. ଓଏଲ୍‌ଆର୍ ଆଇନ, ୧୯୬୦: {finding('olrApplies')} / {finding('olr')} · ବିନିୟମ ୨, ୧୯୫୬: {finding('regulationApplies')} / {finding('regulation')} · ଅନ୍ୟ ବିଧାନ: {finding('otherApplies')} / {finding('otherLaw')}</p>
    </section>
    <section className="pdf-page space-y-2">{caption}
      <h3>୧୨. ଶାନ୍ତିପୂର୍ଣ୍ଣ ଦଖଲ, ଜମିର ପ୍ରକୃତି ଓ ବ୍ୟବହାର</h3>
      <Table headings={['ପ୍ଲଟ / ଅଂଶ','ଦଖଲକାରୀ','ଦଖଲ ଏକର','ସ୍ଥିତି ଓ ବ୍ୟବହାର','ସୀମା, ତୃତୀୟ ପକ୍ଷ ଓ ପ୍ରମାଣ']}
        rows={record.possession.map(row => [value(row.plot),value(row.person),value(row.area),joined(row.peaceful,row.nature,row.use),joined(row.boundaries,row.thirdParty,row.source,row.notes)])} />
      <p>ତଦନ୍ତ ସମୟରେ ଆପତ୍ତି: {finding('objections')} · {value(f.possessionNote)}</p>
      <h3>୧୩. ସାବିକ ରେକର୍ଡଭୁକ୍ତ ରୟତଠାରୁ ଆବେଦକ ପର୍ଯ୍ୟନ୍ତ ସ୍ୱତ୍ୱର କ୍ରମ: {finding('titleStatus')}</h3>
      {f.titleStatus === 'Established on cited evidence' && record.title.length > 0 &&
        <p>{record.title.map(row => joined(row.person,row.event,row.reference)).join(' → ')}</p>}
      {record.title.length > 0 && <Table headings={['କ୍ରମ','ବ୍ୟକ୍ତି / ଭୂମିକା','ଘଟଣା ଓ ତାରିଖ','ଜମି','ପ୍ରମାଣ']}
        rows={record.title.map((row,i) => [String(i+1),joined(row.person,row.role),joined(row.basis,row.event,row.date),value(row.land),value(row.reference)])}/>}
      <p>୧୪. ଜମିର ଅଂଶ: {finding('extent')} · ମାପ: {finding('measurement')} · ଉପବିଭାଜନ: {finding('subdivision')} · ନକ୍ସା ସଂଶୋଧନ: {finding('mapCorrection')}</p>
      <p>୧୫. ନକ୍ସା ପ୍ରତିଲିପି ଓ ଟ୍ରେସ୍ ମାନଚିତ୍ର: {finding('map')} · {finding('traceMap')}</p>
      <p>୧୬. ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ମତାମତ: {finding('views')}</p>
      <div className="signature-block ink-signature-rows">
        <Table headings={['ଭୂମିକା','ନାମ','ପିତାଙ୍କ ନାମ','ଠିକଣା','ସ୍ୱାକ୍ଷର']}
          rows={Array.from({length:Math.max(3,record.participants.length)},(_,i) => {
            const row = record.participants[i];
            return [row?.role ? value(row.role) : '—',row?.name || '',row?.father || '',row?.address || '', '____________'];
          })} />
      </div>
      <div data-ri-signoff className="ml-auto w-64 text-center">
        <div data-ri-signature-slot className="border-b border-slate-700" />
        <p className="font-semibold">ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ ସ୍ୱାକ୍ଷର</p>
        <p>{value(f.ri)}</p>
        <p>ତାରିଖ: __________</p>
      </div>
    </section>
  </article>;
}
