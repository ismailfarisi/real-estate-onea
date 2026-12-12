import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Body } from '@/components/entry';
import { EnquiryForm } from '@/components/enquiry';
import { Homes } from '@/components/home-card';
import { pub, type Card, type Entry } from '@/lib/api';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const g = await pub<Entry>(`/content/area_guide/${(await params).slug}`);
  return g ? { title: g.seo?.title || g.title, description: g.seo?.description || g.excerpt || undefined } : {};
}

export default async function AreaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = await pub<Entry>(`/content/area_guide/${slug}`);
  if (!guide) notFound();
  const areaSlug = String(guide.data.areaSlug ?? slug);
  const homes = await pub<{ items: Card[]; total: number }>('/listings', { area: areaSlug, pageSize: 6 });
  return (
    <main>
      <header className="wrap page-top">
        <p className="eyebrow"><Link href="/areas">Areas</Link></p>
        <h1 className="display">{guide.title}</h1>
        {guide.excerpt ? <p className="lede">{guide.excerpt}</p> : null}
      </header>
      <div className="wrap detail">
        <Body text={guide.body} />
        <aside className="aside">
          <b>Thinking about moving here?</b>
          <EnquiryForm area={areaSlug} source={`area guide ${slug}`} prompt="Tell us your budget and when you’d like to move." />
        </aside>
      </div>
      {homes?.items.length ? (
        <section className="band tint">
          <div className="wrap">
            <div className="band-head">
              <h2 className="display">On the market here</h2>
              <Link href={`/properties?area=${areaSlug}`}>All {homes.total} homes →</Link>
            </div>
            <Homes items={homes.items} />
          </div>
        </section>
      ) : null}
    </main>
  );
}
