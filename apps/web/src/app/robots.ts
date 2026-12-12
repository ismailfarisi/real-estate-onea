import type { MetadataRoute } from 'next';
import { abs } from '@/lib/seo';

// Read on each request, so the address is the live site's (SITE_URL), not the one at build time.
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  // /search only redirects to the real search pages; /saved is personal to each visitor.
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/search', '/api/', '/saved'] }], sitemap: abs('/sitemap.xml'), host: abs('/') };
}
