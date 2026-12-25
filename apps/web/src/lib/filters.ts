import { COMPLETION_STATUSES, FURNISHING, PROPERTY_TYPES, RENT_FREQUENCIES, SEARCH_MAX_CHOICES } from '@re/shared';
import { EN, type I18n } from './i18n/core';
import { searchPath, typeSlug, type Purpose, type SearchKey } from './seo';

/**
 * Website search filters, kept in the address so every search can be shared, bookmarked and opened
 * without JavaScript. One area and one type go in the path (/buy/villas/palm-jumeirah), so those
 * pages stay the ones search engines know; everything else is a query value.
 */
export interface Filters {
  areas: string[];
  types: string[];
  minBeds?: number;
  maxBeds?: number;
  minBaths?: number;
  minPrice?: number;
  maxPrice?: number;
  minSize?: number;
  maxSize?: number;
  furnished: string[];
  completion?: string;
  /** Off-plan only: handed over by the end of this year. */
  handoverBy?: number;
  rentFrequency?: string;
  amenities: string[];
  q?: string;
  sort?: string;
}

export const SORTS = { newest: 'Newest', price_asc: 'Lowest price', price_desc: 'Highest price', size_desc: 'Biggest first' } as const;
export const FURNISHING_TEXT: Record<string, string> = { furnished: 'Furnished', unfurnished: 'Unfurnished', partly: 'Partly furnished' };
export const COMPLETION_TEXT: Record<string, string> = { ready: 'Ready', off_plan: 'Off-plan' };
export const RENT_TEXT: Record<string, string> = { yearly: 'Yearly', monthly: 'Monthly', weekly: 'Weekly', daily: 'Daily' };
/** The bedroom choices: 0 is a studio. */
export const BED_CHOICES = [0, 1, 2, 3, 4, 5, 6, 7];
export const BATH_CHOICES = [1, 2, 3, 4, 5];

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
type Raw = Record<string, string | string[] | undefined>;

const all = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
const list = (v: string | string[] | undefined) => [...new Set(all(v).flatMap((s) => s.split(',')).map((s) => s.trim()).filter(Boolean))];
const one = (v: string | string[] | undefined) => all(v)[0]?.trim() || undefined;
const whole = (v: string | string[] | undefined, max: number) => {
  const s = one(v)?.replace(/[,\s]/g, '');
  if (!s || !/^\d{1,11}$/.test(s)) return undefined;
  const n = Number(s);
  return n <= max ? n : undefined;
};
const pick = <T extends string>(v: string | undefined, allowed: readonly T[]) => (v && (allowed as readonly string[]).includes(v) ? (v as T) : undefined);
/** A low and high that came the wrong way round are swapped, not refused. */
const ordered = (lo?: number, hi?: number): [number | undefined, number | undefined] => (lo !== undefined && hi !== undefined && lo > hi ? [hi, lo] : [lo, hi]);

