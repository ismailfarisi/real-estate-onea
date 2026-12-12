import { Body } from '@/components/entry';
import { pub, type Entry } from '@/lib/api';

export const metadata = { title: 'About us' };

export default async function AboutPage() {
  const [page, faqs] = await Promise.all([pub<Entry>('/content/page/about'), pub<Entry[]>('/content/faq')]);
  return (
    <main className="wrap" style={{ paddingBottom: 'var(--space-4xl)' }}>
      <header className="page-top">
        <h1 className="display">{page?.title ?? 'About us'}</h1>
        {page?.excerpt ? <p className="lede">{page.excerpt}</p> : null}
      </header>
      <Body text={page?.body} />
      {faqs?.length ? (
        <section style={{ marginTop: 'var(--space-3xl)' }} className="prose">
          <h2 className="display" style={{ fontSize: 'var(--display-3)' }}>Questions people ask us</h2>
          {faqs.map((f) => (
            <details key={f.id}>
              <summary style={{ fontWeight: 600, cursor: 'pointer', paddingBlock: 'var(--space-xs)' }}>{f.title}</summary>
              <p>{f.body}</p>
            </details>
          ))}
        </section>
      ) : null}
    </main>
  );
}
