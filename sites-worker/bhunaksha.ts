const source = 'https://app4bhunakshaodisha.nic.in/bhunaksha/';
const handler = new URL('ScalarDatahandler', source);

async function request(url: URL, body?: URLSearchParams) {
  const response = await fetch(url, { method: body ? 'POST' : 'GET', body, redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error('BhuNaksha is temporarily unavailable.');
  return response.text();
}

export async function bhunakshaLocations(codes: string[]) {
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

export async function bhunakshaPlot(codes: string[], plot: string) {
  const url = new URL(handler);
  url.search = new URLSearchParams({ OP: '5', state: '21', levels: codes.join(',') + ',', plotno: plot }).toString();
  const record = JSON.parse(await request(url));
  if (record.has_data !== 'Y' || String(record.plotNo) !== plot) return null;
  const details = String(record.info ?? '').split('\n').map(line => line.trim()).filter(Boolean);
  const area = details.find(line => line.includes('ରକବା'))?.match(/([0-9]+(?:\.[0-9]+)?)\s*ଏକର୍?/u)?.[1] ?? '';
  const khata = String(record.plotInfoLinks ?? '').match(/\bKhataNo=([a-z0-9/_-]+)/i)?.[1] ?? '';
  return { plot, khata, fullArea: area, kisam: details[0]?.includes('ରକବା') ? '' : details[0] ?? '', source: url.href };
}
