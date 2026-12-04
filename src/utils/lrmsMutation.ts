const date = String.raw`\d{1,2}[/-]\d{1,2}[/-]\d{4}`;

export function parseLrmsMutation(source: string) {
  const lines = source.replace(/\r\n?/g, '\n')
    .replace(/&#(?:x0*9|0*9);/gi, '\t')
    .replace(/\u00a0|&nbsp;|&#(?:x20|32);/gi, ' ')
    .replace(/^\\+\s*$/gm, '').split('\n');
  const prose = lines.join(' ').replace(/\s+/g, ' ');
  const read = (pattern: RegExp) => prose.match(pattern)?.[1]?.trim() ?? '';
  const formStart = lines.findIndex(line => /^\s*Hearing Date\s*:/i.test(line));
  const orderLines = formStart < 0 ? lines : lines.slice(0, formStart);
  const orderForm = formStart < 0 ? '' : lines.slice(formStart).join('\n');
  const hearingRemarks = orderForm.match(/\bThis case is put up today for hearing\b[\s\S]*/i)?.[0]?.trim() ?? '';
  const orders = orderLines.join('\n').split(new RegExp(`^[ \\t]*(${date})[ \\t]*$`, 'm')).slice(1);
  const history = [];
  for (let index = 0; index < orders.length; index += 2) {
    const notes = orders[index + 1].trim();
    history.push({ date: orders[index], notes });
  }
  const hearingDate = read(new RegExp(`Hearing Date\\s*[:—–-]\\s*(${date})`, 'i'));
  const hearingApplicant = read(/\bapplicant\s+namely\s+(?:Sri\s*\/\s*Smt\.?\s*|(?:Sri|Smt|Shri)\.?\s+)?(.+?)\s+has\s+(?:purchased|received|got)\b/i)
    .replace(/\s+/g, ' ');
  const plots = new Map<string, { khata: string; plot: string; acres: string; hectares: string; kisam: string; satwa: string; portalTransaction: string }>();
  let detailed = false;
  for (const raw of lines) {
    if (/Khata No.*Plot No/i.test(raw)) {
      detailed = /Transaction Area/i.test(raw);
      continue;
    }
    if (!raw.includes('\t')) continue;
    const cells = raw.split('\t').map(cell => cell.trim());
    const [khata, plot, acres, hectares, kisam] = detailed
      ? [cells[1], cells[4], cells[5], cells[6], cells[9]]
      : cells;
    if (!/^\d+(?:\/\d+)*$/.test(khata ?? '') || !/^\d+(?:\/\d+)*$/.test(plot ?? '') || !/^\d+(?:\.\d+)?$/.test(acres ?? '')) continue;
    const key = `${khata}:${plot}`;
    plots.set(key, { khata, plot, acres, hectares: plots.get(key)?.hectares || hectares || '', kisam: kisam || '',
      satwa: detailed ? cells[2] || '' : '', portalTransaction: detailed ? cells[7] || '' : '' });
  }
  const previous = hearingRemarks ? { date: hearingDate, notes: hearingRemarks } : [...history].reverse().find(order => /Hearing date|case record is forwarded|allowed for mutation/i.test(order.notes));
  const proposedArea = read(/Area allowed for mutation\s*[—–:-]\s*Ac\.?\s*([\d.]+)/i).replace(/\.$/, '');
  const objectionPeriods = [...new Set(Array.from(prose.matchAll(/(?:within a period of\s+(\d+)\s+days from the date of service|after expiry of the\s+([\w]+)[ -]day objection period)/gi), match => match[1] || match[2].toLowerCase()))];
  return {
    caseNumber: read(/Mutation Case No\s*[.:—–-]*\s*(\d+\s*\/\s*\d{4})/i),
    instituted: history.find(order => /case is (?:instituted|initiated)/i.test(order.notes))?.date || '',
    applicant: read(/\bonline application[^.]*?\bfrom\s+([^:]+?)\s+Father['’]s\/Husband['’]s Name\s*:/i) || hearingApplicant,
    parent: read(/Father['’]s\/Husband['’]s Name\s*:\s*(.+?)\s+Present Address\s*:/i),
    address: read(/Present Address\s*:\s*(.+?)\s+Contact No\s*:/i),
    contact: read(/Contact No\s*:\s*([\d+ -]+?)(?=\s+in the District|$)/i),
    mouza: read(/\bMouza\s*[-—–:]\s*(.+?)\s+P\.?\s*S\.?\s*[-—–:]/i),
    recordedTenants: read(/suit land is recorded in favour of\s+(.+?)(?=\s+of village\b|\s+Send the case record\b|\s+As per the record\b|$)/i),
    deedNumber: read(/\bRSD\s*(?:No\.?|Number)\s*:\s*([\d/-]+)\b/i) || read(/Registered Sale Deed No\.?\s*(\S+)\s+dated/i) || read(/\bbearing No\.?\s*([\d/-]+)\s*\/\s*Dated/i),
    deedDate: read(new RegExp(`RSD\\s*Date\\s*:\\s*(${date})`, 'i')) || read(new RegExp(`bearing No\\.?\\s*[\\d/-]+\\s*/\\s*Dated\\s*(${date})`, 'i')) || read(new RegExp(`Registered Sale Deed No\\.?\\s*\\S+\\s+dated\\s*(${date})`, 'i')),
    seller: read(/Under the deed,\s*(.+?)\s+conveyed/i) || read(/\bfrom the rightful persons namely\s+(.+?)(?=\s+The Amin\b|\s+The field enquiry\b|$)/i),
    buyer: read(/Under the deed,.+?\bto\s+((?:Smt|Sri|Shri)\.?\s*[^.]+)\./i) || hearingApplicant,
    hearingDate,
    rorDate: history.find(order => /Received the RoR verification report/i.test(order.notes))?.date || '',
    policeStation: read(/\bMouza\s*[-—–:].+?\bP\.?\s*S\.?\s*[-—–:]\s*(.+?)(?=\s+(?:Mouza\s+)?Khata No\b|$)/i),
    registrationOffice: read(/\bregistered at\s+([^,.]+)(?=[,.])/i),
    confirmedObjectionDays: '',
    beneficiaries: '',
    caseStatus: read(/\bCase Status\s*:\s*(Uncontested|Contested)\b/i),
    possessionType: read(/Possession Type\s*:\s*(.+?)(?=\s+Measurement Fee\s*:|$)/i),
    possessionStatus: read(/Possession Status\s*:\s*(Yes|No)\b/i),
    furtherHearing: read(/Whether further hearing is necessary\s*:\s*(Yes|No)\b/i),
    applicantHolding: read(/Does the Applicant has a holding\s*:\s*(Yes|No)\b/i),
    measurementFee: read(/Measurement Fee\s*:\s*(\d+(?:\.\d+)?)\b/i),
    proposedArea,
    objectionPeriods,
    history: history.filter(order => order !== previous),
    previous,
    plots: [...plots.values()],
  };
}

export type LrmsOutcome =
  | { kind: 'mutation' }
  | { kind: 'rejection'; reason: string }
  | { kind: 'further-hearing'; reason: string; nextDate: string };

export function buildLrmsForwarding(
  review: ReturnType<typeof parseLrmsMutation>,
  answers: Record<string, string>,
  findings: string,
  recommendation: string,
  office: { circle?: string; tahasil?: string } = {},
  outcome: LrmsOutcome = { kind: 'mutation' },
) {
  const introduction = [
    review.instituted && `was instituted on ${review.instituted}`,
    review.applicant && `on the application of ${review.applicant}${review.parent ? ` (father/husband: ${review.parent})` : ''}${review.address ? `, of ${review.address}` : ''}`,
  ].filter(Boolean).join(' ');
  const days = review.confirmedObjectionDays.trim();
  const expiry = answers.expired === 'yes' && /^\d+$/.test(days) && Number(days) > 0
    ? ` after expiry of the ${Number(days)}-day objection period` : '';
  const statements: [string, string, string][] = [
    ['notice', 'Individual notices were duly served.', 'Individual notices have not been served.'],
    ['general', 'The general notice was published in the locality.', 'The general notice has not been published.'],
    ['return', 'The service return was received.', 'The service return has not been received.'],
    ['objection', 'An objection was received.', answers.expired === 'yes' ? 'No objection was received within the stipulated period.' : 'No objection was reported.'],
    ['field', 'Field verification was conducted.', 'Field verification has not been conducted.'],
    ['sketch', 'The sketch map forms part of the case record.', ''],
    ['feeExempt', 'Measurement fee is not applicable.', ''],
  ];
  const confirmed = (keys: string[]) => statements.filter(([key]) => keys.includes(key)).map(([key, yes, no]) =>
    answers[key] === 'yes' ? yes : answers[key] === 'no' ? no : '').filter(Boolean).join(' ');
  const rows = review.plots.filter(row => row.khata || row.plot);
  const single = rows.length === 1 ? rows[0] : undefined;
  const area = review.proposedArea.trim();
  const acreage = (value: string) => /^\d+(?:\.\d{1,4})?$/.test(value.trim()) ? Math.round(Number(value) * 10000) : NaN;
  const total = single ? acreage(single.acres) : NaN;
  const proposed = acreage(area);
  const balance = Number.isSafeInteger(total) && Number.isSafeInteger(proposed) && proposed > 0 && total >= proposed
    ? ((total - proposed) / 10000).toFixed(4) : '';
  const deed = [review.deedNumber && `No. ${review.deedNumber}`, review.deedDate && `dated ${review.deedDate}`,
    review.registrationOffice && `registered at ${review.registrationOffice}`].filter(Boolean).join(' ');
  const approvalOffice = `the Tahasildar / Additional Tahasildar${office.tahasil ? `, ${office.tahasil}` : ''}`;
  const opening = [
    [`MUTATION CASE NO. ${review.caseNumber.trim()}`, review.hearingDate && `Hearing date — ${review.hearingDate}`,
      [office.circle && `RI Circle — ${office.circle}`, office.tahasil && `Tahasil ${office.tahasil}`].filter(Boolean).join(', '),
    ].filter(Boolean).join('\n'),
    [introduction && `The case ${review.instituted ? introduction : `was opened ${introduction}`}.`,
      review.hearingDate && (expiry ? `The case was taken up for hearing on ${review.hearingDate}${expiry}.` : `The recorded hearing date is ${review.hearingDate}.`),
      confirmed(['notice', 'general', 'return', 'objection']),
    ].filter(Boolean).join(' '),
  ];
  const schedule = ['LAND SCHEDULE', review.mouza && `Mouza — ${review.mouza}`, review.policeStation && `P.S. — ${review.policeStation}`,
    ...rows.map(row => [[row.khata && `Khata No. ${row.khata}`, row.plot && `Plot No. ${row.plot}`].filter(Boolean).join(', '),
      row.satwa && `Satwa — ${row.satwa}`, row.kisam && `Kisam — ${row.kisam}`,
      row.acres && `Total recorded area — Ac. ${row.acres}${row.hectares ? ` (${row.hectares} ha)` : ''}`,
    ].filter(Boolean).join('\n')),
  ];
  if (outcome.kind === 'further-hearing') {
    return [...opening, outcome.reason.trim(), [
      'Further hearing is required.',
      outcome.nextDate && `The case is posted for further hearing on ${outcome.nextDate}.`,
    ].filter(Boolean).join(' ')].filter(Boolean).join('\n\n');
  }
  if (outcome.kind === 'rejection') {
    return [...opening, schedule.length > 1 && schedule.filter(Boolean).join('\n'), outcome.reason.trim(),
      'Accordingly, rejection of the mutation application is recommended on the above ground.',
      `The case record is forwarded to ${approvalOffice} for orders.`,
    ].filter(Boolean).join('\n\n');
  }
  const sections = [
    ...opening,
    review.recordedTenants && [review.rorDate && `The Record Keeper’s RoR verification report is dated ${review.rorDate}.`,
      'RECORDED TENANTS AS PER RoR', review.recordedTenants.trim()].filter(Boolean).join('\n'),
    [deed && `Registered Sale Deed ${deed}.`,
      answers.deed === 'yes' && 'The original deed was compared with the photocopy on record.',
      answers.deed === 'no' && 'The original deed has not been compared with the photocopy on record.',
      review.seller && `Seller(s): ${review.seller.trim()}.`, review.buyer && `Buyer: ${review.buyer.trim()}.`,
    ].filter(Boolean).join(' '),
    [confirmed(['field']), findings.trim(), confirmed(['sketch', 'feeExempt'])].filter(Boolean).join(' '),
    [review.beneficiaries.trim() && `Proposed beneficiary or beneficiaries: ${review.beneficiaries.trim()}.`, recommendation.trim(),
      balance && Number(balance) > 0 && `The balance area in the existing RoR would be Ac. ${balance}, subject to approval.`,
    ].filter(Boolean).join(' '),
    [...schedule,
      area && `Proposed area for mutation — Ac. ${area}`,
      balance && `Balance area in the existing RoR — Ac. ${balance}`,
    ].filter(Boolean).join('\n'),
    `The case record is forwarded to ${approvalOffice} for approval.`,
  ];
  return sections.filter(Boolean).join('\n\n');
}
