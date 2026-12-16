import { hostParam, landingFor } from '@/lib/landing';

/** robots.txt of a landing domain: open to search engines unless the page asks not to be listed. */
export async function GET(_: Request, { params }: { params: Promise<{ host: string }> }) {
  const host = hostParam((await params).host);
  const r = host ? await landingFor(host) : null;
  const open = !!r?.available && !r.primaryHost && !r.page.content.seo.noindex;
  const body = open ? `User-agent: *\nAllow: /\n\nSitemap: https://${host}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n';
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
