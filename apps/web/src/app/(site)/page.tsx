import Link from 'next/link';
import { Homes, digits } from '@/components/home-card';
import { SearchBar } from '@/components/search-bar';
import { pub, type Entry, projectData } from '@/lib/api';
import { getBrand } from '@/lib/brand';
import { aedNumber } from '@/lib/format';
import { Photo } from '@/components/photo';
import { CARD_SIZES, CARD_WIDTHS } from '@/lib/images';

export const revalidate = 60;

export default async function Home() {
  const [{ site, voice, h, name }, guides, projects, quotes] = await Promise.all([
    getBrand(),
    pub<Entry[]>('/content/area_guide'),
    pub<Entry[]>('/content/project'),
    pub<Entry[]>('/content/testimonial'),
  ]);
  const p = site?.profile ?? {};
  const hero = site?.banners.find((b) => b.slug === 'home-hero');
  const wa = digits(p.whatsapp);
  const briefs = [
    { title: 'Buy', text: voice.briefs.buy, href: '/buy' },
    { title: 'Sell', text: voice.briefs.sell, href: '/sell' },
    { title: 'Rent', text: voice.briefs.rent, href: '/rent' },
    { title: 'Off-plan', text: voice.briefs.offPlan, href: '/projects' },
  ];

  return (
    <main>
      <section className="hero">
        <Photo src={hero?.coverImage ?? '/placeholder/hero.svg'} fetchPriority="high" />
        <div className="wrap">
          <p className="eyebrow"><span className="n">01</span>{p.descriptor ?? 'Dubai real estate'}</p>
          <h1 className="display xl">{hero?.title ?? p.tagline ?? name}</h1>
          {hero?.excerpt ? <p className="lede">{hero.excerpt}</p> : null}
          <SearchBar areas={site?.areas ?? []} />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="band-head">
            <div>
              <p className="eyebrow"><span className="n">02</span>{voice.briefEyebrow}</p>
              <h2 className="display">{h(voice.briefTitle)}</h2>
            </div>
          </div>
          <div className="tiles">
            {briefs.map((b, i) => (
              <Link key={b.title} href={b.href} className="tile">
                <span className="n">{String(i + 1).padStart(2, '0')}</span>
                <div><h3>{b.title}</h3><p>{b.text}</p></div>
                <span className="go">Start</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {site?.featured.length ? (
        <section className="band mist">
          <div className="wrap">
            <div className="band-head">
              <div>
                <p className="eyebrow"><span className="n">03</span>Featured</p>
                <h2 className="display">{h(voice.featuredTitle)}</h2>
              </div>
              <Link className="text-link" href="/buy">View all properties</Link>
            </div>
            <Homes items={site.featured} phone={p.phone} whatsapp={wa} />
          </div>
        </section>
      ) : null}

      <section className="band">
        <div className="wrap">
          <div className="band-head">
            <div>
              <p className="eyebrow"><span className="n">04</span>Why {site ? name.split(' ')[0] : 'us'}</p>
              <h2 className="display">{p.promise || h(voice.whyTitle)}</h2>
            </div>
            <Link className="text-link" href="/about">About us</Link>
          </div>
          <ol className="numbered">
            {voice.values.map((v) => <li key={v.title}><b>{v.title}</b><p>{v.text}</p></li>)}
          </ol>
        </div>
      </section>

      <section className="band ink">
        <div className="wrap">
          <div className="band-head">
            <div>
              <p className="eyebrow"><span className="n">05</span>How we work</p>
              <h2 className="display">{h(voice.processTitle)}</h2>
            </div>
          </div>
          <ol className="numbered">
            {voice.process.map((s) => <li key={s.title}><b>{s.title}</b><p>{s.text}</p></li>)}
          </ol>
        </div>
      </section>

      {projects?.length ? (
        <section className="band">
          <div className="wrap">
            <div className="band-head">
              <div>
                <p className="eyebrow"><span className="n">06</span>Off-plan</p>
                <h2 className="display">{h(voice.launchesTitle)}</h2>
              </div>
              <Link className="text-link" href="/projects">All projects</Link>
            </div>
            <div className="project-cards">
              {projects.slice(0, 3).map((pr) => {
                const d = projectData(pr.data);
                return (
                  <Link key={pr.id} href={`/projects/${pr.slug}`} className="project-card">
                    <Photo src={pr.coverImage ?? d.images?.[0] ?? '/placeholder/3.svg'} widths={CARD_WIDTHS} sizes={CARD_SIZES} loading="lazy" />
                    <div>
                      <span className="label">{[d.developer, d.handover ? `Handover ${d.handover}` : null].filter(Boolean).join(' · ')}</span>
                      <h3>{pr.title}</h3>
                      {d.startingPrice ? <p>From AED {aedNumber(d.startingPrice)}</p> : null}
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      ) : null}

      {guides?.length ? (
        <section className="band mist">
          <div className="wrap">
            <div className="band-head">
              <div>
                <p className="eyebrow"><span className="n">07</span>Area guides</p>
                <h2 className="display">{h(voice.guidesTitle)}</h2>
              </div>
              <Link className="text-link" href="/areas">All areas</Link>
            </div>
            <div className="area-tiles">
              {guides.slice(0, 4).map((g, i) => (
                <Link key={g.id} href={`/areas/${g.slug}`} className="area-tile">
                  <Photo src={g.coverImage ?? `/placeholder/${(i % 6) + 1}.svg`} widths={CARD_WIDTHS} sizes={CARD_SIZES} loading="lazy" />
                  <b>{g.title.replace(/^Living in /, '')}</b>
                  <span>{g.excerpt}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      {quotes?.length ? (
        <section className="band">
          <div className="wrap">
            <div className="band-head"><div><p className="eyebrow"><span className="n">08</span>Clients</p><h2 className="display">{h(voice.quotesTitle)}</h2></div></div>
            <div className="quotes">
              {quotes.slice(0, 3).map((q) => (
                <figure key={q.id}><blockquote>“{q.body}”</blockquote><figcaption>{q.title}</figcaption></figure>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <section className="band ink tight">
        <div className="wrap cta-band">
          <h2 className="display">{h(voice.closingTitle)}</h2>
          <div className="actions">
            <Link href="/sell" className="btn light arrow">Get a Valuation</Link>
            <Link href="/contact" className="btn outline-light">Speak to an Advisor</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
