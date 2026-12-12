import 'server-only';

export const API_URL = process.env.API_URL ?? 'http://localhost:4000';
export const TENANT = process.env.TENANT_SLUG ?? 'demo';

/** Reads the brokerage's public API. Pages are re-rendered at most once a minute. */
export async function pub<T>(path: string, query: Record<string, string | number | undefined> = {}, opts: { fresh?: boolean } = {}): Promise<T | null> {
  const url = new URL(`/public/${TENANT}${path}`, API_URL);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  // fresh: skip the cache (a property page counts a view each time it is opened).
  let res: Response;
  try {
    res = await fetch(url, opts.fresh ? { cache: 'no-store' } : { next: { revalidate: 60 } });
  } catch (e) {
    // During `next build` the API may not be running; pages fill in on the first revalidation.
    if (process.env.NEXT_PHASE === 'phase-production-build') return null;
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
}
export interface Listing extends Omit<Card, 'floorPlanCount'> {
  description: string | null; amenities: string[]; floorPlans: string[]; tourUrl: string | null; permitNumber: string | null; furnished: string | null; completionStatus: string | null;
  developer: string | null; handoverDate: string | null; updatedAt: string; agent: { name: string; slug: string | null; phone: string | null; email: string | null; photoUrl: string | null; brn: string | null; languages: string[] };
}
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
export interface Entry { id: string; slug: string; title: string; excerpt: string | null; body?: string | null; coverImage: string | null; data: Record<string, unknown>; publishedAt: string; seo?: { title?: string; description?: string } }
export interface Area { name: string; slug: string; latitude: string | null; longitude: string | null }
export interface Site { name: string; profile: Record<string, string>; banners: Entry[]; featured: Card[]; areas: Area[] }
export interface AgentCard { name: string; slug: string; photoUrl: string | null; languages: string[]; brn: string | null; role: string }

export const getSite = () => pub<Site>('/site');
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
