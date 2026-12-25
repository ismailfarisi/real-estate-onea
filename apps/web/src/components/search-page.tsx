import type { Metadata } from 'next';
import Link from '@/components/link';
import { notFound } from 'next/navigation';
import { PROPERTY_TYPES } from '@re/shared';
import { digits } from '@/components/home-card';
import { Homes } from '@/components/homes';
import { ListIcon, MapIcon } from '@/components/icons';
import { SlippyMap, type MapPin } from '@/components/map';
import { SearchFilters, type Option } from '@/components/search-filters';
import type { Facets, SearchOptions, SearchResult } from '@/lib/api';
import { activeCount, apiQuery, chips, clearedHref, filtersHref, parseFilters, type Filters } from '@/lib/filters';
import { typeText } from '@/lib/format';
import type { I18n } from '@/lib/i18n/core';
import { mapConfig, pinFor } from '@/lib/map';
import { abs, breadcrumbLd, jsonLd, midSentence, parseSearchPath, searchHeading, searchPath, typeSlug, type Purpose, type SearchKey } from '@/lib/seo';
import { getBrand, getFacets, getI18n, pub } from '@/lib/i18n/server';

type Params = Promise<{ slug?: string[] }>;
type Q = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 24;

async function resolve(purposeSeg: string, params: Params) {
  const { slug = [] } = await params;
  const [brand, facets, i] = await Promise.all([getBrand(), getFacets(), getI18n()]);
  const { site } = brand;
  const areas = site?.areas ?? [];
  const key = parseSearchPath(purposeSeg, slug, areas.map((a) => a.slug));
  if (!key) notFound();
  const areaName = areas.find((a) => a.slug === key.area)?.name;
  return { key, brand, site, facets, areaName, i };
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Search pages: /buy, /buy/villas, /buy/dubai-marina, /buy/apartments/dubai-marina (and the same for /rent, /off-plan). */
export function searchRoute(purposeSeg: 'buy' | 'rent' | 'off-plan') {
  async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Q }): Promise<Metadata> {
    const { key, areaName, facets, i } = await resolve(purposeSeg, params);
    const sp = await searchParams;
    const heading = searchHeading(key, areaName, i);
    const n = countFor(facets, key);
    const path = searchPath(key);
    // Any filter beyond the page's own area and type, a later page or the map: send search engines to the clean page.
    const filtered = filtersHref(key.purpose, parseFilters(sp, key)) !== path || (first(sp.page) ?? '1') !== '1' || first(sp.view) === 'map';
    return {
      title: heading,
      description: i.t('{homes}, checked and listed by our advisors. Prices, photos, floor plans and maps.', { homes: `${n ? `${n} ` : ''}${midSentence(heading, i)}` }),
      alternates: i.alternates(path),
      // Filtered and paged views point search engines back to the clean page.
      robots: filtered ? { index: false, follow: true } : undefined,
      openGraph: { title: heading, url: abs(i.href(path)) },
    };
  }

  async function Page({ params, searchParams }: { params: Params; searchParams: Q }) {
    const { key, brand, site, facets, areaName, i } = await resolve(purposeSeg, params);
    const { t } = i;
    const sp = await searchParams;
    const page = Math.max(1, Math.min(500, Number(first(sp.page)) || 1));
    const view = first(sp.view) === 'map' ? 'map' : 'list';
    const filters = parseFilters(sp, key);
    const [res, options] = await Promise.all([
      pub<SearchResult>('/listings', { ...apiQuery(key.purpose, filters), page, pageSize: view === 'map' ? 48 : PAGE_SIZE }),
      pub<SearchOptions>('/listings/options', { purpose: key.purpose }),
    ]);
    const heading = searchHeading(key, areaName, i);
    const path = searchPath(key);
    const p = site?.profile ?? {};
    const wa = digits(p.whatsapp);
    const pages = res ? Math.max(1, Math.ceil(res.total / res.pageSize)) : 1;

    const mapView = view === 'map' ? 'map' : undefined;
    const href = (over: Record<string, string | undefined> = {}) => filtersHref(key.purpose, filters, { view: mapView, ...over });
    const areaNames = new Map((site?.areas ?? []).map((a) => [a.slug, a.name]));
    const active = chips(key.purpose, filters, (s) => areaNames.get(s) ?? s, { view: mapView }, i);
    const clearAll = clearedHref(key.purpose, filters, { view: mapView });

    const crumbs = [{ name: t('Home'), path: '/' }, { name: t(key.purpose === 'sale' ? 'Buy' : key.purpose === 'rent' ? 'Rent' : 'Off-plan'), path: `/${purposeSeg}` }];
    if (key.type) crumbs.push({ name: typeText(typeSlug(key.type), i), path: searchPath({ purpose: key.purpose, type: key.type }) });
    if (key.area) crumbs.push({ name: areaName ?? key.area, path });

    const cfg = mapConfig();
    const pins: MapPin[] = (res?.items ?? []).flatMap((c) => { const p = pinFor(c, i); return p ? [p] : []; });

    return (
      <main className="wrap">
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(crumbs, i))} />
        {res?.items.length ? (
          <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
            '@context': 'https://schema.org', '@type': 'ItemList', name: heading, numberOfItems: res.total,
            itemListElement: res.items.map((h, k) => ({ '@type': 'ListItem', position: (page - 1) * res.pageSize + k + 1, url: abs(i.href(`/properties/${h.slug}`)), name: h.title })),
          })} />
        ) : null}

        <div className="search-top">
          <ol className="crumbs" aria-label={t('Breadcrumb')}>
            {crumbs.map((c, k) => <li key={c.path}>{k < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : <span aria-current="page">{c.name}</span>}</li>)}
          </ol>
          <h1 className="display">{brand.stop(heading)}</h1>
          <nav className="purpose-pills" aria-label={t('Buy, rent or off-plan')}>
            {(['sale', 'rent', 'off_plan'] as Purpose[]).map((pp) => (
              <Link key={pp} href={searchPath({ ...key, purpose: pp })} aria-current={pp === key.purpose ? 'page' : undefined}>{t(pp === 'sale' ? 'Buy' : pp === 'rent' ? 'Rent' : 'Off-plan')}</Link>
            ))}
          </nav>
        </div>

        <SearchFilters
          purposeSeg={purposeSeg}
          purpose={key.purpose}
          filters={filters}
          areas={areaOptions(site?.areas ?? [], facets, key, filters)}
          types={typeOptions(facets, key, filters, i)}
          amenities={amenityOptions(options, filters, i)}
          handoverYears={options?.handoverYears}
          total={res?.total ?? 0}
          view={view}
          clearHref={clearAll}
          active={activeCount(filters)}
        />

        {active.length ? (
          <ul className="chips" aria-label={t('Filters in use')}>
            {active.map((c) => (
              <li key={c.href + c.label}><Link href={c.href} aria-label={t('Remove filter: {filter}', { filter: c.label })}>{c.label}<span aria-hidden="true">×</span></Link></li>
            ))}
            {active.length > 1 ? <li className="clear"><Link href={clearAll}>{t('Clear all')}</Link></li> : null}
          </ul>
        ) : null}

        <div className="results-bar">
          <p><b>{res?.total ?? 0}</b> {i.tn(res?.total ?? 0, 'property', 'properties')}</p>
          <nav className="view-switch" aria-label={t('View')}>
            <Link href={filtersHref(key.purpose, filters)} aria-current={view === 'list' ? 'true' : undefined}><ListIcon />{t('List')}</Link>
            <Link href={filtersHref(key.purpose, filters, { view: 'map' })} aria-current={view === 'map' ? 'true' : undefined}><MapIcon />{t('Map')}</Link>
          </nav>
        </div>

        {res && res.items.length ? (
          view === 'map' ? (
            <div className="map-split">
              <SlippyMap pins={pins} tileUrl={cfg.tileUrl} attribution={cfg.attribution} label={t('Map of {place}', { place: heading })} />
              <Homes items={res.items} phone={p.phone} whatsapp={wa} />
            </div>
          ) : (
            <div className="search-layout">
              <div>
                <Homes items={res.items} phone={p.phone} whatsapp={wa} />
                {pages > 1 ? (
                  <nav className="pager" aria-label={t('Pages')}>
                    {page > 1 ? <Link href={href({ page: page - 1 > 1 ? String(page - 1) : undefined })} rel="prev">{t('Previous')}</Link> : null}
                    <span>{t('Page {page} of {pages}', { page, pages })}</span>
                    {page < pages ? <Link href={href({ page: String(page + 1) })} rel="next">{t('Next')}</Link> : null}
                  </nav>
                ) : null}
              </div>
              <SideLinks facets={facets} k={key} />
            </div>
          )
        ) : (
          <div className="empty">
            <h2 className="display sm">{brand.h('Nothing matches yet')}</h2>
            <p>{t('Try a wider area or a different budget. Or tell us what you need and we’ll call you when it comes up.')}</p>
            <p><Link className="btn arrow" href="/contact">{t('Speak to an Advisor')}</Link></p>
          </div>
        )}

        <section className="seo-copy">
          <h2 className="display sm">{t('About {place}', { place: brand.stop(heading) })}</h2>
          <p>
            {[
              key.area ? t('{area} is one of the communities our advisors cover every day.', { area: areaName ?? key.area }) : t('Our advisors cover Dubai’s main communities every day.'),
              key.purpose === 'rent' ? t('Every rental here is checked before it goes live, with its permit shown on the page.') : t('Every listing here is checked before it goes live, with its permit shown on the page.'),
              key.purpose === 'off_plan' ? t('For new launches, ask us for the payment plan and the developer’s track record before you commit.') : t('Ask us for recent prices in the building before you make an offer.'),
            ].join(' ')}
          </p>
          {key.area ? <p><Link className="text-link" href={`/areas/${key.area}`}>{t('Read the {area} area guide', { area: areaName ?? key.area })}</Link></p> : null}
        </section>
      </main>
    );
  }

  return { generateMetadata, Page };
}

