/**
 * Website listing filters: areas, types, bedrooms, bathrooms, size, price, furnishing, completion,
 * rent period and amenities. These break if a filter stops narrowing the results, lets a home
 * through that doesn't match, or accepts a value it shouldn't.
 *
 * Each test searches only its own homes: every one of them has the word "Filtertest" in its title.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dbUp, useApi } from './helpers.js';

describe.skipIf(!dbUp)('website listing filters', () => {
  const h = useApi();

  interface Home {
    ref: string; purpose?: string; type?: string; area?: string; beds?: number | null; baths?: number | null; size?: number | null; price?: number | null;
    furnished?: string | null; completion?: string | null; rentFrequency?: string | null; amenities?: string[]; status?: string;
  }
  const HOMES: Home[] = [
    { ref: 'FLT-1', purpose: 'sale', type: 'apartment', area: 'dubai-marina', beds: 0, baths: 1, size: 450, price: 700_000, furnished: 'furnished', completion: 'ready', amenities: ['Gym', 'Shared pool'] },
    { ref: 'FLT-2', purpose: 'sale', type: 'apartment', area: 'dubai-marina', beds: 2, baths: 2, size: 1_200, price: 2_100_000, furnished: 'unfurnished', completion: null, amenities: ['Balcony', 'gym'] },
    { ref: 'FLT-3', purpose: 'sale', type: 'villa', area: 'palm-jumeirah', beds: 5, baths: 6, size: 6_000, price: 25_000_000, furnished: 'partly', completion: 'ready', amenities: ['Private pool', 'Gym', 'Maid’s room, with bath'] },
    { ref: 'FLT-4', purpose: 'sale', type: 'townhouse', area: 'dubai-hills-estate', beds: 3, baths: 4, size: 2_400, price: 3_900_000, furnished: null, completion: 'off_plan', amenities: [] },
    { ref: 'FLT-5', purpose: 'rent', type: 'apartment', area: 'jbr', beds: 1, baths: 1, size: 800, price: 110_000, furnished: 'furnished', rentFrequency: 'yearly', amenities: ['Gym'] },
    { ref: 'FLT-6', purpose: 'rent', type: 'apartment', area: 'jbr', beds: 1, baths: 2, size: 850, price: 12_000, furnished: 'furnished', rentFrequency: 'monthly', amenities: ['Gym', 'Balcony'] },
    // Not live: must never show, whatever the filters.
    { ref: 'FLT-7', purpose: 'sale', type: 'apartment', area: 'dubai-marina', beds: 0, baths: 1, size: 450, price: 700_000, furnished: 'furnished', amenities: ['Gym'], status: 'draft' },
  ];

  beforeAll(async () => {
    const [tenant] = await h.q(`select id from tenants where slug = 'demo'`);
    const [agent] = await h.q(`select id from users where email like 'sara%' limit 1`);
    for (const x of HOMES) {
      const [area] = await h.q(`select id from areas where tenant_id = $1 and slug = $2`, [tenant.id, x.area]);
      await h.q(
        `insert into listings (tenant_id, reference, slug, title, purpose, property_type, price, rent_frequency, bedrooms, bathrooms, size_sqft, area_id,
           furnished, completion_status, amenities, agent_id, status, approved_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::jsonb, $16, $17, now())`,
        [tenant.id, x.ref, x.ref.toLowerCase(), `Filtertest home ${x.ref}`, x.purpose, x.type, x.price, x.rentFrequency ?? null, x.beds, x.baths, x.size, area.id,
          x.furnished, x.completion ?? null, JSON.stringify(x.amenities ?? []), agent.id, x.status ?? 'published'],
      );
    }
  });
  afterAll(async () => {
    await h.q(`delete from listings where reference like 'FLT-%'`);
  });

  const search = (query: string) => h.api('', 'GET', `/public/demo/listings?q=filtertest&pageSize=48&${query}`);
  /** The references a search finds, sorted. */
  const refs = async (query: string) => {
    const r = await search(query);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.total).toBe(r.body.items.length);
    return r.body.items.map((l: { reference: string }) => l.reference).sort();
  };

  it('finds every live test home with no filters, and never the draft', async () => {
    expect(await refs('')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-4', 'FLT-5', 'FLT-6']);
  });

  it('takes several areas, as a list or as repeated values', async () => {
    expect(await refs('area=dubai-marina,palm-jumeirah')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
    expect(await refs('area=dubai-marina&area=jbr')).toEqual(['FLT-1', 'FLT-2', 'FLT-5', 'FLT-6']);
    expect(await refs('area=jbr')).toEqual(['FLT-5', 'FLT-6']);
  });

  it('takes several property types', async () => {
    expect(await refs('type=villa,townhouse')).toEqual(['FLT-3', 'FLT-4']);
    expect(await refs('purpose=sale&type=apartment')).toEqual(['FLT-1', 'FLT-2']);
  });

  it('finds bedrooms exactly, as a range, or from a minimum, with 0 as a studio', async () => {
    expect(await refs('minBeds=0&maxBeds=0')).toEqual(['FLT-1']);
    expect(await refs('minBeds=1&maxBeds=2')).toEqual(['FLT-2', 'FLT-5', 'FLT-6']);
    expect(await refs('minBeds=3')).toEqual(['FLT-3', 'FLT-4']);
    expect(await refs('maxBeds=1')).toEqual(['FLT-1', 'FLT-5', 'FLT-6']);
    // The older name still means "at least".
    expect(await refs('beds=5')).toEqual(['FLT-3']);
  });

  it('finds homes with at least so many bathrooms', async () => {
    expect(await refs('minBaths=2')).toEqual(['FLT-2', 'FLT-3', 'FLT-4', 'FLT-6']);
    expect(await refs('minBaths=5')).toEqual(['FLT-3']);
  });

  it('filters by size and price, both ends included', async () => {
    expect(await refs('minSize=800&maxSize=1200')).toEqual(['FLT-2', 'FLT-5', 'FLT-6']);
    expect(await refs('minSize=2400')).toEqual(['FLT-3', 'FLT-4']);
    expect(await refs('purpose=sale&minPrice=700000&maxPrice=3900000')).toEqual(['FLT-1', 'FLT-2', 'FLT-4']);
  });

  it('filters by furnishing, one or several', async () => {
    expect(await refs('furnished=furnished')).toEqual(['FLT-1', 'FLT-5', 'FLT-6']);
    expect(await refs('furnished=partly,unfurnished')).toEqual(['FLT-2', 'FLT-3']);
  });

  it('counts homes with no completion status as ready', async () => {
    expect(await refs('purpose=sale&completion=off_plan')).toEqual(['FLT-4']);
    expect(await refs('purpose=sale&completion=ready')).toEqual(['FLT-1', 'FLT-2', 'FLT-3']);
  });

  it('filters rentals by how often the rent is paid', async () => {
    expect(await refs('purpose=rent&rentFrequency=monthly')).toEqual(['FLT-6']);
    expect(await refs('purpose=rent&rentFrequency=yearly')).toEqual(['FLT-5']);
  });

  it('needs every amenity asked for, in any letter case, and keeps commas inside a name', async () => {
    expect(await refs('amenities=GYM')).toEqual(['FLT-1', 'FLT-2', 'FLT-3', 'FLT-5', 'FLT-6']);
    expect(await refs('amenities=gym&amenities=balcony')).toEqual(['FLT-2', 'FLT-6']);
    expect(await refs(`amenities=${encodeURIComponent('Maid’s room, with bath')}`)).toEqual(['FLT-3']);
    expect(await refs('amenities=gym&amenities=helipad')).toEqual([]);
  });

  it('combines filters', async () => {
    expect(await refs('purpose=rent&area=jbr&minBaths=2&furnished=furnished&amenities=balcony')).toEqual(['FLT-6']);
    expect(await refs('area=dubai-marina&type=apartment&minBeds=1&maxBeds=3&minSize=1000')).toEqual(['FLT-2']);
  });

  it('sorts by size, biggest first', async () => {
    const r = await search('sort=size_desc');
    expect(r.body.items.map((l: { reference: string }) => l.reference)).toEqual(['FLT-3', 'FLT-4', 'FLT-2', 'FLT-6', 'FLT-5', 'FLT-1']);
  });

  it('refuses a lowest value above the highest', async () => {
    for (const q of ['minBeds=3&maxBeds=1', 'beds=4&maxBeds=2', 'minPrice=5&maxPrice=4', 'minSize=2000&maxSize=1000']) {
      const r = await search(q);
      expect(r.status, q).toBe(400);
      expect(String(r.body.message), q).toMatch(/can't be more than the highest/);
    }
  });

  it('finds off-plan homes by handover year, and offers the filter only when it is switched on', async () => {
    const off = (q: string) => h.api('', 'GET', `/public/demo/listings?purpose=off_plan&${q}`).then((r) => r.body.items.filter((x: { title: string }) => !x.title.includes('Filtertest')).length);
    expect([await off('handoverBy=2027'), await off('handoverBy=2028')]).toEqual([0, 1]);
    const sale = async (q: string) => (await h.api('', 'GET', `/public/demo/listings?purpose=sale${q}`)).body.total;
    expect(await sale('&completion=ready&handoverBy=2027')).toBe(await sale('&completion=ready'));
    expect((await h.api('', 'GET', '/public/demo/listings?handoverBy=soon')).status).toBe(400);
    const years = async () => (await h.api('', 'GET', '/public/demo/listings/options?purpose=off_plan')).body.handoverYears;
    expect(await years()).toContain(2028);
    expect((await h.api('owner', 'PATCH', '/settings', { listings: { handoverFilter: false } })).status).toBe(200);
    expect(await years()).toBeUndefined();
  });

  it('refuses values the filters do not know', async () => {
    for (const q of [
      'type=castle', 'type=apartment,castle', 'area=Dubai%20Marina', 'area=a%27%20or%201%3D1', 'furnished=sometimes', 'completion=soon',
      'rentFrequency=hourly', 'minBaths=-1', 'minBeds=51', 'maxBeds=x', 'minSize=1.5', `maxSize=${1_000_001}`, 'sort=random',
      `amenities=${'x'.repeat(81)}`, `area=${Array.from({ length: 21 }, (_, i) => `a${i}`).join(',')}`,
    ]) {
      expect((await search(q)).status, q).toBe(400);
    }
  });

  it('lists the amenities on live homes, most common first, for the filter form', async () => {
    const r = await h.api('', 'GET', '/public/demo/listings/options?purpose=rent');
    expect(r.status).toBe(200);
    const names = r.body.amenities.map((a: { name: string }) => a.name.toLowerCase());
    expect(names).toContain('gym');
    expect(new Set(names).size).toBe(names.length);
    const counts = r.body.amenities.map((a: { count: number }) => a.count);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
    // The draft's amenities don't count, and nothing from another purpose shows.
    const sale = await h.api('', 'GET', '/public/demo/listings/options?purpose=sale');
    expect(sale.body.amenities.map((a: { name: string }) => a.name)).toContain('Maid’s room, with bath');
    expect(names).not.toContain('maid’s room, with bath');
    expect((await h.api('', 'GET', '/public/demo/listings/options?purpose=castle')).status).toBe(400);
  });
});
