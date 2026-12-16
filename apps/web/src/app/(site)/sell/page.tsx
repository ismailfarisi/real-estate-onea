import type { Metadata } from 'next';
import { ValuationForm } from '@/components/valuation-form';
import { getSite } from '@/lib/api';

export const revalidate = 60;
export const metadata: Metadata = {
  title: 'Get a Property Valuation in Dubai',
  description: 'Selling or renting out your home in Dubai? Tell us about it and an advisor who knows the area will value it, free and with no obligation.',
  alternates: { canonical: '/sell' },
};

export default async function SellPage() {
  const site = await getSite();
  return (
    <main>
      <section className="hero short">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/placeholder/hero.svg" alt="" />
        <div className="wrap">
          <p className="eyebrow"><span className="n">01</span>Sell or let</p>
          <h1 className="display xl">What Is Your Home Worth.</h1>
          <p className="lede">Tell us about it in three short steps. An advisor who knows the area will call to arrange a valuation, free and with no obligation.</p>
        </div>
      </section>

      <section className="band">
        <div className="wrap detail">
          <article>
            <p className="eyebrow"><span className="n">02</span>Your valuation</p>
            <h2 className="display">Request A Valuation.</h2>
            <div style={{ marginTop: 'var(--space-xl)' }}><ValuationForm areas={site?.areas ?? []} /></div>
          </article>
          <aside className="aside">
            <p className="label">What happens next</p>
            <ol className="numbered">
              <li><b>Consult</b><p>We call you, ask about the home and your plans, and arrange a visit.</p></li>
              <li><b>Strategy</b><p>A price based on recent sales and live listings nearby, and a plan to market it.</p></li>
              <li><b>Close</b><p>Viewings, offers and paperwork, handled through to transfer at the Dubai Land Department.</p></li>
            </ol>
          </aside>
        </div>
      </section>
    </main>
  );
}
