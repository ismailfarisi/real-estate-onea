import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { LandingPage } from '@/components/landing/page';
import { loadExtras } from '@/lib/landing-extras';
import { mapConfig } from '@/lib/map';
import { landingMetadata, loadLanding } from '../load';

type Props = { params: Promise<{ host: string; rest: string[] }> };

/** An extra page of a landing site (/thank-you, /privacy…). Any other address is "not found". */
async function load(p: Props['params']) {
  const { host, rest } = await p;
  const r = await loadLanding(host);
  const path = rest.length === 1 ? decodeURIComponent(rest[0]) : '';
  if (!path || !r.page.content.pages?.some((x) => x.path === path)) notFound();
  return { r, path };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { r, path } = await load(params);
  return landingMetadata(r, path);
}

export default async function LandingSubRoute({ params }: Props) {
  const { r, path } = await load(params);
  if (r.primaryHost) permanentRedirect(`https://${r.primaryHost}/${path}`);
  return <LandingPage page={r.page} host={r.host} path={path} map={mapConfig()} extras={await loadExtras(r.page.content)} />;
}
