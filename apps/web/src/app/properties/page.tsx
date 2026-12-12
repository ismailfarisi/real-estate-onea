import Link from 'next/link';
import type { Metadata } from 'next';
import { PROPERTY_TYPES, PURPOSES } from '@re/shared';
import { Homes } from '@/components/home-card';
import { getSite, pub, type Card } from '@/lib/api';
import { PURPOSE_TEXT, typeText } from '@/lib/format';

type Q = { purpose?: string; type?: string; beds?: string; minPrice?: string; maxPrice?: string; area?: string; q?: string; sort?: string; page?: string };

export async function generateMetadata({ searchParams }: { searchParams: Promise<Q> }): Promise<Metadata> {
  const { purpose } = await searchParams;
  return { title: purpose === 'rent' ? 'Homes for rent' : purpose === 'off_plan' ? 'Off-plan homes' : purpose === 'sale' ? 'Homes for sale' : 'Find a home' };
}

export default async function PropertiesPage({ searchParams }: { searchParams: Promise<Q> }) {
  const sp = await searchParams;
  const page = Number(sp.page ?? 1) || 1;
  const [res, site] = await Promise.all([pub<{ items: Card[]; total: number; page: number; pageSize: number }>('/listings', { ...sp, page, pageSize: 24 }), getSite()]);
  const areas = site?.areas ?? [];
  const pages = res ? Math.ceil(res.total / res.pageSize) : 1;
  const link = (p: number) => `/properties?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)), page: String(p) })}`;
  const heading = sp.purpose ? `${PURPOSE_TEXT[sp.purpose] ?? 'Homes'} in Dubai` : 'Homes in Dubai';

  return (
    <main className="wrap">
      <header className="page-top">
        <h1 className="display">{heading}</h1>
      </header>
      <form className="filters" method="get" role="search">
        <label>Looking to<select name="purpose" defaultValue={sp.purpose ?? ''}><option value="">Any</option>{PURPOSES.map((p) => <option key={p} value={p}>{PURPOSE_TEXT[p]}</option>)}</select></label>
        <label>Area<select name="area" defaultValue={sp.area ?? ''}><option value="">Anywhere</option>{areas.map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}</select></label>
        <label>Type<select name="type" defaultValue={sp.type ?? ''}><option value="">Any</option>{PROPERTY_TYPES.map((t) => <option key={t} value={t}>{typeText(t)}</option>)}</select></label>
        <label>Bedrooms<select name="beds" defaultValue={sp.beds ?? ''}><option value="">Any</option>{[1, 2, 3, 4, 5].map((b) => <option key={b} value={b}>{b}+</option>)}</select></label>
        <label>Max price (AED)<input name="maxPrice" inputMode="numeric" defaultValue={sp.maxPrice} placeholder="No limit" /></label>
        <label>Search<input name="q" defaultValue={sp.q} placeholder="Building or community" /></label>
        <label>Sort<select name="sort" defaultValue={sp.sort ?? 'newest'}><option value="newest">Newest</option><option value="price_asc">Lowest price</option><option value="price_desc">Highest price</option></select></label>
        <button className="button" type="submit">Show homes</button>
      </form>

      {res && res.items.length ? (
        <>
          <p className="results-count">{res.total} {res.total === 1 ? 'home' : 'homes'}</p>
          <Homes items={res.items} />
          {pages > 1 ? (
            <nav className="pages" aria-label="Pages">
              {page > 1 ? <Link className="button" href={link(page - 1)}>Previous</Link> : null}
              {page < pages ? <Link className="button" href={link(page + 1)}>More homes</Link> : null}
            </nav>
          ) : null}
        </>
      ) : (
        <div className="empty">
          <h2 className="display" style={{ fontSize: 'var(--display-3)' }}>Nothing matches yet</h2>
          <p>Try a wider area or a higher budget. Or tell us what you need and we’ll call you when it comes up. <Link href="/contact">Get in touch</Link></p>
        </div>
      )}
      <div style={{ height: 'var(--space-4xl)' }} />
    </main>
  );
}
