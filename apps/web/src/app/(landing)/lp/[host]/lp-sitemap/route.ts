import { hostParam, landingFor } from '@/lib/landing';

/** A landing domain's sitemap: its home page and every extra page that may be listed. */
export async function GET(_: Request, { params }: { params: Promise<{ host: string }> }) {
  const host = hostParam((await params).host);
  const r = host ? await landingFor(host) : null;
  if (!r?.available || r.primaryHost || r.page.content.seo.noindex) return new Response('Not found', { status: 404 });
  const lastmod = r.page.publishedAt ? `<lastmod>${new Date(r.page.publishedAt).toISOString()}</lastmod>` : '';
  const paths = ['', ...(r.page.content.pages ?? []).filter((p) => !p.seo?.noindex).map((p) => p.path)];
  const urls = paths.map((p) => `<url><loc>https://${host}/${p}</loc>${lastmod}</url>`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>\n`;
  return new Response(xml, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
