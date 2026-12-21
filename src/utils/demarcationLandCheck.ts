import { matchScore } from '../lib/landSearch/odiaMatch';
import { parseRecordedTenants } from './recordedTenants';

/** One line of the Bhulekh land check: what was compared, and whether it matched (null: the application has nothing to compare). */
export type LandCheckItem = { key: 'plot' | 'area' | 'kisam' | 'tenant'; ok: boolean | null; application: string; record: string };

const digits = (value: string) => value.replace(/[୦-୯]/gu, digit => String('୦୧୨୩୪୫୬୭୮୯'.indexOf(digit)));
const plotNumber = (value: string) => digits(value).trim().replace(/\s*\/\s*/gu, '/').replace(/^0+(?=\d)/u, '');
/** The plot numbers written in the application, e.g. "312, 313/1" → ["312", "313/1"]. */
export const applicationPlots = (plot: string) => digits(plot).split(/[,;&]|\s+and\s+|\s+ଓ\s+|\s+(?=\d)/u).map(plotNumber).filter(Boolean);
const acres = (value: string) => {
  const number = Number(digits(value).replace(/[^\d.]/gu, ''));
  return Number.isFinite(number) && /\d/u.test(value) ? number : null;
};
const sameWords = (a: string, b: string) => {
  const clean = (text: string) => text.normalize('NFC').replace(/[\s.,()-]+/gu, ' ').trim().toLowerCase();
  return clean(a) === clean(b) || matchScore(a, b) > 0 || matchScore(b, a) > 0;
};

/**
 * Compares the land in a demarcation application with the khata's RoR from Bhulekh: the plots are on the khata, the area,
 * the kisam, and whether the applicant is a recorded tenant. Areas are in acres and match to the third decimal.
 */
export function compareLand(application: { plot: string; area?: string; kisam?: string; applicant: string },
  record: { rows: { plot: string; kisam: string; area: string }[]; recordedTenantsText?: string }, mouza = ''): LandCheckItem[] {
  const wanted = applicationPlots(application.plot);
  const rows = wanted.map(plot => record.rows.find(row => plotNumber(row.plot) === plot));
  const found = rows.filter((row): row is NonNullable<typeof row> => Boolean(row));
  const missing = wanted.filter((_, index) => !rows[index]);

  const recordArea = found.length === wanted.length && found.length
    ? (found.reduce((sum, row) => sum + Math.round((acres(row.area) ?? 0) * 10000), 0) / 10000) : null;
  const askedArea = acres(application.area ?? '');
  const recordKisam = [...new Set(found.map(row => row.kisam.trim()).filter(Boolean))].join(', ');
  const holders = parseRecordedTenants(record.recordedTenantsText ?? '', mouza);

  return [
    { key: 'plot', ok: wanted.length ? !missing.length : null, application: wanted.join(', '), record: missing.length ? missing.join(', ') : found.map(row => plotNumber(row.plot)).join(', ') },
    { key: 'area', ok: askedArea === null || recordArea === null ? null : Math.abs(askedArea - recordArea) < 0.0005,
      application: application.area?.trim() ?? '', record: recordArea === null ? '' : recordArea.toFixed(recordArea * 1000 % 1 ? 4 : 3) },
    { key: 'kisam', ok: !application.kisam?.trim() || !recordKisam ? null : found.every(row => sameWords(application.kisam!, row.kisam)),
      application: application.kisam?.trim() ?? '', record: recordKisam },
    { key: 'tenant', ok: !application.applicant.trim() || !holders.length ? null : holders.some(holder => matchScore(application.applicant, holder.name) > 0),
      application: application.applicant.trim(), record: holders.map(holder => holder.name).join(', ') },
  ];
}
