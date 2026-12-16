import type { FormatField } from './formatBlanks';
import { templateLabels, writtenValue } from './formatBlanks';

/** What a demarcation case gives a letter: the Tahasildar's reference, the LI case, the land, the party, the boundary tenants and the date. */
export type DemarcationValues = {
  applicant: string; village: string; khata: string; plot: string; date: string; time: string; reference: string;
  address?: string; liCaseNo?: string; tenants?: string[];
};
export type DemarcationStep = 'police' | 'notice' | 'tenants';

/** The case's values for a format's blanks, matched by the blank's name and kind. */
export function demarcationFormatValues(text: string, fields: FormatField[], values: DemarcationValues) {
  const result: Record<string, string> = {};
  let dateUsed = false;
  for (const label of templateLabels(text)) {
    const field = fields.find(item => item.label === label);
    if (field?.kind === 'date') {
      if (field.calendar === 'event' || /demarc|ସୀମା/iu.test(label) || (!dateUsed && !field.calendar && !/due|submit|ଦାଖଲ/iu.test(label))) {
        result[label] = values.date;
        dateUsed = true;
      }
    } else if (field?.kind === 'time') result[label] = values.time;
    else if (/father|husband|ପିତା|ସ୍ୱାମୀ/iu.test(label)) continue;
    else if (/tenant|boundary|adjoin|chak|ଚକ|ପାର୍ଶ୍ୱ/iu.test(label)) result[label] = (values.tenants ?? []).join(', ');
    else if (/\bli\b|land identification|case no|ମାମଲା/iu.test(label)) result[label] = values.liCaseNo ?? '';
    else if (/address|ଠିକଣା/iu.test(label)) result[label] = values.address ?? '';
    else if (/village|mouza|ଗ୍ରାମ|ମୌଜା/iu.test(label)) result[label] = values.village;
    else if (/khata|ଖାତା/iu.test(label)) result[label] = values.khata;
    else if (/plot|ପ୍ଲଟ/iu.test(label)) result[label] = values.plot;
    else if (/ref|ସୂତ୍ର/iu.test(label)) result[label] = values.reference;
    else if (/name|applicant|ନାମ|ଆବେଦ/iu.test(label)) result[label] = values.applicant;
  }
  return result;
}

const blank = '__________';

