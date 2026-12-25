import Link from 'next/link';
import { pub, type Entry } from '@/lib/api';
import { date } from '@/lib/format';
import { getBrand } from '@/lib/brand';

export const metadata = { title: 'Guides' };

export default async function BlogPage() {
  const [list, { h }] = await Promise.all([pub<Entry[]>('/content/blog'), getBrand()]);
  const posts = list ?? [];
  return (
    <main className="wrap">
      <header className="page-top">
        <h1 className="display">{h('Guides')}</h1>
        <p className="lede">Plain answers on buying, renting and investing in Dubai.</p>
      </header>
      <div className="posts" style={{ paddingBottom: 'var(--space-4xl)' }}>
        {posts.map((p) => (
          <Link key={p.id} href={`/blog/${p.slug}`} className="post">
            <span>{date(p.publishedAt)}</span>
            <b>{p.title}</b>
            <span>{p.excerpt}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
