import type { Lang, Needs } from '@re/shared';
import { mergeNeeds, missing, plain, understand } from '../assistant/understand.js';
import { aed, say } from '../assistant/words.js';
import { readTime } from '../viewings/times.js';
import type { AiMessage, AiProvider, AiReply, AiRequest, GuidedContext } from './ai.types.js';

const ASK: Record<ReturnType<typeof missing>[number], 'askPurpose' | 'askArea' | 'askBudget' | 'askBeds' | 'askTiming' | 'askFinance'> = { purpose: 'askPurpose', area: 'askArea', budget: 'askBudget', beds: 'askBeds', timing: 'askTiming', finance: 'askFinance' };
const CHOICES: Partial<Record<keyof typeof ASK, Record<Lang, string[]>>> = {
  purpose: { en: ['Buy', 'Rent', 'Off-plan'], ar: ['شراء', 'إيجار', 'على الخارطة'] },
  beds: { en: ['Studio', '1 bedroom', '2 bedrooms', '3 bedrooms', '4+ bedrooms'], ar: ['استوديو', 'غرفة نوم واحدة', 'غرفتا نوم', 'ثلاث غرف نوم'] },
  timing: { en: ['Right away', 'Within 3 months', 'Within 6 months', 'Just looking'], ar: ['الآن', 'خلال 3 أشهر', 'خلال 6 أشهر', 'فقط أتصفح'] },
  finance: { en: ['Cash', 'Mortgage', 'Mortgage, pre-approved'], ar: ['نقدًا', 'تمويل عقاري', 'تمويل بموافقة مبدئية'] },
};

type Result = Record<string, unknown>;

/**
 * The built-in assistant: fixed rules behind the same interface as an AI model. It costs nothing, runs
 * without a key, and takes over when the model fails or the month's budget is spent. It understands
 * plain requests and little else, and passes anything it can't place to a person.
 */
export class GuidedProvider implements AiProvider {
  readonly name = 'guided' as const;

  async chat(req: AiRequest): Promise<AiReply> {
    const c = req.guided;
    if (!c) throw new Error('The built-in assistant needs its context');
    const last = req.messages.map((m) => m.role).lastIndexOf('user');
    const text = (req.messages[last]?.content as string | undefined) ?? '';
    const done = new Map<string, Result>();
    for (const m of req.messages.slice(last + 1)) if (m.role === 'tool') done.set(m.name, parse(m));
    const r = decide(text, c, done);
    return { text: r.text ?? '', choices: r.choices, toolCalls: (r.calls ?? []).map(([name, args], i) => ({ id: `guided_${done.size}_${i}`, name, arguments: args })), usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 }, model: 'guided' };
  }
}

const parse = (m: Extract<AiMessage, { role: 'tool' }>): Result => {
  try {
    return JSON.parse(m.content) as Result;
  } catch {
    return {};
  }
};

interface Decision { text?: string; choices?: string[]; calls?: [string, Record<string, unknown>][] }

