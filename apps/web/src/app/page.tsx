import Link from 'next/link';
import { PURPOSES } from '@re/shared';
import { Homes } from '@/components/home-card';
import { pub, getSite, type Card, type Entry } from '@/lib/api';
import { PURPOSE_TEXT } from '@/lib/format';

export default async function HomePage() {
  const [site, latest, guides, posts, quotes] = await Promise.all([
    getSite(),
    pub<{ items: Card[] }>('/listings', { pageSize: 6, sort: 'newest' }),
    pub<Entry[]>('/content/area_guide'),
    pub<Entry[]>('/content/blog'),
    pub<Entry[]>('/content/testimonial'),
  ]);
  const hero = site?.banners.find((b) => b.slug === 'home-hero') ?? site?.banners[0];
  const featured = site?.featured.length ? site.featured : (latest?.items ?? []);
  const heroImage = hero?.coverImage ?? featured[0]?.images[0] ?? '/placeholder/3.svg';
  const quote = quotes?.[0];

  return (
    <main>
      <section className="wrap hero">
        <div>
          <p className="eyebrow rise">{site?.name}</p>
          <h1 className="display rise d1">{hero?.title ?? 'Find your next home'}</h1>
          {hero?.excerpt ? <p className="lede rise d2">{hero.excerpt}</p> : null}
          <form className="search rise d2" action="/properties" role="search">
            <select name="purpose" defaultValue="sale" aria-label="Buy, rent or off-plan">
              {PURPOSES.map((p) => <option key={p} value={p}>{PURPOSE_TEXT[p]}</option>)}
            </select>
            <input name="q" placeholder="Area, community or building" aria-label="Where" />
            <select name="beds" defaultValue="" aria-label="Bedrooms">
              <option value="">Any size</option><option value="1">1+ beds</option><option value="2">2+ beds</option><option value="3">3+ beds</option><option value="4">4+ beds</option>
            </select>
            <button className="button solid" type="submit">{String(hero?.data.cta ?? 'Search')}</button>
          </form>
        </div>
        <figure className="rise d1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={heroImage} alt="" />
        </figure>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="band-head">
            <div>
              <p className="eyebrow">Hand-picked</p>
              <h2 className="display">Homes we’d move into</h2>
            </div>
            <Link href="/properties">See every home →</Link>
          </div>
          <Homes items={featured.slice(0, 5)} lead />
        </div>
      </section>

      {guides?.length ? (
        <section className="band deep">
          <div className="wrap">
            <div className="band-head">
              <div>
                <p className="eyebrow">Neighbourhoods</p>
                <h2 className="display">Know the street before you sign</h2>
              </div>
            </div>
            <div className="areas">
              {guides.map((g) => (
                <Link key={g.id} href={`/areas/${g.slug}`}>
                  <b>{g.title.replace(/^Living in /, '')}</b>
                  <span>{g.excerpt}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {quote ? (
        <section className="band">
          <div className="wrap">
            <p className="quote">“{quote.excerpt ?? quote.body}”</p>
            <p>{quote.title}</p>
          </div>
        </section>
      ) : null}

      {posts?.length ? (
        <section className="band tint">
          <div className="wrap">
            <div className="band-head">
              <h2 className="display">Guides for buyers and tenants</h2>
              <Link href="/blog">All guides →</Link>
            </div>
            <div className="posts">
              {posts.slice(0, 3).map((p) => (
                <Link key={p.id} href={`/blog/${p.slug}`} className="post">
                  <b>{p.title}</b>
                  <span>{p.excerpt}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}
    </main>
  );
}
