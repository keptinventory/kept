/**
 * Calendar dates for the fixtures, counted from today: a date written out by hand would go stale,
 * and the sample home would fill with overdue things.
 */

/** A calendar date in a time zone, YYYY-MM-DD ("today" is the location's). */
export function localDate(timeZone: string, at: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Today in Cairo, where every fixture location is, shifted by `days` calendar days. Adding
 * days × 24 h instead lands a day short just after midnight when the clocks go back in between
 * (Egypt's DST ends late October). */
export const cairo = (days = 0) => {
  const d = new Date(`${localDate('Africa/Cairo')}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
