import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LiveLanding } from '@/components/landing/live';
import { adminOrigin } from '@/lib/admin-origin';
import { getSite } from '@/lib/api';
import { landingPreview } from '@/lib/landing';
import { loadExtras } from '@/lib/landing-extras';
import { mapConfig } from '@/lib/map';

export const metadata: Metadata = { title: 'Live preview', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/**
 * The editor's live preview, framed by the admin panel only (see proxy.ts). It starts from the saved draft
 * and then shows whatever the editor sends, as the editor changes it.
 */
export default async function LivePreviewPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token || token.length < 20 || token.length > 2000) notFound();
  const [r, site] = await Promise.all([landingPreview(token), getSite()]);
  if (!r) notFound();
  const brokerage = { name: site?.name ?? '', phone: site?.profile?.phone, whatsapp: site?.profile?.whatsapp, orn: site?.profile?.reraOrn };
  return <LiveLanding initial={r.page} brokerage={brokerage} map={mapConfig()} extras={await loadExtras(r.page.content)} token={token} admin={adminOrigin()} />;
}
