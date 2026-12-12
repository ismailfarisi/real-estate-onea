/**
 * The website's search filters in the address (apps/web/src/lib/filters.ts). These break if a
 * filter is lost between the form, the address and the API, if one area and one type stop going in
 * the path (the pages search engines know), or if a bad value reaches the API and errors the page.
 */
import { describe, expect, it } from 'vitest';

// Loaded at run time: the website is a separate project that this one's compiler doesn't build.
type Filters = Record<string, any>;
interface Lib {
  parseFilters(raw: Record<string, string | string[] | undefined>, key?: { purpose: string; type?: string; area?: string }): Filters;
  filtersHref(purpose: string, f: Filters, extra?: Record<string, string | undefined>): string;
  apiQuery(purpose: string, f: Filters): Record<string, unknown>;
  chips(purpose: string, f: Filters, name: (s: string) => string, extra?: Record<string, string | undefined>): { label: string; href: string }[];
  clearedHref(purpose: string, f: Filters, extra?: Record<string, string | undefined>): string;
  activeCount(f: Filters): number;
}
const lib = (await import(new URL('../../web/src/lib/filters.ts', import.meta.url).href)) as Lib;
const { parseFilters, filtersHref, apiQuery, chips, clearedHref, activeCount } = lib;

describe('website search filters', () => {
  it('puts one area and one type in the path and the rest in the query', () => {
    expect(filtersHref('sale', parseFilters({ area: 'dubai-marina', type: 'villa' }))).toBe('/buy/villas/dubai-marina');
    expect(filtersHref('rent', parseFilters({ area: ['jbr', 'dubai-marina'], type: 'apartment', minBeds: '1' })))
      .toBe('/rent/apartments?area=jbr&area=dubai-marina&minBeds=1');
    expect(filtersHref('off_plan', parseFilters({ type: 'villa,townhouse' }))).toBe('/off-plan?type=villa&type=townhouse');
  });

  it('keeps the page’s own area and type as filters', () => {
    const f = parseFilters({ area: 'jbr', minBaths: '2' }, { purpose: 'sale', type: 'villa', area: 'dubai-marina' });
    expect(f.areas).toEqual(['dubai-marina', 'jbr']);
    expect(f.types).toEqual(['villa']);
    expect(filtersHref('sale', f)).toBe('/buy/villas?area=dubai-marina&area=jbr&minBaths=2');
  });

  it('round-trips every filter through the address', () => {
    const raw = {
      q: 'marina gate', area: 'dubai-marina', type: 'apartment', minBeds: '0', maxBeds: '2', minBaths: '2', minPrice: '1,000,000', maxPrice: '3000000',
      minSize: '600', maxSize: '1500', furnished: ['furnished', 'partly'], completion: 'ready', amenity: ['Gym', 'Maid’s room, with bath'], sort: 'size_desc',
    };
    const f = parseFilters(raw, { purpose: 'sale' });
    const href = filtersHref('sale', f);
    const u = new URL(href, 'http://x');
    const back = parseFilters(Object.fromEntries([...new Set(u.searchParams.keys())].map((k) => [k, u.searchParams.getAll(k)])), { purpose: 'sale', type: 'apartment', area: 'dubai-marina' });
    expect(back).toEqual(f);
    expect(apiQuery('sale', f)).toMatchObject({
      purpose: 'sale', area: 'dubai-marina', type: 'apartment', minBeds: 0, maxBeds: 2, minBaths: 2, minPrice: 1_000_000, maxPrice: 3_000_000,
      minSize: 600, maxSize: 1_500, furnished: 'furnished,partly', completion: 'ready', amenities: ['Gym', 'Maid’s room, with bath'], q: 'marina gate', sort: 'size_desc',
    });
  });

  it('drops values that are not valid choices instead of sending them on', () => {
    const f = parseFilters({
      area: ['Dubai Marina', '../x', 'jbr'], type: 'castle', minBeds: '-1', maxBeds: '99', minBaths: 'x', minPrice: '1e9', maxPrice: '0',
      furnished: 'sometimes', completion: 'soon', rentFrequency: 'hourly', sort: 'random', amenity: 'x'.repeat(81), q: '  ',
    }, { purpose: 'sale' });
    expect(f).toMatchObject({ areas: ['jbr'], types: [], furnished: [], amenities: [] });
    for (const k of ['minBeds', 'maxBeds', 'minBaths', 'minPrice', 'maxPrice', 'completion', 'rentFrequency', 'sort', 'q']) expect(f[k], k).toBeUndefined();
  });

  it('swaps a low and high that came the wrong way round', () => {
    const f = parseFilters({ minBeds: '4', maxBeds: '1', minPrice: '900', maxPrice: '100', minSize: '2000', maxSize: '500' });
    expect([f.minBeds, f.maxBeds, f.minPrice, f.maxPrice, f.minSize, f.maxSize]).toEqual([1, 4, 100, 900, 500, 2000]);
  });

  it('keeps the rent period only for rentals and completion only for sales', () => {
    expect(parseFilters({ completion: 'ready', rentFrequency: 'monthly' }, { purpose: 'rent' })).toMatchObject({ completion: undefined, rentFrequency: 'monthly' });
    expect(parseFilters({ completion: 'ready', rentFrequency: 'monthly' }, { purpose: 'sale' })).toMatchObject({ completion: 'ready', rentFrequency: undefined });
  });

  it('reads the home page’s older "beds" as a minimum', () => {
    expect(parseFilters({ beds: '2' }).minBeds).toBe(2);
  });

  it('gives each filter a chip that removes just that value', () => {
    const f = parseFilters({ area: ['dubai-marina', 'jbr'], minBeds: '2', amenity: 'Gym', view: 'map' }, { purpose: 'rent' });
    const list = chips('rent', f, (s) => (s === 'jbr' ? 'JBR' : 'Dubai Marina'), { view: 'map' });
    expect(list.map((c) => c.label)).toEqual(['Dubai Marina', 'JBR', '2+ beds', 'Gym']);
    expect(list[0].href).toBe('/rent/jbr?minBeds=2&amenity=Gym&view=map');
    expect(list[2].href).toBe('/rent?area=dubai-marina&area=jbr&amenity=Gym&view=map');
    expect(activeCount(f)).toBe(4);
    expect(clearedHref('rent', { ...f, sort: 'price_asc' }, { view: 'map' })).toBe('/rent?sort=price_asc&view=map');
  });
});
