/** Developer price lists and feeds: reading, comparing, approving, and what the website and assistant then say. */
import { daysSince, diffUnits, duplicateListings, readAmount, readBedrooms, readPriceList, type CheckListing, type KnownUnit } from '@re/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';
import { download, net, objectsToTable } from '../src/modules/inventory/providers.js';
import { StepsService } from '../src/modules/steps/steps.service.js';
import { dbUp, useApi } from './helpers.js';

const list = (rows: string[][]) => [['Unit No.', 'Type', 'Bedrooms', 'Total Area (sq.ft)', 'Price (AED)', 'Status', 'Floor'], ...rows];
const unit = (id: string, code: string, o: Partial<KnownUnit> = {}): KnownUnit => ({ id, code, state: 'available', price: 1_000_000, ...o });

describe('reading a price list', () => {
  it('finds the header under a title, in any order, and reads the usual ways of writing things', () => {
    const r = readPriceList([
      ['CANAL RESIDENCES: AVAILABILITY 3 MAY', '', ''], ['', '', ''],
      ['Status', 'Unit Number', 'BR', 'Saleable Area (Sq Ft)', 'Selling Price (AED)', 'View', 'Agent notes'],
      ['Available', 'A-1204', '2 BR', '1,184.6', 'AED 1,925,000', 'Canal', 'call first'],
      ['Booked', 'A-1205', 'Studio', '455', '980,000.00', '', ''],
      ['SOLD', 'A-1206', '1', '720', '', '', ''],
      ['', 'Total', '', '', '2,905,000', '', ''],
    ]);
    expect(r.problems).toEqual([]);
    expect(r.rows).toEqual([
      { code: 'A-1204', state: 'available', price: 1_925_000, bedrooms: 2, sizeSqft: 1185, view: 'Canal' },
      { code: 'A-1205', state: 'reserved', price: 980_000, bedrooms: 0, sizeSqft: 455 },
      { code: 'A-1206', state: 'sold', bedrooms: 1, sizeSqft: 720 },
    ]);
  });

  it('leaves out and reports what it can\'t read, and never guesses', () => {
    const r = readPriceList(list([
      ['101', 'Apartment', '1', '700', 'on request', 'Available', '1'],
      ['102', 'Apartment', '1', '700', '1,1 00,00', 'Available', '1'],
      ['103', 'Apartment', '1', '700', '900,000', 'Maybe', '1'],
      ['104', 'Apartment', '1', '700', '12', 'Available', '1'],
      ['105', 'Apartment', '1', '700', '900,000', 'Available', '1'],
      ['105', 'Apartment', '1', '700', '950,000', 'Available', '1'],
      ['106', 'Apartment', '1', '700', '900,000', 'Available', '1'],
      ['106', 'Apartment', '1', '700', '900,000', 'Available', '1'],
      ['107', 'Apartment', '1', '700', 'SOLD', '', '1'],
    ]));
    expect(r.rows.map((x) => x.code)).toEqual(['106', '107']);
    expect(r.rows[1].state).toBe('sold');
    expect(r.problems.map((p) => p.row)).toEqual([2, 3, 4, 5, 7]);
    expect(readPriceList([['Name', 'Phone'], ['A', '1']]).problems[0].text).toMatch(/No header row/);
  });

  it('turns square metres into square feet and reads amounts', () => {
    const r = readPriceList([['Unit', 'Area (sqm)', 'Price'], ['1', '100', '1.25M'], ['2', '50', '850k']]);
    expect(r.rows.map((x) => [x.sizeSqft, x.price])).toEqual([[1076, 1_250_000], [538, 850_000]]);
    expect(readAmount('1,250,000.50')).toBe(1_250_000.5);
    expect(readAmount('1.250.000')).toBeNull();
    expect(readAmount('from 900,000')).toBeNull();
    expect([readBedrooms('3 Bed + Maid'), readBedrooms('1BR'), readBedrooms('Type 2'), readBedrooms('studio')]).toEqual([3, 1, null, 0]);
  });
});

