/**
 * The listing page's phone improvements: estimated rent and yield, the mortgage calculator's maths,
 * smaller photos on phones, and saved homes. These break if the figures a buyer sees on a listing change by accident.
 */
import { annualRent, cleanSaved, grossYield, imageHostsFrom, median, minimumDeposit, mortgage, MORTGAGE_RULES, optimisable, responsivePic, SAVED_MAX, toggleSlug } from '@re/shared';
import { describe, expect, it } from 'vitest';
import { dbUp, useApi } from './helpers.js';

describe('smaller photos on phones', () => {
  const hosts = imageHostsFrom({ MEDIA_PUBLIC_URL: 'https://media.onea.ae/uploads', IMAGE_HOSTS: 'cdn.onea.ae, http://img.example.com:8080' });

  it('reads the allowed photo hosts from the settings', () => {
    expect(hosts.map((h) => `${h.protocol}://${h.hostname}${h.port ? `:${h.port}` : ''}`)).toEqual(['https://media.onea.ae', 'https://cdn.onea.ae', 'http://img.example.com:8080']);
    expect(imageHostsFrom({})).toEqual([]);
  });

  it('gives a photo a srcset of resized copies, smallest first', () => {
    const p = responsivePic('/uploads/a b.jpg', [1080, 480, 768], { hosts });
    expect(p.src).toBe('/_next/image?url=%2Fuploads%2Fa%20b.jpg&w=1080&q=75');
    expect(p.srcSet).toBe(
      '/_next/image?url=%2Fuploads%2Fa%20b.jpg&w=480&q=75 480w, /_next/image?url=%2Fuploads%2Fa%20b.jpg&w=768&q=75 768w, /_next/image?url=%2Fuploads%2Fa%20b.jpg&w=1080&q=75 1080w',
    );
    expect(responsivePic('https://cdn.onea.ae/x.webp', [320], { hosts }).srcSet).toContain('w=320');
  });

  it('drops widths the optimiser would refuse', () => {
    const p = responsivePic('/a.jpg', [500, 768, 9999], { hosts });
    expect(p.srcSet).toBe('/_next/image?url=%2Fa.jpg&w=768&q=75 768w');
    expect(responsivePic('/a.jpg', [500], { hosts })).toEqual({ src: '/a.jpg' });
  });

  it('leaves SVGs, data URLs and photos on other sites as they are', () => {
    for (const src of ['/placeholder/1.svg', 'data:image/png;base64,AAAA', 'https://evil.example/a.jpg', 'http://media.onea.ae/a.jpg', '//cdn.onea.ae/a.jpg', 'javascript:alert(1)', 'not a url']) {
      expect(responsivePic(src, [480], { hosts }), src).toEqual({ src });
    }
  });

  it('only resizes photos on this machine when that is switched on', () => {
    const local = imageHostsFrom({ MEDIA_PUBLIC_URL: 'http://localhost:4000/media' });
    expect(optimisable('http://localhost:4000/media/a.jpg', local)).toBe(false);
    expect(optimisable('http://localhost:4000/media/a.jpg', local, true)).toBe(true);
    expect(optimisable('http://localhost:4001/media/a.jpg', local, true)).toBe(false);
  });
});

describe('saved homes list', () => {
  it('keeps only listing addresses, once each, at most 48', () => {
    expect(cleanSaved(['a-1', 'a-1', 'BAD', 42, '', 'x/y', 'b-2'])).toEqual(['a-1', 'b-2']);
    expect(cleanSaved('a-1')).toEqual([]);
    expect(cleanSaved(null)).toEqual([]);
    expect(cleanSaved(Array.from({ length: 80 }, (_, i) => `s${i}`))).toHaveLength(SAVED_MAX);
  });

  it('saves a home to the front and takes it out on a second tap', () => {
    const one = toggleSlug(['b', 'c'], 'a');
    expect(one).toEqual({ list: ['a', 'b', 'c'], saved: true });
    expect(toggleSlug(one.list, 'b')).toEqual({ list: ['a', 'c'], saved: false });
    const full = Array.from({ length: SAVED_MAX }, (_, i) => `s${i}`);
    const added = toggleSlug(full, 'new');
    expect(added.list[0]).toBe('new');
    expect(added.list).toHaveLength(SAVED_MAX);
    expect(added.list).not.toContain(`s${SAVED_MAX - 1}`);
  });
});

