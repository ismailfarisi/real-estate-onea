import 'server-only';
import { DEFAULT_LANG, type Branding, type Lang, type TranslationStatus } from '@re/shared';
import type { PublicTracking } from './tracking';
import { unstable_rethrow } from 'next/navigation';
import { connection } from 'next/server';

export const API_URL = process.env.API_URL ?? 'http://localhost:4000';
export const TENANT = process.env.TENANT_SLUG ?? 'demo';

const SITE_KEY = process.env.SITE_API_KEY;
/** How long a page waits for the API before giving up, so a slow API can't hang every page. */
const TIMEOUT_MS = Number(process.env.API_TIMEOUT_MS ?? 8000);

/** Reads the brokerage's public API. Pages are re-rendered at most once a minute. */
export async function pub<T>(path: string, query: Record<string, string | number | string[] | undefined> = {}, opts: { fresh?: boolean } = {}): Promise<T | null> {
  const url = new URL(`/public/${TENANT}${path}`, API_URL);
  for (const [k, v] of Object.entries(query)) {
    if (Array.isArray(v)) for (const x of v) url.searchParams.append(k, x);
    else if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  }
  // fresh: skip the cache (a property page counts a view each time it is opened).
  let res: Response;
  try {
    res = await fetch(url, {
      ...(opts.fresh ? { cache: 'no-store' as const } : { next: { revalidate: 60 } }),
      // The site key keeps the website's page reads from being rate limited as one visitor (see the API's SITE_API_KEY).
      headers: SITE_KEY ? { 'x-site-key': SITE_KEY } : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    // During `next build` (a Docker image, CI) the API isn't running. Rather than bake an empty page into
    // the build, the page is rendered on request instead; its API reads are still cached for a minute.
    if (process.env.NEXT_PHASE === 'phase-production-build') {
      await connection();
      return null;
    }
    throw e;
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} for ${url.pathname}`);
  return (await res.json()) as T;
}

export interface Card {
  id: string; slug: string; reference: string; title: string; purpose: 'sale' | 'rent' | 'off_plan'; propertyType: string; price: string | null; rentFrequency: string | null;
  bedrooms: number | null; bathrooms: number | null; sizeSqft: number | null; community: string | null; building: string | null; images: string[]; featured: boolean; areaName: string | null; areaSlug: string | null;
  latitude: string | null; longitude: string | null; areaLatitude: string | null; areaLongitude: string | null; videoUrl: string | null; floorPlanCount: number; approvedAt: string | null;
  /** On a translated page: who made the translation; null when the text is still in English. */
  translation?: TranslationStatus | null;
}
export interface Listing extends Omit<Card, 'floorPlanCount'> {
  description: string | null; amenities: string[]; floorPlans: string[]; tourUrl: string | null; permitNumber: string | null; furnished: string | null; completionStatus: string | null;
  developer: string | null; handoverDate: string | null; updatedAt: string; descriptionTranslated?: boolean; agent: { name: string; slug: string | null; phone: string | null; email: string | null; photoUrl: string | null; brn: string | null; languages: string[] };
}
export interface SearchOptions { amenities: { name: string; count: number }[]; /** Off-plan, and only where the filter is switched on. */ handoverYears?: number[] }
export interface SearchResult { items: Card[]; total: number; page: number; pageSize: number }
export interface Facets {
  byType: { purpose: string; type: string; count: number }[];
  byArea: { purpose: string; type: string; area: string; areaName: string; count: number; lastUpdated: string }[];
  listings: { slug: string; updatedAt: string }[];
  projects: { slug: string; updatedAt: string }[];
}
export interface ProjectData {
  developer?: string; handover?: string; startingPrice?: number; areaSlug?: string; location?: string; latitude?: number; longitude?: number;
  paymentPlan?: { label: string; percent: number; milestone?: string }[]; unitTypes?: { type: string; bedrooms?: number; sizeFrom?: number; sizeTo?: number; priceFrom?: number }[];
  brochureUrl?: string; images?: string[]; floorPlans?: string[]; videoUrl?: string; amenities?: string[];
}
export interface Entry { id: string; slug: string; title: string; excerpt: string | null; body?: string | null; coverImage: string | null; data: Record<string, unknown>; publishedAt: string; seo?: { title?: string; description?: string }; translation?: TranslationStatus | null; units?: ProjectUnits }
/** Homes for sale in a project, from the developer's own price list. */
export interface ProjectUnits { total: number; checkedAt: string; items: { type: string | null; bedrooms: number | null; sizeSqft: number | null; price: number; floor: string | null; view: string | null; building: string | null }[] }
export interface Area { name: string; slug: string; latitude: string | null; longitude: string | null }
export interface Site { name: string; profile: Record<string, string>; branding?: Branding | null; banners: Entry[]; featured: Card[]; areas: Area[]; tracking?: PublicTracking | null; /** Only sent while the brokerage has it switched on. */ assistant?: { chat: boolean; search: boolean; name: string; voice?: boolean } }
export interface AgentCard { name: string; slug: string; photoUrl: string | null; languages: string[]; brn: string | null; role: string }

/**
 * The brokerage's name, contacts and featured homes. Used by the layout on every page, so if the API
 * is down or slow the pages still render (with defaults) instead of the whole site failing.
 */
export const getSite = (lang?: Lang) =>
  pub<Site>('/site', { lang: lang === DEFAULT_LANG ? undefined : lang }).catch((e: unknown) => {
    unstable_rethrow(e); // let Next see "render this on request" (above) instead of swallowing it
    console.error('Site details unavailable:', (e as Error).message);
    return null;
  });
export const getFacets = () => pub<Facets>('/facets');

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const strs = (v: unknown) => arr<unknown>(v).filter((x): x is string => typeof x === 'string');
const numOrUndef = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const strOrUndef = (v: unknown) => (typeof v === 'string' && v.trim() ? v : typeof v === 'number' ? String(v) : undefined);

/**
 * A project's extra data, read defensively: projects saved before the structured editor existed
 * may hold free text (e.g. a payment plan written as "60/40"), which is shown as text, not lost.
 */
export function projectData(raw: Record<string, unknown>): ProjectData & { paymentPlanText?: string } {
  return {
    developer: strOrUndef(raw.developer), handover: strOrUndef(raw.handover), startingPrice: numOrUndef(raw.startingPrice), areaSlug: strOrUndef(raw.areaSlug),
    location: strOrUndef(raw.location), latitude: numOrUndef(raw.latitude), longitude: numOrUndef(raw.longitude),
    paymentPlan: arr<{ label: string; percent: number; milestone?: string }>(raw.paymentPlan).filter((s) => s && typeof s.label === 'string' && typeof s.percent === 'number'),
    paymentPlanText: typeof raw.paymentPlan === 'string' ? raw.paymentPlan : undefined,
    unitTypes: arr<{ type: string; bedrooms?: number; sizeFrom?: number; sizeTo?: number; priceFrom?: number }>(raw.unitTypes).filter((u) => u && typeof u.type === 'string'),
    brochureUrl: strOrUndef(raw.brochureUrl), images: strs(raw.images), floorPlans: strs(raw.floorPlans), videoUrl: strOrUndef(raw.videoUrl), amenities: strs(raw.amenities),
  };
}
