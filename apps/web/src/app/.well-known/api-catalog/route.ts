import { abs } from '@/lib/seo';

export const dynamic = 'force-dynamic';

/** The API catalog (RFC 9727): where agents find the site's APIs and their descriptions. */
export function GET() {
  const body = {
    linkset: [
      {
        anchor: abs('/api/listings'),
        'service-desc': [{ href: abs('/openapi.json'), type: 'application/vnd.oai.openapi+json' }],
        'service-doc': [{ href: abs('/llms.txt'), type: 'text/plain' }],
      },
    ],
  };
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/linkset+json', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } });
}
