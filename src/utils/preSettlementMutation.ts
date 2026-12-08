import type { MutationFamily } from '../components/modules/LrmsGenealogy';
import { parseLrmsMutation } from './lrmsMutation';

export type Row = Record<string, string>;
export type Family = { id: string; side: 'seller' | 'buyer'; tree: MutationFamily; status: string; deathDate: string; proof: string };
export type PreSettlementCase = {
  id: string; landing: string; order: string; details: Row; deeds: Row[]; plots: Row[];
  hal: Row[]; links: Row[]; title: Row[]; participants: Row[]; possession: Row[];
  families: Family[]; findings: Row; reviewed: boolean;
};

export const emptyPreSettlement = (): PreSettlementCase => ({
  id: crypto.randomUUID(), landing: '', order: '', details: {}, deeds: [], plots: [],
  hal: [], links: [], title: [], participants: [], possession: [], families: [], findings: {}, reviewed: false,
});

const clean = (s: string) => s.replace(/\*\*|<br\s*\/?\s*>/gi, ' ').replace(/&nbsp;|&#x20;|\u00a0/gi, ' ').trim();
export const matchKey = (s = '') => s.normalize('NFC').toLowerCase()
  .replace(/[୦-୯]/g, n => String(n.charCodeAt(0) - 0x0b66)).replace(/\s+/g, '');
const labelKey = (s: string) => matchKey(s).replace(/[^a-z]/g, '');

function tableRows(source: string, aliases: Record<string, RegExp>, required: string[], valid: (row: Row) => boolean) {
  let columns: string[] = [];
  const result: Row[] = [];
  for (const line of source.split(/\r?\n/)) {
    const raw = line.trim().replace(/&#x0*9;|&#0*9;/gi, '\t');
    if (!/[|\t]/.test(raw)) { if (raw) columns = []; continue; }
    const cells = (raw.includes('|') ? raw.replace(/^\||\|$/g, '').split('|') : raw.split('\t')).map(clean);
    if (cells.every(cell => !cell || /^:?-+:?$/.test(cell))) continue;
    const keys = cells.map(cell => Object.keys(aliases).find(key => aliases[key].test(labelKey(cell))) ?? '');
    if (required.every(key => keys.includes(key))) { columns = keys; continue; }
    if (!columns.length) continue;
    const row = Object.fromEntries(columns.flatMap((key, index) => key ? [[key, cells[index] ?? '']] : []));
    if (required.every(key => row[key]) && valid(row)) result.push(row);
    else columns = [];
  }
  return result;
}

export function parsePreSettlement(landing: string, order: string) {
  const landingText = landing.split(/\r?\n/).map(line => clean(line).replace(/^\||\|$/g, '').replace(/\s*\|\s*/g, ': ')).join('\n');
  const orderText = order.split(/\r?\n/).map(line => clean(line).replace(/^\||\|$/g, '').replace(/\s*\|\s*/g, ' ')).join('\n');
  const common = parseLrmsMutation(orderText);
  const read = (labels: string) => landingText.match(new RegExp(`(?:^|\\n)\\s*(?:${labels})\\s*[:–-]\\s*([^\\n]+)`, 'i'))?.[1]?.trim() ?? '';
  const caseNumber = read('(?:Mutation|LRMS) Case (?:No\\.?|Number)|Case No\\.?');
  const parent = read("Father[’']?s?\\s*/\\s*Husband[’']?s? Name|Father[’']?s? Name|Husband[’']?s? Name");
  const parentLabel = landingText.match(/(?:^|\n)\s*((?:Father[’']?s?\s*\/\s*Husband[’']?s?|Father[’']?s?|Husband[’']?s?) Name)\s*:/i)?.[1] ?? '';
  const direction = common.history.find(item => /(?:direct(?:ed|s)?|send|refer|forward|entrust)[^.]{0,100}(?:R\.?\s*I\.?|Revenue Inspector)[^.]{0,150}(?:enquir|verif)|(?:R\.?\s*I\.?|Revenue Inspector)[^.]{0,100}(?:directed|shall|to conduct)[^.]{0,100}(?:enquir|verif)/i.test(item.notes))
    || common.history.find(item => /\b(?:R\.?\s*I\.?|Revenue Inspector)\b/i.test(item.notes) && /enquir/i.test(item.notes));
  const details: Row = {
    caseNumber: (caseNumber.match(/\d+\s*\/\s*\d{4}/)?.[0] ?? common.caseNumber).replace(/\s+/g, ''),
    caseType: read('Case Type'), caseDate: read('Case Date|Application Date|Date of Application'),
    applicant: read("Applicant[’']?s? Name|Petitioner[’']?s? Name") || common.applicant,
    parent: parent || common.parent, parentLabel: parentLabel || (common.parent ? 'Father’s/Husband’s Name' : ''),
    contact: read('Contact (?:No\\.?|Number)|Mobile (?:No\\.?|Number)') || common.contact,
    present: read('Present Address') || common.address, permanent: read('Permanent Address'),
    rk: read('RK Remarks?|Record Keeper Remarks?'), institution: common.instituted,
    rule: orderText.match(/Rule\s*34\s*\(?g\)?/i)?.[0] ?? '', directionDate: direction?.date ?? '',
    direction: direction?.notes ?? '',
    circle: read('RI Circle|Revenue Circle') || direction?.notes.match(/(?:R\.?\s*I\.?|Revenue Inspector)\s*[,–:-]?\s+([\p{L}\p{M}]+)(?=\s*(?:Circle|,|\s+to\b))/iu)?.[1] || '',
    tahasil: read('Tahasil|Tehsil') || orderText.match(/\b(?:Addl\.?\s*)?Tahasildar\s*,\s*([^\n,]+)/i)?.[1]?.trim() || '',
    authority: read('Officer Name|Presiding Officer'),
    origin: read('Case Origin') || (/fresh online|online application/i.test(orderText) ? 'Fresh online' : ''),
    rp: read('Original R\\.?P\\.? Case (?:No\\.?|Number)|R\\.?P\\.? Case No\\.?'),
  };
  const plots = tableRows(landing, {
    circle: /^(ri|revenue)?circle$/, village: /^(revenuevillage|mouza|village)(name)?$/,
    khata: /^khata(no|number)?$/, plot: /^plot(no|number)?$/, kisam: /^ki[st]sam$|^kisam$/,
    acres: /^(?:(?:transacted|transaction)area|area)?(?:in)?(?:acre|acres|ac)$/,
    hectares: /^(?:(?:transacted|transaction)area|area)?(?:in)?(?:hectares?|ha)$/,
  }, ['khata', 'plot'], row => [row.khata,row.plot].every(item => /^[0-9୦-୯]+(?:[/-][0-9୦-୯]+)*[a-z]?$/i.test(item))).map(row => ({ ...row, circle: row.circle || details.circle, village: row.village || read('Mouza|Revenue Village') }));
  const deeds = tableRows(landing, {
    type: /^(document|deed)type$/, number: /^(?:(?:document|deed|rsd|registration)(?:no|number)|number)$/,
    date: /^(?:document|deed|rsd|registration)?date$/, seller: /^(?:vendor|seller)(?:name)?$|^nameof(?:the)?vendor$/,
    buyer: /^(?:vendee|buyer)(?:name)?$|^nameof(?:the)?vendee$/, district: /^district$/,
    office: /^(?:registrationoffice|subregistraroffice|sro|registeredat)$/,
    filename: /^(?:uploaded)?(?:file(?:name)?|documentname)$|^uploadeddocument$/,
  }, ['number', 'date'], row => /[0-9୦-୯]/.test(row.number) && /[0-9୦-୯]/.test(row.date));
  const conflicts = [
    ...(caseNumber && common.caseNumber && matchKey(caseNumber) !== matchKey(common.caseNumber) ? ['Landing page and order sheet case numbers differ.'] : []),
    ...(details.applicant && common.applicant && matchKey(details.applicant) !== matchKey(common.applicant) ? ['Applicant names in the two pastes differ.'] : []),
    ...(!details.caseNumber ? ['Case number was not recognized.'] : []),
    ...(!plots.length ? ['No landing-page plot rows were recognized. Add them during review.'] : []),
    ...(!deeds.length ? ['No uploaded deed rows were recognized. Add them during review.'] : []),
    ...(!details.directionDate ? ['The dated RI direction needs manual confirmation.'] : []),
  ];
  return { details, deeds, plots, conflicts };
}

function decimalGreater(a = '', b = '') {
  const left = a.trim().match(/^(?:ac\.?\s*)?(\d+)(?:\.(\d+))?$/i);
  const right = b.trim().match(/^(?:ac\.?\s*)?(\d+)(?:\.(\d+))?$/i);
  if (!left || !right) return false;
  const width = Math.max(left[2]?.length ?? 0, right[2]?.length ?? 0);
  return BigInt(left[1] + (left[2] ?? '').padEnd(width, '0')) > BigInt(right[1] + (right[2] ?? '').padEnd(width, '0'));
}

export const plotKey = (row: Row) => [row.village, row.khata, row.plot].map(matchKey).join('/');
export const correlationKeys = (row: Row): string[] => {
  try { const keys = JSON.parse(row.halKeys || '[]'); return Array.isArray(keys) ? keys.filter(key => typeof key === 'string') : []; }
  catch { return []; }
};
export const plotLabel = (row: Row) => [row.village, row.khata && `Khata ${row.khata}`, row.plot && `Plot ${row.plot}`].filter(Boolean).join(', ');

export function reviewLand(record: PreSettlementCase) {
  return record.plots.flatMap((row, index) => {
    const key = plotKey(row);
    const matches = record.hal.filter(hal => plotKey({ ...hal, village: hal.lrmsVillage || hal.village }) === key);
    const flags = [];
    if (record.plots.findIndex(other => plotKey(other) === key) < index) flags.push('Repeated LRMS entry');
    if (matches.length !== 1) flags.push(matches.length ? 'Ambiguous Hal plot' : 'No exact Hal village / khata / plot match');
    if (matches.length === 1) {
      if (row.kisam && matches[0].kisam && matchKey(row.kisam) !== matchKey(matches[0].kisam)) flags.push('Kisam differs');
      if (decimalGreater(row.acres, matches[0].area)) flags.push('LRMS transacted area exceeds Hal recorded area');
    }
    return flags.map(flag => `${plotLabel(row) || `Row ${index + 1}`}: ${flag}`);
  });
}

const limitation = (text?: string, reason?: string) => text?.trim() || `Unverified${reason?.trim() ? ` — ${reason.trim()}` : ''}`;
const describe = (row: Row, keys: string[]) => keys.filter(key => row[key]).map(key => row[key]).join(' · ');

export function preSettlementForwarding(record: PreSettlementCase, submission = false) {
  const { details: d, findings: f } = record;
  const log = (key: string) => limitation(f[key], f[`${key}Note`]) + (f[key] && f[`${key}Note`] ? ` (${f[`${key}Note`]})` : '');
  const list = (rows: Row[], render: (row: Row) => string, reason?: string) =>
    rows.length ? rows.map(render).join('; ') : limitation('', reason);
  return [
    !submission && 'DRAFT — FOR OFFICER REVIEW',
    `In compliance with the order dated ${limitation(d.directionDate)} in Mutation Case No. ${limitation(d.caseNumber)} under Rule 34(g) of the Odisha Survey and Settlement Rules, 1962, the Annexure-A field enquiry report of RI, ${limitation(d.circle)}, ${submission ? 'is submitted through LRMS for consideration' : 'is prepared in draft for review'}. ${f.visitDate && f.visitConfirmed === 'Yes' ? `The field enquiry was conducted on ${f.visitDate}.` : `The field enquiry date is ${limitation('', f.visitDateNote)}.`}`,
    `Case land and deed. The application of ${limitation(d.applicant)} concerns ${list(record.plots, plot => `${plotLabel(plot)}${plot.kisam ? ` (${plot.kisam})` : ''}, LRMS transacted area ${[plot.acres && `Ac. ${plot.acres}`, plot.hectares && `Ha. ${plot.hectares}`].filter(Boolean).join(' / ') || 'unverified'}`)}. LRMS lists ${list(record.deeds, deed => `${deed.type || 'deed'} No. ${limitation(deed.number)} dated ${limitation(deed.date)}, ${limitation(deed.office)}, from ${limitation(deed.seller)} to ${limitation(deed.buyer)}. Deed inspection: ${limitation(deed.inspected, deed.notes)}${deed.inspected && deed.notes ? ` (${deed.notes})` : ''}; original schedule: ${deed.inspected === 'Inspected' ? limitation(describe(deed, ['village','khata','plot','area','extent','kisam','source'])) : 'unverified'}`)}. Hal recorded plot area and RoR reference: ${list(record.hal, row => `${plotLabel(row)} · ${row.area ? (/^ac\b/i.test(row.area) ? row.area : `Ac. ${row.area}`) : 'unverified area'} · ${limitation(row.reference)}`, f.rorNote)}. Corresponding Sabik particulars: ${list(record.links, row => `${plotLabel(row)} · ${row.area ? (/^ac\b/i.test(row.area) ? row.area : `Ac. ${row.area}`) : 'unverified area'} → ${limitation(row.hal)} · ${limitation(row.correlation)} · ${describe(row, ['sources','reference','date','discrepancy']) || 'supporting record unverified'}`, f.correlationNote)}.`,
    `Genealogy and flow of title. Seller-side link: ${log('sellerLink')}. Buyer-side link and basis of the claim: ${log('buyerLink')}. Basis steps: ${list(record.title, row => describe(row, ['basis','person','role','event','date','land','reference']) || 'unverified')}. The report records the seller’s and buyer’s family particulars separately. Flow of title: ${log('titleStatus')}.`,
    `Possession and land use. ${list(record.possession, row => [row.plot, row.person, row.area && `Ac. ${row.area}`, row.nature, row.use, row.peaceful, row.boundaries, row.thirdParty, row.source, row.notes].filter(Boolean).join(' · ') || 'Unverified', f.possessionNote)}. Objections reported at the site: ${log('objections')}.`,
    `Statutory and map findings. SC/ST land transfer: ${log('scst')}. Permission: ${log('permission')}. Competent authority/order: ${log('permissionRef')}. OLR Act, 1960: ${log('olrApplies')} (applicability), ${log('olr')} (contravention). Regulation 2 of 1956: ${log('regulationApplies')} (applicability), ${log('regulation')} (contravention). Other provisions: ${log('otherApplies')} (applicability), ${log('otherLaw')} (contravention). Plot extent: ${log('extent')}. Measurement: ${log('measurement')}. Subdivision: ${log('subdivision')}. Map correction: ${log('mapCorrection')}. Map copy: ${log('map')}. Trace map: ${log('traceMap')}.`,
    `RI’s views. ${log('views')}.`,
  ].filter(Boolean).join('\n\n');
}