/** Reads filters from an address's query values, dropping anything that isn't a valid choice. */
export function parseFilters(raw: Raw, key?: SearchKey): Filters {
  const areas = list(raw.area).filter((a) => SLUG.test(a) && a.length <= 160);
  const types = list(raw.type).filter((t) => (PROPERTY_TYPES as readonly string[]).includes(t));
  if (key?.area && !areas.includes(key.area)) areas.unshift(key.area);
  if (key?.type && !types.includes(key.type)) types.unshift(key.type);
  const [minBeds, maxBeds] = ordered(whole(raw.minBeds ?? raw.beds, 50), whole(raw.maxBeds, 50));
  const [minPrice, maxPrice] = ordered(whole(raw.minPrice, 10_000_000_000) || undefined, whole(raw.maxPrice, 10_000_000_000) || undefined);
  const [minSize, maxSize] = ordered(whole(raw.minSize, 1_000_000) || undefined, whole(raw.maxSize, 1_000_000) || undefined);
  const amenities = [...new Set(all(raw.amenity).map((a) => a.trim()).filter((a) => a.length >= 1 && a.length <= 80))];
  const purpose = key?.purpose;
  const sort = pick(one(raw.sort), Object.keys(SORTS));
  return {
    areas: areas.slice(0, SEARCH_MAX_CHOICES),
    types: types.slice(0, SEARCH_MAX_CHOICES),
    minBeds,
    maxBeds,
    minBaths: whole(raw.minBaths, 50) || undefined,
    minPrice,
    maxPrice,
    minSize,
    maxSize,
    // New launches aren't furnished yet, so the off-plan pages have no furnishing filter.
    furnished: purpose === 'off_plan' ? [] : list(raw.furnished).filter((f) => (FURNISHING as readonly string[]).includes(f)),
    // Completion only means something when buying; the rent period only when renting.
    completion: purpose === 'sale' || !purpose ? pick(one(raw.completion), COMPLETION_STATUSES) : undefined,
    handoverBy: purpose === 'off_plan' && (whole(raw.handoverBy, 2049) ?? 0) >= 2020 ? whole(raw.handoverBy, 2049) : undefined,
    rentFrequency: purpose === 'rent' || !purpose ? pick(one(raw.rentFrequency), RENT_FREQUENCIES) : undefined,
    amenities: amenities.slice(0, SEARCH_MAX_CHOICES),
    q: one(raw.q)?.slice(0, 100) || undefined,
    sort: sort === 'newest' ? undefined : sort,
  };
}

/** How many filters are set (the keyword and sort order don't count). */
export function activeCount(f: Filters) {
  return f.areas.length + f.types.length + f.furnished.length + f.amenities.length
    + [f.minBeds ?? f.maxBeds, f.minBaths, f.minPrice ?? f.maxPrice, f.minSize ?? f.maxSize, f.completion, f.handoverBy, f.rentFrequency].filter((v) => v !== undefined).length;
}

/** The search address for these filters: one area and one type in the path, the rest as query values. */
export function filtersHref(purpose: Purpose, f: Filters, extra: Record<string, string | undefined> = {}) {
  const key: SearchKey = { purpose, area: f.areas.length === 1 ? f.areas[0] : undefined, type: f.types.length === 1 ? f.types[0] : undefined };
  const u = new URLSearchParams();
  if (f.q) u.set('q', f.q);
  if (!key.area) for (const a of f.areas) u.append('area', a);
  if (!key.type) for (const t of f.types) u.append('type', t);
  const nums: [string, number | undefined][] = [
    ['minBeds', f.minBeds], ['maxBeds', f.maxBeds], ['minBaths', f.minBaths], ['minPrice', f.minPrice], ['maxPrice', f.maxPrice], ['minSize', f.minSize], ['maxSize', f.maxSize],
  ];
  for (const [k, v] of nums) if (v !== undefined) u.set(k, String(v));
  for (const x of f.furnished) u.append('furnished', x);
  if (f.completion && purpose === 'sale') u.set('completion', f.completion);
  if (f.handoverBy && purpose === 'off_plan') u.set('handoverBy', String(f.handoverBy));
  if (f.rentFrequency && purpose === 'rent') u.set('rentFrequency', f.rentFrequency);
  for (const a of f.amenities) u.append('amenity', a);
  if (f.sort) u.set('sort', f.sort);
  for (const [k, v] of Object.entries(extra)) if (v) u.set(k, v);
  const qs = u.toString();
  return `${searchPath(key)}${qs ? `?${qs}` : ''}`;
}

/** The API's query for these filters. */
export function apiQuery(purpose: Purpose, f: Filters): Record<string, string | number | string[] | undefined> {
  return {
    purpose,
    area: f.areas.length ? f.areas.join(',') : undefined,
    type: f.types.length ? f.types.join(',') : undefined,
    minBeds: f.minBeds,
    maxBeds: f.maxBeds,
    minBaths: f.minBaths,
    minPrice: f.minPrice,
    maxPrice: f.maxPrice,
    minSize: f.minSize,
    maxSize: f.maxSize,
    furnished: f.furnished.length ? f.furnished.join(',') : undefined,
    completion: purpose === 'sale' ? f.completion : undefined,
    handoverBy: purpose === 'off_plan' ? f.handoverBy : undefined,
    rentFrequency: purpose === 'rent' ? f.rentFrequency : undefined,
    amenities: f.amenities.length ? f.amenities : undefined,
    q: f.q,
    sort: f.sort,
  };
}