describe('mortgage calculator maths', () => {
  it('works out a standard repayment', () => {
    const m = mortgage({ price: 1_000_000, depositPercent: 20, years: 25, ratePercent: 4.5 })!;
    expect(m.loan).toBe(800_000);
    expect(m.deposit).toBe(200_000);
    expect(m.monthly).toBeCloseTo(4446.66, 2);
    expect(m.totalInterest).toBeCloseTo(533_997.95, 1);
  });

  it('follows the UAE minimum deposits: 20% up to AED 5m, 30% above, 50% off-plan', () => {
    expect(minimumDeposit(5_000_000)).toBe(20);
    expect(minimumDeposit(5_000_001)).toBe(30);
    expect(minimumDeposit(1_000_000, true)).toBe(50);
    expect(mortgage({ price: 1_000_000, depositPercent: 19.9, years: 25, ratePercent: 4.5 })).toBeNull();
    expect(mortgage({ price: 6_000_000, depositPercent: 29, years: 25, ratePercent: 4.5 })).toBeNull();
    expect(mortgage({ price: 6_000_000, depositPercent: 30, years: 25, ratePercent: 4.5 })).not.toBeNull();
    expect(mortgage({ price: 1_000_000, depositPercent: 40, years: 25, ratePercent: 4.5 }, true)).toBeNull();
  });

  it('refuses terms outside what UAE banks offer', () => {
    const ok = { price: 1_000_000, depositPercent: 25, years: 20, ratePercent: 4 };
    expect(mortgage(ok)).not.toBeNull();
    expect(mortgage({ ...ok, years: MORTGAGE_RULES.years.max + 1 })).toBeNull();
    expect(mortgage({ ...ok, years: 12.5 })).toBeNull();
    expect(mortgage({ ...ok, years: 0 })).toBeNull();
    expect(mortgage({ ...ok, ratePercent: 0 })).toBeNull();
    expect(mortgage({ ...ok, ratePercent: MORTGAGE_RULES.rate.max + 0.1 })).toBeNull();
    expect(mortgage({ ...ok, depositPercent: 96 })).toBeNull();
    expect(mortgage({ ...ok, price: Number.NaN })).toBeNull();
    expect(mortgage({ ...ok, price: 0 })).toBeNull();
  });

  it('a bigger deposit or shorter term changes the repayment the right way', () => {
    const base = mortgage({ price: 2_000_000, depositPercent: 20, years: 25, ratePercent: 4.5 })!;
    expect(mortgage({ price: 2_000_000, depositPercent: 40, years: 25, ratePercent: 4.5 })!.monthly).toBeLessThan(base.monthly);
    expect(mortgage({ price: 2_000_000, depositPercent: 20, years: 15, ratePercent: 4.5 })!.monthly).toBeGreaterThan(base.monthly);
    expect(mortgage({ price: 2_000_000, depositPercent: 20, years: 25, ratePercent: 5.5 })!.monthly).toBeGreaterThan(base.monthly);
  });
});

