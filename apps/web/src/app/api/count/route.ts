import { NextResponse, type NextRequest } from 'next/server';
import { pub, type SearchResult } from '@/lib/api';
import { apiQuery, parseFilters } from '@/lib/filters';
import { PATH_PURPOSE } from '@/lib/seo';

/** How many homes a set of filters finds: the filter form shows it on its button while it is being filled in. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const seg = sp.get('purpose') ?? 'buy';
  const purpose = Object.hasOwn(PATH_PURPOSE, seg) ? PATH_PURPOSE[seg] : 'sale';
  const raw: Record<string, string[]> = {};
  for (const k of new Set(sp.keys())) raw[k] = sp.getAll(k);
  const res = await pub<SearchResult>('/listings', { ...apiQuery(purpose, parseFilters(raw, { purpose })), pageSize: 1 });
  return NextResponse.json({ total: res?.total ?? 0 }, { headers: { 'Cache-Control': 'public, max-age=30' } });
}