const n = (v: number) => v.toLocaleString('en-US');
export function bedsText(min?: number, max?: number, i: I18n = EN) {
  const bedText = (b: number) => (b === 0 ? i.t('Studio') : `${b}`);
  if (min !== undefined && max !== undefined) {
    if (min === max) return min === 0 ? i.t('Studio') : i.tn(min, '{n} bed', '{n} beds');
    return i.t('{min} to {max} beds', { min: bedText(min), max });
  }
  if (min !== undefined) return min === 0 ? i.t('Studio or more') : i.t('{n}+ beds', { n: min });
  if (max !== undefined) return max === 0 ? i.t('Studio') : i.t('Up to {n} beds', { n: max });
  return undefined;
}
const rangeText = (unit: 'AED {n}' | '{n} sq ft', min: number | undefined, max: number | undefined, i: I18n) => {
  const fmt = (v: number) => i.t(unit, { n: n(v) });
  if (min !== undefined && max !== undefined) return i.t('{min} to {max}', { min: fmt(min), max: fmt(max) });
  if (min !== undefined) return i.t('From {price}', { price: fmt(min) });
  if (max !== undefined) return i.t('Up to {price}', { price: fmt(max) });
  return undefined;
};

export interface Chip { label: string; href: string }

/** One removable chip per filter value; each links to the same search without it. */
export function chips(purpose: Purpose, f: Filters, areaName: (slug: string) => string, extra: Record<string, string | undefined> = {}, i: I18n = EN): Chip[] {
  const out: Chip[] = [];
  const without = (change: Partial<Filters>) => filtersHref(purpose, { ...f, ...change }, extra);
  for (const a of f.areas) out.push({ label: areaName(a), href: without({ areas: f.areas.filter((x) => x !== a) }) });
  for (const t of f.types) out.push({ label: i.t(typeSlug(t).replace(/^./, (c) => c.toUpperCase())), href: without({ types: f.types.filter((x) => x !== t) }) });
  const beds = bedsText(f.minBeds, f.maxBeds, i);
  if (beds) out.push({ label: beds, href: without({ minBeds: undefined, maxBeds: undefined }) });
  if (f.minBaths) out.push({ label: i.t('{n}+ baths', { n: f.minBaths }), href: without({ minBaths: undefined }) });
  const price = rangeText('AED {n}', f.minPrice, f.maxPrice, i);
  if (price) out.push({ label: price, href: without({ minPrice: undefined, maxPrice: undefined }) });
  const size = rangeText('{n} sq ft', f.minSize, f.maxSize, i);
  if (size) out.push({ label: size, href: without({ minSize: undefined, maxSize: undefined }) });
  for (const x of f.furnished) out.push({ label: i.t(FURNISHING_TEXT[x] ?? x), href: without({ furnished: f.furnished.filter((y) => y !== x) }) });
  if (f.completion) out.push({ label: i.t(COMPLETION_TEXT[f.completion]), href: without({ completion: undefined }) });
  if (f.handoverBy) out.push({ label: i.t('Handover by {year}', { year: f.handoverBy }), href: without({ handoverBy: undefined }) });
  if (f.rentFrequency) out.push({ label: i.t(`Paid ${f.rentFrequency}`), href: without({ rentFrequency: undefined }) });
  for (const a of f.amenities) out.push({ label: i.t(a), href: without({ amenities: f.amenities.filter((x) => x !== a) }) });
  if (f.q) out.push({ label: `“${f.q}”`, href: without({ q: undefined }) });
  return out;
}

/** The same search with every filter taken off (the order and the map view stay). */
export const clearedHref = (purpose: Purpose, f: Filters, extra: Record<string, string | undefined> = {}) =>
  filtersHref(purpose, { areas: [], types: [], furnished: [], amenities: [], sort: f.sort }, extra);
