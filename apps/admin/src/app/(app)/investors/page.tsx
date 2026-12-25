import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { getAreas } from '@/lib/data';
import { when } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { saveInvestor, switchInvestors } from './actions';
import { InvestorTabs, ProfileFields, type InvestorRow, wants } from './parts';

export const metadata = { title: 'Investors' };

interface Row extends InvestorRow { name: string; agentName: string | null; waiting: number; sent: number }
interface Waiting { id: string; kind: string; title: string; createdAt: string; name: string; homes: number }

export default async function InvestorsPage({ searchParams }: { searchParams: Promise<{ lead?: string }> }) {
  const session = await requirePermission('leads.read');
  const { lead } = await searchParams;
  const manager = can(session, 'settings.manage');
  const [list, waiting, areas, settings] = await Promise.all([api<Row[]>('/investors'), api<Waiting[]>('/investors/reports'), getAreas(), manager ? api<{ investors: { enabled: boolean } }>('/settings') : Promise.resolve(null)]);
  const known = lead ? list.find((i) => i.leadId === lead) : undefined;
  if (known) redirect(`/investors/${known.id}`);
  const from = lead && !list.some((i) => i.leadId === lead) ? await api<{ id: string; name: string }>(`/leads/${encodeURIComponent(lead)}`).catch(() => null) : null;
  const on = settings?.investors.enabled;
  return (
    <>
      <PageHead title="Investors" intro="What each investor wants, the homes that fit, and drafts to read before they go out. Figures are worked out from your own listings and lists, each with its source and date.">
        {settings ? <ActionForm action={switchInvestors} className=""><input type="hidden" name="enabled" value={on ? 'no' : 'yes'} /><Submit small variant={on ? 'plain' : 'accent'}>{on ? 'Turn alerts off' : 'Turn alerts on'}</Submit></ActionForm> : null}
      </PageHead>
      <InvestorTabs on="investors" />
      {settings && !on ? <p className="notice info" style={{ marginBottom: 'var(--space-lg)' }}>Alerts are off. Reports you ask for still work.</p> : null}
      {from ? (
        <section className="panel" style={{ marginBottom: 'var(--space-lg)' }}>
          <h3>New profile for {from.name}</h3>
          <ActionForm action={saveInvestor} className="form cols"><input type="hidden" name="leadId" value={from.id} /><ProfileFields areas={areas} /></ActionForm>
        </section>
      ) : null}
      {waiting.length ? (
        <section className="section">
          <h2>To read before they go out <small>{waiting.length}</small></h2>
          <ul className="alerts">{waiting.map((r) => <li key={r.id} className="unread"><div><b style={{ fontWeight: 500 }}><Link href={`/investors/reports/${r.id}`}>{r.title}</Link></b><p>{r.kind === 'alert' ? 'Alert' : 'Report'}, {r.homes === 1 ? '1 home' : `${r.homes} homes`} <span className="muted">{when(r.createdAt)}</span></p></div></li>)}</ul>
        </section>
      ) : null}
      <section className="section">
        <h2>Profiles <small>{list.length}</small></h2>
        {list.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Investor</th><th>Wants</th><th>Agent</th><th>Alerts</th><th className="num">Sent</th></tr></thead>
              <tbody>{list.map((i) => <tr key={i.id}><td><Link href={`/investors/${i.id}`}>{i.name}</Link>{i.origin === 'chat' ? <> <span className="chip">From a chat</span></> : null}</td><td>{wants(i, areas)}</td><td>{i.agentName ?? '—'}</td><td>{i.active ? (i.alertsOkAt ? 'By email, once approved' : 'Drafts for the team') : 'Off'}</td><td className="num">{i.sent}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <div className="table-wrap"><Empty title="No investors yet">Open a lead and choose “Make an investor profile”. Someone who tells the website’s assistant they are buying to invest gets one too, while alerts are on.</Empty></div>}
      </section>
    </>
  );
}
