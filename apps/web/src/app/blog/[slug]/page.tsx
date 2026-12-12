import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Body } from '@/components/entry';
import { pub, type Entry } from '@/lib/api';
import { date } from '@/lib/format';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await pub<Entry>(`/content/blog/${(await params).slug}`);
  return p ? { title: p.seo?.title || p.title, description: p.seo?.description || p.excerpt || undefined } : {};
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = await pub<Entry>(`/content/blog/${(await params).slug}`);
  if (!post) notFound();
  return (
    <main className="wrap" style={{ paddingBottom: 'var(--space-4xl)' }}>
      <header className="page-top">
        <p className="eyebrow"><Link href="/blog">Guides.</Link> · {date(post.publishedAt)}</p>
        <h1 className="display" style={{ fontSize: 'var(--display-2)', maxWidth: '22ch', marginTop: 'var(--space-xs)' }}>{post.title}</h1>
        {post.excerpt ? <p className="lede">{post.excerpt}</p> : null}
      </header>
      <Body text={post.body} />
    </main>
  );
}
