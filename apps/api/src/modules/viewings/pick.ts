import { DUBAI_OFFSET_MINUTES, type Lang } from '@re/shared';
import { plain } from '../assistant/understand.js';
import { timeLabel } from '../assistant/words.js';
import { dayStart, readTime, spokenClock } from './times.js';

/** What someone's words say about the viewing times in front of them. */
export type Pick =
  /** They chose this one. */
  | { time: string }
  /** What they said fits several of them, or was a question: these are the ones to ask about. */
  | { some: string[] }
  /** None of them suits: offer others, from this day when they named one. */
  | { other: true; day?: Date };

const QUARTER = 900_000;
const DAY = 86_400_000;
/** The moment a time on a button stands for. Found by its day first, from two days back to a hundred ahead, then by the quarter hour. */
export function timeFromLabel(label: string, now: Date, langs: Lang[]): Date | null {
  const dayOf = (l: string) => l.slice(0, Math.max(l.lastIndexOf(','), l.lastIndexOf('،')));
  const today = dayStart(now).getTime();
  for (const lang of new Set(langs)) {
    for (let d = -2; d < 100; d++) {
      if (dayOf(timeLabel(new Date(today + d * DAY), lang)) !== dayOf(label)) continue;
      for (let q = 0; q < 96; q++) if (timeLabel(new Date(today + d * DAY + q * QUARTER), lang) === label) return new Date(today + d * DAY + q * QUARTER);
    }
  }
  return null;
}

const L = '(?<![\\p{L}\\p{N}])';
const R = '(?![\\p{L}\\p{N}])';
const re = (s: string) => new RegExp(`${L}(?:${s})${R}`, 'u');

