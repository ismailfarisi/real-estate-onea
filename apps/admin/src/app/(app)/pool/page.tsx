import { PURPOSES } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, PageHead, Pager } from '@/components/ui';
import { api } from '@/lib/api';
import { label, when, sourceLabel } from '@/lib/format';
import { claimLead } from './actions';
import { requirePermission } from '@/lib/session';

interface PoolRow { id: string; name: string; source: string; sourceDetail: string | null; purpose: string | null; message: string | null; createdAt: string }
interface Pool { items: PoolRow[]; total: number; page: number; pageSize: number; claimedToday: number; dailyCap: number }

export const metadata = { title: 'Lead pool' };

export default async function PoolPage({ searchParams }: { searchParams: Promise<{ purpose?: string; page?: string }> }) {
  await requirePermission('pool.claim');
  const sp = await searchParams;
  const page = Number(sp.page ?? 1) || 1;
  const pool = await api<Pool>('/pool', { query: { purpose: sp.purpose, page, pageSize: 50 } });
  const left = Math.max(0, pool.dailyCap - pool.claimedToday);

  return (
    <>
      <PageHead
        title="Lead pool"
        intro="Leads nobody holds yet. Claim one and it’s yours; contact details show once you do. Leads that aren’t worked come back here after a while."
      >
        <span className={`chip ${left ? 'brand' : 'warn'}`}>
          {left ? `${left} of ${pool.dailyCap} claims left today` : `You’ve used all ${pool.dailyCap} claims for today`}
        </span>
      </PageHead>

      <form className="filters" method="get">
        <select name="purpose" defaultValue={sp.purpose ?? ''} aria-label="Looking to">
          <option value="">Buying, renting or off-plan</option>
          {PURPOSES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
        </select>
        <button className="btn" type="submit">Filter</button>
      </form>

      <div className="table-wrap">
        {pool.items.length === 0 ? (
          <Empty title="The pool is empty">When someone imports a list or a lead isn’t worked in time, it lands here for any agent to claim.</Empty>
        ) : (
          <table>
            <thead><tr><th>Lead</th><th>Looking to</th><th>From</th><th>Added</th><th /></tr></thead>
            <tbody>
              {pool.items.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}{l.message ? <span className="sub">{l.message.slice(0, 90)}</span> : null}</td>
                  <td>{label(l.purpose)}</td>
                  <td>{sourceLabel(l.source)}{l.sourceDetail ? <span className="sub">{l.sourceDetail}</span> : null}</td>
                  <td className="muted">{when(l.createdAt)}</td>
                  <td className="num">
                    <ActionForm action={claimLead} className="">
                      <input type="hidden" name="leadId" value={l.id} />
                      <Submit small variant="plain">Claim</Submit>
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <Pager page={pool.page} pageSize={pool.pageSize} total={pool.total} href={(p) => `/pool?${new URLSearchParams({ ...(sp.purpose ? { purpose: sp.purpose } : {}), page: String(p) })}`} />
    </>
  );
}
