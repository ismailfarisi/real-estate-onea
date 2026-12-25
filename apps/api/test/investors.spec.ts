/** Investors: figures worked out by code with their source, matching, drafts, and nothing sent without a person's yes. */
import { adviceIn, explainItems, figure, figuresOf, figureSource, figureText, fitsProfile, type InvestorProfile, reportText, type Subject } from '@re/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { AiService } from '../src/modules/ai/ai.service.js';
import type { AiRequest } from '../src/modules/ai/ai.types.js';
import { InvestorsService } from '../src/modules/investors/investors.service.js';
import { SettingsService } from '../src/modules/settings/settings.service.js';
import { StepsService } from '../src/modules/steps/steps.service.js';
import { dbUp, useApi } from './helpers.js';

const src = (value: number, source = 'S', asOf = '2027-05-03') => ({ value, source, asOf });
const home = (o: Partial<Subject> = {}): Subject => ({ kind: 'listing', id: 'a', title: 'Home A', reference: 'REF-A', areaSlug: 'dubai-marina', areaName: 'Dubai Marina', type: 'apartment', bedrooms: 2, sizeSqft: 1000, offPlan: false, price: src(2_000_000), ...o });
const profile = (o: Partial<InvestorProfile> = {}): InvestorProfile => ({ areas: [], types: [], stage: 'any', ...o });

describe('figures', () => {
  it('works each one out, with its source and the oldest date behind it', () => {
    const f = figuresOf(home({ rent: src(130_000, 'Rents', '2027-04-01'), service: src(18.5, 'Index', '2027-01-15'), firstPrice: src(1_900_000, 'Listing', '2026-12-01') }));
    const v = (k: Parameters<typeof figure>[1]) => figure(f, k)!.value;
    expect([v('psf'), v('gross_yield'), v('service_year'), v('net_yield'), v('price_change')]).toEqual([2000, 6.5, 18_500, 5.6, 5.3]);
    expect(figure(f, 'net_yield')).toMatchObject({ asOf: '2027-01-15' });
    expect(f.filter((x) => x.value !== null).every((x) => x.source && x.asOf)).toBe(true);
    expect(figureText(figure(f, 'gross_yield')!)).toBe('6.5%');
    expect(figureSource(figure(f, 'rent')!)).toBe('Rents; 1 April 2027');
    expect(figureSource(figure(f, 'psf')!, 'ar')).toContain('السعر مقسومًا على المساحة');
  });
  it('never fills in what is not on record', () => {
    const f = figuresOf(home({ sizeSqft: null }));
    expect(['psf', 'rent', 'gross_yield', 'net_yield', 'service_rate'].map((k) => figureText(figure(f, k as never)!))).toEqual(Array(5).fill('Not on record'));
  });
  it('matches a profile, and says when the yield can\'t be told', () => {
    const p = profile({ budgetMax: 2_100_000, targetYield: 6, areas: ['dubai-marina'], minBeds: 1, maxBeds: 2 });
    expect(fitsProfile(p, home({ rent: src(130_000) }))).toEqual({ fits: true, why: ['budget', 'area', 'yield'], but: [] });
    expect(fitsProfile(p, home({ rent: src(100_000) }))).toMatchObject({ fits: false, but: ['yield_low'] });
    expect(fitsProfile(p, home())).toMatchObject({ fits: true, but: ['yield_unknown'] });
    expect(fitsProfile({ ...p, stage: 'off_plan' }, home({ price: src(3e6), bedrooms: 3, areaSlug: 'jbr' })).but).toEqual(['over', 'other_area', 'beds', 'stage', 'yield_unknown']);
  });
  it('closes every message with the same lines, and knows advice when it reads it', () => {
    const items = [{ kind: 'listing' as const, id: 'a', title: 'Home A', reference: 'REF-A', areaName: null, bedrooms: 2, sizeSqft: 1000, figures: figuresOf(home({ rent: src(130_000) })), why: [], but: [] }];
    const t = reportText({ title: 'T', text: explainItems(items), items, language: 'en', kind: 'alert' }, { name: 'Ann', from: 'Us' });
    expect(t).toMatch(/not financial advice/);
    expect(t).toMatch(/To stop these alerts/);
    expect(t).toMatch(/Service charge per sq ft a year: Not on record/);
    expect(['A great investment', 'Prices will rise', 'you should buy it', 'We recommend Home A', 'عائد مضمون'].every((x) => adviceIn(x))).toBe(true);
    expect(adviceIn('Home A has the higher estimated yield, at 6.5%.')).toBeNull();
    expect(adviceIn(explainItems(items)) ?? adviceIn(explainItems(items, 'ar'))).toBeNull();
  });
});

