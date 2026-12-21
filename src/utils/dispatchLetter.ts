import type { RIProfile } from '../types';
import { odiaProfileLabels } from './profileOdia';
import type { DispatchEntry, LetterDraft } from '../services/dispatchRegister';

const labels = {
  recipient: /^(?:to|ପ୍ରାପ୍ତେଷୁ|ପ୍ରତି)(?:\s*[:,：–-]\s*(.*)|\s+((?:the\s+)?tahasildar\b.*))?$/iu,
  subject: /^(?:sub(?:ject)?\.?|ବିଷୟ)\s*[:：–-]\s*(.*)$/iu,
  reference: /^(?:ref(?:erence)?\.?|ସୂତ୍ର|ସନ୍ଦର୍ଭ)\s*[:：–-]\s*(.*)$/iu,
  enclosure: /^(?:encl(?:osure)?s?\.?|ସଂଲଗ୍ନ)\s*[:：–-]\s*(.*)$/iu,
};
const officeHeader = /^(?:(?:office of (?:the )?revenue inspector|କାର୍ଯ୍ୟାଳୟ(?:ର)?\s*ରାଜସ୍ୱ ନିରୀକ୍ଷକ)|(?:tahasil|ତହସିଲ)\s*[:–-].*(?:district|ଜିଲ୍ଲା))/iu;
const issueLine = /^(?:letter\s*(?:no\.?|number)|ପତ୍ର\s*ସଂଖ୍ୟା|date|ତାରିଖ)(?=\s*[:：–/_-]|\s+[0-9୦-୯—])/iu;
const greeting = /^(?:(?:dear\s+)?(?:sir\s*\/\s*madam|sir|madam)|ମହାଶୟ(?:ା)?|ମାନନୀୟ ମହାଶୟ(?:ା)?)\s*[,.:।]?$/iu;
export const signoff = /^(?:yours\s+(?:faithfully|sincerely|truly)|faithfully|sincerely|(?:ଆପଣଙ୍କ(?:ର)?\s+)?ବିଶ୍ୱସ୍ତ|ବିନୀତ)\s*[,.:।]?$/iu;
const officerLine = /(?:revenue inspector|ରାଜସ୍ୱ ନିରୀକ୍ଷକ)/iu;

const reportTitle = /^(?:କ୍ଷେତ୍ର\s*ତଦନ୍ତ\s*ପ୍ରତିବେଦନ|field (?:enquiry|inquiry|investigation) report)$/iu;
const caseCaption = /^(?:ବିକ୍ରୟ-କ୍ରୟ ପ୍ରାକ୍-ବନ୍ଦୋବସ୍ତ ମାମଲା ନଂ|pre[- ]settlement case (?:no\.?|number))\s*[–:-]?\s*[୦-୯0-9/]+$/iu;

function plainLine(line: string) {
  return line.replace(/\\([*_])/gu, '$1').replace(/\*\*([^*]+)\*\*/gu, '$1').replace(/\\\s*$/u, '').trimEnd();
}

