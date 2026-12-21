import type { FormatField } from './formatBlanks';
import { templateLabels, writtenValue } from './formatBlanks';

type Direction = 'east' | 'west' | 'north' | 'south';
const directionOdia: Record<Direction, string> = { east: 'ପୂର୍ବ', west: 'ପଶ୍ଚିମ', north: 'ଉତ୍ତର', south: 'ଦକ୍ଷିଣ' };
const directionEnglish: Record<Direction, string> = { east: 'East', west: 'West', north: 'North', south: 'South' };

/** What a demarcation case gives a letter: the Tahasildar's reference, the LI case, the land, the party, the boundary tenants and the date. */
export type DemarcationValues = {
  applicant: string; village: string; khata: string; plot: string; date: string; time: string; reference: string;
  /** The Tahasildar's letter date (YYYY-MM-DD), when known. */
  referenceDate?: string;
  address?: string; liCaseNo?: string; sl?: string; tahasil?: string; applicantFather?: string; area?: string; kisam?: string;
  policeStation?: string;
  tenants?: { direction?: Direction; name: string }[];
};
export type DemarcationStep = 'police' | 'notice' | 'tenants';

const tenantText = (tenant: { direction?: Direction; name: string }, odia: boolean) =>
  tenant.direction ? `${tenant.name} (${(odia ? directionOdia : directionEnglish)[tenant.direction]})` : tenant.name;

/** The case's values for a format's blanks, matched by the blank's name and kind. */
export function demarcationFormatValues(text: string, fields: FormatField[], values: DemarcationValues) {
  const result: Record<string, string> = {};
  let dateUsed = false;
  for (const label of templateLabels(text)) {
    const field = fields.find(item => item.label === label);
    const odia = /[\u0B00-\u0B7F]/u.test(label);
    if (field?.kind === 'date') {
      if (field.calendar === 'event' || /demarc|ସୀମା/iu.test(label) || (!dateUsed && !field.calendar && !/due|submit|ଦାଖଲ/iu.test(label))) {
        result[label] = values.date;
        dateUsed = true;
      }
    } else if (field?.kind === 'time') result[label] = values.time;
    else if (/father|husband|ପିତା|ସ୍ୱାମୀ/iu.test(label)) result[label] = values.applicantFather ?? '';
    else if (/tenant|boundary|adjoin|chak|ଚକ|ଚୌହଦ|ପାର୍ଶ୍ୱ/iu.test(label)) result[label] = (values.tenants ?? []).map(tenant => tenantText(tenant, odia)).join(', ');
    else if (/\bli\b|land identification|case no|ମାମଲା/iu.test(label)) result[label] = values.liCaseNo ?? '';
    else if (/police|thana|ଥାନା|ପୋଲିସ/iu.test(label)) result[label] = values.policeStation ?? '';
    else if (/address|ଠିକଣା/iu.test(label)) result[label] = values.address ?? '';
    else if (/village|mouza|ଗ୍ରାମ|ମୌଜା/iu.test(label)) result[label] = values.village;
    else if (/khata|ଖାତା/iu.test(label)) result[label] = values.khata;
    else if (/plot|ପ୍ଲଟ/iu.test(label)) result[label] = values.plot;
    else if (/area|ରକବା|ପରିମାଣ/iu.test(label)) result[label] = values.area ?? '';
    else if (/kisam|କିସମ/iu.test(label)) result[label] = values.kisam ?? '';
    else if (/ref|ସୂତ୍ର/iu.test(label)) result[label] = values.reference + (values.referenceDate ? `${odia ? ' ତାରିଖ ' : ', dated '}${writtenValue({ label: '', kind: 'date', calendar: '' }, values.referenceDate, odia)}` : '');
    else if (/name|applicant|ନାମ|ଆବେଦ/iu.test(label)) result[label] = values.applicant;
  }
  return result;
}

const blank = '__________';
/** A table cell: no line breaks or bars, which would break the table. */
const cell = (value?: string) => (value ?? '').replace(/[|\n\r]+/gu, ' ').trim();
const table = (headings: string[], rows: string[][]) =>
  [`| ${headings.join(' | ')} |`, `| ${headings.map(() => '---').join(' | ')} |`, ...rows.map(row => `| ${row.map(value => cell(value) || ' ').join(' | ')} |`)].join('\n');

