const ttl = 30 * 24 * 60 * 60 * 1000;

export function normalizeNumber(value) {
  return String(value ?? '').trim().replace(/[୦-୯]/g, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit)))
    .replace(/\s*\/\s*/g, '/');
}

export function parseRoR(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const table = template.content.querySelector('#gvRorBack');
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

export function parsePastedRoR(khataInput, text) {
  const khata = normalizeNumber(khataInput);
  const rows = text.trim().split(/\r?\n/).filter(line => line.trim()).map(line => {
    const [plotText, kisam, areaText, ...extra] = line.split(/\t|\|/).map(value => value.trim());
    const plot = normalizeNumber(plotText);
    const area = normalizeNumber(areaText);
    if (extra.length || !/^\d+(?:\/\d+)*$/.test(plot) || !kisam || !/^\d+(?:\.\d+)?$/.test(area)) {
      throw new Error('Use one row per plot with Plot | Kisam | Area in acres.');
    }
    return { plot, kisam, area };
  });
  if (!/^\d+(?:\/\d+)*$/.test(khata) || !rows.length) throw new Error('Enter the khata shown in the RoR and at least one plot row.');
  return { khata, rows, complete: false, fetchedAt: Date.now() };
}

export function readCachedRoR(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (value && Array.isArray(value.rows) && Number.isFinite(value.fetchedAt)) return value;
  } catch {
    // Storage can be disabled in private browsing.
  }
  return null;
}

export function cacheRoR(key, record) {
  try {
    localStorage.setItem(key, JSON.stringify(record));
  } catch {
    // Still show the verification result if storage is full or unavailable.
  }
}

export function isFresh(record) {
  return record && Date.now() - record.fetchedAt < ttl;
}
