import type { Metadata } from 'next';
import Link from 'next/link';
import { abs, jsonLd } from '@/lib/seo';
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
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: post.title,
        description: post.excerpt ?? undefined,
        datePublished: post.publishedAt,
        url: abs(`/blog/${post.slug}`),
        mainEntityOfPage: abs(`/blog/${post.slug}`),
        ...(post.coverImage ? { image: abs(post.coverImage) } : {}),
      })} />
      <header className="page-top">
        <p className="eyebrow"><Link href="/blog">Guides.</Link> · {date(post.publishedAt)}</p>
        <h1 className="display" style={{ fontSize: 'var(--display-2)', maxWidth: '22ch', marginTop: 'var(--space-xs)' }}>{post.title}</h1>
        {post.excerpt ? <p className="lede">{post.excerpt}</p> : null}
      </header>
      <Body text={post.body} />
    </main>
  );
}
