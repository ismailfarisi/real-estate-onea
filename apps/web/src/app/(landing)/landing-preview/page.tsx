import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LandingPage } from '@/components/landing/page';
import { landingPreview } from '@/lib/landing';
import { loadExtras } from '@/lib/landing-extras';
import { mapConfig } from '@/lib/map';

export const metadata: Metadata = { title: 'Preview', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** The draft of a landing page, from the editor's preview link (valid for 30 minutes); ?path= shows an extra page. */
export default async function LandingPreview({ searchParams }: { searchParams: Promise<{ token?: string; path?: string }> }) {
  const { token, path } = await searchParams;
  if (!token || token.length < 20 || token.length > 2000) notFound();
  const r = await landingPreview(token);
  if (!r) notFound();
  const sub = path && r.page.content.pages?.some((p) => p.path === path) ? path : undefined;
  return <LandingPage page={r.page} preview="static" previewToken={token} path={sub} map={mapConfig()} extras={await loadExtras(r.page.content)} />;
}
