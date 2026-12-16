import type { FormatField } from './formatBlanks';
import { templateLabels, writtenValue } from './formatBlanks';

/** What a demarcation case gives a letter: the Tahasildar's reference, the land, the party and the date. */
export type DemarcationValues = { applicant: string; village: string; khata: string; plot: string; date: string; time: string; reference: string };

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
export function demarcationLetter(step: 'police' | 'notice', values: DemarcationValues, odia: boolean) {
  const date = writtenValue({ label: '', kind: 'date', calendar: '' }, values.date, odia) || blank;
  const time = writtenValue({ label: '', kind: 'time', calendar: '' }, values.time, odia);
  const land = odia
    ? `${values.village || blank} ମୌଜା ଖାତା ନଂ ${values.khata || blank} ପ୍ଲଟ ନଂ ${values.plot || blank}`
    : `Khata No. ${values.khata || blank}, Plot No. ${values.plot || blank} of village ${values.village || blank}`;
  if (odia) return step === 'police' ? `ପ୍ରତି,
ଭାରପ୍ରାପ୍ତ ଅଧିକାରୀ,
${blank} ଥାନା
ବିଷୟ: ସୀମା ନିର୍ଦ୍ଧାରଣ ସମୟରେ ପୋଲିସ ସହାୟତା
ସୂତ୍ର: ${values.reference || blank}
ମହାଶୟ,
ଉପରୋକ୍ତ ବିଷୟରେ ସୂଚିତ କରାଯାଉଛି ଯେ, ${values.applicant || blank}ଙ୍କ ଆବେଦନ କ୍ରମେ ${land}ର ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ ${date}${time ? ` ${time}` : ''}ରେ ସ୍ଥିର କରାଯାଇଛି।
ସୀମା ନିର୍ଦ୍ଧାରଣ ସମୟରେ ଆଇନ ଶୃଙ୍ଖଳା ରକ୍ଷା ପାଇଁ ଉକ୍ତ ତାରିଖରେ ଘଟଣାସ୍ଥଳକୁ ପୋଲିସ କର୍ମଚାରୀ ପଠାଇବା ପାଇଁ ଅନୁରୋଧ।
ଆପଣଙ୍କ ବିଶ୍ୱସ୍ତ` : `ପ୍ରତି,
${values.applicant || blank}
ଗ୍ରାମ: ${values.village || blank}
ବିଷୟ: ଜମି ସୀମା ନିର୍ଦ୍ଧାରଣ ନୋଟିସ
ସୂତ୍ର: ${values.reference || blank}
ଏତଦ୍ୱାରା ଜଣାଯାଉଛି ଯେ, ${land}ର ସୀମା ନିର୍ଦ୍ଧାରଣ ତାରିଖ ${date}${time ? ` ${time}` : ''}ରେ କରାଯିବ। ଆପଣ ଓ ପାର୍ଶ୍ୱବର୍ତ୍ତୀ ଜମି ମାଲିକମାନେ ଆବଶ୍ୟକ କାଗଜପତ୍ର ସହ ଘଟଣାସ୍ଥଳରେ ଉପସ୍ଥିତ ରହିବାକୁ ଅନୁରୋଧ।
ଆପଣଙ୍କ ବିଶ୍ୱସ୍ତ`;
  return step === 'police' ? `To,
The Inspector in Charge,
${blank} Police Station
Sub: Deployment of police staff for demarcation
Ref: ${values.reference || blank}
Sir,
With reference to the above, the demarcation of land under ${land}, applied for by ${values.applicant || blank}, has been fixed on ${date}${time ? ` at ${time}` : ''}.
You are requested to kindly depute police staff to the spot on that date to maintain law and order during the demarcation.
Yours faithfully` : `To,
${values.applicant || blank}
At: ${values.village || blank}
Sub: Notice for demarcation of land
Ref: ${values.reference || blank}
Sir/Madam,
You are hereby informed that the demarcation of land under ${land} will be taken up on ${date}${time ? ` at ${time}` : ''}. You and the adjoining land owners are requested to remain present on the spot with the relevant documents.
Yours faithfully`;
}
