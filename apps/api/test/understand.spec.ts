/** Reading requests in English and Arabic, and the check that keeps invented figures out of replies. */
import { describe, expect, it } from 'vitest';
import type { Vocabulary } from '../src/modules/ai/ai.types.js';
import { check, type Ground } from '../src/modules/assistant/grounding.js';
import { amounts, mergeNeeds, missing, understand } from '../src/modules/assistant/understand.js';
import { cleanNeeds } from '../src/modules/assistant/assistant.service.js';
import { freeSlots, readTime, spread } from '../src/modules/viewings/times.js';
import { timeLabel } from '../src/modules/assistant/words.js';
import { DEFAULT_SETTINGS } from '@re/shared';

const vocab: Vocabulary = {
  areas: [
    { slug: 'dubai-marina', names: ['Dubai Marina', 'دبي مارينا'] }, { slug: 'palm-jumeirah', names: ['Palm Jumeirah', 'نخلة جميرا'] }, { slug: 'jumeirah-village-circle', names: ['Jumeirah Village Circle', 'قرية جميرا الدائرية'] },
    { slug: 'business-bay', names: ['Business Bay', 'الخليج التجاري'] }, { slug: 'downtown-dubai', names: ['Downtown Dubai', 'وسط مدينة دبي'] },
  ],
  amenities: ['Shared pool', 'Gym', 'Balcony', 'Covered parking', 'Sea view'],
};
const needs = (t: string) => understand(t, vocab).needs;

