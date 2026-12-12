import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PROPERTY_TYPES } from '@re/shared';
import { Homes, digits } from '@/components/home-card';
import { ListIcon, MapIcon } from '@/components/icons';
import { SlippyMap, type MapPin } from '@/components/map';
import { getFacets, getSite, pub, type Facets, type SearchResult } from '@/lib/api';
import { typeText } from '@/lib/format';
import { mapConfig, pinFor } from '@/lib/map';
import { abs, breadcrumbLd, jsonLd, parseSearchPath, searchHeading, searchPath, typeSlug, type Purpose, type SearchKey } from '@/lib/seo';

type Params = Promise<{ slug?: string[] }>;
type Q = Promise<{ beds?: string; minPrice?: string; maxPrice?: string; q?: string; sort?: string; page?: string; view?: string }>;
const FILTER_KEYS = ['beds', 'minPrice', 'maxPrice', 'q', 'sort'] as const;
const PAGE_SIZE = 24;

async function resolve(purposeSeg: string, params: Params) {
  const { slug = [] } = await params;
  const [site, facets] = await Promise.all([getSite(), getFacets()]);
  const areas = site?.areas ?? [];
  const key = parseSearchPath(purposeSeg, slug, areas.map((a) => a.slug));
  if (!key) notFound();
  const areaName = areas.find((a) => a.slug === key.area)?.name;
  return { key, site, facets, areaName };
}

const clean = (v?: string) => (v && /^\d{1,11}$/.test(v.replace(/[,\s]/g, '')) ? v.replace(/[,\s]/g, '') : undefined);

