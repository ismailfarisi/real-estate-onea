import { Tracking } from '@/components/tracking';
import { hostParam, landingFor } from '@/lib/landing';

/** Every page of a landing domain carries the brokerage's ad pixels and cookie banner, unless the page turns them off. */
export default async function LandingHostLayout({ children, params }: { children: React.ReactNode; params: Promise<{ host: string }> }) {
  const host = hostParam((await params).host);
  const r = host ? await landingFor(host) : null;
  return (
    <>
      {children}
      <Tracking config={r?.available ? r.tracking : null} />
    </>
  );
}
