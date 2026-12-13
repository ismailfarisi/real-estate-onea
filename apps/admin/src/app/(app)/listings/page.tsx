import Link from 'next/link';
import { LISTING_STATUSES, PURPOSES } from '@re/shared';
import { Empty, PageHead, Pager } from '@/components/ui';
import { api } from '@/lib/api';
import { getAgents, getAreas } from '@/lib/data';
import { label } from '@/lib/format';
import { can, getSession } from '@/lib/session';
import { ListingTable, type ListingRow } from './table';

export const metadata = { title: 'Listings' };

export default async function ListingsPage({ searchParams }: { searchParams: Promise<{ status?: string; purpose?: string; q?: string; mine?: string; agentId?: string; areaId?: string; page?: string }> }) {
  const sp = await searchParams;
  const session = await getSession();
  const page = Number(sp.page ?? 1) || 1;
  const [res, agents, areas] = await Promise.all([
    api<{ items: ListingRow[]; total: number; page: number; pageSize: number }>('/listings', { query: { ...sp, page, pageSize: 50 } }),
    getAgents(),
    getAreas(),
  ]);
  const seesOthers = session.grants['listings.update'] === 'team' || session.grants['listings.update'] === 'all';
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
        {seesOthers ? (
          <select name="agentId" defaultValue={sp.agentId ?? ''} aria-label="Agent">
            <option value="">Any agent</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        ) : null}
        <select name="areaId" defaultValue={sp.areaId ?? ''} aria-label="Area">
          <option value="">Any area</option>
          {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <label className="check"><input type="checkbox" name="mine" value="true" defaultChecked={sp.mine === 'true'} /> Only mine</label>
        <button className="btn" type="submit">Filter</button>
      </form>
      {res.items.length === 0 ? (
        <div className="table-wrap">
          <Empty title="No listings here yet">Start a draft with the details you have. An admin adds the contract and permit and approves it.</Empty>
        </div>
      ) : (
        <ListingTable items={res.items} agents={agents} canApprove={can(session, 'listings.approve')} canReassign={seesOthers} />
      )}
      <Pager page={res.page} pageSize={res.pageSize} total={res.total} href={qs} />
    </>
  );
}
