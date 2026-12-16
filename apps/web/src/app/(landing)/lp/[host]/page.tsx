import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { LandingPage } from '@/components/landing/page';
import { hostParam, landingFor } from '@/lib/landing';

type Props = { params: Promise<{ host: string }> };

async function load(raw: string) {
  const host = hostParam(raw);
  if (!host) notFound();
  const r = await landingFor(host);
  if (!r || !r.available) notFound();
  return { ...r, host };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { host, page } = await load((await params).host);
  const { seo, branding } = page.content;
  const title = seo.title || branding.siteName || page.name;
  return {
    metadataBase: new URL(`https://${host}`),
    title: { absolute: title },
    description: seo.description,
    alternates: { canonical: '/' },
    openGraph: { title, description: seo.description, siteName: branding.siteName || page.name, type: 'website', url: '/', ...(seo.image ? { images: [seo.image] } : {}) },
    twitter: { card: seo.image ? 'summary_large_image' : 'summary', title, description: seo.description },
    robots: seo.noindex ? { index: false, follow: false } : undefined,
    ...(branding.logo ? { icons: { icon: branding.logo } } : {}),
  };
}

/** A landing page on its own domain. Other domains of the same page send visitors to its main one. */
export default async function LandingRoute({ params }: Props) {
  const { host, page, primaryHost } = await load((await params).host);
  if (primaryHost) permanentRedirect(`https://${primaryHost}/`);
  return <LandingPage page={page} host={host} />;
}
