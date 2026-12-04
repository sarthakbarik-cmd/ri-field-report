const date = String.raw`\d{1,2}[/-]\d{1,2}[/-]\d{4}`;

export function parseLrmsMutation(source: string) {
  const lines = source.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').split('\n');
  const prose = lines.join(' ').replace(/\s+/g, ' ');
  const read = (pattern: RegExp) => prose.match(pattern)?.[1]?.trim() ?? '';
  const orders = lines.join('\n').split(new RegExp(`^\\s*(${date})[ \\t]*$`, 'm')).slice(1);
  const history = [];
  for (let index = 0; index < orders.length; index += 2) {
    const notes = orders[index + 1].split(/^\s*LAND SCHEDULE\s*$/im)[0].trim();
    history.push({ date: orders[index], notes });
  }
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
  const previous = [...history].reverse().find(order => /Hearing date|case record is forwarded|allowed for mutation/i.test(order.notes));
  const proposedArea = read(/Area allowed for mutation\s*[—–:-]\s*Ac\.?\s*([\d.]+)/i).replace(/\.$/, '');
  const objectionPeriods = [...new Set(Array.from(prose.matchAll(/(?:within a period of\s+(\d+)\s+days from the date of service|after expiry of the\s+([\w]+)[ -]day objection period)/gi), match => match[1] || match[2].toLowerCase()))];
  return {
    caseNumber: read(/Mutation Case No\s*[.:—–-]*\s*(\d+\s*\/\s*\d{4})/i),
    instituted: history.find(order => /case is instituted/i.test(order.notes))?.date || '',
    applicant: read(/\bfrom\s+(.+?)\s+Father['’]s\/Husband['’]s Name\s*:/i),
    parent: read(/Father['’]s\/Husband['’]s Name\s*:\s*(.+?)\s+Present Address\s*:/i),
    address: read(/Present Address\s*:\s*(.+?)\s+Contact No\s*:/i),
    contact: read(/Contact No\s*:\s*([\d+ -]+?)(?=\s+in the District|$)/i),
    mouza: read(/\bMouza\s*[-—–:]\s*(.+?)\s+P\.?\s*S\.?\s*[-—–:]/i),
    recordedTenants: read(/suit land is recorded in favour of\s+(.+?)\s+of village/i),
    deedNumber: read(/Registered Sale Deed No\.?\s*(\S+)\s+dated/i),
    deedDate: read(new RegExp(`Registered Sale Deed No\\.?\\s*\\S+\\s+dated\\s*(${date})`, 'i')),
    seller: read(/Under the deed,\s*(.+?)\s+conveyed/i),
    buyer: read(/Under the deed,.+?\bto\s+((?:Smt|Sri|Shri)\.?\s*[^.]+)\./i),
    proposedArea,
    objectionPeriods,
    history: history.filter(order => order !== previous),
    previous,
    plots: [...plots.values()],
  };
}