/** Every area of the brokerage, with how many live homes match this purpose (and the page's type). */
function areaOptions(all: { slug: string; name: string }[], facets: Facets | null, k: SearchKey, f: Filters): Option[] {
  const counts = new Map<string, number>();
  for (const r of facets?.byArea ?? []) if (r.purpose === k.purpose) counts.set(r.area, (counts.get(r.area) ?? 0) + r.count);
  return all
    .map((a) => ({ value: a.slug, label: a.name, count: counts.get(a.slug) ?? 0 }))
    .filter((a) => a.count || f.areas.includes(a.value))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function typeOptions(facets: Facets | null, k: SearchKey, f: Filters, i: I18n): Option[] {
  const counts = new Map<string, number>();
  for (const r of facets?.byType ?? []) if (r.purpose === k.purpose) counts.set(r.type, (counts.get(r.type) ?? 0) + r.count);
  return PROPERTY_TYPES.filter((t) => counts.get(t) || f.types.includes(t)).map((t) => ({ value: t, label: typeText(typeSlug(t), i), count: counts.get(t) ?? 0 }));
}

function amenityOptions(options: SearchOptions | null, f: Filters, i: I18n): Option[] {
  const out: Option[] = (options?.amenities ?? []).map((a) => ({ value: a.name, label: i.t(a.name), count: a.count }));
  const known = new Set(out.map((o) => o.value.toLowerCase()));
  for (const a of f.amenities) if (!known.has(a.toLowerCase())) out.push({ value: a, label: i.t(a) });
  return out;
}

function countFor(facets: Facets | null, k: SearchKey) {
  if (!facets) return 0;
  if (k.area) return facets.byArea.filter((r) => r.purpose === k.purpose && r.area === k.area && (!k.type || r.type === k.type)).reduce((n, r) => n + r.count, 0);
  return facets.byType.filter((r) => r.purpose === k.purpose && (!k.type || r.type === k.type)).reduce((n, r) => n + r.count, 0);
}

/** Popular communities and property types for this search, with counts: the links search engines follow. */
async function SideLinks({ facets, k }: { facets: Facets | null; k: SearchKey }) {
  if (!facets) return null;
  const i = await getI18n();
  const { t: tr } = i;
  const areaCounts = new Map<string, { name: string; count: number }>();
  for (const r of facets.byArea) {
    if (r.purpose !== k.purpose || (k.type && r.type !== k.type)) continue;
    const cur = areaCounts.get(r.area) ?? { name: r.areaName, count: 0 };
    cur.count += r.count;
    areaCounts.set(r.area, cur);
  }
  const typeCounts = new Map<string, number>();
  const rows = k.area ? facets.byArea.filter((r) => r.purpose === k.purpose && r.area === k.area) : facets.byType.filter((r) => r.purpose === k.purpose);
  for (const r of rows) typeCounts.set(r.type, (typeCounts.get(r.type) ?? 0) + r.count);
  const areas = [...areaCounts.entries()].sort((a, b) => b[1].count - a[1].count).slice(0, 10);
  const types = PROPERTY_TYPES.filter((t) => typeCounts.get(t));
  return (
    <aside aria-label={tr('Popular searches')}>
      {areas.length ? (
        <div>
          <p className="label">{tr('Popular communities')}</p>
          <nav className="side-list">
            {areas.map(([slug, a]) => <Link key={slug} href={searchPath({ purpose: k.purpose, type: k.type, area: slug })}>{a.name}<span>{a.count}</span></Link>)}
          </nav>
        </div>
      ) : null}
      {types.length ? (
        <div>
          <p className="label">{tr('Property types')}</p>
          <nav className="side-list">
            {types.map((t) => <Link key={t} href={searchPath({ purpose: k.purpose, type: t, area: k.area })}>{typeText(typeSlug(t), i)}<span>{typeCounts.get(t)}</span></Link>)}
          </nav>
        </div>
      ) : null}
    </aside>
  );
}