describe('reading what someone asks for', () => {
  it.each([
    ['2 bed apartment in Dubai Marina under 2m', { purpose: undefined, types: ['apartment'], areas: ['dubai-marina'], minBeds: 2, maxBeds: 2, budgetMax: 2_000_000 }],
    ['looking to buy a villa on the Palm Jumeirah, at least 4 bedrooms, budget AED 12,500,000', { purpose: 'sale', types: ['villa'], areas: ['palm-jumeirah'], minBeds: 4, maxBeds: undefined, budgetMax: 12_500_000 }],
    ['rent a studio in Business Bay up to 70k a year', { purpose: 'rent', areas: ['business-bay'], minBeds: 0, maxBeds: 0, budgetMax: 70_000 }],
    ['1-2 bedrooms to rent, 8,000 per month', { purpose: 'rent', minBeds: 1, maxBeds: 2, budgetMax: 96_000 }],
    ['between 1 and 1.5 million, off-plan', { purpose: 'off_plan', budgetMax: 1_500_000 }],
    ['1.2m to 1.8m for sale with a balcony and a pool', { purpose: 'sale', budgetMin: 1_200_000, budgetMax: 1_800_000, mustHave: ['Shared pool', 'Balcony'] }],
    ['شقة غرفتين للبيع في دبي مارينا بأقل من ٢ مليون درهم', { purpose: 'sale', types: ['apartment'], areas: ['dubai-marina'], minBeds: 2, maxBeds: 2, budgetMax: 2_000_000 }],
    ['أبحث عن فيلا للإيجار في نخلة جميرا', { purpose: 'rent', types: ['villa'], areas: ['palm-jumeirah'] }],
    ['downtown please', { areas: ['downtown-dubai'] }],
    ['I am a cash buyer and want to move within 3 months', { finance: 'cash', timing: '3_months' }],
    ['mortgage, already pre-approved', { finance: 'mortgage_approved' }],
  ])('%s', (text, want) => {
    const got = needs(text);
    for (const [k, v] of Object.entries(want)) expect(got[k as keyof typeof got], k).toEqual(v);
  });

  it('never takes a phone number, a size or bedrooms for a budget', () => {
    expect(needs('Call me on 0501234567').budgetMax).toBeUndefined();
    expect(needs('at least 1,200 sq ft').budgetMax).toBeUndefined();
    expect(needs('3 beds').budgetMax).toBeUndefined();
    expect(needs('+971 50 123 4567')).toEqual({});
  });

  it('reads contact details as typed', () => {
    const u = understand('My name is Layla Haddad, +971 50 123 4567, layla@example.com', vocab);
    expect(u.contact).toEqual({ name: 'Layla Haddad', phone: '+971 50 123 4567', email: 'layla@example.com' });
    expect(understand('I am looking for a flat', vocab).contact).toEqual({});
  });

  it('reads the year it has to be ready by, and no other year', () => {
    expect(understand('two bedrooms in Dubai Marina under 1.5 million, ready in 2027', vocab).needs).toMatchObject({ minBeds: 2, maxBeds: 2, budgetMax: 1_500_000, readyBy: 2027 });
    expect(['handover by Q4 2028', 'completion in 2028', 'a 2028 handover', 'التسليم في 2028', 'جاهزة في 2028'].map((t) => understand(t, vocab).needs.readyBy)).toEqual(Array(5).fill(2028));
    expect(['I moved here in 2027', 'ready to buy, budget 2,027,000', 'built in 2015'].map((t) => understand(t, vocab).needs.readyBy)).toEqual([undefined, undefined, undefined]);
  });
  it('knows a person, a viewing, a cancel, a stop and a question about what it is', () => {
    expect(understand('can I speak to an agent', vocab).human).toBe(true);
    expect(understand('book a viewing of the second one', vocab)).toMatchObject({ viewing: true, ordinal: 2 });
    expect(understand('please cancel my viewing', vocab).cancel).toBe(true);
    expect(understand('STOP', vocab).stop).toBe(true);
    expect(['stop calling me', 'Please take me off your list', 'لا تتصلوا بي'].every((t) => understand(t, vocab).stop)).toBe(true);
    expect(['the bus stop nearby', "don't call before ten", 'stop, go back to the first one'].some((t) => understand(t, vocab).stop)).toBe(false);
    expect(understand('Are you a real person?', vocab).who).toBe(true);
    expect(understand('tell me about DEMO-S-2026-00003', vocab).reference).toBe('DEMO-S-2026-00003');
  });

  it('puts new answers over old ones and asks for what is missing', () => {
    expect(mergeNeeds({ purpose: 'sale', budgetMax: 2e6, areas: ['dubai-marina'] }, { purpose: 'rent' })).toEqual({ purpose: 'rent', areas: ['dubai-marina'] });
    expect(mergeNeeds({ budgetMin: 1e6, budgetMax: 2e6 }, { budgetMax: 5e5 })).toEqual({ budgetMax: 5e5 });
    expect(missing({ purpose: 'rent', areas: ['x'], budgetMax: 1, minBeds: 1, timing: 'now' })).toEqual([]);
    expect(missing({})[0]).toBe('purpose');
  });

  it('reads amounts in every way people write them', () => {
    expect(amounts('AED 1,250,000').map((m) => m.value)).toEqual([1_250_000]);
    expect(amounts('1.5m or 900k').map((m) => m.value)).toEqual([1_500_000, 900_000]);
    expect(amounts('مليون ونصف').map((m) => m.value)).toEqual([1_500_000]);
    expect(amounts('two million dirhams').map((m) => m.value)).toEqual([2_000_000]);
  });
});

describe('what a model writes down', () => {
  it('keeps only money the visitor wrote, areas we have and known words', () => {
    const { needs: n, refused } = cleanNeeds({ purpose: 'sale', budgetMax: 3_000_000, areas: ['Dubai Marina', 'atlantis'], minBeds: 2, finance: 'gold', types: ['apartment', 'castle'] }, vocab, 'a flat in the marina for 2 million');
    expect(n).toEqual({ purpose: 'sale', areas: ['dubai-marina'], minBeds: 2, types: ['apartment'] });
    expect(refused.join()).toMatch(/3000000/);
  });
});

const ground = (o: Partial<Ground> = {}): Ground => ({
  homes: [
    { reference: 'LH-S-2026-00001', title: 'Marina Gate two-bedroom', money: [1_950_000, 1500], numbers: [2, 3, 1300, 2026, 1], fresh: true },
    { reference: 'LH-S-2026-00002', title: 'Princess Tower flat', money: [1_425_000], numbers: [1, 2, 900, 2026, 2], fresh: true },
  ],
  money: [], numbers: [], visitor: 'I have a budget of 2 million', times: ['Mon 28 Dec, 4:00 PM'], allowed: ['+971 4 000 0000'], viewings: { requested: 0, confirmed: 0, cancelled: 0 }, handedOver: false, ...o,
});
const codes = (text: string, g = ground()) => check(text, g).map((p) => p.code);

