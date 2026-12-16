import type { Metadata } from 'next';
import Link from 'next/link';
import { Body } from '@/components/entry';
import { getSite, pub, type Entry } from '@/lib/api';
import { Photo } from '@/components/photo';
import { jsonLd } from '@/lib/seo';

export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const page = await pub<Entry>('/content/page/about');
  return { title: page?.seo?.title || page?.title || 'About us', description: page?.seo?.description || page?.excerpt || undefined, alternates: { canonical: '/about' } };
}

const VALUES = [
  ['Honest advice', 'We tell you what a home is worth and whether it suits you.'],
  ['Client first', 'Your goals set the plan, not our listings.'],
  ['Full transparency', 'Prices, fees and every step written down before you commit.'],
  ['Selective by design', 'Fewer homes, each one checked.'],
];

export default async function AboutPage() {
  const [page, faqs, site] = await Promise.all([pub<Entry>('/content/page/about'), pub<Entry[]>('/content/faq'), getSite()]);
  const p = site?.profile ?? {};
  return (
    <main>
      <section className="hero short">
        <Photo src={page?.coverImage ?? '/placeholder/hero.svg'} />
        <div className="wrap">
          <p className="eyebrow"><span className="n">01</span>{p.descriptor ?? 'About us'}</p>
          <h1 className="display xl">{p.promise ?? page?.title ?? 'About Us.'}</h1>
          {page?.excerpt ? <p className="lede">{page.excerpt}</p> : null}
        </div>
      </section>

      <section className="band">
        <div className="wrap detail">
          <article>
            <p className="eyebrow"><span className="n">02</span>Our story</p>
            <h2 className="display">{page?.title ?? 'About Us'}.</h2>
            <div style={{ marginTop: 'var(--space-xl)' }}><Body text={page?.body} /></div>
          </article>
          <aside className="aside">
            <p className="label">Visit us</p>
            {p.address ? <p>{p.address}</p> : null}
            <Link className="btn arrow" href="/contact">Speak to an Advisor</Link>
            <Link className="text-link" href="/agents">Meet the team</Link>
          </aside>
        </div>
      </section>

      <section className="band mist">
        <div className="wrap">
          <div className="band-head"><div><p className="eyebrow"><span className="n">03</span>What we believe</p><h2 className="display">Our Values.</h2></div></div>
          <ol className="numbered">{VALUES.map(([t, d]) => <li key={t}><b>{t}</b><p>{d}</p></li>)}</ol>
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
            <p className="eyebrow"><span className="n">04</span>Questions</p>
            <h2 className="display">Questions People Ask Us.</h2>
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
