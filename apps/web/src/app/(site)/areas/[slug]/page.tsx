import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PROPERTY_TYPES } from '@re/shared';
import { EnquiryForm } from '@/components/enquiry';
import { Body } from '@/components/entry';
import { Homes, digits } from '@/components/home-card';
import { SlippyMap } from '@/components/map';
import { getFacets, getSite, pub, type Entry, type SearchResult } from '@/lib/api';
import { mapConfig } from '@/lib/map';
import { abs, breadcrumbLd, jsonLd, searchHeading, searchPath, type Purpose } from '@/lib/seo';
import { Photo } from '@/components/photo';
import { getBrand } from '@/lib/brand';

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const g = await pub<Entry>(`/content/area_guide/${(await params).slug}`);
  return g ? { title: g.seo?.title || g.title, description: g.seo?.description || g.excerpt || undefined, alternates: { canonical: `/areas/${g.slug}` }, openGraph: { images: g.coverImage ? [abs(g.coverImage)] : undefined } } : {};
}

export default async function AreaPage({ params }: { params: Params }) {
  const { slug } = await params;
  const guide = await pub<Entry>(`/content/area_guide/${slug}`);
  if (!guide) notFound();
  const areaSlug = String(guide.data.areaSlug ?? slug);
  const [homes, { site, headlines, stop }, facets] = await Promise.all([pub<SearchResult>('/listings', { area: areaSlug, pageSize: 6 }), getBrand(), getFacets()]);
  const area = site?.areas.find((a) => a.slug === areaSlug);
  const name = area?.name ?? guide.title.replace(/^Living in /, '');
  const searches = (facets?.byArea ?? [])
    .filter((r) => r.area === areaSlug)
    .sort((a, b) => b.count - a.count)
    .map((r) => ({ key: { purpose: r.purpose as Purpose, type: r.type, area: areaSlug }, count: r.count }))
    .filter((s) => (PROPERTY_TYPES as readonly string[]).includes(s.key.type));
  const cfg = mapConfig();
  const lat = Number(area?.latitude);
  const lng = Number(area?.longitude);
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Areas', path: '/areas' }, { name, path: `/areas/${guide.slug}` }];

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(crumbs))} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        '@context': 'https://schema.org',
        '@type': 'Place',
        name,
        description: guide.excerpt ?? undefined,
        url: abs(`/areas/${guide.slug}`),
        containedInPlace: { '@type': 'City', name: 'Dubai', addressCountry: 'AE' },
        ...(Number.isFinite(lat) && Number.isFinite(lng) && area?.latitude ? { geo: { '@type': 'GeoCoordinates', latitude: lat, longitude: lng } } : {}),
      })} />
      <section className="hero short">
        <Photo src={guide.coverImage ?? '/placeholder/hero.svg'} fetchPriority="high" />
        <div className="wrap">
          <p className="eyebrow"><Link href="/areas">Area guide</Link></p>
          <h1 className="display xl">{stop(guide.title)}</h1>
          {guide.excerpt ? <p className="lede">{guide.excerpt}</p> : null}
        </div>
      </section>

      <div className="wrap detail">
        <article>
          <section><Body text={guide.body} /></section>
          {area?.latitude && Number.isFinite(lat) && Number.isFinite(lng) ? (
            <section>
              <h2 className="label">Where it is</h2>
              <SlippyMap className="single" pins={[{ id: areaSlug, lat, lng, label: name }]} tileUrl={cfg.tileUrl} attribution={cfg.attribution} maxZoom={14} label={`Map of ${name}`} />
            </section>
          ) : null}
          {searches.length ? (
            <section>
              <h2 className="label">Homes in {name}</h2>
              <nav className="links-grid">
                {searches.map((s) => <Link key={searchPath(s.key)} href={searchPath(s.key)}>{searchHeading(s.key, name).replace(` in ${name}`, '')}<span>{s.count}</span></Link>)}
              </nav>
            </section>
          ) : null}
        </article>
        <aside className="aside">
          <p className="label">Thinking about moving here?</p>
          <EnquiryForm area={areaSlug} source={`area guide ${slug}`} prompt="Tell us your budget and when you’d like to move." />
        </aside>
      </div>

      {homes?.items.length ? (
        <section className="band mist">
          <div className="wrap">
            <div className="band-head">
              <div><p className="eyebrow">On the market</p><h2 className="display sm">{headlines === 'statement' ? `Homes In ${name}.` : `Homes in ${name}`}</h2></div>
              <Link className="text-link" href={searchPath({ purpose: 'sale', area: areaSlug })}>View all</Link>
            </div>
            <Homes items={homes.items} phone={site?.profile.phone} whatsapp={digits(site?.profile.whatsapp)} />
          </div>
        </section>
      ) : null}
    </main>
  );
}
