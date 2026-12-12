import type { NextRequest } from 'next/server';
import { pub, type SearchResult } from '@/lib/api';
import { apiQuery, parseFilters } from '@/lib/filters';
import { abs, type Purpose } from '@/lib/seo';

export const dynamic = 'force-dynamic';

const num = (v: string | null) => (v === null || v === '' ? null : Number(v));

/** Read-only listing search for AI agents and other sites, described in /openapi.json. */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const purposeRaw = q.get('purpose') ?? 'sale';
  if (!['sale', 'rent', 'off_plan'].includes(purposeRaw)) return Response.json({ message: 'purpose must be sale, rent or off_plan' }, { status: 400 });
  const purpose = purposeRaw as Purpose;
  const raw: Record<string, string | string[]> = {};
  for (const k of new Set(q.keys())) raw[k] = q.getAll(k);
  const filters = parseFilters(raw, { purpose });
  const page = Math.max(1, Math.min(500, Number(q.get('page')) || 1));
  const pageSize = Math.max(1, Math.min(24, Number(q.get('pageSize')) || 12));
  const res = await pub<SearchResult>('/listings', { ...apiQuery(purpose, filters), page, pageSize });
  const items = (res?.items ?? []).map((c) => ({
    reference: c.reference,
    title: c.title,
    url: abs(`/properties/${c.slug}`),
    markdownUrl: abs(`/properties/${c.slug}.md`),
    purpose: c.purpose,
    propertyType: c.propertyType,
    price: num(c.price),
    rentFrequency: c.rentFrequency,
    bedrooms: c.bedrooms,
    bathrooms: c.bathrooms,
    sizeSqft: c.sizeSqft,
    area: c.areaName,
    community: c.community,
    building: c.building,
    latitude: num(c.latitude ?? c.areaLatitude),
    longitude: num(c.longitude ?? c.areaLongitude),
    image: c.images[0] ? abs(c.images[0]) : null,
  }));
  return Response.json(
    { total: res?.total ?? 0, page, pageSize, items },
    { headers: { 'cache-control': 'public, max-age=60', 'access-control-allow-origin': '*', link: `<${abs('/openapi.json')}>; rel="describedby"; type="application/vnd.oai.openapi+json"` } },
  );
}