/** A plain police letter or notice when no format of that kind is saved yet; the RI completes it. */
export function demarcationLetter(step: DemarcationStep, values: DemarcationValues, odia: boolean) {
  const date = writtenValue({ label: '', kind: 'date', calendar: '' }, values.date, odia) || blank;
  const time = writtenValue({ label: '', kind: 'time', calendar: '' }, values.time, odia);
  const land = odia
    ? `${values.village || blank} ମୌଜା ଖାତା ନଂ ${values.khata || blank} ପ୍ଲଟ ନଂ ${values.plot || blank}`
    : `Khata No. ${values.khata || blank}, Plot No. ${values.plot || blank} of village ${values.village || blank}`;
  const li = values.liCaseNo ? odia ? `\nLI ମାମଲା ନଂ: ${values.liCaseNo}` : `\nLI Case No.: ${values.liCaseNo}` : '';
  const tenants = (values.tenants?.length ? values.tenants : [blank, blank]).map((name, index) => `${index + 1}. ${name}`).join('\n');
  if (step === 'tenants') return odia ? `ପ୍ରତି,
${values.village || blank} ମୌଜା ଖାତା ନଂ ${values.khata || blank} ପ୍ଲଟ ନଂ ${values.plot || blank}ର ଚକଦାରମାନେ:
${tenants}
ବିଷୟ: ଜମି ସୀମା ନିର୍ଦ୍ଧାରଣ ନୋଟିସ (ଚକଦାରଙ୍କ ପାଇଁ)
ସୂତ୍ର: ${values.reference || blank}${li}
ଏତଦ୍ୱାରା ଜଣାଯାଉଛି ଯେ, ${values.applicant || blank}ଙ୍କ ଆବେଦନ କ୍ରମେ ${land}ର ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ ${date}${time ? ` ${time}` : ''}ରେ କରାଯିବ। ଚକଦାର ଭାବେ ଆପଣମାନେ ଆବଶ୍ୟକ କାଗଜପତ୍ର ସହ ଘଟଣାସ୍ଥଳରେ ଉପସ୍ଥିତ ରହିବାକୁ ଅନୁରୋଧ, ଯେପରି ଆପଣଙ୍କ ଉପସ୍ଥିତିରେ ସୀମା ନିର୍ଦ୍ଧାରଣ କରାଯାଇପାରିବ।
ଆପଣଙ୍କ ବିଶ୍ୱସ୍ତ` : `To,
The boundary tenants of ${land}:
${tenants}
Sub: Notice to boundary tenants for demarcation of land
Ref: ${values.reference || blank}${li}
You are hereby informed that the demarcation of land under ${land}, applied for by ${values.applicant || blank}, will be taken up on ${date}${time ? ` at ${time}` : ''}. As boundary tenants, you are requested to remain present on the spot with the relevant documents, so that the boundary can be fixed in your presence.
Yours faithfully`;
  if (odia) return step === 'police' ? `ପ୍ରତି,
ଭାରପ୍ରାପ୍ତ ଅଧିକାରୀ,
${blank} ଥାନା
ବିଷୟ: ସୀମା ନିର୍ଦ୍ଧାରଣ ସମୟରେ ପୋଲିସ ସହାୟତା
ସୂତ୍ର: ${values.reference || blank}${li}
ମହାଶୟ,
ଉପରୋକ୍ତ ବିଷୟରେ ସୂଚିତ କରାଯାଉଛି ଯେ, ${values.applicant || blank}ଙ୍କ ଆବେଦନ କ୍ରମେ ${land}ର ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ ${date}${time ? ` ${time}` : ''}ରେ ସ୍ଥିର କରାଯାଇଛି।
ସୀମା ନିର୍ଦ୍ଧାରଣ ସମୟରେ ଆଇନ ଶୃଙ୍ଖଳା ରକ୍ଷା ପାଇଁ ଉକ୍ତ ତାରିଖରେ ଘଟଣାସ୍ଥଳକୁ ପୋଲିସ କର୍ମଚାରୀ ପଠାଇବା ପାଇଁ ଅନୁରୋଧ।
ଆପଣଙ୍କ ବିଶ୍ୱସ୍ତ` : `ପ୍ରତି,
${values.applicant || blank}
${values.address ? `ଠିକଣା: ${values.address}` : `ଗ୍ରାମ: ${values.village || blank}`}
ବିଷୟ: ଜମି ସୀମା ନିର୍ଦ୍ଧାରଣ ନୋଟିସ
ସୂତ୍ର: ${values.reference || blank}${li}
ଏତଦ୍ୱାରା ଜଣାଯାଉଛି ଯେ, ଆପଣଙ୍କ ଆବେଦନ କ୍ରମେ ${land}ର ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ ${date}${time ? ` ${time}` : ''}ରେ କରାଯିବ। ଆପଣ ଆବଶ୍ୟକ କାଗଜପତ୍ର ସହ ଘଟଣାସ୍ଥଳରେ ଉପସ୍ଥିତ ରହିବାକୁ ଅନୁରୋଧ।
ଆପଣଙ୍କ ବିଶ୍ୱସ୍ତ`;
  return step === 'police' ? `To,
The Inspector in Charge,
${blank} Police Station
Sub: Deployment of police staff for demarcation
Ref: ${values.reference || blank}${li}
Sir,
With reference to the above, the demarcation of land under ${land}, applied for by ${values.applicant || blank}, has been fixed on ${date}${time ? ` at ${time}` : ''}.
You are requested to kindly depute police staff to the spot on that date to maintain law and order during the demarcation.
Yours faithfully` : `To,
${values.applicant || blank}
${/^at\b/iu.test(values.address ?? '') ? values.address : `At: ${values.address || values.village || blank}`}
Sub: Notice for demarcation of land
Ref: ${values.reference || blank}${li}
Sir/Madam,
You are hereby informed that the demarcation of land under ${land}, applied for by you, will be taken up on ${date}${time ? ` at ${time}` : ''}. You are requested to remain present on the spot with the relevant documents.
Yours faithfully`;
}
