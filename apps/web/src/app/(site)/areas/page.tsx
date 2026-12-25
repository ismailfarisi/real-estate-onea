import type { Metadata } from 'next';
import Link from 'next/link';
import { getFacets, pub, type Entry } from '@/lib/api';
import { searchPath } from '@/lib/seo';
import { Photo } from '@/components/photo';
import { CARD_SIZES, CARD_WIDTHS } from '@/lib/images';
import { getBrand } from '@/lib/brand';

export const revalidate = 60;
export const metadata: Metadata = {
  title: 'Dubai Area Guides',
  description: 'What it’s like to live in Dubai’s main communities, what it costs, and the homes on the market there now.',
  alternates: { canonical: '/areas' },
};

export default async function AreasPage() {
  const [guides, { site, voice, h }, facets] = await Promise.all([pub<Entry[]>('/content/area_guide'), getBrand(), getFacets()]);
  const counts = new Map<string, number>();
  for (const r of facets?.byArea ?? []) counts.set(r.area, (counts.get(r.area) ?? 0) + r.count);
  return (
    <main>
      <header className="wrap page-top">
        <p className="eyebrow"><span className="n">01</span>Areas</p>
        <h1 className="display">{h(voice.guidesTitle)}</h1>
        <p className="lede">What it’s like to live there, what it costs, and the homes on the market now.</p>
      </header>
      {guides?.length ? (
        <section className="wrap" style={{ paddingBottom: 'var(--space-3xl)' }}>
          <div className="area-tiles">
            {guides.map((g, i) => (
              <Link key={g.id} href={`/areas/${g.slug}`} className="area-tile">
                <Photo src={g.coverImage ?? `/placeholder/${(i % 6) + 1}.svg`} widths={CARD_WIDTHS} sizes={CARD_SIZES} loading="lazy" />
                <b>{g.title.replace(/^Living in /, '')}</b>
                <span>{g.excerpt}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      <section className="band mist">
        <div className="wrap">
          <div className="band-head"><div><p className="eyebrow"><span className="n">02</span>All communities</p><h2 className="display sm">{h('Homes by community')}</h2></div></div>
          <nav className="links-grid" aria-label="Communities">
            {(site?.areas ?? []).map((a) => <Link key={a.slug} href={searchPath({ purpose: 'sale', area: a.slug })}>{a.name}<span>{counts.get(a.slug) ?? 0}</span></Link>)}
          </nav>
        </div>
      </section>
    </main>
  );
}
