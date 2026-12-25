import type { Metadata } from 'next';
import Link from '@/components/link';
import { Body } from '@/components/entry';
import type { Entry } from '@/lib/api';
import { Photo } from '@/components/photo';
import { jsonLd } from '@/lib/seo';
import { getBrand, getI18n, pub } from '@/lib/i18n/server';

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const page = await pub<Entry>('/content/page/about');
  const { t, alternates } = await getI18n();
  return { title: page?.seo?.title || page?.title || t('About us'), description: page?.seo?.description || page?.excerpt || undefined, alternates: alternates('/about') };
}

export default async function AboutPage() {
  const { t } = await getI18n();
  const [page, faqs, { site, voice, h, stop }] = await Promise.all([pub<Entry>('/content/page/about'), pub<Entry[]>('/content/faq'), getBrand()]);
  const p = site?.profile ?? {};
  return (
    <main>
      <section className="hero short">
        <Photo src={page?.coverImage ?? '/placeholder/hero.svg'} />
        <div className="wrap">
          <p className="eyebrow"><span className="n">01</span>{p.descriptor ?? t('About us')}</p>
          <h1 className="display xl">{p.promise || page?.title || h('About us')}</h1>
          {page?.excerpt ? <p className="lede">{page.excerpt}</p> : null}
        </div>
      </section>

      <section className="band">
        <div className="wrap detail">
          <article>
            <p className="eyebrow"><span className="n">02</span>{t('Our story')}</p>
            <h2 className="display">{page?.title ? stop(page.title) : h('About us')}</h2>
            <div style={{ marginTop: 'var(--space-xl)' }}><Body text={page?.body} translation={page?.translation} /></div>
          </article>
          <aside className="aside">
            <p className="label">{t('Visit us')}</p>
            {p.address ? <p>{p.address}</p> : null}
            <Link className="btn arrow" href="/contact">{t('Speak to an Advisor')}</Link>
            <Link className="text-link" href="/agents">{t('Meet the team')}</Link>
          </aside>
        </div>
      </section>

      <section className="band mist">
        <div className="wrap">
          <div className="band-head"><div><p className="eyebrow"><span className="n">03</span>{t('What we believe')}</p><h2 className="display">{h('Our values')}</h2></div></div>
          <ol className="numbered">{voice.valuesShort.map((v) => <li key={v.title}><b>{v.title}</b><p>{v.text}</p></li>)}</ol>
        </div>
      </section>

      {faqs?.length ? (
        <section className="band">
          <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.title, acceptedAnswer: { '@type': 'Answer', text: f.body ?? '' } })),
          })} />
          <div className="wrap" style={{ maxWidth: 820 }}>
            <p className="eyebrow"><span className="n">04</span>{t('Questions')}</p>
            <h2 className="display">{h('Questions people ask us')}</h2>
            <div className="prose faq" style={{ marginTop: 'var(--space-xl)' }}>
              {faqs.map((f) => (
                <details key={f.id}>
                  <summary>{f.title}</summary>
                  <p>{f.body}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
