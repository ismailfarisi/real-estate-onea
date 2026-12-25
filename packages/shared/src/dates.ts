/**
 * The brokerage works on Dubai time, which is UTC+4 all year (no daylight saving),
 * so "today" can be worked out without a time zone database.
 */
export const DUBAI_OFFSET_MINUTES = 240;

/** Start (inclusive) and end (exclusive) of the Dubai calendar day that contains `now`. */
export function dubaiDay(now: Date = new Date()) {
  const offset = DUBAI_OFFSET_MINUTES * 60_000;
  const local = new Date(now.getTime() + offset);
  const startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  const start = new Date(startLocal - offset);
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

/** Where a follow-up stands right now: missed, due later today, or later. */
export function followUpState(at: Date | string | null | undefined, now: Date = new Date()): 'overdue' | 'today' | 'later' | null {
  if (!at) return null;
  const t = new Date(at).getTime();
  if (Number.isNaN(t)) return null;
  if (t < now.getTime()) return 'overdue';
  return t < dubaiDay(now).end.getTime() ? 'today' : 'later';
}

const DAY_WORDS = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' });
/** "3 May 2027", in Dubai: the date shown beside a figure. */
export function formatDay(at: Date | string): string {
  return DAY_WORDS.format(new Date(at));
}
