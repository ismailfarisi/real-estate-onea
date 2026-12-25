import Link from '@/components/link';
import type { Entry } from '@/lib/api';
import { date } from '@/lib/format';
import { getBrand, getI18n, pub } from '@/lib/i18n/server';

export async function generateMetadata() {
  const { t, languages, alternates } = await getI18n();
  return { title: t('Guides'), ...(languages.length > 1 ? { alternates: alternates('/blog') } : {}) };
}

export default async function BlogPage() {
  const i = await getI18n();
  const { t } = i;
  const [list, { h }] = await Promise.all([pub<Entry[]>('/content/blog'), getBrand()]);
  const posts = list ?? [];
  return (
    <main className="wrap">
      <header className="page-top">
        <h1 className="display">{h('Guides')}</h1>
        <p className="lede">{t('Plain answers on buying, renting and investing in Dubai.')}</p>
      </header>
      <div className="posts" style={{ paddingBottom: 'var(--space-4xl)' }}>
        {posts.map((p) => (
          <Link key={p.id} href={`/blog/${p.slug}`} className="post">
            <span>{date(p.publishedAt, i)}</span>
            <b>{p.title}</b>
            <span>{p.excerpt}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
