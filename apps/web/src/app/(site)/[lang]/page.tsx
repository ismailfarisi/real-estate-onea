import Link from '@/components/link';
import { digits } from '@/components/home-card';
import { DescribeBox } from '@/components/describe-box';
import { Homes } from '@/components/homes';
import { SearchBar } from '@/components/search-bar';
import { type Entry, projectData } from '@/lib/api';
import { money } from '@/lib/format';
import { Photo } from '@/components/photo';
import { CARD_SIZES, CARD_WIDTHS } from '@/lib/images';
import { shortTitle } from '@/lib/guides';
import { getBrand, getI18n, pub } from '@/lib/i18n/server';

export const revalidate = 60;

export default async function Home() {
  const i18n = await getI18n();
  const { t } = i18n;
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
    { title: t('Buy'), text: voice.briefs.buy, href: '/buy' },
    { title: t('Sell'), text: voice.briefs.sell, href: '/sell' },
    { title: t('Rent'), text: voice.briefs.rent, href: '/rent' },
    { title: t('Off-plan'), text: voice.briefs.offPlan, href: '/projects' },
  ];

  return (
    <main>
      <section className="hero">
        <Photo src={hero?.coverImage ?? '/placeholder/hero.svg'} fetchPriority="high" />
        <div className="wrap">
          <p className="eyebrow"><span className="n">01</span>{p.descriptor ?? t('Dubai real estate')}</p>
          <h1 className="display xl">{hero?.title ?? p.tagline ?? name}</h1>
          {hero?.excerpt ? <p className="lede">{hero.excerpt}</p> : null}
          <SearchBar areas={site?.areas ?? []} />
          {site?.assistant?.search ? <DescribeBox /> : null}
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
                <span className="go">{t('Start')}</span>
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
                <p className="eyebrow"><span className="n">03</span>{t('Featured')}</p>
                <h2 className="display">{h(voice.featuredTitle)}</h2>
              </div>
              <Link className="text-link" href="/buy">{t('View all properties')}</Link>
            </div>
            <Homes items={site.featured} phone={p.phone} whatsapp={wa} />
          </div>
        </section>
      ) : null}

      <section className="band">
        <div className="wrap">
          <div className="band-head">
            <div>
              <p className="eyebrow"><span className="n">04</span>{site ? t('Why {name}', { name: i18n.lang === 'en' ? name.split(' ')[0] : name }) : t('Why us')}</p>
              <h2 className="display">{p.promise || h(voice.whyTitle)}</h2>
            </div>
            <Link className="text-link" href="/about">{t('About us')}</Link>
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
              <p className="eyebrow"><span className="n">05</span>{t('How we work')}</p>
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
                <p className="eyebrow"><span className="n">06</span>{t('Off-plan')}</p>
                <h2 className="display">{h(voice.launchesTitle)}</h2>
              </div>
              <Link className="text-link" href="/projects">{t('All projects')}</Link>
            </div>
            <div className="project-cards">
              {projects.slice(0, 3).map((pr) => {
                const d = projectData(pr.data);
                return (
                  <Link key={pr.id} href={`/projects/${pr.slug}`} className="project-card">
                    <Photo src={pr.coverImage ?? d.images?.[0] ?? '/placeholder/3.svg'} widths={CARD_WIDTHS} sizes={CARD_SIZES} loading="lazy" />
                    <div>
                      <span className="label">{[d.developer, d.handover ? t('Handover {when}', { when: d.handover }) : null].filter(Boolean).join(' · ')}</span>
                      <h3>{pr.title}</h3>
                      {d.startingPrice ? <p>{t('From {price}', { price: money(d.startingPrice, i18n) })}</p> : null}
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
                <p className="eyebrow"><span className="n">07</span>{t('Area guides')}</p>
                <h2 className="display">{h(voice.guidesTitle)}</h2>
              </div>
              <Link className="text-link" href="/areas">{t('All areas')}</Link>
            </div>
            <div className="area-tiles">
              {guides.slice(0, 4).map((g, i) => (
                <Link key={g.id} href={`/areas/${g.slug}`} className="area-tile">
                  <Photo src={g.coverImage ?? `/placeholder/${(i % 6) + 1}.svg`} widths={CARD_WIDTHS} sizes={CARD_SIZES} loading="lazy" />
                  <b>{shortTitle(g.title)}</b>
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
            <div className="band-head"><div><p className="eyebrow"><span className="n">08</span>{t('Clients')}</p><h2 className="display">{h(voice.quotesTitle)}</h2></div></div>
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
            <Link href="/sell" className="btn light arrow">{t('Get a Valuation')}</Link>
            <Link href="/contact" className="btn outline-light">{t('Speak to an Advisor')}</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
