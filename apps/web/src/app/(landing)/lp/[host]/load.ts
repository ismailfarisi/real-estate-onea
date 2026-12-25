import 'server-only';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hostParam, landingFor } from '@/lib/landing';

/** The live page behind a landing domain, or "not found". */
export async function loadLanding(raw: string) {
  const host = hostParam(raw);
  if (!host) notFound();
  const r = await landingFor(host);
  if (!r || !r.available) notFound();
  return { ...r, host };
}

/** Title, description, sharing card and indexing of one page of a landing site ('' is the home page). */
export function landingMetadata(r: Awaited<ReturnType<typeof loadLanding>>, path: string): Metadata {
  const { content, name } = r.page;
  const sub = path ? content.pages?.find((p) => p.path === path) : undefined;
  const site = content.branding.siteName || name;
  const seo = { ...content.seo, ...sub?.seo };
  const title = sub ? (sub.seo?.title || `${sub.title} · ${site}`) : (content.seo.title || site);
  const url = sub ? `/${sub.path}` : '/';
  // The page's Arabic and English twins, so Google shows each person the right one.
  const twin = content.pages?.find((p) => p.language && p.language !== (content.language ?? 'en'));
  const languages = twin && (!sub || sub === twin) ? { [content.language ?? 'en']: '/', [twin.language!]: `/${twin.path}` } : undefined;
  return {
    metadataBase: new URL(`https://${r.host}`),
    title: { absolute: title },
    description: seo.description,
    alternates: { canonical: url, ...(languages ? { languages } : {}) },
    openGraph: { title, description: seo.description, siteName: site, type: 'website', url, ...(seo.image ? { images: [seo.image] } : {}) },
    twitter: { card: seo.image ? 'summary_large_image' : 'summary', title, description: seo.description },
    robots: content.seo.noindex || sub?.seo?.noindex ? { index: false, follow: false } : undefined,
    ...(content.branding.logo ? { icons: { icon: content.branding.logo } } : {}),
  };
}
