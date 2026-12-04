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

export function buildLrmsForwarding(
  review: ReturnType<typeof parseLrmsMutation>,
  answers: Record<string, string>,
  findings: string,
  recommendation: string,
) {
  const lines = [
    `Mutation Case No. ${review.caseNumber.trim()}`,
    [review.instituted && `Instituted on ${review.instituted}`, review.hearingDate && `hearing date ${review.hearingDate}`].filter(Boolean).join(' · '),
    review.applicant && `Applicant: ${review.applicant}${review.parent ? ` (father/husband: ${review.parent})` : ''}.`,
    [review.deedNumber && `No. ${review.deedNumber}`, review.deedDate && `dated ${review.deedDate}`].filter(Boolean).length
      ? `Registered sale deed ${[review.deedNumber && `No. ${review.deedNumber}`, review.deedDate && `dated ${review.deedDate}`].filter(Boolean).join(' ')}.` : '',
    review.buyer && `Buyer: ${review.buyer}.`,
    review.seller && `Seller(s): ${review.seller}.`,
  ];
  const statements: [string, string, string][] = [
    ['field', 'Field verification was conducted.', 'Field verification has not been conducted.'],
    ['notice', 'Individual notices were served.', 'Individual notice service is pending.'],
    ['general', 'General notice was published.', 'General notice publication is pending.'],
    ['return', 'The service return was received.', 'The service return has not been received.'],
    ['objection', 'An objection was received.', 'No objection was reported.'],
    ['deed', 'The original deed was compared with the copy on record.', 'The original deed has not been compared with the copy on record.'],
  ];
  const confirmed = statements.flatMap(([key, yes, no]) => answers[key] === 'yes' ? [yes] : answers[key] === 'no' ? [no] : []);
  const schedule = review.plots.filter(row => row.khata || row.plot).map(row => [
    row.khata && `Khata ${row.khata}`, row.plot && `Plot ${row.plot}`,
    row.kisam && `Kisam ${row.kisam}`, row.satwa && `Satwa ${row.satwa}`,
    row.acres && `recorded area Ac. ${row.acres}`,
  ].filter(Boolean).join(' · '));
  const sections = [
    lines.filter(Boolean).join('\n'),
    confirmed.join(' '),
    findings.trim(),
    ['Land schedule', review.mouza && `Mouza: ${review.mouza}`, ...schedule,
      review.proposedArea && `Proposed mutation area: Ac. ${review.proposedArea}`,
    ].filter(Boolean).join('\n'),
    recommendation.trim(),
  ];
  return sections.filter(Boolean).join('\n\n');
}
