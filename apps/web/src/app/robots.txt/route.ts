import { robotsTxt } from '@/lib/ai';
import { getBrand } from '@/lib/brand';
import { SITE_URL } from '@/lib/seo';

// Read on each request, so the address and the AI switches are the live site's, not the build's.
export const dynamic = 'force-dynamic';

/** robots.txt is written by hand: Next's robots helper has no way to add Content-Signal lines. */
export async function GET() {
  const { hideFromSearch } = await getBrand();
  return new Response(hideFromSearch ? '# This site is not open to search engines or AI crawlers.\nUser-agent: *\nDisallow: /\n' : robotsTxt(SITE_URL), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
