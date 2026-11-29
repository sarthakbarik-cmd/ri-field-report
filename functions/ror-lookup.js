import { parseHTML } from 'linkedom';
import { compareRoR, normalizeNumber, parseRoRDocument } from './ror-fields.js';

const cache = new Map();
const maxAge = 30 * 86400000;

export async function verifyPlotRoR(codes, plot, uid, refresh) {
  const khata = normalizeNumber(plot.khata);
  if (!/^\d+(?:\/\d+)*$/.test(khata)) return null;
  const [DistCode, TehCode, , VillCode] = codes;
  const key = JSON.stringify([uid, DistCode, TehCode, VillCode, khata]);
  const source = new URL('https://bhulekh.ori.nic.in/ViewRoR.aspx');
  source.search = new URLSearchParams({ DistCode, TehCode, VillCode, KhataNo: khata, type: 'front' });
  let record = cache.get(key);
  if (refresh || !record || Date.now() - record.fetchedAt >= maxAge) {
    const signal = AbortSignal.timeout(12000);
    const read = async () => {
      const response = await fetch(source, { signal, redirect: 'error' });
      if (!response.ok) throw new Error(`Bhulekh HTTP ${response.status}`);
      return parseRoRDocument(parseHTML(await response.text()).document);
    };
    try {
      record = await read();
    } catch (error) {
      if (signal.aborted || !error.message.startsWith('The Bhulekh page did not include')) throw error;
      source.searchParams.set('type', 'back');
      record = await read();
    }
    if (record.khata === khata && record.complete) {
      if (cache.size >= 128) cache.delete(cache.keys().next().value);
      cache.set(key, record);
    }
  }
  return compareRoR(record, { khata, plot: normalizeNumber(plot.plot), area: normalizeNumber(plot.fullArea) });
}
