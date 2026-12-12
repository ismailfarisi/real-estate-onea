import type { NextRequest } from 'next/server';
import { tokenEstimate } from '@/lib/ai';
import { getSite } from '@/lib/api';
import { markdownFor, renderMarkdown } from '@/lib/markdown';
import { abs } from '@/lib/seo';

export const dynamic = 'force-dynamic';

/**
 * The markdown copy of a page. Visitors don't come here directly: src/proxy.ts sends "/x.md" and
 * requests for "/x" with Accept: text/markdown here, so the address an agent asked for stays the same.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const page = await markdownFor(`/${path.join('/')}`, req.nextUrl.searchParams);
  if (!page) return new Response('# Not found\n\nThere is no page at this address. The site map is at /llms.txt.\n', { status: 404, headers: { 'content-type': 'text/markdown; charset=utf-8' } });
  const site = await getSite();
  const body = renderMarkdown(page, site?.name ?? 'Real estate');
  return new Response(body, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      vary: 'Accept',
      'x-markdown-tokens': String(tokenEstimate(body)),
      // The HTML page is the one to index; this is a copy of it.
      link: `<${abs(page.path)}>; rel="canonical"`,
      'x-robots-tag': 'noindex',
      'cache-control': 'public, max-age=60',
    },
  });
}