describe('comparing it with the units on record', () => {
  it('finds new, changed and missing units, and points out what looks odd', () => {
    const known = [unit('a', '101'), unit('b', '102'), unit('c', '103', { state: 'sold' }), unit('d', '104')];
    const d = diffUnits(known, [{ code: '101', state: 'available', price: 1_050_000 }, { code: '1-02', state: 'reserved', price: 700_000 }, { code: '103', state: 'available', price: 1_000_000 }, { code: '201', state: 'available', price: 2_000_000 }], true);
    expect(d.changes.map((c) => [c.code, c.kind, !!c.warning])).toEqual([['101', 'price', false], ['102', 'price', true], ['102', 'state', false], ['103', 'state', true], ['201', 'new', false], ['104', 'missing', false]]);
    expect(diffUnits(known, [{ code: '101', state: 'available', price: 1_000_000 }], false)).toEqual({ changes: [], same: ['a'] });
  });

  it('warns when most units are gone, and when a new unit\'s price has a slipped digit', () => {
    const many = Array.from({ length: 12 }, (_, i) => unit(`u${i}`, `${100 + i}`));
    expect(diffUnits(many, [{ code: '100', state: 'available', price: 1_000_000 }], true).changes.every((c) => /whole list/.test(c.warning ?? ''))).toBe(true);
    const rows = Array.from({ length: 6 }, (_, i) => ({ code: `${i}`, state: 'available' as const, sizeSqft: 1000, price: i === 5 ? 150_000 : 1_500_000 }));
    expect(diffUnits([], rows, true).changes.filter((c) => c.warning).map((c) => c.code)).toEqual(['5']);
  });
});

describe('duplicate and old listings', () => {
  const l = (o: Partial<CheckListing>): CheckListing => ({ id: 'x', reference: 'R', purpose: 'sale', propertyType: 'apartment', price: 2_000_000, bedrooms: 2, sizeSqft: 1200, areaId: 'm', building: null, community: 'Dubai Marina', permitNumber: null, images: [], ...o });
  it('pairs the same home, and not two alike', () => {
    const pairs = duplicateListings([
      l({ id: '1', reference: 'A', building: 'Marina Gate 1' }), l({ id: '2', reference: 'B', building: 'marina gate 1', sizeSqft: 1210, price: 2_050_000 }),
      l({ id: '3', reference: 'C', building: 'Marina Gate 1', purpose: 'rent' }), l({ id: '4', reference: 'D', building: 'Marina Gate 1', sizeSqft: 1400 }),
      l({ id: '5', reference: 'E', permitNumber: '7712 3', price: 1 }), l({ id: '6', reference: 'F', permitNumber: '77123', bedrooms: 4 }),
      l({ id: '7', reference: 'G', price: 2_300_000 }),
    ]);
    expect(pairs.map((p) => `${p.a}${p.b}`)).toEqual(['12', '56']);
  });
  it('counts whole days', () => expect(daysSince('2027-01-01T10:00:00Z', new Date('2027-01-11T09:00:00Z'))).toBe(9));
});

describe('feeds', () => {
  it('lays a JSON feed out as a table', () => {
    const t = objectsToTable({ units: [{ unitNumber: '12', price: { amount: 1500000, currency: 'AED' }, status: 'Available', tags: ['x'] }, { unitNumber: '13', price: { amount: 900000 }, status: 'sold' }] });
    expect(readPriceList(t).rows).toEqual([{ code: '12', state: 'available', price: 1_500_000 }, { code: '13', state: 'sold', price: 900_000 }]);
    expect(() => objectsToTable({ message: 'hi' })).toThrow(/no list/);
  });

  it('only reads public https addresses, and never sends the key on to another one', async () => {
    const sent: [string, string | null][] = [];
    const fake = (ip: string) => ({
      lookup: async (h: string) => [{ address: h === 'inside.test' ? '10.0.0.5' : ip }],
      fetch: (async (u: URL, o: RequestInit) => {
        sent.push([String(u), new Headers(o.headers).get('authorization')]);
        return u.pathname === '/go' ? new Response(null, { status: 302, headers: { location: 'https://other.test/file' } }) : u.pathname === '/in' ? new Response(null, { status: 302, headers: { location: 'https://inside.test/' } }) : new Response('a,b');
      }) as never,
    });
    await expect(download('http://feed.test/x', 'k', fake('93.184.216.34'), 'x')).rejects.toThrow(/https/);
    await expect(download('https://feed.test/x', 'k', fake('127.0.0.1'), 'x')).rejects.toThrow(/public/);
    await expect(download('https://feed.test/in', 'k', fake('93.184.216.34'), 'x')).rejects.toThrow(/public/);
    sent.length = 0;
    expect(await download('https://feed.test/go', 'k', fake('93.184.216.34'), 'x')).toBe('a,b');
    expect(sent).toEqual([['https://feed.test/go', 'Bearer k'], ['https://other.test/file', null]]);
  });
});