/**
 * The standard police intimation and notices (agreed 21 Dec 2026, from the Revenue & DM Department's demarcation SOP of 15.10.2025):
 * the land as a table, the date, time and place, what to bring, and that the demarcation goes ahead if a party is absent.
 * The boundary tenants notice carries a receipt table for each tenant to sign.
 */
export function demarcationLetter(step: DemarcationStep, values: DemarcationValues, odia: boolean) {
  const date = writtenValue({ label: '', kind: 'date', calendar: '' }, values.date, odia) || blank;
  const time = writtenValue({ label: '', kind: 'time', calendar: '' }, values.time, odia);
  const referenceDate = values.referenceDate ? writtenValue({ label: '', kind: 'date', calendar: '' }, values.referenceDate, odia) : '';
  const when = odia ? `ତାରିଖ ${date}${time ? ` ସମୟ ${time}` : ''}ରେ` : `on ${date}${time ? ` at ${time}` : ''}`;
  // The Tahasildar's "Schedule of Lands": Sl. No. | Mouza | Khata No. | Plot No. | Kissam | Area (in acres) | Name of R.T.
  const landRow = [odia ? '୧' : '1', values.village, values.khata, values.plot, values.kisam ?? '', values.area ?? '', values.applicant];
  const land = odia
    ? `ଜମି ବିବରଣୀ:\n\n${table(['କ୍ର.ନଂ', 'ମୌଜା', 'ଖାତା ନଂ', 'ପ୍ଲଟ ନଂ', 'କିସମ', 'ରକବା (ଏକର)', 'ରେକର୍ଡ ପ୍ରଜାଙ୍କ ନାମ'], [landRow])}`
    : `Schedule of Lands:\n\n${table(['Sl. No.', 'Mouza', 'Khata No.', 'Plot No.', 'Kissam', 'Area (in acres)', 'Name of R.T.'], [landRow])}`;
  const reference = odia
    ? `ସୂତ୍ର: ତହସିଲଦାର, ${values.tahasil || blank}ଙ୍କ ପତ୍ର ନଂ ${values.reference || blank}${referenceDate ? ` ତାରିଖ ${referenceDate}` : ''}`
      + `, LI ମାମଲା ନଂ ${values.liCaseNo || blank}${values.sl ? ` (ଆମ କ୍ର.ନଂ ${values.sl})` : ''}`
    : `Ref: Tahasildar, ${values.tahasil || blank} letter No. ${values.reference || blank}${referenceDate ? ` dated ${referenceDate}` : ''}`
      + `, LI Case No. ${values.liCaseNo || blank}${values.sl ? ` (our SL ${values.sl})` : ''}`;
  const applicant = values.applicant || blank;
  const absent = odia
    ? 'ଅନୁପସ୍ଥିତ ରହିଲେ ମଧ୍ୟ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯିବ ଏବଂ ଅନୁପସ୍ଥିତି ସୀମାନିର୍ଦ୍ଧାରଣ ତଦନ୍ତ ବିବରଣୀରେ ଲିପିବଦ୍ଧ କରାଯିବ।'
    : 'If you are absent, the demarcation will still be done and your absence will be recorded in the memorandum of demarcation.';
  const signoff = odia ? 'ଆପଣଙ୍କ ବିଶ୍ୱସ୍ତ' : 'Yours faithfully';

  if (step === 'police') return odia ? `ପ୍ରତି,
ଭାରପ୍ରାପ୍ତ ଅଧିକାରୀ,
${values.policeStation || blank} ଥାନା

ବିଷୟ: ସୀମା ନିର୍ଦ୍ଧାରଣ ସମୟରେ ଶାନ୍ତିଶୃଙ୍ଖଳା ରକ୍ଷା ପାଇଁ ପୋଲିସ ସହାୟତା।
${reference}

ମହାଶୟ,
ଉପରୋକ୍ତ ବିଷୟ ଓ ସୂତ୍ର ପ୍ରତି ଆପଣଙ୍କ ଦୃଷ୍ଟି ଆକର୍ଷଣ କରାଯାଉଛି। ତହସିଲଦାରଙ୍କ ଆଦେଶ କ୍ରମେ ${applicant}ଙ୍କ ଆବେଦିତ ନିମ୍ନଲିଖିତ ଜମିର ସୀମା ନିର୍ଦ୍ଧାରଣ ${when} ଘଟଣାସ୍ଥଳରେ କରାଯିବ।

${land}

ସୀମା ନିର୍ଦ୍ଧାରଣ ଶାନ୍ତିପୂର୍ଣ୍ଣ ଭାବେ ସମ୍ପନ୍ନ କରିବା ପାଇଁ ଉକ୍ତ ତାରିଖ ଓ ସମୟରେ ଘଟଣାସ୍ଥଳକୁ ଆବଶ୍ୟକ ପୋଲିସ କର୍ମଚାରୀ ପଠାଇବା ପାଇଁ ଅନୁରୋଧ। ଉକ୍ତ ଜମିରେ ଶାନ୍ତିଭଙ୍ଗର ଆଶଙ୍କା ଥିଲେ ତାହା ନିର୍ଦ୍ଧାରିତ ତାରିଖ ପୂର୍ବରୁ ନିମ୍ନସ୍ୱାକ୍ଷରକାରୀଙ୍କୁ ଜଣାଇବାକୁ ଅନୁରୋଧ, କାରଣ ସେପରି ସ୍ଥଳେ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯାଇପାରିବ ନାହିଁ।

${signoff}` : `To,
The Inspector in Charge,
${values.policeStation || blank} Police Station

Sub: Police assistance for peaceful conduct of demarcation.
${reference}

Sir,
With reference to the above, the demarcation of the following land, applied for by ${applicant}, will be done on the spot ${when} as ordered by the Tahasildar.

${land}

You are requested to depute the necessary police staff to the spot on that date and time so that the demarcation is done peacefully. If a breach of peace is apprehended over this land, kindly inform the undersigned before that date, as the demarcation cannot then be done.

${signoff}`;

  if (step === 'notice') {
    const to = odia
      ? [applicant, values.applicantFather ? `ପିତା/ସ୍ୱାମୀ ${values.applicantFather}` : '', values.address || `ଗ୍ରାମ ${values.village || blank}`].filter(Boolean).join(',\n')
      : [applicant, values.applicantFather ? `S/o / W/o ${values.applicantFather}` : '', /^at\b/iu.test(values.address ?? '') ? values.address : `At: ${values.address || values.village || blank}`].filter(Boolean).join(',\n');
    return odia ? `ପ୍ରତି,
${to}

ବିଷୟ: ଜମି ସୀମା ନିର୍ଦ୍ଧାରଣ ନୋଟିସ।
${reference}

ଏତଦ୍ୱାରା ଆପଣଙ୍କୁ ଜଣାଯାଉଛି ଯେ, ଆପଣଙ୍କ ଆବେଦନ ଓ ତହସିଲଦାରଙ୍କ ଆଦେଶ କ୍ରମେ ନିମ୍ନଲିଖିତ ଜମିର ସୀମା ନିର୍ଦ୍ଧାରଣ ${when} ଘଟଣାସ୍ଥଳରେ କରାଯିବ।

${land}

ଉକ୍ତ ଦିନ ନିମ୍ନଲିଖିତ କାଗଜପତ୍ର ସହ ଘଟଣାସ୍ଥଳରେ ଉପସ୍ଥିତ ରହିବେ:
୧. ହାଲ ଖତିୟାନର ନକଲ
୨. ବନ୍ଦୋବସ୍ତ ନକ୍ସା ବା ପଞ୍ଜୀକୃତ ଦଲିଲ ସହ ସଂଲଗ୍ନ ଟ୍ରେସ ନକ୍ସା
୩. ପଞ୍ଜୀକୃତ ଦଲିଲ (ଯଦି ଥାଏ)

ଚୌହଦୀ ପ୍ରଜାମାନଙ୍କୁ ମଧ୍ୟ ଏ ବିଷୟରେ ଜଣାଇବାକୁ ଅନୁରୋଧ। ${absent} ସୀମା ନିର୍ଦ୍ଧାରଣ ପରେ ତଦନ୍ତ ବିବରଣୀ ଓ ଟ୍ରେସ ନକ୍ସାରେ ଉପସ୍ଥିତ ପକ୍ଷମାନଙ୍କ ଦସ୍ତଖତ ନିଆଯିବ।

${signoff}` : `To,
${to}

Sub: Notice for demarcation of land.
${reference}

You are hereby informed that, on your application and as ordered by the Tahasildar, the demarcation of the following land will be done on the spot ${when}.

${land}

You are requested to remain present on the spot on that day with:
1. A copy of the latest RoR
2. The settlement map, or the trace map attached to the registered deed
3. The registered deed, if any

Please also inform the boundary tenants. ${absent} After the demarcation, the parties present will sign the memorandum of demarcation and the trace map.

${signoff}`;
  }

  const tenants = values.tenants?.length ? values.tenants : [{ name: '' }, { name: '' }, { name: '' }, { name: '' }];
  const receipt = odia
    ? table(['କ୍ର.ନଂ', 'ଦିଗ', 'ଚୌହଦୀ ପ୍ରଜାଙ୍କ ନାମ', 'ଦସ୍ତଖତ / ଟିପଚିହ୍ନ', 'ପ୍ରାପ୍ତି ତାରିଖ'],
      tenants.map((tenant, index) => [`${index + 1}`.replace(/[0-9]/gu, digit => '୦୧୨୩୪୫୬୭୮୯'[Number(digit)]), tenant.direction ? directionOdia[tenant.direction] : '', tenant.name, '', '']))
    : table(['No.', 'Direction', 'Boundary tenant', 'Signature / thumb impression', 'Date of receipt'],
      tenants.map((tenant, index) => [`${index + 1}`, tenant.direction ? directionEnglish[tenant.direction] : '', tenant.name, '', '']));
  return odia ? `ପ୍ରତି,
ନିମ୍ନ ସାରଣୀରେ ଲିଖିତ ଚୌହଦୀ ପ୍ରଜାମାନେ,
ମୌଜା ${values.village || blank}

ବିଷୟ: ଜମି ସୀମା ନିର୍ଦ୍ଧାରଣ ନୋଟିସ (ଚୌହଦୀ ପ୍ରଜାଙ୍କ ପାଇଁ)।
${reference}

ଏତଦ୍ୱାରା ଜଣାଯାଉଛି ଯେ, ${applicant}ଙ୍କ ଆବେଦନ ଓ ତହସିଲଦାରଙ୍କ ଆଦେଶ କ୍ରମେ ନିମ୍ନଲିଖିତ ଜମିର ସୀମା ନିର୍ଦ୍ଧାରଣ ${when} ଘଟଣାସ୍ଥଳରେ କରାଯିବ।

${land}

ଆପଣମାନଙ୍କ ଜମି ଉକ୍ତ ଜମି ସହ ଲାଗିଥିବାରୁ, ନିଜ ଖତିୟାନ ବା କାଗଜପତ୍ର ସହ ଉପସ୍ଥିତ ରହି ଆପଣଙ୍କ ସମ୍ମୁଖରେ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଇବାକୁ ଅନୁରୋଧ। ${absent}

${signoff}

ନୋଟିସ ପ୍ରାପ୍ତି:

${receipt}` : `To,
The boundary tenants listed in the table below,
Mouza ${values.village || blank}

Sub: Notice to boundary tenants for demarcation of land.
${reference}

You are hereby informed that, on the application of ${applicant} and as ordered by the Tahasildar, the demarcation of the following land will be done on the spot ${when}.

${land}

As your land adjoins this land, you are requested to remain present with your RoR or other papers so that the boundary is fixed in your presence. ${absent}

${signoff}

Receipt of notice:

${receipt}`;
}
