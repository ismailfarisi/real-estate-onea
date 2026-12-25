import { UNIT_STATES } from '@re/shared';
import Link from 'next/link';
import { Empty, PageHead, Pager } from '@/components/ui';
import { api } from '@/lib/api';
import { count, day, label, money } from '@/lib/format';
import { requirePermission } from '@/lib/session';
import { InventoryTabs, type SourceRow, UNIT_WORDS } from '../tabs';

export const metadata = { title: 'Units' };

interface UnitItem { id: string; code: string; building: string | null; type: string | null; bedrooms: number | null; sizeSqft: number | null; price: number | null; floor: string | null; view: string | null; state: string; confirmedAt: string; listingId: string | null; source: string; stale: boolean }
type Query = { sourceId?: string; state?: string; bedrooms?: string; priceMax?: string; q?: string; page?: string };

export default async function UnitsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const session = await requirePermission('listings.read');
  const sp = await searchParams;
  const page = Math.max(Number(sp.page) || 1, 1);
  const state = sp.state === 'all' ? undefined : (UNIT_STATES as readonly string[]).includes(sp.state ?? '') ? sp.state : 'available';
  const [res, sources] = await Promise.all([
    api<{ items: UnitItem[]; total: number; page: number; pageSize: number }>('/inventory/units', { query: { sourceId: sp.sourceId || undefined, q: sp.q || undefined, bedrooms: sp.bedrooms || undefined, priceMax: sp.priceMax?.replace(/,/g, '') || undefined, state, page, pageSize: 50 } }),
    api<SourceRow[]>('/inventory/sources'),
  ]);
  const href = (p: number) => `/inventory/units?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)), page: String(p) } as Record<string, string>)}`;
  return (
    <>
      <PageHead title="Units" intro="Every unit from the developers’ approved lists, with the date its price was last checked." />
      <InventoryTabs on="units" session={session} />
      <form className="filters" method="get">
        <input type="search" name="q" placeholder="Unit, building or view" defaultValue={sp.q} aria-label="Search units" />
        <select name="sourceId" defaultValue={sp.sourceId ?? ''} aria-label="Project"><option value="">Every project</option>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select name="state" defaultValue={sp.state ?? 'available'} aria-label="State">{UNIT_STATES.map((s) => <option key={s} value={s}>{UNIT_WORDS[s].text}</option>)}<option value="all">Any state</option></select>
        <select name="bedrooms" defaultValue={sp.bedrooms ?? ''} aria-label="Bedrooms"><option value="">Any bedrooms</option><option value="0">Studio</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} bed</option>)}</select>
        <input name="priceMax" inputMode="numeric" placeholder="Up to AED" defaultValue={sp.priceMax} aria-label="Highest price" />
        <button className="btn" type="submit">Filter</button>
      </form>
      {res.items.length ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Unit</th><th>Project</th><th>Home</th><th className="num">Price</th><th className="num">Per sq ft</th><th>State</th><th>Checked</th></tr></thead>
            <tbody>
              {res.items.map((u) => (
                <tr key={u.id}>
                  <td><Link href={`/inventory/units/${u.id}`}>{u.code}</Link>{u.building ? <span className="muted"> {u.building}</span> : null}</td>
                  <td>{u.source}</td>
                  <td>{[u.type ? label(u.type) : null, u.bedrooms === null ? null : u.bedrooms === 0 ? 'studio' : `${u.bedrooms} bed`, u.sizeSqft ? `${count(u.sizeSqft)} sq ft` : null, u.floor ? `floor ${u.floor}` : null, u.view].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="num">{money(u.price)}</td>
                  <td className="num">{u.price && u.sizeSqft ? count(Math.round(u.price / u.sizeSqft)) : '—'}</td>
                  <td><span className={`chip ${UNIT_WORDS[u.state]?.tone ?? ''}`}>{UNIT_WORDS[u.state]?.text}</span>{u.listingId ? <> <Link className="chip brand" href={`/listings/${u.listingId}`}>Listed</Link></> : null}</td>
                  <td>{day(u.confirmedAt)}{u.stale && u.state === 'available' ? <> <span className="chip warn">Ask the developer</span></> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="table-wrap"><Empty title="No units match">Units show here once a developer’s price list is approved.</Empty></div>}
      <Pager page={res.page} pageSize={res.pageSize} total={res.total} href={href} />
    </>
  );
}
