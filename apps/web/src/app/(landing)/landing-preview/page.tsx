import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LandingPage } from '@/components/landing/page';
import { landingPreview } from '@/lib/landing';

export const metadata: Metadata = { title: 'Preview', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** The draft of a landing page, from the editor's preview link (valid for 30 minutes). */
export default async function LandingPreview({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token || token.length < 20 || token.length > 2000) notFound();
  const r = await landingPreview(token);
  if (!r) notFound();
  return <LandingPage page={r.page} preview />;
}
