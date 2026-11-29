export function normalizeNumber(value) {
  return String(value ?? '').trim().replace(/[୦-୯]/g, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit)))
    .replace(/\s*\/\s*/g, '/');
}

export function parseRoRDocument(document) {
  const table = document.querySelector('#gvRorBack');
  const khata = normalizeNumber(table?.textContent.match(/ଖତିୟାନର\s+କ୍ରମିକ\s+ନଂ\s*:\s*([0-9୦-୯/]+)/u)?.[1]);
  const rows = [];
  const plotCells = table?.querySelectorAll('[id$="_lblPlotNo"]') ?? [];
  for (const cell of plotCells) {
    const row = cell.closest('tr');
    const value = suffix => row.querySelector(`[id$="_${suffix}"]`)?.textContent.trim() ?? '';
    const plot = normalizeNumber(cell.textContent);
    const acres = normalizeNumber(value('lblAcre'));
    const fraction = normalizeNumber(value('lblDecimil'));
    if (!/^\d+(?:\/\d+)*$/.test(plot) || !/^\d+$/.test(acres) || !/^\d{0,4}$/.test(fraction)) continue;
    rows.push({ plot, kisam: value('lbllType') || value('lblKisama'), area: `${acres}.${fraction.padStart(4, '0')}` });
  }
  if (!khata || !rows.length) throw new Error('The Bhulekh page did not include a readable khata and plot table.');
  return { khata, rows, complete: rows.length === plotCells.length, fetchedAt: Date.now() };
}


export function compareRoR(record, { khata, plot, area }) {
  const matches = record.rows.filter(row => row.plot === plot);
  const row = matches.length === 1 ? matches[0] : null;
  const issues = [];
  if (record.khata !== khata) issues.push('Khata differs.');
  if (!row) issues.push(matches.length ? 'More than one RoR row matches this plot.' : 'The exact plot is missing from these RoR rows.');
  else if (!/^\d+(?:\.\d+)?$/.test(area) || Number(row.area) !== Number(area)) issues.push('Recorded area differs or is missing.');
  if (row && !row.kisam) issues.push('Kisam is blank in the RoR.');
  return { row, issues, khata: record.khata, fetchedAt: record.fetchedAt };
}
