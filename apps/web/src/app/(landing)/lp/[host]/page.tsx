import type { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { LandingPage } from '@/components/landing/page';
import { loadExtras } from '@/lib/landing-extras';
import { mapConfig } from '@/lib/map';
import { landingMetadata, loadLanding } from './load';

type Props = { params: Promise<{ host: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return landingMetadata(await loadLanding((await params).host), '');
}

/** A landing site's home page on its own domain. Other domains of the same page send visitors to its main one. */
export default async function LandingRoute({ params }: Props) {
  const r = await loadLanding((await params).host);
  if (r.primaryHost) permanentRedirect(`https://${r.primaryHost}/`);
  return <LandingPage page={r.page} host={r.host} map={mapConfig()} extras={await loadExtras(r.page.content)} />;
}