describe.skipIf(!dbUp)('investors over the API', () => {
  const h = useApi();
  let id = '';
  let lead = '';
  let sale: { id: string; reference: string; price: string }[] = [];
  const set = async (v: object) => {
    await h.q(`update tenants set settings = settings || $2::jsonb where id = $1`, [h.tenantId, JSON.stringify(v)]);
    (h.get(SettingsService) as unknown as { cache?: Map<string, unknown> }).cache?.clear?.();
  };
  const model = (texts: string[]) => {
    const seen: AiRequest[] = [];
    h.get(AiService).override = { name: 'openrouter', chat: async (r) => { seen.push(structuredClone(r)); return { text: texts[Math.min(seen.length - 1, texts.length - 1)], toolCalls: [], usage: { inputTokens: 1, outputTokens: 1, costUsd: 0 }, model: 'test/model' }; } };
    return seen;
  };

  beforeAll(async () => {
    // The sample profiles and figures would be counted too.
    await h.q(`delete from investors`);
    await h.q(`delete from market_figures`);
    [{ id: lead }] = await h.q(`select l.id from leads l join users u on u.id = l.assigned_agent_id where u.email = 'sara@demo.test' and l.email is not null limit 1`);
    sale = await h.q(`select id, reference, price from listings where status = 'published' and purpose = 'sale' order by price limit 3`);
    await set({ investors: { enabled: true } });
    const r = await h.api('sara', 'POST', '/investors', { leadId: lead, budgetMax: 90_000_000, holdYears: 5 });
    expect(r.status).toBe(201);
    id = r.body.id;
  });

  it('keeps one profile per lead, seen only by those who see the lead', async () => {
    expect((await h.api('sara', 'POST', '/investors', { leadId: lead })).status).toBe(400);
    expect((await h.api('rahul', 'GET', `/investors/${id}`)).status).toBe(403);
    expect((await h.api('rahul', 'GET', '/investors')).body).toEqual([]);
    expect((await h.api('sara', 'PATCH', `/investors/${id}`, { budgetMin: 95_000_000 })).status).toBe(400);
    expect((await h.api('sara', 'PATCH', `/investors/${id}`, { areas: ['atlantis'] })).status).toBe(400);
    const p = (await h.api('sara', 'GET', `/investors/${id}`)).body;
    expect(p.matches.length).toBeGreaterThan(5);
    expect(p.matches.some((m: any) => m.kind === 'unit' && m.figures.find((f: any) => f.key === 'price').source === 'From the developer, Example Developments')).toBe(true);
  });

  it('uses figures from outside with their source, the closest one first', async () => {
    const [l] = await h.q(`select l.id, l.area_id, l.property_type, l.building from listings l where l.id = $1`, [sale[0].id]);
    const add = (o: object) => h.api('admin', 'POST', '/market-figures', { kind: 'service_charge', areaId: l.area_id, value: 15.5, source: 'Service charge index', asOf: '2026-06-01', ...o });
    expect((await add({ asOf: '2999-01-01' })).status).toBe(400);
    expect((await add({ value: 5000 })).status).toBe(400);
    expect((await add({ areaId: undefined })).status).toBe(400);
    expect((await add({})).status).toBe(201);
    expect((await add({ propertyType: l.property_type, value: 17.25 })).status).toBe(201);
    const r = (await h.api('sara', 'POST', `/investors/${id}/reports`, { listings: [sale[0].id] })).body;
    expect(figure(r.items[0].figures, 'service_rate')).toMatchObject({ value: 17.25, source: 'Service charge index', asOf: '2026-06-01' });
    expect(r.message).toMatch(/Service charge per sq ft a year: AED 17.25 \(Service charge index; 1 June 2026\)/);
    await h.api('sara', 'POST', `/investors/reports/${r.id}/decision`, { approve: false });
  });

  it('a model\'s text is used only when every figure in it is ours and it gives no advice', async () => {
    const [a, b] = sale;
    const [ta] = await h.q(`select title from listings where id = $1`, [a.id]);
    const price = Number(a.price).toLocaleString('en-US');
    const good = `${ta.title} is priced at AED ${price}.`;
    const seen = model([`${ta.title} yields 9.9% and will rise.`, good]);
    let r = (await h.api('sara', 'POST', `/investors/${id}/reports`, { listings: [a.id, b.id] })).body;
    expect(seen).toHaveLength(2);
    expect(seen[1].messages.at(-1)!.content).toMatch(/9\.9 is not in the data/);
    expect(r).toMatchObject({ text: good, writtenBy: 'test/model' });
    model([`${ta.title} costs AED 123,456.`]);
    r = (await h.api('sara', 'POST', `/investors/${id}/reports`, { listings: [a.id, b.id] })).body;
    expect(r.writtenBy).toBe('built-in');
    expect(r.text).not.toMatch(/123,456/);
    h.get(AiService).override = null;
    expect((await h.api('sara', 'PATCH', `/investors/reports/${r.id}`, { text: 'This is a great investment for you.' })).body.message).toMatch(/financial advice/);
  });

  it('checks prices again at the moment of approval, and sends once', async () => {
    const r = (await h.api('sara', 'POST', `/investors/${id}/reports`, { listings: [sale[1].id] })).body;
    await h.q(`update listings set price = price + 10000 where id = $1`, [sale[1].id]);
    const email = await h.api('sara', 'POST', `/investors/reports/${r.id}/decision`, { approve: true });
    expect(email.status).toBe(400); // no email provider in the tests
    expect((await h.api('sara', 'POST', `/investors/reports/${r.id}/decision`, { approve: true, via: 'self' })).status).toBe(409);
    const again = (await h.api('sara', 'GET', `/investors/reports/${r.id}`)).body;
    expect(again.state).toBe('waiting');
    expect(figure(again.items[0].figures, 'price')!.value).toBe(Number(sale[1].price) + 10_000);
    process.env.EMAIL_PROVIDER = 'log';
    try {
      expect((await h.api('rahul', 'POST', `/investors/reports/${r.id}/decision`, { approve: true })).status).toBe(403);
      expect((await h.api('sara', 'POST', `/investors/reports/${r.id}/decision`, { approve: true })).body).toEqual({ state: 'sent', via: 'email' });
      expect((await h.api('sara', 'POST', `/investors/reports/${r.id}/decision`, { approve: true })).status).toBe(400);
    } finally {
      delete process.env.EMAIL_PROVIDER;
    }
    const mail = await h.q(`select payload from outbox where dedupe_key = $1`, [`investor:${r.id}`]);
    expect(mail).toHaveLength(1);
    expect(mail[0].payload.text).toMatch(/not financial advice/);
    await h.q(`update listings set status = 'archived' where id = $1`, [sale[2].id]);
    expect((await h.api('sara', 'POST', `/investors/${id}/reports`, { listings: [sale[2].id] })).status).toBe(400);
  });

  it('drafts one alert when something new fits, waits for a yes, and needs their agreement to email it', async () => {
    const steps = h.get(StepsService);
    const inv = h.get(InvestorsService);
    await h.q(`update market_events set scanned_at = now()`);
    await h.api('sara', 'PATCH', `/investors/${id}`, { budgetMax: Number(sale[0].price) + 1, budgetMin: null, stage: 'ready' });
    const event = (listing: string, kind: string, before: string | null, after: string) => h.q(`insert into market_events (tenant_id, kind, listing_id, before, after, source, at) values ($1, $2, $3, $4, $5, 'Our listing', now() - interval '11 minutes')`, [h.tenantId, kind, listing, before, after]);
    await event(sale[0].id, 'listing_price', '9000000', sale[0].price);
    await event(sale[1].id, 'listing_new', null, sale[1].price);
    const run = async () => { await inv.plan(h.tenantId); await inv.plan(h.tenantId); await steps.runDue(); };
    await run();
    const drafts = () => h.q(`select id, state, items from investor_reports where kind = 'alert' order by created_at`);
    let d = await drafts();
    expect(d.map((x) => [x.state, x.items.map((i: any) => [i.id, i.news])])).toEqual([['waiting', [[sale[0].id, 'price']]]]);
    expect((await h.q(`select count(*)::int n from notifications where kind = 'investor_waiting'`))[0].n).toBe(1);
    await event(sale[0].id, 'listing_price', '9000000', sale[0].price);
    await run();
    d = await drafts();
    expect(d).toHaveLength(1);
    expect(d[0].items).toHaveLength(1);
    process.env.EMAIL_PROVIDER = 'log';
    try {
      const go = () => h.api('sara', 'POST', `/investors/reports/${d[0].id}/decision`, { approve: true });
      expect((await go()).body.message).toMatch(/agreed to get alerts/);
      expect(await h.q(`select 1 from outbox where dedupe_key = $1`, [`investor:${d[0].id}`])).toHaveLength(0);
      await h.api('sara', 'PATCH', `/investors/${id}`, { alertsOk: true });
      expect((await go()).body).toEqual({ state: 'sent', via: 'email' });
    } finally {
      delete process.env.EMAIL_PROVIDER;
    }
  });

  it('a project page published for the first time is a launch', async () => {
    await h.api('sara', 'PATCH', `/investors/${id}`, { stage: 'off_plan', budgetMax: 1_500_000, budgetMin: null, minBeds: 1, maxBeds: 1 });
    await h.q(`update market_events set scanned_at = now()`);
    const [area] = await h.q(`select slug from areas where tenant_id = $1 limit 1`, [h.tenantId]);
    const p = await h.api('admin', 'POST', '/cms/entries', { type: 'project', title: 'Fern Towers', status: 'published', data: { developer: 'Acorn', handover: 'Q1 2030', areaSlug: area.slug, unitTypes: [{ type: 'apartment', bedrooms: 1, sizeFrom: 700, priceFrom: 1_200_000 }, { type: 'apartment', bedrooms: 3, sizeFrom: 1700, priceFrom: 2_900_000 }] } });
    expect(p.status).toBe(201);
    const later = new Date(Date.now() + 11 * 60_000);
    await h.get(InvestorsService).plan(h.tenantId, later);
    await h.get(StepsService).runDue(later);
    const [d] = await h.q(`select items from investor_reports where kind = 'alert' and state = 'waiting'`);
    expect(d.items).toHaveLength(1);
    expect(d.items[0]).toMatchObject({ kind: 'project', title: 'Fern Towers, 1 bedroom', news: 'launch' });
    expect(figureText(figure(d.items[0].figures, 'price')!)).toBe('from AED 1,200,000');
  });

  it('the website\'s assistant gives sourced figures and starts a profile for an investor', async () => {
    const first = await h.api('', 'POST', '/public/demo/assistant/chats', { text: 'I want to buy an apartment in Dubai Marina to invest, up to 4 million. My name is Omar Aziz, 0504445566', lang: 'en' });
    const token = first.body.token;
    const say = async (text: string) => JSON.stringify((await h.api('', 'POST', '/public/demo/assistant/chats/messages', { text }, { 'x-chat-token': token })).body);
    const answer = await say('What is the yield on the first one?');
    expect(answer).toMatch(/Estimated gross yield: \d+\.\d%/);
    expect(answer).toMatch(/not financial advice/);
    const [p] = await h.q(`select i.budget_max, i.areas, i.origin from investors i join leads l on l.id = i.lead_id where l.name = 'Omar Aziz'`);
    expect(p).toEqual({ budget_max: '4000000.00', areas: ['dubai-marina'], origin: 'chat' });
    await set({ investors: { enabled: false } });
    expect((await say('And the yield?')).match(/gross yield/g)).toHaveLength(1); // only the earlier answer
  });
});
