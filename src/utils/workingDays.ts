import { workDeskHoliday } from './workDeskHolidays';

/** A letter with no due date of its own is given this many working days. */
export const REPLY_WORKING_DAYS = 7;
/** The last year whose government holidays the app has; later dates skip only Sundays and 2nd/4th Saturdays. */
export const HOLIDAYS_UNTIL = '2027';

/**
 * The date `days` working days after `from`, counting from the next day. Sundays, 2nd and 4th Saturdays and
 * government holidays are skipped; optional holidays count as working days.
 */
export function addWorkingDays(from: string, days: number) {
  const value = new Date(`${from}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || Number.isNaN(value.getTime())) return '';
  for (let left = days; left > 0;) {
    value.setUTCDate(value.getUTCDate() + 1);
    if (!workDeskHoliday(value.toISOString().slice(0, 10)).closed) left--;
  }
  return value.toISOString().slice(0, 10);
}