describe('rent and yield maths', () => {
  it('turns any rent period into a yearly figure', () => {
    expect(annualRent(120_000, 'yearly')).toBe(120_000);
    expect(annualRent(10_000, 'monthly')).toBe(120_000);
    expect(annualRent(1_000, 'weekly')).toBe(52_000);
    expect(annualRent(500, 'daily')).toBe(182_500);
    expect(annualRent(90_000, null)).toBe(90_000);
  });
  it('takes the middle value, and the mean of the middle two', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
  it('gives the gross yield to one decimal, and nothing for missing figures', () => {
    expect(grossYield(170_000, 2_450_000)).toBe(6.9);
    expect(grossYield(0, 2_450_000)).toBeNull();
    expect(grossYield(170_000, 0)).toBeNull();
  });
});

describe.skipIf(!dbUp)('listing page data', () => {
  const h = useApi();
  const MARINA_SALE = 'marina-view-2-bedroom-with-study-demo-s-2026-00001';
  const market = (slug: string) => h.api('', 'GET', `/public/demo/listings/${slug}/market`);

  it('estimates rent and yield from live rentals with the same area, type and bedrooms', async () => {
    const r = await market(MARINA_SALE);
    expect(r.status).toBe(200);
    // The two 2 bedroom Marina rentals (175k and 165k a year); the 1 bedroom one is left out.
    expect(r.body.rent).toEqual({ median: 170_000, low: 165_000, high: 175_000, count: 2 });
    expect(r.body.grossYield).toBe(6.9);
    expect(r.body.thisPsf).toBe(Math.round(2_450_000 / 1_380));
    expect(r.body).not.toHaveProperty('contract');
  });

  it('turns monthly rents into yearly ones before comparing', async () => {
    await h.q(`update listings set price = 14000, rent_frequency = 'monthly' where reference = 'DEMO-R-2026-00014'`);
    try {
      const r = await market(MARINA_SALE);
      expect(r.body.rent).toMatchObject({ median: (175_000 + 168_000) / 2, low: 168_000, count: 2 });
    } finally {
      await h.q(`update listings set price = 165000, rent_frequency = 'yearly' where reference = 'DEMO-R-2026-00014'`);
    }
  });

  it('shows no estimate when too few live rentals compare, and ignores drafts', async () => {
    await h.q(`update listings set status = 'draft' where reference = 'DEMO-R-2026-00013'`);
    try {
      const r = await market(MARINA_SALE);
      expect(r.status).toBe(200);
      expect(r.body.rent).toBeNull();
      expect(r.body.grossYield).toBeNull();
    } finally {
      await h.q(`update listings set status = 'published' where reference = 'DEMO-R-2026-00013'`);
    }
  });

  it('compares asking price per sq ft only with the same purpose, type and area', async () => {
    // No other sale apartment in the Marina: no average.
    expect((await market(MARINA_SALE)).body.askingPsf).toBeNull();
    // Two more Marina sale apartments (and a rental and a villa, which don't count) give an average.
    const [src] = await h.q(`select * from listings where reference = 'DEMO-S-2026-00001'`);
    const copy = (ref: string, purpose: string, type: string, price: number, size: number) =>
      h.q(`insert into listings (tenant_id, reference, slug, title, purpose, property_type, price, size_sqft, bedrooms, area_id, agent_id, status, approved_at)
           values ($1, $2, $3, 'Comparable', $4, $5, $6, $7, 2, $8, $9, 'published', now())`, [src.tenant_id, ref, ref.toLowerCase(), purpose, type, price, size, src.area_id, src.agent_id]);
    await copy('CMP-1', 'sale', 'apartment', 2_000_000, 1_000);
    await copy('CMP-2', 'sale', 'apartment', 3_000_000, 1_000);
    await copy('CMP-3', 'rent', 'apartment', 9_999_999, 1_000);
    await copy('CMP-4', 'sale', 'villa', 9_999_999, 1_000);
    try {
      expect((await market(MARINA_SALE)).body.askingPsf).toEqual({ average: 2_500, count: 2 });
    } finally {
      await h.q(`delete from listings where reference like 'CMP-%'`);
    }
  });

  it('gives a rental its rent estimate but no yield', async () => {
    const r = await market('marina-2-bedroom-with-sea-view-demo-r-2026-00013');
    expect(r.status).toBe(200);
    expect(r.body.grossYield).toBeNull();
    expect(r.body.askingPsf).toBeNull();
    // Only one other 2 bedroom Marina rental is left once this one is excluded.
    expect(r.body.rent).toBeNull();
  });

  it('finds nothing for drafts or unknown listings', async () => {
    const [draft] = await h.q(`select slug from listings where status = 'draft' limit 1`);
    expect((await market(draft.slug)).status).toBe(404);
    expect((await market('no-such-home')).status).toBe(404);
  });

  it('looks up saved homes by their addresses, live ones only', async () => {
    const [draft] = await h.q(`select slug from listings where status = 'draft' limit 1`);
    const slugs = [MARINA_SALE, 'studio-with-pool-view-demo-r-2026-00008', draft.slug, 'gone-home'];
    const r = await h.api('', 'GET', `/public/demo/listings?slugs=${slugs.join(',')}&pageSize=48`);
    expect(r.status).toBe(200);
    expect(r.body.items.map((i: { slug: string }) => i.slug).sort()).toEqual([MARINA_SALE, 'studio-with-pool-view-demo-r-2026-00008'].sort());
  });

  it('takes a full saved-homes list of 48 in one lookup', async () => {
    const slugs = [MARINA_SALE, ...Array.from({ length: 47 }, (_, i) => `gone-${i}`)];
    const r = await h.api('', 'GET', `/public/demo/listings?slugs=${slugs.join(',')}&pageSize=${SAVED_MAX}`);
    expect(r.status).toBe(200);
    expect(r.body.items.map((i: { slug: string }) => i.slug)).toEqual([MARINA_SALE]);
  });

  it('refuses a malformed saved-homes list', async () => {
    for (const bad of ['UPPER', 'a,,b', "x'%20or%201=1", Array.from({ length: 49 }, (_, i) => `s${i}`).join(',')]) {
      const r = await h.api('', 'GET', `/public/demo/listings?slugs=${bad}`);
      expect(r.status, bad).toBe(400);
    }
  });
});
