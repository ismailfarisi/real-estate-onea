/** What people say out loud or type loosely: amounts, and which viewing time they mean. */
import { describe, expect, it } from 'vitest';
import { heardToText, type Lang } from '@re/shared';
import type { Vocabulary } from '../src/modules/ai/ai.types.js';
import { cleanNeeds } from '../src/modules/assistant/assistant.service.js';
import { check, type Ground } from '../src/modules/assistant/grounding.js';
import { budgetSide } from '../src/modules/assistant/match.js';
import { amounts, understand } from '../src/modules/assistant/understand.js';
import { timeLabel } from '../src/modules/assistant/words.js';
import { pickTime } from '../src/modules/viewings/pick.js';
import { readTime } from '../src/modules/viewings/times.js';

const vocab: Vocabulary = { areas: [{ slug: 'dubai-marina', names: ['Dubai Marina', 'دبي مارينا'] }], amenities: ['Gym'] };
const budget = (t: string) => { const n = understand(t, vocab).needs; return [n.budgetMin ?? null, n.budgetMax ?? null]; };

describe('amounts as people say them', () => {
  it.each([
    ['two and a half million', 2_500_000], ['2 and a half million', 2_500_000], ['2 1/2 million', 2_500_000], ['2½ million', 2_500_000], ['a million and a half', 1_500_000], ['one and three quarter million', 1_750_000],
    ['one point eight million', 1_800_000], ['one point two five million', 1_250_000], ['one million two hundred thousand', 1_200_000], ['one million two hundred', 1_200_000], ['two million five', 2_500_000],
    ['2 million and 300 thousand', 2_300_000], ['eight hundred thousand', 800_000], ['half a million', 500_000], ['three quarters of a million', 750_000], ['a couple of million', 2_000_000], ['two million dirhams', 2_000_000],
    ['twenty five thousand five hundred', 25_500], ['one fifty thousand', 150_000], ['eighty lakh', 8_000_000], ['one crore twenty lakh', 12_000_000], ['AED 950,000', 950_000], ['1.5m', 1_500_000], ['150k', 150_000],
    ['مليونين ونصف', 2_500_000], ['مليون وربع', 1_250_000], ['مليونين إلا ربع', 1_750_000], ['مليون وثمانمئة ألف', 1_800_000], ['مليون وثمان مئة ألف', 1_800_000], ['ثلاثة ملايين ونصف', 3_500_000], ['نصف مليون', 500_000],
    ['ثلاثة أرباع المليون', 750_000], ['2 مليون ونصف', 2_500_000], ['٢٫٥ مليون', 2_500_000], ['مليون و200 ألف', 1_200_000], ['مليون ومئتين ألف', 1_200_000], ['بمليون ونصف', 1_500_000], ['سبعمية وخمسين ألف', 750_000], ['مليون ونصف المليون', 1_500_000], ['واحد فاصلة ثمانية مليون', 1_800_000],
  ])('%s', (said, want) => {
    expect(budget(`buy a home, ${said}`)).toEqual([null, want]);
    expect(budget(said)).toEqual([null, want]);
    // The same through what tidies up a call's transcript.
    expect(budget(heardToText(said))).toEqual([null, want]);
  });

  it.each([
    ['one hundred and twenty thousand a year', 120_000], ['ninety k a year', 90_000], ['one eighty thousand a year', 180_000], ['eight thousand a month', 96_000], ['fifteen hundred a month', 18_000], ['مئة وخمسين ألف درهم سنويا', 150_000], ['مئة وخمسة وعشرين ألف سنويا', 125_000],
  ])('a rent: %s', (said, want) => {
    expect(understand(said, vocab).needs).toMatchObject({ purpose: 'rent', budgetMax: want });
  });

  it.each([
    ['between one and two million', 1_000_000, 2_000_000], ['one to one and a half million', 1_000_000, 1_500_000], ['one or two million', 1_000_000, 2_000_000], ['1 to 2 million', 1_000_000, 2_000_000], ['between 1 and 1.5 million', 1_000_000, 1_500_000], ['from one million to 1.5 million', 1_000_000, 1_500_000],
    ['من مليون إلى مليونين', 1_000_000, 2_000_000], ['بين مليون ونصف ومليونين', 1_500_000, 2_000_000], ['مليون أو مليونين', 1_000_000, 2_000_000],
  ])('a range: %s', (said, from, to) => expect(budget(said)).toEqual([from, to]));

  it('leaves out what isn\'t part of the amount', () => {
    expect(understand('two million three bedrooms', vocab).needs).toMatchObject({ budgetMax: 2_000_000, minBeds: 3 });
    expect(understand('2 million 3 bed in Dubai Marina', vocab).needs).toMatchObject({ budgetMax: 2_000_000, minBeds: 3 });
    expect(understand('مليون وثلاث غرف', vocab).needs).toMatchObject({ budgetMax: 1_000_000, minBeds: 3 });
    expect(budget('one million, two hundred square metres')).toEqual([null, 1_000_000]);
    expect(budget('ready in two thousand twenty eight')).toEqual([null, null]);
    expect(budget('I like the first one and the second one')).toEqual([null, null]);
  });

  it('asks again rather than guess when the words don\'t make one amount', () => {
    expect(budget('two three million')).toEqual([null, null]);
  });

  it('lets a model note a budget said in words, and holds back a price in words that isn\'t ours', () => {
    expect(cleanNeeds({ budgetMax: 2_500_000 }, vocab, 'two and a half million').needs.budgetMax).toBe(2_500_000);
    expect(cleanNeeds({ budgetMax: 1_000_000 }, vocab, 'two and a half million').needs.budgetMax).toBeUndefined();
    const g: Ground = { homes: [{ reference: 'LH-S-1', title: 'Marina flat', money: [1_800_000], numbers: [2], fresh: true }], money: [], numbers: [], visitor: 'a flat', times: [], allowed: [], viewings: { requested: 0, confirmed: 0, cancelled: 0 }, handedOver: false };
    expect(check('Marina flat is one point eight million dirhams.', g)).toEqual([]);
    expect(check('Marina flat is one point six million dirhams.', g).map((p) => p.code)).toEqual(['price']);
    expect(amounts('nine hundred and fifty thousand dirhams')[0]).toMatchObject({ value: 950_000, from: 0, marked: true });
  });

  it('takes a budget for buying or for a year\'s rent when they haven\'t said', () => {
    expect([{ budgetMax: 2_500_000 }, { budgetMax: 120_000 }, { budgetMin: 900_000 }, { budgetMax: 300_000, finance: 'mortgage' as const }, { budgetMax: 2_500_000, purpose: 'rent' as const }, { minBeds: 2 }].map((n) => budgetSide(n))).toEqual(['buy', 'rent', 'buy', 'buy', null, null]);
  });
});

