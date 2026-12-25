import type { Metadata } from 'next';
import { ValuationForm } from '@/components/valuation-form';
import { getBrand, getI18n } from '@/lib/i18n/server';

export const revalidate = 60;
export async function generateMetadata(): Promise<Metadata> {
  const { t, alternates } = await getI18n();
  return {
    title: t('Get a Property Valuation in Dubai'),
    description: t('Selling or renting out your home in Dubai? Tell us about it and an advisor who knows the area will value it, free and with no obligation.'),
    alternates: alternates('/sell'),
  };
}

export default async function SellPage() {
  const { t } = await getI18n();
  const { site, voice, h } = await getBrand();
  return (
    <main>
      <section className="hero short">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/placeholder/hero.svg" alt="" />
        <div className="wrap">
          <p className="eyebrow"><span className="n">01</span>{t('Sell or let')}</p>
          <h1 className="display xl">{h('What is your home worth')}</h1>
          <p className="lede">{t('Tell us about it in three short steps. An advisor who knows the area will call to arrange a valuation, free and with no obligation.')}</p>
        </div>
      </section>

      <section className="band">
        <div className="wrap detail">
          <article>
            <p className="eyebrow"><span className="n">02</span>{t('Your valuation')}</p>
            <h2 className="display">{h('Request a valuation')}</h2>
            <div style={{ marginTop: 'var(--space-xl)' }}><ValuationForm areas={site?.areas ?? []} /></div>
          </article>
          <aside className="aside">
            <p className="label">{t('What happens next')}</p>
            <ol className="numbered">
              {voice.sellProcess.map((s) => <li key={s.title}><b>{s.title}</b><p>{s.text}</p></li>)}
            </ol>
          </aside>
        </div>
      </section>
    </main>
  );
}
