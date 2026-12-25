import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LANG, splitLocale } from '@re/shared';
import { adminOrigin } from './lib/admin-origin';
import { isLandingHost, mainHosts, requestHost } from './lib/landing-hosts';

/** Addresses the main site serves that aren't pages: on a landing domain they show "not found". */
const NOT_PAGES = /^\/(?:api\/|md(?:\/|$)|llms\.txt$|openapi\.json$|robots\.txt$|sitemap\.xml$|\.well-known\/(?:api-catalog|agent-skills))/;

/**
 * Markdown for AI agents, at the same addresses as the pages:
 * - "/properties/x.md" (and "/index.md" for the home page) is the markdown copy of "/properties/x";
 * - a request for "/properties/x" whose Accept header prefers text/markdown gets that copy too.
 * Every page also carries Link headers (RFC 8288) pointing agents at llms.txt, the API catalog and
 * the page's markdown copy.
 */
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const host = requestHost(req.headers);

  // A landing page's domain: everything is answered by that page (see app/(landing)).
  if (!mainHosts().has(host) && (await isLandingHost(host))) {
    // Extra pages (/thank-you) are answered by app/(landing)/lp/[host]/[...rest]; anything else there is "not found".
    const own = pathname === '/' ? '' : pathname === '/robots.txt' ? '/lp-robots' : pathname === '/sitemap.xml' ? '/lp-sitemap' : pathname;
    return NextResponse.rewrite(new URL(`/lp/${encodeURIComponent(host)}${own}${search}`, req.url));
  }
  // Landing pages are reached through their own domains only.
  if (pathname === '/lp' || pathname.startsWith('/lp/')) return NextResponse.rewrite(new URL(`/${DEFAULT_LANG}/not-found`, req.url));
  // The editor's live preview may be framed by the admin panel, and by nothing else.
  if (pathname === '/landing-preview/live') {
    const res = NextResponse.next();
    res.headers.set('content-security-policy', `frame-ancestors ${adminOrigin() === 'none' ? "'none'" : adminOrigin()}`);
    return res;
  }
  if (NOT_PAGES.test(pathname)) return NextResponse.next();

  // Pages are kept by language (app/(site)/[lang]). English addresses don't say so; the others start with their code (/ar/buy).
  const { lang, path } = splitLocale(pathname);
  if (lang !== DEFAULT_LANG) return NextResponse.next();
  if (path !== pathname) return NextResponse.redirect(new URL(`${path}${search}`, req.url), 308);

  if (pathname.endsWith('.md')) {
    const page = pathname.slice(0, -3);
    return NextResponse.rewrite(new URL(`/md${page === '/index' ? '' : page}${search}`, req.url));
  }
  if (wantsMarkdown(req.headers.get('accept'))) {
    return NextResponse.rewrite(new URL(`/md${pathname === '/' ? '' : pathname}${search}`, req.url));
  }

  const res = NextResponse.rewrite(new URL(`/${DEFAULT_LANG}${pathname === '/' ? '' : pathname}${search}`, req.url));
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
  // Pages, plus the few files a landing domain answers differently: not Next's own files, images, or the
  // domain check address (app/.well-known/re-landing-check), which every domain answers the same way.
  matcher: [
    '/((?!_next/|api/|md/|md$|\\.well-known/|favicon|icon|placeholder/|.*\\.(?:svg|png|jpe?g|webp|avif|gif|ico|css|js|txt|xml|json|map|woff2?)$).*)',
    '/api/:path*',
    '/md/:path*',
    '/md',
    '/llms.txt',
    '/openapi.json',
    '/robots.txt',
    '/sitemap.xml',
    '/.well-known/api-catalog',
    '/.well-known/agent-skills/:path*',
  ],
};
