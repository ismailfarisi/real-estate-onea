import { getBrand, letterIcon } from '@/lib/brand';

export const dynamic = 'force-dynamic';

/** The tab icon for a brokerage that hasn't uploaded one (an uploaded one is linked straight from the page). */
export async function GET() {
  const b = await getBrand();
  return new Response(letterIcon(b.name, b), { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff' } });
}
