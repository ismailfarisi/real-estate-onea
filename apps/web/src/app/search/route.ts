import { PROPERTY_TYPES } from '@re/shared';
import { NextResponse, type NextRequest } from 'next/server';
import { PATH_PURPOSE, searchPath } from '@/lib/seo';

/** The home page search form posts here (plain GET, works without JavaScript); it lands on the matching search page. */
export function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const purpose = PATH_PURPOSE[q.get('purpose') ?? 'buy'] ?? 'sale';
  const type = (PROPERTY_TYPES as readonly string[]).includes(q.get('type') ?? '') ? q.get('type')! : undefined;
  const area = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(q.get('area') ?? '') ? q.get('area')! : undefined;
  const params = new URLSearchParams();
  for (const k of ['q', 'beds', 'minPrice', 'maxPrice']) {
    const v = q.get(k)?.trim();
    if (v) params.set(k, v.slice(0, 100));
  }
  // A relative address: behind HTTPS and a proxy the server's own idea of its origin (http://0.0.0.0:3000) is wrong.
  const query = params.toString();
  return new NextResponse(null, { status: 303, headers: { location: `${searchPath({ purpose, type, area })}${query ? `?${query}` : ''}` } });
}
