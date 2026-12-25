import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DEFAULT_LANG } from '@re/shared';
import { Reasons } from '@/components/assistant';
import { DescribeBox } from '@/components/describe-box';
import { digits, HomeCard } from '@/components/home-card';
import Link from '@/components/link';
import { type Found, assistant } from '@/lib/assistant';
import type { SearchResult } from '@/lib/api';
import { filtersHref } from '@/lib/filters';
import { getBrand, getI18n, pub } from '@/lib/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  const { t, href } = await getI18n();
  return { title: t('Describe the home you want'), robots: { index: false, follow: false }, alternates: { canonical: href('/find') } };
}

/** The described search: what we understood, the homes that fit, and what is different about the near ones. */
export default async function FindPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const i = await getI18n();
  const { t } = i;
  const { site, h, headlines } = await getBrand();
  if (!site?.assistant?.search) notFound();
  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : (raw ?? '')).trim().slice(0, 300);
  let found: Found | null = null;
  let problem = '';
  if (q.length >= 2) {
    const res = await assistant('/search', { body: { q, ...(i.lang === DEFAULT_LANG ? {} : { lang: i.lang }) } }).catch(() => null);
    if (res?.ok) found = (await res.json()) as Found;
    else problem = res?.status === 429 ? t('That was a lot of searches at once. Please wait a minute and try again.') : t('We couldn’t search just now. Please use the filters instead.');
  }
  // The cards themselves come from the ordinary search, so they look and read the same everywhere.
  const cards = found?.homes.length ? ((await pub<SearchResult>('/listings', { slugs: found.homes.map((x) => x.slug).join(','), pageSize: 48 }))?.items ?? []) : [];
  const n = found?.needs;
  const all = n && filtersHref(n.purpose ?? (found?.assumed === 'rent' ? 'rent' : 'sale'), { areas: n.areas ?? [], types: n.types ?? [], minBeds: n.minBeds, maxBeds: n.maxBeds, minPrice: n.budgetMin, maxPrice: n.budgetMax, furnished: [], amenities: n.mustHave ?? [] });
  return (
    <main className="wrap">
      <section className="band tight">
        <div className="band-head"><div><p className="eyebrow">{headlines === 'statement' ? '01 · ' : ''}{t('Search')}</p><h1 className="display sm">{h('Describe the home you want')}</h1></div></div>
        <DescribeBox value={q} />
        {problem ? <p className="note err" role="alert">{problem}</p> : null}
        {found && !found.understood ? <p className="note" role="status">{t('We couldn’t tell what to look for. Try an area, a budget or a number of bedrooms.')}</p> : null}
        {found?.understood ? (
          <>
            <p className="found" role="status">
              <span>{t('Looking for:')} <b>{found.says}</b>.</span>{' '}
              {found.exactTotal ? i.tn(found.exactTotal, '{n} home fits exactly.', '{n} homes fit exactly.') : found.homes.length ? t('Nothing fits exactly, so these are the closest.') : t('We have nothing close to that on the site at the moment.')}{' '}
              <Link className="text-link" href={all!}>{t('Change this with filters')}</Link>
            </p>
            {found.assumed ? (
              <p className="muted">
                {found.assumed === 'buy' ? t('You didn’t say buy or rent, so we took your budget as a price to buy.') : t('You didn’t say buy or rent, so we took your budget as a year’s rent.')}{' '}
                <Link className="text-link" href={`/find?q=${encodeURIComponent(`${found.assumed === 'buy' ? t('To rent') : t('To buy')}: ${q}`.slice(0, 300))}`}>{found.assumed === 'buy' ? t('Show homes to rent') : t('Show homes to buy')}</Link>
              </p>
            ) : null}
            <div className="cards">
              {found.homes.map((x, k) => {
                const c = cards.find((y) => y.id === x.id);
                return c ? <div key={x.id} className="found-home"><HomeCard h={c} priority={k < 3} phone={site.profile.phone} whatsapp={digits(site.profile.whatsapp)} i={i} /><Reasons why={x.why} but={x.but} /></div> : null;
              })}
            </div>
            <p className="muted">{t('Matched automatically against the homes on our site today.')}</p>
          </>
        ) : null}
      </section>
    </main>
  );
}