function decide(text: string, c: GuidedContext, done: Map<string, Result>): Decision {
  const p = say(c.lang);
  const u = understand(text, c.vocabulary);
  const needs = mergeNeeds(c.needs, u.needs);
  const said = (r: Result | undefined, key: string) => (typeof r?.[key] === 'string' ? (r[key] as string) : undefined);

  // First write down what they told us.
  if (!done.size) {
    const calls: [string, Record<string, unknown>][] = [];
    // A bare name after we asked for details: "Sara Khan, 050 123 4567".
    const contact = { ...u.contact };
    if (!contact.name && (contact.phone || contact.email) && !c.contact.name) {
      const guess = text.replace(contact.phone ?? ' ', ' ').replace(new RegExp((contact.email ?? '\u0000').replace(/[.+]/g, '\\$&'), 'i'), ' ').replace(/[^\p{L}\s'’-]/gu, ' ').trim().replace(/\s+/g, ' ');
      if (/^\p{L}[\p{L}'’-]+(?: \p{L}[\p{L}'’-]*){0,3}$/u.test(guess)) contact.name = guess;
    }
    if (Object.keys(u.needs).length) calls.push(['note_needs', { ...u.needs }]);
    if (Object.keys(contact).length) calls.push(['note_contact', contact]);
    if (calls.length) return { calls };
  }

  // Anything already carried out: say so in its own words.
  for (const name of ['stop_messages', 'hand_over', 'cancel_viewing', 'book_viewing', 'move_viewing']) {
    const r = done.get(name);
    if (!r) continue;
    if (r.error === 'time_taken') return offer(p.slotGone, r);
    if (said(r, 'say')) return { text: said(r, 'say') };
  }
  const times = done.get('viewing_times');
  if (times) {
    if (said(times, 'say') && !(times.times as unknown[] | undefined)?.length) return { text: said(times, 'say') };
    return offer(p.times(said(times, 'home') ?? ''), times);
  }

  if (u.stop) return { calls: [['stop_messages', {}]] };
  if (u.who && !Object.keys(u.needs).length) return { text: p.iAm(c.assistantName) };
  if (u.cancel && !u.move) return c.viewings.length ? { calls: [['cancel_viewing', { viewing: c.viewings[0].id }]] } : { text: p.noViewing };

  // They picked one of the times on offer, or typed one.
  if (c.offered) {
    const t = plain(text);
    const label = c.offered.labels.find((l) => t.includes(plain(l))) ?? (/^\s*[1-6]\s*[.)]?\s*$/.test(t) ? c.offered.labels[Number(t.trim()[0]) - 1] : undefined);
    const typed = label ?? readTime(text, c.now).at?.toISOString();
    if (typed) return c.offered.viewingId ? { calls: [['move_viewing', { viewing: c.offered.viewingId, time: typed }]] } : { calls: [['book_viewing', { reference: c.offered.reference, time: typed }]] };
  }
  // They had picked a time and have now left their details.
  if (c.wanted && done.has('note_contact')) return { calls: [['book_viewing', { reference: c.wanted.reference, time: c.wanted.time }]] };

  // Details came while times were on offer: thank them and keep the times in front of them.
  if (c.offered && done.has('note_contact') && !done.has('note_needs')) {
    const home = c.shown.find((h) => h.reference === c.offered!.reference)?.title ?? c.offered.reference;
    return { text: `${p.thanks} ${p.times(home)}`, choices: c.offered.labels };
  }

  if (u.move && c.viewings.length) return { calls: [['viewing_times', { viewing: c.viewings[0].id }]] };
  if (u.human) return { calls: [['hand_over', { reason: 'They asked for a person' }]] };

  const pick = u.reference ?? (u.ordinal ? c.shown[c.shown.length - Math.min(c.lastShown, c.shown.length) + u.ordinal - 1]?.reference : undefined);
  const figures = done.get('investment_figures');
  if (figures && said(figures, 'say')) return { text: said(figures, 'say') };
  if (u.figures && c.investors && !u.viewing) {
    const home = pick ?? c.shown.at(-1)?.reference ?? c.current?.reference;
    if (home && (pick || c.lastShown === 1 || !c.shown.length)) return { calls: [['investment_figures', { reference: home }]] };
    if (c.shown.length) return { text: p.whichHome, choices: c.shown.slice(-c.lastShown).map((h) => h.reference) };
  }
  if (u.viewing) {
    const home = pick ?? (c.lastShown === 1 ? c.shown.at(-1)?.reference : undefined) ?? (c.current && !c.shown.length ? c.current.reference : undefined);
    if (home) return { calls: [['viewing_times', { reference: home, ...(readTime(text, c.now).day ? { day: readTime(text, c.now).day!.toISOString() } : {}) }]] };
    if (c.shown.length) return { text: p.whichHome, choices: c.shown.slice(-c.lastShown).map((h) => h.reference) };
  }
  const detail = done.get('home_details');
  if (detail) return { text: [p.homeFacts, c.voice ? spokenHomes([detail], c.lang) : '', p.viewHint].filter(Boolean).join(' ') };
  if (pick || (c.current && !c.shown.length && !Object.keys(needs).length && !u.greeting)) return { calls: [['home_details', { reference: pick ?? c.current!.reference }]] };

  // Search as soon as there is something to search with, then ask for the next thing we don't know.
  const enough = !!(needs.purpose && (needs.areas?.length || needs.budgetMax || needs.minBeds !== undefined || needs.types?.length));
  const changed = done.has('note_needs') && Object.keys(u.needs).some((k) => !['timing', 'finance', 'use'].includes(k));
  const found = done.get('search_homes');
  if (enough && changed && !found) return { calls: [['search_homes', {}]] };
  const next = ask(needs, c.lang);
  if (found) {
    const intro = said(found, 'say') ?? '';
    const homes = (found.homes as Result[] | undefined) ?? [];
    // Off-plan homes are mostly units in a project, not listings of our own.
    const projects = done.get('search_projects');
    if (needs.purpose === 'off_plan' && !found.fitExactly && !projects) return { calls: [['search_projects', {}]] };
    if (projects && (projects.projects as unknown[] | undefined)?.length) return { text: [said(projects, 'say'), next?.text].filter(Boolean).join(' '), choices: next?.choices };
    return { text: [intro, c.voice ? spokenHomes(homes, c.lang) : '', next?.text ?? (homes.length ? p.viewHint : '')].filter(Boolean).join(' '), choices: next?.choices };
  }
  if (done.has('note_needs')) return next ? { text: next.text, choices: next.choices } : { text: `${p.thanks} ${p.viewHint}` };
  if (done.has('note_contact')) return { text: [p.thanks, next?.text].filter(Boolean).join(' '), choices: next?.choices };
  if (u.greeting || !c.shown.length) return next ? { text: `${u.greeting ? '' : `${p.whatNext} `}${next.text}`, choices: next.choices } : { text: p.whatNext };
  return { text: p.whatNext };
}

function ask(n: Needs, lang: Lang): Decision | null {
  const [first] = missing(n);
  if (!first) return null;
  const p = say(lang);
  return { text: first === 'budget' && n.purpose === 'rent' ? p.askBudgetRent : p[ASK[first]], choices: CHOICES[first]?.[lang] };
}

const offer = (text: string, r: Result): Decision => ({ text, choices: ((r.times as { label?: string }[] | undefined) ?? []).flatMap((t) => (t.label ? [t.label] : [])) });

/** On a call there are no cards, so the first homes are read out. */
function spokenHomes(homes: Result[], lang: Lang) {
  const p = say(lang);
  return homes.slice(0, 3).map((h, i) => p.spoken(i + 1, String(h.title), typeof h.price === 'number' ? aed(h.price, lang) : p.onRequest)).join(' ');
}