describe('which viewing time someone means', () => {
  // Wed 23 Dec 2026, noon in Dubai.
  const now = new Date('2026-12-23T12:00:00+04:00');
  const at = ['2026-12-24T11:00', '2026-12-24T16:00', '2026-12-26T11:00', '2026-12-26T16:30', '2026-12-28T10:00', '2026-12-28T17:15'].map((x) => new Date(`${x}:00+04:00`));
  const labels = (l: Lang) => at.map((x) => timeLabel(x, l));
  const pick = (t: string, l: Lang = 'en', of = labels(l)) => { const r = pickTime(t, of, now, l); return r && 'time' in r ? (of.includes(r.time) ? of.indexOf(r.time) + 1 : r.time) : r && 'some' in r ? r.some.map((x) => of.indexOf(x) + 1) : r ? 'other' : null; };

  it.each([
    ['the first time works', 1], ['The first one works for me', 1], ['first', 1], ['first one please', 1], ['1st', 1], ['1', 1], ['number 3', 3], ['option two', 2], ["let's do the second", 2], ["I'll take the third slot", 3], ['the last one', 6], ['the earliest please', 1], ['can we do the second one?', 2],
    ['Thursday morning', 1], ['tomorrow at 4', 2], ['Saturday 4:30 pm', 4], ['the 4:30 one', 4], ['4 p.m. works', 2], ['four pm on Thursday', 2], ['half past four on Saturday', 4], ['Monday evening', 6], ['quarter past five', 6], ['any of them', 1], ['either works', 1],
    ['not the first, but the second works', 2], ['no the second one', 2], ["the first doesn't work, the third does", 3], ['no problem, the first time works', 1], ['My name is Sara, 050 111 2233, the first time works', 1],
  ])('%s', (said, want) => expect(pick(said)).toEqual(want));

  it.each([['الموعد الأول يناسبني', 1], ['الأول', 1], ['الثاني من فضلك', 2], ['الموعد الأخير', 6], ['رقم 3', 3], ['غدا الساعة الرابعة', 2], ['السبت الساعة الرابعة والنصف', 4], ['الاثنين صباحا', 5], ['ليس الأول، الثالث', 3], ['أي موعد يناسبني', 1]])('%s', (said, want) => expect(pick(said, 'ar')).toEqual(want));

  it('asks which when several fit, or when it was a question', () => {
    expect(pick('Saturday works')).toEqual([3, 4]);
    expect(pick('morning is better')).toEqual([1, 3, 5]);
    expect(pick('the first or the second')).toEqual([1, 2]);
    expect(pick('is Saturday morning still free?')).toEqual([3]);
    expect(pick('that works')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(pick('that works', 'en', labels('en').slice(0, 1))).toBe(1);
  });

  it('offers others when none suits, and never books one they turned down', () => {
    for (const t of ['none of these work', "the first time doesn't work", "I can't make any of those", 'another day please', 'not Saturday', 'no', 'Sunday', '9 am', 'none', 'do you have other times?']) expect(pick(t), t).toBe('other');
    expect(pick('لا يناسبني الأول', 'ar')).toBe('other');
    expect(pick('موعد آخر', 'ar')).toBe('other');
  });

  it('takes a time that wasn\'t offered when they name the day too', () => expect(pick('Sunday at 3pm')).toBe('2026-12-27T11:00:00.000Z'));

  it('leaves alone what isn\'t about the times', () => {
    for (const t of ["I'm a first time buyer", 'how much is the first one?', 'can I see the second one?', 'tell me about the first home', 'is it on the first floor?', 'just a second', 'my last name is Khan', 'let me ask my wife first', 'Ahmed Ali 050 111 2233', 'two bedrooms under two million', 'no thanks', 'good morning', 'what is the service charge?', 'the last time I visited it was noisy']) expect(pick(t), t).toBeNull();
  });

  it('reads an hour said in words', () => {
    expect(['tomorrow at four', 'tomorrow at half past eleven', 'tomorrow four o\'clock', 'غدا الساعة الرابعة', 'tomorrow at ten thirty', 'tomorrow at noon'].map((t) => readTime(t, now).at?.toISOString().slice(11, 16))).toEqual(['12:00', '07:30', '12:00', '12:00', '06:30', '08:00']);
  });
});