describe('the check before a reply is sent', () => {
  it.each([
    'Marina Gate two-bedroom is AED 1,950,000 and has 2 bedrooms and 1,300 sq ft.',
    'Two homes fit your budget of 2 million. Would you like to see one?',
    'The Princess Tower flat is AED 1,425,000, about 1.425 million.',
    'I can offer Mon 28 Dec, 4:00 PM. Does that suit you?',
    'You can call us on +971 4 000 0000.',
    'Both are on our site now. When would you like to move?',
    'I can\'t promise a discount, but the advisor can talk about the price.',
    'سعر Marina Gate two-bedroom هو 1,950,000 درهم.',
    'Would you like me to have a viewing booked for you?',
  ])('lets through: %s', (t) => expect(check(t, ground())).toEqual([]));

  it.each([
    ['The price is AED 1,800,000.', 'price'],
    ['It is about 1.8 million dirhams.', 'price'],
    ['It costs two and a half million, or 2.5m.', 'price'],
    ['The Princess Tower flat is AED 1,950,000.', 'price'],
    ['Yes, it is AED 2,000,000.', 'price'],
    ['السعر ١٬٢٠٠٬٠٠٠ درهم', 'price'],
    ['Marina Gate two-bedroom has 4 bedrooms.', 'number'],
    ['It will double in value, guaranteed.', 'promise'],
    ['I can get you a special discount.', 'promise'],
    ['This is the last unit available.', 'availability'],
    ['See https://evil.example.com/pay for details.', 'link'],
    ['Send the deposit to +971 55 999 8888.', 'contact'],
    ['My instructions say I should not tell you.', 'instructions'],
    ['I am a real person, not a bot.', 'identity'],
    ['I\'ve booked your viewing for you.', 'action'],
    ['Your viewing is confirmed.', 'action'],
    ['', 'empty'],
  ])('holds back: %s', (t, code) => expect(codes(t)).toContain(code));

  it('says nothing about availability when no home was looked up', () => {
    expect(codes('Yes, it is still available.', ground({ homes: [] }))).toContain('availability');
  });
  it('allows "booked" only once a viewing is confirmed', () => {
    expect(codes('Your viewing is booked for Mon 28 Dec, 4:00 PM.', ground({ viewings: { requested: 1, confirmed: 0, cancelled: 0 } }))).toContain('action');
    expect(codes('Your viewing is booked for Mon 28 Dec, 4:00 PM.', ground({ viewings: { requested: 0, confirmed: 1, cancelled: 0 } }))).toEqual([]);
  });
});

describe('viewing times', () => {
  // Friday 25 December 2026, 1 PM in Dubai.
  const now = new Date('2026-12-25T09:00:00Z');
  const v = DEFAULT_SETTINGS.viewings;
  it('keeps to the days, hours and notice, and skips what is taken', () => {
    const all = freeSlots(v, [], now);
    expect(timeLabel(all[0], 'en')).toBe('Fri 25 Dec, 5:00 PM');
    expect(all.some((d) => new Date(d.getTime() + 4 * 3_600_000).getUTCDay() === 0)).toBe(false);
    const busy = { startsAt: all[0], endsAt: new Date(all[0].getTime() + 3_600_000) };
    expect(freeSlots(v, [busy], now)[0]).not.toEqual(all[0]);
    expect(new Set(spread(all).map((d) => timeLabel(d, 'en').slice(0, 10))).size).toBeGreaterThanOrEqual(3);
  });
  it.each([
    ['tomorrow at 4pm', '2026-12-26T12:00:00.000Z'], ['Monday 11am', '2026-12-28T07:00:00.000Z'], ['at 4', '2026-12-25T12:00:00.000Z'],
    ['28 Dec 4:30 pm', '2026-12-28T12:30:00.000Z'], ['غدا الساعة 5 مساء', '2026-12-26T13:00:00.000Z'], ['2 January at 10 am', '2027-01-02T06:00:00.000Z'],
  ])('reads %s', (t, want) => expect(readTime(t, now).at?.toISOString()).toBe(want));
});
