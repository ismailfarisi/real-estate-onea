import type { MetadataRoute } from 'next';
import { getFacets, pub, type Entry } from '@/lib/api';
import { abs, searchPath, type Purpose } from '@/lib/seo';

export const revalidate = 3600;

/** Every page worth finding: static pages, each search page that has homes, each listing, project, area guide and article. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [facets, guides, posts] = await Promise.all([getFacets(), pub<Entry[]>('/content/area_guide'), pub<Entry[]>('/content/blog')]);
  const out: MetadataRoute.Sitemap = ['/', '/buy', '/rent', '/off-plan', '/projects', '/sell', '/areas', '/agents', '/about', '/contact', '/blog'].map((p) => ({
    url: abs(p), changeFrequency: 'daily', priority: p === '/' ? 1 : 0.8,
  }));
  const seen = new Set<string>();
  const add = (path: string, lastModified?: string) => {
    if (seen.has(path)) return;
    seen.add(path);
    out.push({ url: abs(path), lastModified: lastModified ? new Date(lastModified) : undefined, changeFrequency: 'daily', priority: 0.7 });
  };
  for (const r of facets?.byType ?? []) add(searchPath({ purpose: r.purpose as Purpose, type: r.type }));
  for (const r of facets?.byArea ?? []) {
    add(searchPath({ purpose: r.purpose as Purpose, area: r.area }), r.lastUpdated);
    add(searchPath({ purpose: r.purpose as Purpose, type: r.type, area: r.area }), r.lastUpdated);
  }
  for (const l of facets?.listings ?? []) out.push({ url: abs(`/properties/${l.slug}`), lastModified: new Date(l.updatedAt), changeFrequency: 'weekly', priority: 0.6 });
  for (const p of facets?.projects ?? []) out.push({ url: abs(`/projects/${p.slug}`), lastModified: new Date(p.updatedAt), changeFrequency: 'weekly', priority: 0.7 });
  for (const g of guides ?? []) out.push({ url: abs(`/areas/${g.slug}`), lastModified: new Date(g.publishedAt), changeFrequency: 'monthly', priority: 0.6 });
  for (const b of posts ?? []) out.push({ url: abs(`/blog/${b.slug}`), lastModified: new Date(b.publishedAt), changeFrequency: 'monthly', priority: 0.5 });
  return out;
}