/** Search pages: /buy, /buy/villas, /buy/dubai-marina, /buy/apartments/dubai-marina (and the same for /rent, /off-plan). */
export function searchRoute(purposeSeg: 'buy' | 'rent' | 'off-plan') {
  async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Q }): Promise<Metadata> {
    const { key, areaName, facets } = await resolve(purposeSeg, params);
    const sp = await searchParams;
    const heading = searchHeading(key, areaName);
    const n = countFor(facets, key);
    const filtered = FILTER_KEYS.some((k) => sp[k]) || (sp.page && sp.page !== '1') || sp.view === 'map';
    const path = searchPath(key);
    return {
      title: heading,
      description: `${n ? `${n} ` : ''}${heading.toLowerCase().replace(/^./, (c) => c.toUpperCase())}, checked and listed by our advisors. Prices, photos, floor plans and maps.`,
      alternates: { canonical: path },
      // Filtered and paged views point search engines back to the clean page.
      robots: filtered ? { index: false, follow: true } : undefined,
      openGraph: { title: heading, url: abs(path) },
    };
  }

  async function Page({ params, searchParams }: { params: Params; searchParams: Q }) {
    const { key, site, facets, areaName } = await resolve(purposeSeg, params);
    const sp = await searchParams;
    const page = Math.max(1, Math.min(500, Number(sp.page) || 1));
    const view = sp.view === 'map' ? 'map' : 'list';
    const sort = ['newest', 'price_asc', 'price_desc'].includes(sp.sort ?? '') ? sp.sort : undefined;
    const beds = sp.beds && /^[0-9]$/.test(sp.beds) ? sp.beds : undefined;
    const filters = { beds, minPrice: clean(sp.minPrice), maxPrice: clean(sp.maxPrice), q: sp.q?.trim().slice(0, 100) || undefined, sort };
    const res = await pub<SearchResult>('/listings', { purpose: key.purpose, type: key.type, area: key.area, ...filters, page, pageSize: view === 'map' ? 48 : PAGE_SIZE });
    const heading = searchHeading(key, areaName);
    const path = searchPath(key);
    const p = site?.profile ?? {};
    const wa = digits(p.whatsapp);
    const pages = res ? Math.max(1, Math.ceil(res.total / res.pageSize)) : 1;

    const qs = (over: Record<string, string | undefined>) => {
      const u = new URLSearchParams();
      for (const [k, v] of Object.entries({ ...filters, view: view === 'map' ? 'map' : undefined, ...over })) if (v) u.set(k, v);
      const s = u.toString();
      return s ? `?${s}` : '';
    };

    const crumbs = [{ name: 'Home', path: '/' }, { name: key.purpose === 'sale' ? 'Buy' : key.purpose === 'rent' ? 'Rent' : 'Off-plan', path: `/${purposeSeg}` }];
    if (key.type) crumbs.push({ name: typeText(typeSlug(key.type)), path: searchPath({ purpose: key.purpose, type: key.type }) });
    if (key.area) crumbs.push({ name: areaName ?? key.area, path });

    const cfg = mapConfig();
    const pins: MapPin[] = (res?.items ?? []).flatMap((c) => { const p = pinFor(c); return p ? [p] : []; });

    return (
      <main className="wrap">
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(crumbs))} />
        {res?.items.length ? (
          <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
            '@context': 'https://schema.org', '@type': 'ItemList', name: heading, numberOfItems: res.total,
            itemListElement: res.items.map((h, i) => ({ '@type': 'ListItem', position: (page - 1) * res.pageSize + i + 1, url: abs(`/properties/${h.slug}`), name: h.title })),
          })} />
        ) : null}

        <div className="search-top">
          <ol className="crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => <li key={c.path}>{i < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : <span aria-current="page">{c.name}</span>}</li>)}
          </ol>
          <h1 className="display">{heading}.</h1>
          <nav className="purpose-pills" aria-label="Buy, rent or off-plan">
            {(['sale', 'rent', 'off_plan'] as Purpose[]).map((pp) => (
              <Link key={pp} href={searchPath({ ...key, purpose: pp })} aria-current={pp === key.purpose ? 'page' : undefined}>{pp === 'sale' ? 'Buy' : pp === 'rent' ? 'Rent' : 'Off-plan'}</Link>
            ))}
          </nav>
        </div>

        <form className="filters" method="get" action={path} role="search" aria-label="Filter results">
          {view === 'map' ? <input type="hidden" name="view" value="map" /> : null}
          <label className="field"><span>Keyword</span><input name="q" defaultValue={filters.q} placeholder="Building or community" maxLength={100} /></label>
          <label className="field"><span>Bedrooms</span><select name="beds" defaultValue={beds ?? ''}><option value="">Any</option><option value="0">Studio+</option>{[1, 2, 3, 4, 5].map((b) => <option key={b} value={b}>{b}+</option>)}</select></label>
          <label className="field"><span>Min price (AED)</span><input name="minPrice" inputMode="numeric" pattern="[0-9,\s]*" maxLength={14} defaultValue={filters.minPrice} placeholder="Any" /></label>
          <label className="field"><span>Max price (AED)</span><input name="maxPrice" inputMode="numeric" pattern="[0-9,\s]*" maxLength={14} defaultValue={filters.maxPrice} placeholder="Any" /></label>
          <label className="field"><span>Sort</span><select name="sort" defaultValue={sort ?? 'newest'}><option value="newest">Newest</option><option value="price_asc">Lowest price</option><option value="price_desc">Highest price</option></select></label>
          <button className="btn" type="submit">Update</button>
        </form>

        <div className="results-bar">
          <p><b>{res?.total ?? 0}</b> {res?.total === 1 ? 'property' : 'properties'}</p>
          <nav className="view-switch" aria-label="View">
            <Link href={`${path}${qs({ view: undefined, page: undefined })}`} aria-current={view === 'list' ? 'true' : undefined}><ListIcon />List</Link>
            <Link href={`${path}${qs({ view: 'map', page: undefined })}`} aria-current={view === 'map' ? 'true' : undefined}><MapIcon />Map</Link>
          </nav>
        </div>

        {res && res.items.length ? (
          view === 'map' ? (
            <div className="map-split">
              <SlippyMap pins={pins} tileUrl={cfg.tileUrl} attribution={cfg.attribution} label={`Map of ${heading}`} />
              <Homes items={res.items} phone={p.phone} whatsapp={wa} />
            </div>
          ) : (
            <div className="search-layout">
              <div>
                <Homes items={res.items} phone={p.phone} whatsapp={wa} />
                {pages > 1 ? (
                  <nav className="pager" aria-label="Pages">
                    {page > 1 ? <Link href={`${path}${qs({ page: page - 1 > 1 ? String(page - 1) : undefined })}`} rel="prev">Previous</Link> : null}
                    <span>Page {page} of {pages}</span>
                    {page < pages ? <Link href={`${path}${qs({ page: String(page + 1) })}`} rel="next">Next</Link> : null}
                  </nav>
                ) : null}
              </div>
              <SideLinks facets={facets} k={key} />
            </div>
          )
        ) : (
          <div className="empty">
            <h2 className="display sm">Nothing Matches Yet.</h2>
            <p>Try a wider area or a different budget. Or tell us what you need and we’ll call you when it comes up.</p>
            <p><Link className="btn arrow" href="/contact">Speak to an Advisor</Link></p>
          </div>
        )}

        <section className="seo-copy">
          <h2 className="display sm">About {heading}.</h2>
          <p>
            {key.area ? `${areaName} is one of the communities our advisors cover every day. ` : 'Our advisors cover Dubai’s main communities every day. '}
            Every {key.purpose === 'rent' ? 'rental' : 'listing'} here is checked before it goes live, with its permit shown on the page.
            {key.purpose === 'off_plan' ? ' For new launches, ask us for the payment plan and the developer’s track record before you commit.' : ' Ask us for recent prices in the building before you make an offer.'}
          </p>
          {key.area ? <p><Link className="text-link" href={`/areas/${key.area}`}>Read the {areaName} area guide</Link></p> : null}
        </section>
      </main>
    );
  }

  return { generateMetadata, Page };
}

function countFor(facets: Facets | null, k: SearchKey) {
  if (!facets) return 0;
  if (k.area) return facets.byArea.filter((r) => r.purpose === k.purpose && r.area === k.area && (!k.type || r.type === k.type)).reduce((n, r) => n + r.count, 0);
  return facets.byType.filter((r) => r.purpose === k.purpose && (!k.type || r.type === k.type)).reduce((n, r) => n + r.count, 0);
}

/** Popular communities and property types for this search, with counts: the links search engines follow. */
function SideLinks({ facets, k }: { facets: Facets | null; k: SearchKey }) {
  if (!facets) return null;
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
    <aside aria-label="Popular searches">
      {areas.length ? (
        <div>
          <p className="label">Popular communities</p>
          <nav className="side-list">
            {areas.map(([slug, a]) => <Link key={slug} href={searchPath({ purpose: k.purpose, type: k.type, area: slug })}>{a.name}<span>{a.count}</span></Link>)}
          </nav>
        </div>
      ) : null}
      {types.length ? (
        <div>
          <p className="label">Property types</p>
          <nav className="side-list">
            {types.map((t) => <Link key={t} href={searchPath({ purpose: k.purpose, type: t, area: k.area })}>{typeText(typeSlug(t))}<span>{typeCounts.get(t)}</span></Link>)}
          </nav>
        </div>
      ) : null}
    </aside>
  );
}

