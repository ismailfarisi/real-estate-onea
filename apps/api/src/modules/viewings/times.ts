import { DUBAI_OFFSET_MINUTES, type TenantSettings } from '@re/shared';

const OFFSET = DUBAI_OFFSET_MINUTES * 60_000;
const DAY = 86_400_000;
const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));

/** The start of the Dubai day that holds this moment, as a moment. */
export const dayStart = (at: Date) => new Date(Math.floor((at.getTime() + OFFSET) / DAY) * DAY - OFFSET);

export interface Busy { startsAt: Date; endsAt: Date }

/** Every viewing time on the days asked for that keeps the brokerage's hours and notice and isn't taken. */
export function freeSlots(v: TenantSettings['viewings'], busy: Busy[], now: Date, opts: { from?: Date; days?: number } = {}): Date[] {
  const earliest = now.getTime() + v.noticeHours * 3_600_000;
  const length = v.slotMinutes * 60_000;
  const out: Date[] = [];
  const first = dayStart(opts.from && opts.from > now ? opts.from : now).getTime();
  for (let d = 0; d < (opts.days ?? 14); d++) {
    const day = first + d * DAY;
    if (!v.days.includes(new Date(day + OFFSET).getUTCDay())) continue;
    for (let m = minutes(v.from); m + v.slotMinutes <= minutes(v.to); m += v.slotMinutes) {
      const at = day + m * 60_000;
      if (at < earliest) continue;
      if (busy.some((b) => at < b.endsAt.getTime() && at + length > b.startsAt.getTime())) continue;
      out.push(new Date(at));
    }
  }
  return out;
}

/** A few times worth offering: spread over the next days, morning and afternoon, not six in a row. */
export function spread(slots: Date[], max = 6): Date[] {
  const byDay = new Map<number, Date[]>();
  for (const s of slots) byDay.set(dayStart(s).getTime(), [...(byDay.get(dayStart(s).getTime()) ?? []), s]);
  const out: Date[] = [];
  for (const day of byDay.values()) {
    if (out.length >= max) break;
    const pick = day.length <= 2 ? day : [day[Math.floor(day.length / 4)], day[Math.floor((day.length * 3) / 4)]];
    out.push(...pick);
  }
  return out.slice(0, max);
}

/** Reads a time someone typed ("tomorrow at 4pm", "Saturday 11", "غدا الساعة 4") as a moment in Dubai. */
export function readTime(text: string, now: Date): { day?: Date; at?: Date } {
  const t = text.toLowerCase();
  const iso = /(\d{4}-\d{2}-\d{2})[t ](\d{2}:\d{2})/.exec(t);
  if (iso) return { at: new Date(`${iso[1]}T${iso[2]}:00+04:00`), day: dayStart(new Date(`${iso[1]}T12:00:00+04:00`)) };
  const today = dayStart(now).getTime();
  const DAYS: [RegExp, number][] = [[/\bsun(day)?\b|الاحد|الأحد/, 0], [/\bmon(day)?\b|الاثنين|الإثنين/, 1], [/\btue(s|sday)?\b|الثلاثاء/, 2], [/\bwed(nesday)?\b|الاربعاء|الأربعاء/, 3], [/\bthu(r|rs|rsday)?\b|الخميس/, 4], [/\bfri(day)?\b|الجمعة|الجمعه/, 5], [/\bsat(urday)?\b|السبت/, 6]];
  let day: number | undefined;
  if (/day after tomorrow|بعد غد/.test(t)) day = today + 2 * DAY;
  else if (/tomorrow|غدا|غداً|بكره|بكرة/.test(t)) day = today + DAY;
  else if (/today|tonight|اليوم/.test(t)) day = today;
  else {
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const date = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/.exec(t) ?? (() => { const m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\b/.exec(t); return m ? [m[0], m[2], m[1]] : null; })();
    if (date) {
      const y = new Date(now.getTime() + OFFSET).getUTCFullYear();
      let d = Date.UTC(y, months.indexOf(date[2]), Number(date[1])) - OFFSET;
      if (d < today) d = Date.UTC(y + 1, months.indexOf(date[2]), Number(date[1])) - OFFSET;
      day = d;
    } else {
      const w = DAYS.find(([re]) => re.test(t));
      if (w) day = today + (((w[1] - new Date(today + OFFSET).getUTCDay() + 7) % 7) || 7) * DAY;
    }
  }
  const clock = /(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|ص|م|صباحا|مساء)/.exec(t) ?? /(?:\bat|الساعة|الساعه)\s*(\d{1,2})(?::(\d{2}))?()/.exec(t);
  if (!clock) return day === undefined ? {} : { day: new Date(day) };
  let h = Number(clock[1]);
  const pm = /^(p|م)/.test(clock[3] ?? '');
  const am = /^(a|ص)/.test(clock[3] ?? '');
  if (h > 23) return day === undefined ? {} : { day: new Date(day) };
  if (pm && h < 12) h += 12;
  else if (am && h === 12) h = 0;
  else if (!pm && !am && h >= 1 && h <= 7) h += 12; // "at 4" means the afternoon
  const d = day ?? today;
  let at = d + (h * 60 + Number(clock[2] ?? 0)) * 60_000;
  if (day === undefined && at < now.getTime()) at += DAY;
  return { day: dayStart(new Date(at)), at: new Date(at) };
}
