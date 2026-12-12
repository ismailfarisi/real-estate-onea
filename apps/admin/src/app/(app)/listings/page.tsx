import Link from 'next/link';
import { LISTING_STATUSES, PURPOSES } from '@re/shared';
import { Empty, PageHead, Pager, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { label, money, when } from '@/lib/format';
import { can, getSession } from '@/lib/session';

interface Row { id: string; reference: string; title: string; purpose: string; price: string | null; bedrooms: number | null; community: string | null; status: string; agentName: string | null; areaName: string | null; images: string[]; portals: Record<string, boolean>; updatedAt: string }

export const metadata = { title: 'Listings' };

export default async function ListingsPage({ searchParams }: { searchParams: Promise<{ status?: string; purpose?: string; q?: string; mine?: string; page?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const page = Number(sp.page ?? 1) || 1;
  const res = await api<{ items: Row[]; total: number; page: number; pageSize: number }>('/listings', { query: { ...sp, page, pageSize: 50 } });
  const qs = (p: number) => `/listings?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)), page: String(p) })}`;

  return (
    <>
      <PageHead title="Listings" intro="Every listing has an agent. Drafts go to an admin for approval before they appear on the website and the portals.">
        {can(session, 'listings.create') ? <Link className="btn primary" href="/listings/new">New listing</Link> : null}
      </PageHead>
      <form className="filters" method="get">
        <input type="search" name="q" placeholder="Title, reference or building" defaultValue={sp.q} aria-label="Search listings" />
        <select name="status" defaultValue={sp.status ?? ''} aria-label="Status">
          <option value="">Any status</option>
          {LISTING_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
        <select name="purpose" defaultValue={sp.purpose ?? ''} aria-label="For">
          <option value="">Sale, rent or off-plan</option>
          {PURPOSES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
        </select>
        <label className="check"><input type="checkbox" name="mine" value="true" defaultChecked={sp.mine === 'true'} /> Only mine</label>
        <button className="btn" type="submit">Filter</button>
      </form>
      <div className="table-wrap">
        {res.items.length === 0 ? (
          <Empty title="No listings here yet">Start a draft with the details you have. An admin adds the contract and permit and approves it.</Empty>
        ) : (
          <table>
            <thead><tr><th>Listing</th><th>Status</th><th className="num">Price</th><th>Agent</th><th>Portals</th><th>Updated</th></tr></thead>
            <tbody>
              {res.items.map((l) => (
                <tr key={l.id}>
                  <td><Link href={`/listings/${l.id}`}>{l.title}</Link><span className="sub">{l.reference} · {l.areaName ?? l.community ?? 'No area'}</span></td>
                  <td><Status value={l.status} /></td>
                  <td className="num">{money(l.price)}<span className="sub">{label(l.purpose)}</span></td>
                  <td>{l.agentName}</td>
                  <td className="muted">{[l.portals?.propertyFinder && 'PF', l.portals?.bayut && 'Bayut', l.portals?.dubizzle && 'Dubizzle'].filter(Boolean).join(', ') || '—'}</td>
                  <td className="muted">{when(l.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Pager page={res.page} pageSize={res.pageSize} total={res.total} href={qs} />
    </>
  );
}
