import Link from 'next/link';
import { Homes, digits } from '@/components/home-card';
import { SearchBar } from '@/components/search-bar';
import { getSite, pub, type Entry, projectData } from '@/lib/api';
import { aedNumber } from '@/lib/format';

export const revalidate = 60;

const BRIEFS = [
  { title: 'Buy', text: 'Tell us what you need and we’ll shortlist the homes worth seeing.', href: '/buy' },
  { title: 'Sell', text: 'Get a valuation and a plan to sell at the right price.', href: '/sell' },
  { title: 'Rent', text: 'Homes to rent across Dubai, viewed and negotiated for you.', href: '/rent' },
  { title: 'Off-plan', text: 'New launches with payment plans, explained line by line.', href: '/projects' },
];

const VALUES = [
  { title: 'Honest advice', text: 'We say what a home is worth and whether it suits you, even when that means waiting.' },
  { title: 'Client first', text: 'Your goals set the plan, not our listings.' },
  { title: 'Full transparency', text: 'Prices, fees and every step written down before you commit.' },
  { title: 'Selective by design', text: 'Fewer homes, each one checked, so your time goes to the right ones.' },
];

export default async function Home() {
  const [site, guides, projects, quotes] = await Promise.all([
    getSite(),
    pub<Entry[]>('/content/area_guide'),
    pub<Entry[]>('/content/project'),
    pub<Entry[]>('/content/testimonial'),
  ]);
  const p = site?.profile ?? {};
  const hero = site?.banners.find((b) => b.slug === 'home-hero');
  const wa = digits(p.whatsapp);

  return (
    <main>
      <section className="hero">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={hero?.coverImage ?? '/placeholder/hero.svg'} alt="" fetchPriority="high" />
        <div className="wrap">
          <p className="eyebrow"><span className="n">01</span>{p.descriptor ?? 'Dubai real estate'}</p>
          <h1 className="display xl">{hero?.title ?? p.tagline ?? site?.name}</h1>
          {hero?.excerpt ? <p className="lede">{hero.excerpt}</p> : null}
          <SearchBar areas={site?.areas ?? []} />
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="band-head">
            <div>
              <p className="eyebrow"><span className="n">02</span>Submit your brief</p>
              <h2 className="display">What Would You Like To Do.</h2>
            </div>
          </div>
          <div className="tiles">
            {BRIEFS.map((b, i) => (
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
                <h2 className="display">Selected Homes.</h2>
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
              <p className="eyebrow"><span className="n">04</span>Why {site?.name?.split(' ')[0] ?? 'us'}</p>
              <h2 className="display">{p.promise ?? 'Advice First.'}</h2>
            </div>
            <Link className="text-link" href="/about">About us</Link>
          </div>
          <ol className="numbered">
            {VALUES.map((v) => <li key={v.title}><b>{v.title}</b><p>{v.text}</p></li>)}
          </ol>
        </div>
      </section>

      <section className="band ink">
        <div className="wrap">
          <div className="band-head">
            <div>
              <p className="eyebrow"><span className="n">05</span>How we work</p>
              <h2 className="display">From First Call To Keys.</h2>
            </div>
          </div>
          <ol className="numbered">
            <li><b>Consult</b><p>We listen first: your budget, timing and what the move is for.</p></li>
            <li><b>Strategy</b><p>A clear plan: the right areas, the right price, the right moment.</p></li>
            <li><b>Close</b><p>Offer, paperwork and transfer, handled through to registration with the Dubai Land Department.</p></li>
          </ol>
        </div>
      </section>

      {projects?.length ? (
        <section className="band">
          <div className="wrap">
            <div className="band-head">
              <div>
                <p className="eyebrow"><span className="n">06</span>Off-plan</p>
                <h2 className="display">New Launches.</h2>
              </div>
              <Link className="text-link" href="/projects">All projects</Link>
            </div>
            <div className="project-cards">
              {projects.slice(0, 3).map((pr) => {
                const d = projectData(pr.data);
                return (
                  <Link key={pr.id} href={`/projects/${pr.slug}`} className="project-card">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={pr.coverImage ?? d.images?.[0] ?? '/placeholder/3.svg'} alt="" loading="lazy" />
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
                <h2 className="display">Know Where You’re Moving.</h2>
              </div>
              <Link className="text-link" href="/areas">All areas</Link>
            </div>
            <div className="area-tiles">
              {guides.slice(0, 4).map((g, i) => (
                <Link key={g.id} href={`/areas/${g.slug}`} className="area-tile">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.coverImage ?? `/placeholder/${(i % 6) + 1}.svg`} alt="" loading="lazy" />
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
            <div className="band-head"><div><p className="eyebrow"><span className="n">08</span>Clients</p><h2 className="display">In Their Words.</h2></div></div>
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
          <h2 className="display">Ready To Make The Right Move?</h2>
          <div className="actions">
            <Link href="/sell" className="btn light arrow">Get a Valuation</Link>
            <Link href="/contact" className="btn outline-light">Speak to an Advisor</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
