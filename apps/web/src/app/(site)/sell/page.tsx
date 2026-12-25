import type { Metadata } from 'next';
import { ValuationForm } from '@/components/valuation-form';
import { getBrand } from '@/lib/brand';

export const revalidate = 60;
export const metadata: Metadata = {
  title: 'Get a Property Valuation in Dubai',
  description: 'Selling or renting out your home in Dubai? Tell us about it and an advisor who knows the area will value it, free and with no obligation.',
  alternates: { canonical: '/sell' },
};

export default async function SellPage() {
  const { site, voice, h } = await getBrand();
  return (
    <main>
      <section className="hero short">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/placeholder/hero.svg" alt="" />
        <div className="wrap">
          <p className="eyebrow"><span className="n">01</span>Sell or let</p>
          <h1 className="display xl">{h('What is your home worth')}</h1>
          <p className="lede">Tell us about it in three short steps. An advisor who knows the area will call to arrange a valuation, free and with no obligation.</p>
        </div>
      </section>

      <section className="band">
        <div className="wrap detail">
          <article>
            <p className="eyebrow"><span className="n">02</span>Your valuation</p>
            <h2 className="display">{h('Request a valuation')}</h2>
            <div style={{ marginTop: 'var(--space-xl)' }}><ValuationForm areas={site?.areas ?? []} /></div>
          </article>
          <aside className="aside">
            <p className="label">What happens next</p>
            <ol className="numbered">
              {voice.sellProcess.map((s) => <li key={s.title}><b>{s.title}</b><p>{s.text}</p></li>)}
            </ol>
          </aside>
        </div>
      </section>
    </main>
  );
}
