import { NextResponse, type NextRequest } from 'next/server';
import { pub, type SearchResult } from '@/lib/api';
import { CARD_WIDTHS, pic } from '@/lib/images';
import { SAVED_MAX } from '@/lib/saved';
import { isExtraLang } from '@re/shared';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The homes a visitor saved in their browser. Only live listings come back, so a home that was sold or
 * taken down drops out of the list by itself. Photos come with a srcset worked out here, on the server.
 */
export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get('slugs') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (raw.length > SAVED_MAX || raw.some((s) => s.length > 200 || !SLUG.test(s))) {
    return NextResponse.json({ message: `slugs must be up to ${SAVED_MAX} listing addresses` }, { status: 400 });
  }
  if (!raw.length) return NextResponse.json({ items: [] });
  const lang = req.nextUrl.searchParams.get('lang');
  const res = await pub<SearchResult>('/listings', { lang: isExtraLang(lang) ? lang : undefined, slugs: [...new Set(raw)].join(','), pageSize: SAVED_MAX });
  const order = new Map(raw.map((s, i) => [s, i]));
  const items = (res?.items ?? [])
    .sort((a, b) => (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0))
    .map((h) => ({ ...h, img: pic(h.images[0] ?? '/placeholder/1.svg', CARD_WIDTHS) }));
  return NextResponse.json({ items }, { headers: { 'Cache-Control': 'private, no-store' } });
}