describe.skipIf(!dbUp)('inventory over the API', () => {
  const h = useApi();
  let source = '';
  let project = '';
  const upload = (who: string, rows: string[][], id = source) => h.api(who, 'POST', `/inventory/sources/${id}/lists`, { table: list(rows), fileName: 'list.csv' });
  const yes = (id: string, changes?: string[]) => h.api('admin', 'POST', `/inventory/lists/${id}/decision`, { approve: true, ...(changes ? { changes } : {}) });
  const units = async (id = source) => Object.fromEntries((await h.api('admin', 'GET', `/inventory/units?sourceId=${id}&pageSize=200`)).body.items.map((u: any) => [u.code, u]));
  const publicProject = async () => (await h.api('', 'GET', '/public/demo/content/project/test-towers')).body;
  const A = ['101', 'Apartment', '1', '700', '1,000,000', 'Available', '1'];
  const B = ['102', 'Apartment', '2', '1100', '1,600,000', 'Available', '1'];
  const C = ['201', 'Apartment', '2', '1120', '1,650,000', 'Reserved', '2'];

  beforeAll(async () => {
    [{ id: project }] = await h.q(`insert into content_entries (tenant_id, type, slug, title, status, published_at, data) values ($1, 'project', 'test-towers', 'Test Towers', 'published', now(), $2) returning id`, [h.tenantId, { developer: 'Acorn Developments', handover: 'Q4 2029', startingPrice: 500_000, areaSlug: 'dubai-marina', unitTypes: [{ type: 'apartment', bedrooms: 1, priceFrom: 500_000 }, { type: 'apartment', bedrooms: 3, priceFrom: 900_000 }] }]);
    const r = await h.api('admin', 'POST', '/inventory/sources', { name: 'Test Towers', developer: 'Acorn Developments', projectId: project, showOnSite: true });
    expect(r.status).toBe(201);
    source = r.body.id;
  });

  it('changes nothing until someone who may approve says yes', async () => {
    const r = await upload('coord', [A, B, C, ['202', 'Apartment', '1', '700', 'TBC', 'Available', '2']]);
    expect(r).toMatchObject({ status: 201, body: { state: 'waiting', units: 3, problems: 1 } });
    expect(await units()).toEqual({});
    expect((await publicProject()).units).toBeUndefined();
    expect((await h.api('coord', 'POST', `/inventory/lists/${r.body.id}/decision`, { approve: true })).status).toBe(403);
    const bell = await h.q(`select n.kind, u.email from notifications n join users u on u.id = n.user_id where n.kind = 'import_waiting' and n.title like '%Test Towers%'`);
    expect(bell.map((b) => b.email).sort()).toEqual(['admin@demo.test', 'owner@demo.test']);
    expect((await yes(r.body.id)).body).toEqual({ applied: 3, skipped: 0, conflicts: 0 });
    expect(Object.keys(await units())).toEqual(['101', '102', '201']);
    expect((await yes(r.body.id)).status).toBe(400);
  });

  it('shows the website what is for sale, with the list\'s own prices and no unit numbers', async () => {
    const p = await publicProject();
    expect(p.units.total).toBe(2);
    expect(p.data.startingPrice).toBe(1_000_000);
    expect(p.data.unitTypes).toEqual([{ type: 'apartment', bedrooms: 1, priceFrom: 1_000_000 }, { type: 'apartment', bedrooms: 3 }]);
    expect(JSON.stringify(p.units)).not.toMatch(/"code"|"101"/);
    const card = (await h.api('', 'GET', '/public/demo/content/project')).body.find((x: any) => x.slug === 'test-towers');
    expect(card.data.startingPrice).toBe(1_000_000);
  });

  it('takes only the ticked lines, and a newer list replaces one that still waits', async () => {
    const first = await upload('admin', [['101', 'Apartment', '1', '700', '1,100,000', 'Available', '1'], B, C]);
    const second = await upload('admin', [['101', 'Apartment', '1', '700', '1,050,000', 'Available', '1'], ['102', 'Apartment', '2', '1100', '1,600,000', 'Sold', '1'], C]);
    expect((await yes(first.body.id)).body.message).toMatch(/newer price list/);
    const d = (await h.api('admin', 'GET', `/inventory/lists/${second.body.id}`)).body;
    expect(d.changes.map((c: any) => [c.code, c.kind])).toEqual([['101', 'price'], ['102', 'state']]);
    expect((await yes(second.body.id, [d.changes[0].id])).body).toEqual({ applied: 1, skipped: 1, conflicts: 0 });
    const u = await units();
    expect([u['101'].price, u['102'].state]).toEqual([1_050_000, 'available']);
    const one = (await h.api('sara', 'GET', `/inventory/units/${u['101'].id}`)).body;
    expect(one.history.map((e: any) => [e.kind, e.before, e.after])).toEqual([['unit_price', '1000000', '1050000'], ['unit_new', null, '1000000']]);
    expect(one.history[0].source).toMatch(/^Acorn Developments price list, \d+ \w+ \d{4}$/);
  });

  it('won\'t overwrite a unit that changed while the list waited', async () => {
    const r = await upload('admin', [['101', 'Apartment', '1', '700', '1,200,000', 'Available', '1'], B, C]);
    const u = await units();
    expect((await h.api('admin', 'PATCH', `/inventory/units/${u['101'].id}`, { price: 1_070_000 })).status).toBe(200);
    expect((await yes(r.body.id)).body).toMatchObject({ applied: 0, conflicts: 1 });
    expect((await units())['101'].price).toBe(1_070_000);
  });

  it('a list with nothing new only confirms the units', async () => {
    await h.q(`update units set confirmed_at = now() - interval '20 days' where source_id = $1`, [source]);
    expect((await publicProject()).units).toBeUndefined();
    const r = await upload('coord', [['101', 'Apartment', '1', '700', '1,070,000', 'Available', '1'], B, C]);
    expect(r.body.state).toBe('unchanged');
    expect((await publicProject()).units.total).toBe(2);
  });

  it('a unit gone from the full list comes off, unless its row just couldn\'t be read', async () => {
    const r = await upload('admin', [['101', 'Apartment', '1', '700', 'ask us', 'Available', '1'], C]);
    const d = (await h.api('admin', 'GET', `/inventory/lists/${r.body.id}`)).body;
    expect(d.changes.map((c: any) => [c.code, c.kind])).toEqual([['102', 'missing']]);
    expect((await h.api('admin', 'POST', `/inventory/lists/${r.body.id}/decision`, { approve: false })).body).toEqual({ applied: 0, skipped: 1, conflicts: 0 });
    expect((await units())['102'].state).toBe('available');
  });

  it('a unit\'s own listing follows its price and comes off the website when it sells', async () => {
    const u = await units();
    const l = await h.api('sara', 'POST', `/inventory/units/${u['102'].id}/listing`, {});
    expect(l.status).toBe(201);
    expect((await h.api('sara', 'POST', `/inventory/units/${u['102'].id}/listing`, {})).status).toBe(400);
    const draft = (await h.api('sara', 'GET', `/listings/${l.body.id}`)).body;
    expect(draft).toMatchObject({ status: 'draft', purpose: 'off_plan', bedrooms: 2, developer: 'Acorn Developments', handoverDate: 'Q4 2029' });
    await h.q(`update listings set status = 'published', approved_at = now() where id = $1`, [l.body.id]);
    await yes((await upload('admin', [A, ['102', 'Apartment', '2', '1100', '1,580,000', 'Available', '1'], C])).body.id);
    expect(Number((await h.q(`select price from listings where id = $1`, [l.body.id]))[0].price)).toBe(1_580_000);
    await yes((await upload('admin', [A, ['102', 'Apartment', '2', '1100', '1,580,000', 'Sold', '1'], C])).body.id);
    expect((await h.q(`select status from listings where id = $1`, [l.body.id]))[0].status).toBe('archived');
  });

  it('chases a list that waits, then lets it go: old prices can\'t be approved', async () => {
    const r = await upload('admin', [['101', 'Apartment', '1', '700', '1,300,000', 'Available', '1'], C, ['102', 'Apartment', '2', '1100', '1,580,000', 'Sold', '1']]);
    const steps = h.get(StepsService);
    const at = (days: number) => new Date(Date.now() + days * 86_400_000 + 60_000);
    await steps.runDue(at(1));
    expect((await h.q(`select count(*)::int n from notifications where title = 'The Test Towers price list still waits'`))[0].n).toBe(2);
    await steps.runDue(at(7));
    expect((await yes(r.body.id)).body.message).toMatch(/waited too long/);
  });

  it('reads a feed on its own, asks once, and carries on after a failure', async () => {
    const real = net.current;
    let body = 'Unit,Price,Status\n1,"1,000,000",Available\n';
    let status = 200;
    net.current = { lookup: async () => [{ address: '93.184.216.34' }], fetch: (async () => new Response(body, { status })) as never };
    try {
      const s = (await h.api('admin', 'POST', '/inventory/sources', { name: 'Feed Tower', provider: 'csv', feedUrl: 'https://feed.test/list.csv', feedToken: 'secret-key', everyHours: 6 })).body;
      expect(s).toMatchObject({ hasToken: true });
      expect(JSON.stringify(s)).not.toContain('secret-key');
      expect((await h.q(`select feed_token from inventory_sources where id = $1`, [s.id]))[0].feed_token).toMatch(/^v1:/);
      const steps = h.get(StepsService);
      const at = (hours: number) => new Date(Date.now() + hours * 3_600_000 + 60_000);
      const lists = () => h.q(`select state from inventory_batches where source_id = $1 order by created_at`, [s.id]);
      await steps.runDue(at(0));
      await steps.runDue(at(6.1));
      expect((await lists()).map((b) => b.state)).toEqual(['waiting']);
      status = 500;
      await steps.runDue(at(12.3));
      expect((await h.api('admin', 'GET', '/inventory/sources')).body.find((x: any) => x.id === s.id).lastError).toMatch(/error \(500\)/);
      status = 200;
      body = 'Unit,Price,Status\n1,"1,100,000",Available\n';
      await steps.runDue(at(18.5));
      expect((await lists()).map((b) => b.state)).toEqual(['replaced', 'waiting']);
      await h.api('admin', 'PATCH', `/inventory/sources/${s.id}`, { active: false });
      expect((await h.q(`select count(*)::int n from steps where kind = 'inventory.fetch' and entity_id = $1 and state = 'due'`, [s.id]))[0].n).toBe(0);
    } finally {
      net.current = real;
    }
  });

  it('asks agents about listings nobody has confirmed, once a week, and can take them off', async () => {
    const steps = h.get(StepsService);
    const inv = h.get(InventoryService);
    await inv.planDaily(h.tenantId);
    expect((await h.q(`select count(*)::int n from steps where kind = 'listing.stale'`))[0].n).toBe(0);
    await h.q(`update tenants set settings = settings || '{"listings":{"staleAfterDays":30,"hideAfterDays":14}}' where id = $1`, [h.tenantId]);
    const [mine, other] = await h.q(`select l.id from listings l join users u on u.id = l.agent_id where u.email = 'sara@demo.test' and l.status = 'published' order by l.reference limit 2`);
    await h.q(`update listings set checked_at = now() where status = 'published'`);
    await h.q(`update listings set checked_at = now() - interval '31 days' where id = $1`, [mine.id]);
    await h.q(`update listings set checked_at = now() - interval '45 days' where id = $1`, [other.id]);
    const { SettingsService } = await import('../src/modules/settings/settings.service.js');
    (h.get(SettingsService) as unknown as { cache?: Map<string, unknown> }).cache?.clear?.();
    const c = (await h.api('sara', 'GET', '/inventory/checks')).body;
    expect(c.stale.map((x: any) => x.id)).toEqual([other.id, mine.id]);
    const now = new Date();
    await inv.planDaily(h.tenantId, now);
    await inv.planDaily(h.tenantId, now);
    await steps.runDue(new Date(now.getTime() + 86_400_000));
    const told = await h.q(`select title from notifications where kind = 'listing_stale' order by title`);
    expect(told.map((t) => t.title)).toEqual(['A listing came off the website', 'Is this listing still available?']);
    expect((await h.q(`select status from listings where id = $1`, [other.id]))[0].status).toBe('archived');
    expect((await h.api('sara', 'POST', `/listings/${mine.id}/confirm`)).status).toBe(200);
    expect((await h.api('sara', 'GET', '/inventory/checks')).body.stale).toEqual([]);
  });

  it('the assistant answers about a project from the approved list, with its date', async () => {
    const say = async (text: string, token?: string) => h.api('', 'POST', token ? '/public/demo/assistant/chats/messages' : '/public/demo/assistant/chats', { text, lang: 'en' }, token ? { 'x-chat-token': token } : {});
    const r = await say('I want to buy off-plan in Dubai Marina, 1 bedroom, up to 1.2 million');
    const text = JSON.stringify(r.body);
    expect(text).toMatch(/Test Towers by Acorn Developments has 1 home for sale that fits, from AED 1,0[07]0,000/);
    expect(text).toMatch(/price list of \d+ \w+ \d{4}/);
  });
});
