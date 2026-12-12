import Link from 'next/link';
import { PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { count, label, minutes, money, sourceLabel } from '@/lib/format';
import { can, getSession } from '@/lib/session';

interface Dashboard {
  scope: 'own' | 'team' | 'all';
  leads: {
    new_leads: number; contacted: number; avg_response_minutes: number | null; overdue_now: number; open_leads: number; won: number; lost: number; poolSize: number;
    bySource: { source: string; leads: number; won: number }[];
    byStage: { stage: string; category: string; leads: number }[];
  };
  deals: { deals_created: number; deals_closed: number; closed_value: number; commission_earned: number; pipeline_commission: number; payouts_due: number };
  listings: { byStatus: { status: string; listings: number }[]; top: { id: string; reference: string; title: string; views: number; enquiries: number }[] };
  leaderboard: { id: string; name: string; status: string; team: string | null; leads_received: number; leads_contacted: number; avg_response_minutes: number | null; won: number; pool_claims: number; live_listings: number; commission_earned: number }[];
}

const PERIODS = [
  { days: 7, text: '7 days' },
  { days: 30, text: '30 days' },
  { days: 90, text: '90 days' },
];
const SCOPE_TEXT = { own: 'Your own numbers', team: 'Your team’s numbers', all: 'The whole brokerage' };

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const session = await getSession();
  if (!can(session, 'reports.read')) return <Welcome name={session.user.name} />;

  const days = Number((await searchParams).days ?? 30) || 30;
  const from = new Date(Date.now() - days * 86400000).toISOString();
  const d = await api<Dashboard>('/reports/dashboard', { query: { from } });
  const { leads, deals } = d;
  const contactRate = leads.new_leads ? Math.round((leads.contacted / leads.new_leads) * 100) : 0;
  const maxSource = Math.max(1, ...leads.bySource.map((s) => s.leads));
  const maxStage = Math.max(1, ...leads.byStage.map((s) => s.leads));
  const pending = d.listings.byStatus.find((s) => s.status === 'pending_approval')?.listings ?? 0;

  return (
    <>
      <PageHead title={`Good to see you, ${session.user.name.split(' ')[0]}`} intro={`${SCOPE_TEXT[d.scope]} for the last ${days} days.`}>
        {PERIODS.map((p) => (
          <Link key={p.days} href={`/?days=${p.days}`} className={`btn small${p.days === days ? ' primary' : ''}`}>
            {p.text}
          </Link>
        ))}
      </PageHead>

      {leads.overdue_now > 0 ? (
        <p className="notice error" style={{ marginBottom: 'var(--space-lg)' }}>
          {leads.overdue_now} {leads.overdue_now === 1 ? 'lead is' : 'leads are'} past the response time. <Link href="/leads?overdue=true">See which</Link>
        </p>
      ) : null}

      <div className="kpis">
        <div className="kpi"><span>New leads</span><b>{count(leads.new_leads)}</b><small>{contactRate}% contacted</small></div>
        <div className="kpi"><span>First response</span><b>{minutes(leads.avg_response_minutes)}</b><small>average</small></div>
        <div className="kpi"><span>Open leads</span><b>{count(leads.open_leads)}</b><small>{count(leads.poolSize)} waiting in the pool</small></div>
        <div className="kpi"><span>Won</span><b>{count(leads.won)}</b><small>{count(leads.lost)} lost</small></div>
        <div className="kpi"><span>Commission earned</span><b>{money(deals.commission_earned)}</b><small>{money(deals.pipeline_commission)} in progress</small></div>
        <div className="kpi"><span>Payouts due</span><b>{money(deals.payouts_due)}</b><small>{count(deals.deals_closed)} deals closed</small></div>
      </div>

      <section className="section">
        <h2>
          Agents <small>sorted by commission, then deals won</small>
        </h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Agent</th><th className="num">Leads</th><th className="num">Contacted</th><th className="num">First response</th><th className="num">Won</th>
                <th className="num">From pool</th><th className="num">Live listings</th><th className="num">Commission</th>
              </tr>
            </thead>
            <tbody>
              {d.leaderboard.map((a) => (
                <tr key={a.id}>
                  <td>
                    {a.name} {a.status !== 'active' ? <span className="chip warn">{label(a.status)}</span> : null}
                    <span className="sub">{a.team ?? 'No team'}</span>
                  </td>
                  <td className="num">{count(a.leads_received)}</td>
                  <td className="num">{a.leads_received ? `${Math.round((a.leads_contacted / a.leads_received) * 100)}%` : '—'}</td>
                  <td className="num">{minutes(a.avg_response_minutes)}</td>
                  <td className="num">{count(a.won)}</td>
                  <td className="num">{count(a.pool_claims)}</td>
                  <td className="num">{count(a.live_listings)}</td>
                  <td className="num">{money(a.commission_earned)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="split section">
        <section>
          <h2>Where leads come from</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Source</th><th>Leads</th><th className="num">Won</th></tr></thead>
              <tbody>
                {leads.bySource.map((s) => (
                  <tr key={s.source}>
                    <td>{sourceLabel(s.source)}</td>
                    <td><span className="bar"><i style={{ width: `${(s.leads / maxSource) * 160}px` }} />{s.leads}</span></td>
                    <td className="num">{s.won}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h2>Pipeline</h2>
          <div className="table-wrap">
            <table>
              <tbody>
                {leads.byStage.map((s) => (
                  <tr key={s.stage}>
                    <td>{s.stage}</td>
                    <td><span className="bar"><i style={{ width: `${(s.leads / maxStage) * 120}px`, background: s.category === 'lost' ? 'var(--line-strong)' : s.category === 'won' ? 'var(--ok)' : undefined }} />{s.leads}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section className="section">
        <h2>
          Most viewed listings {pending ? <small><Link href="/listings?status=pending_approval">{pending} waiting for approval</Link></small> : null}
        </h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Listing</th><th className="num">Views</th><th className="num">Enquiries</th></tr></thead>
            <tbody>
              {d.listings.top.map((l) => (
                <tr key={l.id}>
                  <td><Link href={`/listings/${l.id}`}>{l.title}</Link><span className="sub">{l.reference}</span></td>
                  <td className="num">{count(l.views)}</td>
                  <td className="num">{count(l.enquiries)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

function Welcome({ name }: { name: string }) {
  return (
    <>
      <PageHead title={`Welcome, ${name.split(' ')[0]}`} intro="Pick up where you left off from the menu on the left." />
    </>
  );
}
