const source = 'https://app4bhunakshaodisha.nic.in/bhunaksha/';
const handler = new URL('ScalarDatahandler', source);

async function request(url, body) {
  const endpoint = url.pathname.split('/').filter(Boolean).at(-1);
  let response;
  try {
    response = await fetch(url, { method: body ? 'POST' : 'GET', body, redirect: 'error', signal: AbortSignal.timeout(5500) });
  } catch (error) {
    throw new Error(`${endpoint}: ${error.cause?.code ?? error.name}`);
  }
  if (!response.ok) throw new Error(`${endpoint}: upstream HTTP ${response.status}`);
  return response.text();
}

export async function bhunakshaLocations(codes) {
  const level = codes.length + 1;
  const html = level === 1
    ? await request(new URL(source))
    : await request(handler, new URLSearchParams({ OP: '2', level: String(level), selections: codes.join(','), state: '21' }));
  const select = html.match(new RegExp(`<select\\b[^>]*\\bid=["']level_${level}["'][^>]*>([\\s\\S]*?)</select>`, 'i'));
  if (!select) throw new Error('BhuNaksha did not return the location list.');
  return Array.from(select[1].matchAll(/<option\b[^>]*\bvalue=["'](\d+)["'][^>]*>([^<]*)/gi), ([, code, raw]) => ({
    code, name: raw.trim().replace(/^\d+\s+/, ''),
  }));
}

export async function bhunakshaPlot(codes, plot) {
  if (codes.length === 5) return readPlot(codes, plot);

  const sheets = await bhunakshaLocations(codes);
  if (!sheets.length) return null;
  const initial = [...codes, sheets[0].code];
  const record = await readPlot(initial, plot);
  if (record || sheets.length === 1) return record;

  const post = (path, params) => request(new URL(path, source), new URLSearchParams({ state: '21', ...params }));
  const extent = JSON.parse(await post('rest/MapInfo/getVVVVExtentGeoref', { gisLevels: initial.join(',') + ',', srs: '0' }));
  if (!extent.gisCode) throw new Error('Map metadata contained no GIS code.');
  const gisCode = (await post('rest/MapInfo/getGisCode', { currentGisCode: extent.gisCode, plotNo: plot })).trim();
  if (!gisCode || gisCode === 'null' || gisCode === extent.gisCode) return null;
  const resolved = JSON.parse(await post('rest/Levels/levelsFromGiscode', { giscode: gisCode }));
  if (!Array.isArray(resolved) || resolved.length !== 5 ||
    codes.some((code, index) => code !== String(resolved[index])) ||
    !sheets.some(sheet => sheet.code === String(resolved[4]))) return null;
  return readPlot(resolved, plot);
}

async function readPlot(codes, plot) {
  const url = new URL(handler);
  url.search = new URLSearchParams({ OP: '5', state: '21', levels: codes.join(',') + ',', plotno: plot }).toString();
  const record = JSON.parse(await request(url));
  if (record.has_data !== 'Y' || String(record.plotNo) !== plot) return null;
  const details = String(record.info ?? '').split('\n').map(line => line.trim()).filter(Boolean);
  const area = details.find(line => line.includes('ରକବା'))?.match(/([0-9]+(?:\.[0-9]+)?)\s*ଏକର୍?/u)?.[1] ?? '';
  const khata = String(record.plotInfoLinks ?? '').match(/\bKhataNo=([a-z0-9/_-]+)/i)?.[1] ?? '';
  return { plot, khata, fullArea: area, kisam: details[0]?.includes('ରକବା') ? '' : details[0] ?? '', source: url.href };
}