const ORDER: [string, number][] = [
  ['first|1st|earliest|الاول|الاولي|اول', 0], ['second|2nd|الثاني|الثانيه|ثاني', 1], ['third|3rd|الثالث|الثالثه|ثالث', 2], ['fourth|4th|الرابع|الرابعه', 3], ['fifth|5th|الخامس|الخامسه', 4], ['sixth|6th|السادس|السادسه', 5], ['last|latest|الاخير|الاخيره|اخر(?= (?:موعد|وقت))', -1],
];
const TIME_WORD = '(?:one|time|slot|option|appointment|viewing time|choice|موعد|وقت|خيار|معاد)';
const NUMBERED = new RegExp(`${L}(?:number|no\\.?|option|slot|time|choice|رقم|الموعد|الوقت|الخيار)\\s*(one|two|three|four|five|six|[1-6]|واحد|اثنين|ثلاثه|اربعه|خمسه|سته)${R}`, 'u');
const WORD_NUMBER: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, واحد: 1, اثنين: 2, ثلاثه: 3, اربعه: 4, خمسه: 5, سته: 6 };
/** Uses of "first", "second" and "last" that aren't about the list. */
const NOT_ORDER = /(?:first|last|second)[- ]?time (?:i|we|you|buyers?|home|house|property|buying|renting|investors?|that|here|in|around)(?![a-z])|for the (?:first|last) time|(?:my|our|a|one) (?:first|second)(?! (?:choice|option|pick))|(?:first|last|second) (?:floor|name|week|month|year|home|house|property|apartment|flat|villa|building|of all)|at (?:first|last)(?![a-z])/g;
const NO = re("not|no|none|neither|nor|never|can't|cannot|cant|won't|wont|doesn't|doesnt|don't|dont|isn't|isnt|aren't|busy|unavailable|except|other than|لا|ليس|ليست|لن|مو|مش|ما|غير|مشغول|مشغوله");
const THANKS_NO = /no,? thank|not interested|لا شكرا|غير مهتم/;
const OTHER = re('(?:any )?(?:other|another|different|more) (?:time|day|date|slot|option|week)s?|something (?:later|else|earlier)|none of (?:them|these|those)|neither|(?:وقت|موعد|يوم|مواعيد|اوقات|ايام) اخ(?:ر|ري)|ولا واحد');
/** Talk about a home rather than a time. */
const HOME = re('homes?|house|apartments?|flats?|villas?|townhouses?|property|properties|units?|building|area|beds?|bedrooms?|price|cost|how much|photos?|pictures?|see|view|visit|show me|tell me|شقه|شقق|فيلا|عقار|العقار|بيت|سعر|السعر|سعره|كم|معاينه|اشوف|اري|غرف');
const ANY = re('(?:any(?: ?time| one)?|either(?: one)?|whichever|all)(?: of (?:them|these|those))? (?:works?|is (?:fine|good|ok|okay)|are (?:fine|good|ok|okay)|will do|would work|suits?)|(?:any|either) of (?:them|these|those)|whichever|اي (?:وقت|موعد)(?: يناسبني)?');
const YES = /^(?:yes|yeah|yep|ok|okay|sure|perfect|great|good|fine|نعم|ايوه|اوكي|تمام|موافق|ممتاز|مناسب)?[ ,]*(?:please|that works|works for me|that's fine|that is fine|that suits me|book it|i'll take it|let's do it|يناسبني|احجزه)?[.! ]*$/;
const ASKS = /[?؟]|^(?:is|are|does|do you|what|which|how|where|when|why|هل|ما|متي|اين|كيف)(?![\p{L}])/u;
const ASKS_TO_BOOK = /(?:can|could|may|shall|should) (?:i|we) (?:do|take|have|book|get|come|make|go)|(?:هل يمكنني|ممكن) (?:احجز|اخذ|حجز)/;

const clockOf = (at: Date) => { const d = new Date(at.getTime() + DUBAI_OFFSET_MINUTES * 60_000); return { day: d.getUTCDay(), date: dayStart(at).getTime(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() }; };

/** Which of the offered times someone means by "the first time works", "Saturday morning", "the 4 pm one" or "الموعد الثاني". Null when they are talking about something else. */
export function pickTime(text: string, labels: string[], now: Date, lang: Lang): Pick | null {
  let t = plain(text).replace(/([ap])\.\s?m\b\.?/g, '$1m');
  if (!labels.length) return null;
  // Exactly what a button says, or its number.
  const said = labels.filter((l) => t.includes(plain(l)));
  if (said.length === 1 && !NO.test(t.replace(plain(said[0]), ' '))) return { time: said[0] };
  if (/^[1-6]\s*[.)]?$/.test(t)) { const l = labels[Number(t[0]) - 1]; return l ? { time: l } : null; }

  t = spokenClock(t).replace(NOT_ORDER, ' ');
  if (THANKS_NO.test(t)) return null;
  // "Not the first, but the second works": each part is read by itself, and what they turned down is left out.
  const parts = t.replace(/^(?:no|nope|لا)\s+(?=the |i'd |let's |make )/, '').split(/[,;!?؟،\n]+|\.(?=\s|$)|\sbut\s|\sلكن\s/).map((x) => x.trim()).filter(Boolean);
  const turnedDown = parts.filter((x) => NO.test(x));
  const good = parts.filter((x) => !NO.test(x)).join(' , ');

  const answer = (found: string[]): Pick | null => {
    const one = [...new Set(found)];
    if (!one.length) return null;
    return one.length === 1 && (!ASKS.test(plain(text)) || ASKS_TO_BOOK.test(t)) ? { time: one[0] } : { some: labels.filter((l) => one.includes(l)) };
  };

  if (good) {
    // By a day, an hour or a part of the day.
    const at = labels.map((l) => ({ l, at: timeFromLabel(l, now, [lang, 'en', 'ar']) })).filter((x): x is { l: string; at: Date } => !!x.at).map((x) => ({ l: x.l, ...clockOf(x.at) }));
    const typed = readTime(good, now);
    const clock = /(?<![\d:/.-])(\d{1,2})(?::(\d{2}))?\s*(am|pm|صباحا|مساء|ص|م)(?!\p{L})/u.exec(good) ?? /(?<![\d:/.-])(\d{1,2}):(\d{2})(?!\d)()/.exec(good) ?? /(?:(?<![a-z])(?:at|around|about|by)|الساعه)\s*(\d{1,2})(?::(\d{2}))?(?![\d,.]|\s*(?:million|k|m)\b)()/.exec(good);
    const part = /(?<!good )morning|صباح/.test(good) ? [0, 720] : /(?<!good )afternoon|ظهر|عصر/.test(good) ? [720, 1020] : /(?<!good )evening|tonight|مساء(?!\s*ال)/.test(good) && !clock ? [1020, 1440] : null;
    if (typed.day || clock || part) {
      const wanted = typed.day && !(clock && !dayNamed(good)) ? clockOf(typed.day) : null;
      const weekday = !!wanted && WEEKDAY.test(good) && !/\d{1,2}(?:st|nd|rd|th)?\s+[a-z]{3}|[a-z]{3,9}\s+\d{1,2}(?!:|\d|\s*[ap]m)/.test(good);
      const hour = clock ? Number(clock[1]) : -1;
      const minute = clock ? Number(clock[2] ?? 0) : 0;
      const hours = !clock ? [] : /^(p|م)/.test(clock[3] ?? '') ? [(hour % 12) + 12] : /^(a|ص)/.test(clock[3] ?? '') ? [hour % 12] : hour < 12 ? [hour, hour + 12] : [hour];
      const fits = at.filter((x) => (!wanted || (weekday ? x.day === wanted.day : x.date === wanted.date)) && (!clock || hours.some((h) => h * 60 + minute === x.minutes)) && (!part || (x.minutes >= part[0] && x.minutes < part[1])));
      if (fits.length) return answer(fits.map((x) => x.l));
      // A time that wasn't offered can still be free, as long as they said which day.
      if (wanted && clock && typed.at && !ASKS.test(plain(text))) return { time: typed.at.toISOString() };
      if (wanted || clock || part) return { other: true, ...(wanted && typed.day ? { day: typed.day } : {}) };
    }

    // By its place in the list.
    const found: string[] = [];
    const n = NUMBERED.exec(good);
    if (n) found.push(labels[(WORD_NUMBER[n[1]] ?? Number(n[1])) - 1]);
    const short = good.split(/\s+/).length <= 4;
    for (const [words, i] of ORDER) {
      const near = new RegExp(`${L}(?:(?:the|that|موعد|الموعد|الوقت|وقت) (?:very )?(?:${words})|(?:${words}) (?:${TIME_WORD}|works|suits|is|please|يناسبني|مناسب)|(?:${words}))${R}`, 'u').exec(good);
      if (!near) continue;
      const alone = new RegExp(`^(?:${words})$`, 'u').test(near[0]);
      if (alone && !short && !/[\u0600-\u06ff]/.test(near[0])) continue;
      found.push(labels.at(i)!);
    }
    const picked = found.filter(Boolean);
    if (picked.length) return HOME.test(good) && !re(`times?|slots?|appointments?|موعد|الموعد|وقت|الوقت`).test(good) ? null : answer(picked);
    if (ANY.test(good) && !HOME.test(good)) return { time: labels[0] };
    if (!turnedDown.length && YES.test(t)) return labels.length === 1 ? { time: labels[0] } : { some: labels };
  }

  if (OTHER.test(t) || turnedDown.some((x) => /^(?:no|none|لا)$/.test(x) || re(`times?|slots?|days?|these|those|them|that|works?|suits?|free|available|make it|first|second|third|last|موعد|الموعد|المواعيد|الاول|الثاني|يناسبني|تناسبني|وقت`).test(x) || WEEKDAY.test(x)) && !HOME.test(t)) return { other: true };
  return null;
}

const WEEKDAY = /(?<![a-z])(?:sun|mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat)(?:day|sday|nesday|rsday|urday)?(?![a-z])|الاحد|الاثنين|الثلاثاء|الاربعاء|الخميس|الجمعه|السبت/;
const dayNamed = (t: string) => WEEKDAY.test(t) || /tomorrow|today|tonight|غدا|بكره|بعد غد|اليوم|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d|\d{4}-\d{2}-\d{2}/.test(t);
