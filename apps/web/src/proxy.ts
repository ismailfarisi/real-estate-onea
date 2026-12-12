import { NextResponse, type NextRequest } from 'next/server';

/**
 * Markdown for AI agents, at the same addresses as the pages:
 * - "/properties/x.md" (and "/index.md" for the home page) is the markdown copy of "/properties/x";
 * - a request for "/properties/x" whose Accept header prefers text/markdown gets that copy too.
 * Every page also carries Link headers (RFC 8288) pointing agents at llms.txt, the API catalog and
 * the page's markdown copy.
 */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (pathname.endsWith('.md')) {
    const page = pathname.slice(0, -3);
    return NextResponse.rewrite(new URL(`/md${page === '/index' ? '' : page}${search}`, req.url));
  }
  if (wantsMarkdown(req.headers.get('accept'))) {
    return NextResponse.rewrite(new URL(`/md${pathname === '/' ? '' : pathname}${search}`, req.url));
  }

  const res = NextResponse.next();
  const md = pathname === '/' ? '/index.md' : `${pathname}.md`;
  res.headers.set(
    'link',
    [
      '</llms.txt>; rel="describedby"; type="text/plain"',
      '</.well-known/api-catalog>; rel="api-catalog"',
      '</openapi.json>; rel="service-desc"; type="application/vnd.oai.openapi+json"',
      `<${md}>; rel="alternate"; type="text/markdown"`,
    ].join(', '),
  );
  // Next rewrites the Vary header of pages, so Vary: Accept is added in front of it (deploy/Caddyfile).
  return res;
}

/** True when the Accept header asks for markdown at least as much as for HTML. */
export function wantsMarkdown(accept: string | null) {
  if (!accept || !/text\/markdown/i.test(accept)) return false;
  const q = (type: RegExp) => {
    let best = -1;
    for (const part of accept.split(',')) {
      const [mime, ...params] = part.trim().split(';');
      if (!type.test(mime.trim())) continue;
      const qp = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      best = Math.max(best, qp ? Number(qp.slice(2)) || 0 : 1);
    }
    return best;
  };
  const markdown = q(/^text\/markdown$/i);
  return markdown > 0 && markdown >= q(/^text\/html$/i);
}

export const config = {
  // Pages only: not Next's own files, the site's API routes, the markdown handler itself or files like robots.txt.
  matcher: ['/((?!_next/|api/|md/|md$|\\.well-known/|favicon|icon|placeholder/|.*\\.(?:svg|png|jpe?g|webp|avif|gif|ico|css|js|txt|xml|json|map|woff2?)$).*)'],
};