export function repeatedLetterHeadings(text: string) {
  const matches = new Map<string, string[]>();
  for (const line of text.split(/\r?\n/u)) {
    const value = plainLine(line).trim().replace(/^#{1,6}\s+/u, '');
    const heading = Object.entries(labels).find(([, pattern]) => pattern.test(value))?.[0]
      ?? (greeting.test(value) ? 'salutation' : officeHeader.test(value) ? 'letterhead' : undefined);
    if (heading) matches.set(heading, [...(matches.get(heading) ?? []), value]);
  }
  return Array.from(matches.values()).filter(lines => lines.length > 1).flat();
}

export function parsePastedLetter(text: string): Partial<LetterDraft> {
  const result: Partial<LetterDraft> = {};
  const lines = text.trim().split(/\r?\n/).map(line => line.replace(/\\\s*$/u, ''));
  const body: string[] = [];
  const hasRecipientHeading = lines.some(line => labels.recipient.test(plainLine(line).trim()));
  let inPreamble = true;
  let seenGreeting = false;
  let collectingRecipient = false;
  let recipient: string[] = [];
  const finishRecipient = () => {
    if (recipient.length && !result.recipient) result.recipient = recipient.join('\n');
    collectingRecipient = false;
    recipient = [];
  };

  for (const [index, line] of lines.entries()) {
    const value = plainLine(line).trim().replace(/^#{1,6}\s+/u, '');
    if (inPreamble && (reportTitle.test(value) || caseCaption.test(value))) continue;
    if (signoff.test(value)) {
      const tail = lines.slice(index + 1).filter(line => line.trim());
      if (tail.length <= 8 && tail.some(line => officerLine.test(line))) break;
    }
    if (greeting.test(value)) {
      finishRecipient();
      inPreamble = false;
      if (!seenGreeting) body.push(line);
      seenGreeting = true;
      continue;
    }
    const heading = Object.entries(labels).find(([, pattern]) => pattern.test(value));
    if (heading && (inPreamble || heading[0] === 'enclosure')) {
      finishRecipient();
      const [name, pattern] = heading;
      const key = name as keyof typeof labels;
      const match = value.match(pattern);
      const fieldValue = (match?.[1] ?? match?.[2])?.trim();
      if (key === 'recipient') {
        collectingRecipient = true;
        if (fieldValue) recipient.push(fieldValue);
      } else if (fieldValue && !result[key]) {
        result[key] = fieldValue;
      }
      continue;
    }
    if (inPreamble && (officeHeader.test(value) || issueLine.test(value))) {
      finishRecipient();
      continue;
    }
    if (collectingRecipient) {
      if (value) {
        recipient.push(value);
        continue;
      }
      if (recipient.length) finishRecipient();
      continue;
    }
    if (value && (!hasRecipientHeading || result.recipient || result.subject || result.reference)) inPreamble = false;
    body.push(line);
  }
  finishRecipient();
  result.body = body.join('\n').trim();
  return result;
}

export function numberedFullLetter(text: string, language: LetterDraft['language'], number: string, date: string) {
  const lines = text.split(/\r?\n/u);
  const numberLabel = /^\s*((?:letter\s*(?:no\.?|number)|ପତ୍ର\s*ସଂଖ୍ୟା)\s*[:：–-]?\s*)(?:[0-9୦-୯]+(?:[/-][0-9୦-୯]+)*|[_—-]+)?/iu;
  const dateLabel = /(^\s*|\s+)(?:date|dated|ତାରିଖ)(?=\s*[:：–-]|\s+[0-9୦-୯_—-])\s*[:：–-]?\s*(?:[0-9୦-୯]+(?:[./-][0-9୦-୯]+)*|[_—-]+)?/iu;
  const preamble = lines.findIndex(line => ['recipient', 'subject', 'reference'].some(key =>
    labels[key as 'recipient' | 'subject' | 'reference'].test(plainLine(line).trim())));
  const end = preamble < 0 ? Math.min(lines.length, 8) : preamble;
  const [numberField, dateField] = letterNumberLine(language, number, date).split('     ');
  let hasNumber = false;
  let hasDate = false;
  for (let i = 0; i < end; i++) {
    lines[i] = lines[i].replace(numberLabel, (match, _label: string, offset: number, line: string) => {
      hasNumber = true;
      // "Letter No.      Date: …" with no number yet: the spaces before Date stay, so Date is still found.
      return numberField + (/\s$/u.test(match) || line.slice(offset + match.length).match(/^\s/u) ? '    ' : '');
    });
    lines[i] = lines[i].replace(dateLabel, (_, spacing: string) => { hasDate = true; return spacing + dateField; });
  }
  const missing = [!hasNumber && numberField, !hasDate && dateField].filter(Boolean).join('     ');
  if (missing) lines.splice(end, 0, missing);
  return lines.join('\n');
}

export const dispatchEmblem = import.meta.env.BASE_URL + 'assets/dispatch-emblem.png';

export function letterNumberLine(language: LetterDraft['language'], number: string, date: string) {
  const displayDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('.') : date;
  const localized = (text: string) => text.replace(/[0-9]/g, digit => '୦୧୨୩୪୫୬୭୮୯'[Number(digit)]);
  return language === 'or' ? `ପତ୍ର ସଂଖ୍ୟା: ${localized(number)}     ତାରିଖ: ${localized(displayDate)}` : `Letter No.: ${number}     Date: ${displayDate}`;
}

export function letterParagraphs(entry: LetterDraft, officialAddress = false) {
  const odia = entry.language === 'or';
  const address = entry.recipient.trim();
  const tahasildar = odia
    ? /^(?:ମାନନୀୟ[\s,।]*)?ତହସିଲଦାର(?=[\s,।]|$)/u
    : /^(?:the\s+)?tahasildar\b/iu;
  const recipient = officialAddress && tahasildar.test(address)
    ? (odia ? 'ପ୍ରାପ୍ତେଷୁ:\n' : 'To\n') + address.replace(tahasildar, odia ? 'ମାନନୀୟ ଶ୍ରୀଯୁକ୍ତ ତହସିଲଦାର' : 'The Tahasildar')
    : entry.recipient && `${odia ? 'ପ୍ରାପ୍ତେଷୁ' : 'To'}:${entry.recipient.includes('\n') ? '\n' : ' '}${entry.recipient}`;
  return [
    recipient,
    `${odia ? 'ବିଷୟ' : 'Subject'}: ${entry.subject}`,
    entry.reference && `${odia ? 'ସୂତ୍ର' : 'Reference'}: ${entry.reference}`,
    entry.enclosure && `${odia ? 'ସଂଲଗ୍ନ' : 'Enclosures'}: ${entry.enclosure}`,
  ].filter(Boolean);
}

export function odiaLetterLayout(profile: RIProfile): NonNullable<DispatchEntry['layout']> {
  const { circle, tahasil, district } = odiaProfileLabels(profile);
  return {
    header: ['ରାଜସ୍ୱ ନିରୀକ୍ଷକଙ୍କ କାର୍ଯ୍ୟାଳୟ', circle].filter(Boolean).join(', '),
    footer: [tahasil && `ତହସିଲ · ${tahasil}`, district && `ଜିଲ୍ଲା · ${district}`].filter(Boolean).join('  |  '),
    stationeryLanguage: 'or',
  };
}

export function issuedLetterLayout(entry: DispatchEntry) {
  return entry.layout ?? { header: entry.office || 'Office of the Revenue Inspector', footer: '' };
}
