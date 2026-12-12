import { PROPERTY_TYPES } from '@re/shared';

/** The website's public address, used for canonical links, the sitemap and structured data. */
export const SITE_URL = (process.env.SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
export const abs = (path: string) => (/^https?:\/\//.test(path) ? path : `${SITE_URL}${path.startsWith('/') ? '' : '/'}${path}`);

export type Purpose = 'sale' | 'rent' | 'off_plan';
/** Search pages live at /buy, /rent and /off-plan, then an optional property type and area. */
export const PURPOSE_PATH: Record<Purpose, string> = { sale: 'buy', rent: 'rent', off_plan: 'off-plan' };
export const PATH_PURPOSE: Record<string, Purpose> = { buy: 'sale', rent: 'rent', 'off-plan': 'off_plan' };

const PLURAL: Record<string, string> = {
  apartment: 'apartments', villa: 'villas', townhouse: 'townhouses', penthouse: 'penthouses', duplex: 'duplexes',
  land: 'land', office: 'offices', retail: 'retail', warehouse: 'warehouses',
};
export const typeSlug = (t: string) => PLURAL[t] ?? t;
const SINGULAR = Object.fromEntries(Object.entries(PLURAL).map(([k, v]) => [v, k]));
export const typeFromSlug = (s: string) => (SINGULAR[s] && (PROPERTY_TYPES as readonly string[]).includes(SINGULAR[s]) ? SINGULAR[s] : undefined);

export interface SearchKey { purpose: Purpose; type?: string; area?: string }

/** /buy/apartments/dubai-marina → { purpose: sale, type: apartment, area: dubai-marina }. Null when the path isn't one. */
export function parseSearchPath(purposeSeg: string, rest: string[] = [], areaSlugs: string[]): SearchKey | null {
  const purpose = PATH_PURPOSE[purposeSeg];
  if (!purpose || rest.length > 2) return null;
  const [first, second] = rest;
  const type = first ? typeFromSlug(first) : undefined;
  const area = type ? second : first;
  if (!type && second) return null;
  if (area && !areaSlugs.includes(area)) return null;
  return { purpose, type, area };
}

export function searchPath(k: SearchKey) {
  return `/${PURPOSE_PATH[k.purpose]}${k.type ? `/${typeSlug(k.type)}` : ''}${k.area ? `/${k.area}` : ''}`;
}

const PURPOSE_WORDS: Record<Purpose, string> = { sale: 'for Sale', rent: 'for Rent', off_plan: 'Off-Plan' };
const title = (s: string) => s.replace(/(^|\s)\S/g, (c) => c.toUpperCase());
/** "Apartments for Sale in Dubai Marina" — the heading is shaped like the search. */
export function searchHeading(k: SearchKey, areaName?: string) {
  const what = k.type ? title(typeSlug(k.type)) : 'Properties';
  return `${k.purpose === 'off_plan' ? `Off-Plan ${what}` : `${what} ${PURPOSE_WORDS[k.purpose]}`} in ${areaName ?? 'Dubai'}`;
}

/** Puts structured data (schema.org JSON-LD) in a page, escaped so no text in it can end the script tag. */
export function jsonLd(data: unknown) {
  return { __html: JSON.stringify(data).replace(/</g, '\\u003c') };
}

export const breadcrumbLd = (items: { name: string; path: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: abs(it.path) })),
});
