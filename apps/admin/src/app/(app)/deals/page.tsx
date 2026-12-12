import Link from 'next/link';
import { DEAL_STATUSES, LIMITS, PURPOSES } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { getAgents } from '@/lib/data';
import { day, label, money } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { createDeal, saveSplits, setPayout, updateDeal } from './actions';

interface Split { id: string; agentId: string; agentName: string; sharePercent: string; agentRatePercent: string; payoutAmount: string; payoutStatus: string }
interface Deal { id: string; leadId: string | null; leadName: string | null; listingRef: string | null; purpose: string; value: string; commissionTotal: string; status: string; createdAt: string; closedAt: string | null; splits: Split[] }

export const metadata = { title: 'Deals' };

export default async function DealsPage({ searchParams }: { searchParams: Promise<{ leadId?: string }> }) {
  const { leadId } = await searchParams;
  const session = await requirePermission('deals.read');
  const manage = can(session, 'deals.manage');
  const [deals, agents, openLeads] = await Promise.all([
    api<Deal[]>('/deals'),
    getAgents(),
    manage ? api<{ items: { id: string; name: string; agentName: string | null }[] }>('/leads', { query: { category: 'open', pageSize: 200 } }) : Promise.resolve({ items: [] }),
  ]);
  // Coming from the board after a lead was won: that lead is no longer open, so add it to the choices.
  if (manage && leadId && /^[0-9a-f-]{36}$/i.test(leadId) && !openLeads.items.some((l) => l.id === leadId)) {
    const won = await api<{ id: string; name: string; agent: { name: string } | null }>(`/leads/${leadId}`).catch(() => null);
    if (won) openLeads.items.unshift({ id: won.id, name: won.name, agentName: won.agent?.name ?? null });
  }

  return (
    <>
      <PageHead title="Deals" intro="Won leads become deals. Commission is split between agents, and each agent’s payout is tracked until it’s paid." />
      {deals.length === 0 ? (
        <div className="table-wrap"><Empty title="No deals yet">Record a deal when a lead agrees terms. The lead is marked as won and the commission is worked out for you.</Empty></div>
      ) : (
        deals.map((d) => {
          const paidAny = d.splits.some((s) => s.payoutStatus !== 'pending');
          return (
            <section key={d.id} className="panel">
              <div className="page-head" style={{ marginBottom: 'var(--space-md)' }}>
                <div>
                  <h3 style={{ marginBottom: 0, fontSize: 'var(--text-md)' }}>
                    {d.leadId ? <Link href={`/leads/${d.leadId}`}>{d.leadName}</Link> : 'Deal'} · {label(d.purpose)} at {money(d.value)}
                  </h3>
                  <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>
                    Commission {money(d.commissionTotal)} · opened {day(d.createdAt)}{d.closedAt ? ` · closed ${day(d.closedAt)}` : ''}{d.listingRef ? ` · ${d.listingRef}` : ''}
                  </p>
                </div>
                <div className="actions">
                  <Status value={d.status} />
                  {manage ? (
                    <ActionForm action={updateDeal} className="actions">
                      <input type="hidden" name="id" value={d.id} />
                      <select name="status" defaultValue={d.status} aria-label="Deal status" style={{ width: 'auto' }}>
                        {DEAL_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
                      </select>
                      <Submit small variant="plain">Update</Submit>
                    </ActionForm>
                  ) : null}
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Agent</th><th className="num">Share of deal</th><th className="num">Agent’s rate</th><th className="num">Payout</th><th>Status</th></tr></thead>
                  <tbody>
                    {d.splits.map((s) => (
                      <tr key={s.id}>
                        <td>{s.agentName}</td>
                        <td className="num">{Number(s.sharePercent)}%</td>
                        <td className="num">{Number(s.agentRatePercent)}%</td>
                        <td className="num">{money(s.payoutAmount)}</td>
                        <td>
                          {can(session, 'deals.payout') && d.status === 'completed' ? (
                            <ActionForm action={setPayout} className="actions">
                              <input type="hidden" name="splitId" value={s.id} />
                              <select name="status" defaultValue={s.payoutStatus} aria-label="Payout status" style={{ width: 'auto' }}>
                                <option value="pending">Pending</option><option value="approved">Approved</option><option value="paid">Paid</option>
                              </select>
                              <Submit small variant="plain">Save</Submit>
                            </ActionForm>
                          ) : (
                            <Status value={s.payoutStatus} />
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {manage && !paidAny ? (
                <details className="disclose" style={{ marginTop: 'var(--space-md)' }}>
                  <summary>Change the split</summary>
                  <ActionForm action={saveSplits} className="form">
                    <input type="hidden" name="id" value={d.id} />
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="form cols">
                        <Field label={i ? `Agent ${i + 1}` : 'Agent'}>
                          <select name={`agent${i}`} defaultValue={d.splits[i]?.agentId ?? ''}><option value="">—</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                        </Field>
                        <Field label="Share of deal (%)"><input name={`share${i}`} type="number" step="0.01" min={0} max={100} defaultValue={d.splits[i] ? Number(d.splits[i].sharePercent) : ''} /></Field>
                        <Field label="Agent’s rate (%)" hint="Empty uses the brokerage default."><input name={`rate${i}`} type="number" step="0.01" min={0} max={100} defaultValue={d.splits[i] ? Number(d.splits[i].agentRatePercent) : ''} /></Field>
                      </div>
                    ))}
                    <div><Submit variant="plain">Save split</Submit></div>
                  </ActionForm>
                </details>
              ) : null}
            </section>
          );
        })
      )}

      {manage ? (
        <section className="section panel" id="record">
          <h3>Record a deal</h3>
          <ActionForm action={createDeal} className="form cols">
            <Field label="Lead">
              <select name="leadId" required defaultValue={leadId && openLeads.items.some((l) => l.id === leadId) ? leadId : ''}><option value="" disabled>Pick the lead</option>{openLeads.items.map((l) => <option key={l.id} value={l.id}>{l.name}{l.agentName ? ` (${l.agentName})` : ''}</option>)}</select>
            </Field>
            <Field label="Type"><select name="purpose" defaultValue="sale">{PURPOSES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></Field>
            <Field label="Deal value (AED)"><input name="value" type="number" min={1} max={LIMITS.price} step="0.01" required /></Field>
            <Field label="Commission (AED)" hint="Empty uses 2% for sales and 5% for rentals."><input name="commissionTotal" type="number" min={0} max={LIMITS.price} step="0.01" /></Field>
            <div className="wide"><Submit>Record deal</Submit></div>
          </ActionForm>
        </section>
      ) : null}
    </>
  );
}
