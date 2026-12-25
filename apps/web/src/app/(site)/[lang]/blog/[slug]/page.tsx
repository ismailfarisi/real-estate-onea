import type { Metadata } from 'next';
import Link from '@/components/link';
import { abs, jsonLd } from '@/lib/seo';
import { notFound } from 'next/navigation';
import { Body } from '@/components/entry';
import type { Entry } from '@/lib/api';
import { date } from '@/lib/format';
import { getI18n, pub } from '@/lib/i18n/server';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await pub<Entry>(`/content/blog/${(await params).slug}`);
  return p ? { title: p.seo?.title || p.title, description: p.seo?.description || p.excerpt || undefined, ...((await getI18n()).languages.length > 1 ? { alternates: (await getI18n()).alternates(`/blog/${p.slug}`) } : {}) } : {};
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = await pub<Entry>(`/content/blog/${(await params).slug}`);
  if (!post) notFound();
  const i = await getI18n();
  const { t } = i;
  return (
    <main className="wrap" style={{ paddingBottom: 'var(--space-4xl)' }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: post.title,
        description: post.excerpt ?? undefined,
        datePublished: post.publishedAt,
        url: abs(i.href(`/blog/${post.slug}`)),
        mainEntityOfPage: abs(i.href(`/blog/${post.slug}`)),
        ...(post.coverImage ? { image: abs(post.coverImage) } : {}),
      })} />
      <header className="page-top">
        <p className="eyebrow"><Link href="/blog">{t('Guides.')}</Link> · {date(post.publishedAt, i)}</p>
        <h1 className="display" style={{ fontSize: 'var(--display-2)', maxWidth: '22ch', marginTop: 'var(--space-xs)' }}>{post.title}</h1>
        {post.excerpt ? <p className="lede">{post.excerpt}</p> : null}
      </header>
      <Body text={post.body} translation={post.translation} />
    </main>
  );
}
