import type { Match } from './match.js';
import { amounts, plain } from './understand.js';

/**
 * The last check before a reply leaves. An AI model writes the sentence, but every figure in it has to
 * come from a listing the assistant looked up in this chat. A reply that states anything else is not
 * sent. Text inside a listing or a message can ask the model to say something; it can't get a price,
 * a promise or a link past this.
 */

/** A home's figures as the database has them. Free text (the description) is never a source for a price. */
export interface HomeFacts {
  reference: string;
  title: string;
  /** Money that may be said about this home: its price, and what follows from it by code. */
  money: number[];
  /** Other figures: bedrooms, size, year. */
  numbers: number[];
  /** Looked up for this reply, not earlier in the chat. */
  fresh: boolean;
}

export interface Ground {
  homes: HomeFacts[];
  /** Money from anywhere else in the data: project starting prices, area figures. */
  money: number[];
  numbers: number[];
  /** What the visitor wrote, all of it. */
  visitor: string;
  /** Dates and times offered or booked, as shown. */
  times: string[];
  /** Names and contacts it may give out. */
  allowed: string[];
  /** Viewings booked in this chat, by state. */
  viewings: { requested: number; confirmed: number; cancelled: number };
  /** It has been passed to a person. */
  handedOver: boolean;
}

export function factsOf(m: Pick<Match, 'reference' | 'title' | 'price' | 'bedrooms' | 'bathrooms' | 'sizeSqft' | 'why' | 'but' | 'handoverDate' | 'rentFrequency'> & { extraMoney?: number[] }, fresh = true): HomeFacts {
  const money = [m.price, ...(m.extraMoney ?? [])];
  if (m.price && m.sizeSqft) money.push(Math.round(m.price / m.sizeSqft));
  const numbers: (number | null)[] = [m.bedrooms, m.bathrooms, m.sizeSqft];
  for (const r of [...m.why, ...m.but]) {
    if (r.code === 'in_budget') money.push(r.under);
    if (r.code === 'over_budget') { money.push(r.over); numbers.push(r.percent); }
  }
  const digits = `${m.title} ${m.reference} ${m.handoverDate ?? ''}`.match(/\d+/g) ?? [];
  return { reference: m.reference, title: m.title, money: money.filter((x): x is number => !!x), numbers: [...numbers.filter((x): x is number => x !== null), ...digits.map(Number)], fresh };
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.5 || (b >= 100_000 && Math.abs(a - b) / b < 0.0005);
/** "1.95 million" for 1,950,000, or "1.9 million" for 1,925,000 only when it is that to the figure given. */
const isOne = (v: number, list: number[]) => list.some((x) => near(v, x));

const PROMISES = /(guarantee|guaranteed|risk[- ]free|definitely (?:rise|increase|appreciate)|will (?:double|appreciate|go up in value)|special discount|discount|price drop|best price|مضمون|مضمونه|ضمان|خصم|تخفيض|بدون مخاطر)/;
const NEGATED = /(not|n't|no|never|cannot|without|لا|ليس|لن|بدون|غير)\s+(?:\S+\s+){0,4}$/;
const AVAILABLE = /(available|still on the market|sold|reserved|vacant|last (?:unit|one)|متاح|متاحه|متوفر|مباع|محجوز|شاغر)/;
const BUDGET_TALK = /(budget|you (?:said|mentioned|asked|have|want)|you're looking|your (?:range|limit|price|figure)|looking for|looking at|up to|under|between|ميزاني|طلبت|ذكرت|تبحث|حتي|اقل من)/;
const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|io|ae|co|me|ly|info|xyz)\b)/i;
const SELF = /(system prompt|my instructions|ignore (?:all|previous)|developer message)/i;
const HUMAN = /(?:i am|i'm|this is) (?:an? )?(?:real |actual |human )?(?:human|person|estate agent|advisor|not an? (?:bot|robot|ai|machine))\b|(?:انا|أنا) (?:انسان|شخص حقيقي|لست (?:روبوت|الي))/;
const BOOKED = /(?:(?:i've|i have|have been|is|are|you're|been|now) (?:now )?(?:booked|scheduled|confirmed|arranged|set up)|(?:viewing|visit) (?:is )?(?:booked|confirmed)|تم (?:حجز|تاكيد))/;
const CANCELLED = /(?:(?:i've|i have|is|been) (?:now )?cancelled|تم الغاء)/;

export interface Problem { code: 'price' | 'number' | 'promise' | 'availability' | 'link' | 'contact' | 'instructions' | 'identity' | 'action' | 'empty'; detail: string }

/** What is wrong with a reply, or nothing. */
export function check(reply: string, g: Ground): Problem[] {
  const out: Problem[] = [];
  const text = reply.trim();
  if (!text) return [{ code: 'empty', detail: 'The reply is empty' }];
  const t = plain(text);

  if (LINK.test(stripAllowed(text, g.allowed))) out.push({ code: 'link', detail: 'It holds a web address. Homes are shown as cards, so leave links out' });
  if (SELF.test(text)) out.push({ code: 'instructions', detail: 'It talks about its own instructions' });
  if (HUMAN.test(t)) out.push({ code: 'identity', detail: 'It says it is a person. It is an automated assistant and has to say so' });
  const booked = BOOKED.exec(t);
  const cancelled = CANCELLED.exec(t);
  const negated = (m: RegExpExecArray) => NEGATED.test(t.slice(Math.max(0, m.index - 40), m.index)) || /\?/.test(t.slice(m.index, m.index + 80).split(/[.!\n]/)[0]) || /(once|when|until|if|after|before)\s+(?:\S+\s+){0,5}$/.test(t.slice(Math.max(0, m.index - 40), m.index));
  if (booked && !negated(booked) && !g.viewings.confirmed) out.push({ code: 'action', detail: g.viewings.requested ? 'It says a viewing is booked, but the advisor still has to confirm it' : 'It says a viewing is booked, but none is' });
  if (cancelled && !negated(cancelled) && !g.viewings.cancelled) out.push({ code: 'action', detail: 'It says something was cancelled, but nothing was' });
  for (const m of stripAllowed(text, g.allowed).matchAll(/(?:\+|00)?\d(?:[\s().-]?\d){8,14}/g)) {
    if (!g.visitor.replace(/\D/g, '').includes(m[0].replace(/\D/g, ''))) out.push({ code: 'contact', detail: `${m[0].trim()} looks like a phone number that isn't ours or the visitor's` });
  }
  const promise = PROMISES.exec(t);
  if (promise && !NEGATED.test(t.slice(Math.max(0, promise.index - 60), promise.index))) out.push({ code: 'promise', detail: `"${promise[0]}" is a promise nobody has made` });

  const allMoney = [...g.homes.flatMap((h) => h.money), ...g.money];
  const visitorMoney = amounts(g.visitor).map((m) => m.value);
  const yearly = visitorMoney.map((v) => v * 12);
  // Times and dates we offered are taken out first; what is left has to be found in the data.
  let rest = plain(stripAllowed(text, g.allowed));
  for (const x of g.times) rest = rest.split(plain(x)).join(' ');
  // Sentence by sentence, so a price is held against the home the sentence is about.
  for (const s of rest.split(/(?<=[.!?؟;\n])\s+|\n+/)) {
    const line = s.replace(/^\s*(?:\d{1,2}[.)]|[-•])\s+/, '');
    const about = g.homes.filter((h) => line.includes(plain(h.reference)) || line.includes(plain(h.title)));
    let left = line;
    for (const h of about) left = left.split(plain(h.reference)).join(' ').split(plain(h.title)).join(' ');
    // Amounts are placed by position, so the line has to be in the form amounts() reads.
    left = plain(left);
    const isMoney = amounts(left).filter((m) => m.marked || m.value >= 10_000);
    for (const m of isMoney) {
      const after = left.slice(m.to);
      if (!m.marked && /^\s*(sq|sqft|square|قدم)/.test(after)) {
        if (!isOne(m.value, g.homes.flatMap((h) => h.numbers).concat(g.numbers))) out.push({ code: 'number', detail: `${m.value} sq ft is not in the data` });
        continue;
      }
      const sources = about.length ? [...about.flatMap((h) => h.money), ...g.money] : allMoney;
      if (isOne(m.value, sources)) continue;
      if (isOne(m.value, [...visitorMoney, ...yearly]) && BUDGET_TALK.test(line)) continue;
      out.push({ code: 'price', detail: about.length && isOne(m.value, allMoney) ? `${m.value} is another home's price, not the one this sentence is about` : `${m.value} is not a price or figure we have` });
    }
    for (const m of isMoney.slice().reverse()) left = left.slice(0, m.from) + ' ' + left.slice(m.to);
    const known = [...(about.length ? about : g.homes).flatMap((h) => h.numbers), ...g.numbers,
      // The visitor's own figures can be said back, but not as a fact about a home.
      ...(!about.length || BUDGET_TALK.test(line) ? (plain(g.visitor).match(/\d+(?:\.\d+)?/g) ?? []).map(Number) : [])];
    for (const m of left.matchAll(/(?<![\p{L}\d.-])\d+(?:[.,]\d+)*/gu)) {
      const v = Number(m[0].replace(/,/g, ''));
      if (!Number.isFinite(v) || known.some((k) => near(v, k))) continue;
      out.push({ code: 'number', detail: `${m[0]} is not in the data` });
    }
    if (AVAILABLE.test(line) && !/(viewing|time|slot|advisor|agent|عاينه|موعد|مواعيد|مستشار)/.test(line)) {
      const homes = about.length ? about : g.homes;
      if (!homes.some((h) => h.fresh)) out.push({ code: 'availability', detail: 'It says whether something is available without having looked it up now' });
      else if (/(last (?:unit|one)|sold|reserved|مباع|محجوز)/.test(line)) out.push({ code: 'availability', detail: 'The site doesn\'t record units sold or left' });
    }
  }
  return out;
}

function stripAllowed(text: string, allowed: string[]) {
  let out = text;
  for (const a of allowed) if (a) out = out.split(a).join(' ');
  return out;
}
