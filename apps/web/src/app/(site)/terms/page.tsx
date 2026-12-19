import type { Metadata } from 'next';
import { Body } from '@/components/entry';
import { getSite, pub, type Entry } from '@/lib/api';
import { defaultTerms } from '@/lib/legal';

export const revalidate = 300;

/** The brokerage's own "terms" page from Website content when it has published one, otherwise starting wording. */
async function load() {
  const [page, site] = await Promise.all([pub<Entry>('/content/page/terms'), getSite()]);
  const p = site?.profile ?? {};
  const name = site?.name ?? 'We';
  return { page, name, body: page?.body || defaultTerms({ name, email: p.email, phone: p.phone, address: p.address, reraOrn: p.reraOrn }) };
}

export async function generateMetadata(): Promise<Metadata> {
  const { page } = await load();
  return { title: page?.seo?.title || page?.title || 'Website terms', description: page?.seo?.description || page?.excerpt || undefined, alternates: { canonical: '/terms' } };
}

export default async function Page() {
  const { page, body } = await load();
  return (
    <main>
      <section className="band">
        <div className="wrap" style={{ maxWidth: 760 }}>
          <h1 className="display">{page?.title ?? 'Website terms'}.</h1>
          {page?.publishedAt ? <p className="label">Updated {new Date(page.publishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p> : null}
          <div style={{ marginTop: 'var(--space-xl)' }}><Body text={body} /></div>
        </div>
      </section>
    </main>
  );
}
