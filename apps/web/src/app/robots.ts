import type { MetadataRoute } from 'next';
import { abs } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  // /search only redirects to the real search pages.
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/search'] }], sitemap: abs('/sitemap.xml'), host: abs('/') };
}
