import type { MetadataRoute } from 'next';
import { DEFAULT_LANG, LANGS, localePath, type Lang } from '@re/shared';
import { getFacets, pub, type AgentCard, type Entry } from '@/lib/api';
import { getBrand } from '@/lib/brand';
import { abs, searchPath, type Purpose } from '@/lib/seo';

export const revalidate = 3600;

/** Every page worth finding: static pages, each search page that has homes, each listing, project, area guide, article and advisor. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [facets, guides, posts, agents] = await Promise.all([getFacets(), pub<Entry[]>('/content/area_guide'), pub<Entry[]>('/content/blog'), pub<AgentCard[]>('/agents')]);
  const out: MetadataRoute.Sitemap = ['/', '/buy', '/rent', '/off-plan', '/projects', '/sell', '/areas', '/agents', '/about', '/contact', '/blog'].map((p) => ({
    url: abs(p), changeFrequency: 'daily', priority: p === '/' ? 1 : 0.8,
  }));
  for (const p of ['/privacy', '/terms']) out.push({ url: abs(p), changeFrequency: 'yearly', priority: 0.1 });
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
  for (const a of agents ?? []) out.push({ url: abs(`/agents/${a.slug}`), changeFrequency: 'weekly', priority: 0.4 });
  // The same page in the site's other languages, as search engines ask for it.
  const { languages } = await getBrand();
  if (!languages.length) return out;
  const locales: Lang[] = [DEFAULT_LANG, ...languages];
  return out.flatMap((e) => {
    const path = e.url.slice(abs('/').length - 1) || '/';
    const all = { languages: Object.fromEntries(locales.map((l) => [LANGS[l].locale, abs(localePath(l, path))])) };
    return locales.map((l) => ({ ...e, url: abs(localePath(l, path)), alternates: all }));
  });
}
