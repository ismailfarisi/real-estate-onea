import 'server-only';

const API_URL = process.env.API_URL ?? 'http://localhost:4000';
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
}
export interface Entry { id: string; slug: string; title: string; excerpt: string | null; body?: string | null; coverImage: string | null; data: Record<string, unknown>; publishedAt: string; seo?: { title?: string; description?: string } }
export interface Site { name: string; profile: Record<string, string>; banners: Entry[]; featured: Card[]; areas: { name: string; slug: string }[] }
export interface AgentCard { name: string; slug: string; photoUrl: string | null; languages: string[]; brn: string | null; role: string }

export const getSite = () => pub<Site>('/site');
