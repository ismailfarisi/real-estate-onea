import { NextResponse, type NextRequest } from 'next/server';
import { filtersHref, parseFilters } from '@/lib/filters';
import { PATH_PURPOSE } from '@/lib/seo';

/**
 * The search forms (home page and search pages) send here with a plain GET, so they work without
 * JavaScript; this lands on the matching search page: one area and one type in the path, the rest as
 * query values.
 */
export function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const seg = sp.get('purpose') ?? 'buy';
  const purpose = Object.hasOwn(PATH_PURPOSE, seg) ? PATH_PURPOSE[seg] : 'sale';
  const raw: Record<string, string[]> = {};
  for (const k of new Set(sp.keys())) raw[k] = sp.getAll(k);
  const filters = parseFilters(raw, { purpose });
  const view = sp.get('view') === 'map' ? 'map' : undefined;
  // A relative address: behind HTTPS and a proxy the server's own idea of its origin (http://0.0.0.0:3000) is wrong.
  return new NextResponse(null, { status: 303, headers: { location: filtersHref(purpose, filters, { view }) } });
}
