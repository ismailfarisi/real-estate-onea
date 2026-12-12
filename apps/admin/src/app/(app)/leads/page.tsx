import Link from 'next/link';
import { LEAD_SOURCES, LIMITS, PHONE_PATTERN, PURPOSES } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead, Pager, Status } from '@/components/ui';
import { api } from '@/lib/api';
import { getAgents, getAreas, getStages } from '@/lib/data';
import { due, label, when } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { createLead, importLeads } from './actions';

interface LeadRow {
  id: string; name: string; email: string | null; phone: string | null; source: string; purpose: string | null; stageName: string; stageCategory: string;
  agentName: string | null; assignedAt: string | null; firstContactedAt: string | null; responseDueAt: string | null; lastActivityAt: string | null; duplicateOfId: string | null; createdAt: string;
}
type Query = { q?: string; stageId?: string; agentId?: string; source?: string; overdue?: string; page?: string };

export const metadata = { title: 'Leads' };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const sp = await searchParams;
  const session = await requirePermission('leads.read');
  const page = Number(sp.page ?? 1) || 1;
  const [res, stages, agents, areas] = await Promise.all([
    api<{ items: LeadRow[]; total: number; page: number; pageSize: number }>('/leads', { query: { ...sp, page, pageSize: 50 } }),
    getStages(),
    getAgents(),
    getAreas(),
  ]);
  const scope = session.grants['leads.read'];
  const qs = (p: number) => `/leads?${new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)), page: String(p) })}`;

  return (
    <>
      <PageHead
        title="Leads"
        intro={scope === 'own' ? 'Leads assigned to you. New ones arrive here automatically.' : scope === 'team' ? 'Leads held by you and your team.' : 'Every lead in the brokerage.'}
      />

      <form className="filters" method="get">
        <input type="search" name="q" placeholder="Name, phone or email" defaultValue={sp.q} aria-label="Search leads" />
        <select name="stageId" defaultValue={sp.stageId ?? ''} aria-label="Stage">
          <option value="">Any stage</option>
          {stages.filter((s) => !s.archived).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {scope !== 'own' ? (
          <select name="agentId" defaultValue={sp.agentId ?? ''} aria-label="Agent">
            <option value="">Any agent</option>
            {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        ) : null}
        <select name="source" defaultValue={sp.source ?? ''} aria-label="Source">
          <option value="">Any source</option>
          {LEAD_SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
        <label className="check"><input type="checkbox" name="overdue" value="true" defaultChecked={sp.overdue === 'true'} /> Waiting too long</label>
        <button className="btn" type="submit">Filter</button>
      </form>

      <div className="table-wrap">
        {res.items.length === 0 ? (
          <Empty title="No leads match">Clear the filters to see everything, or add a lead below. Leads from the website and portals arrive on their own.</Empty>
        ) : (
          <table>
            <thead><tr><th>Lead</th><th>Stage</th><th>Source</th><th>Agent</th><th>Response</th><th>Last activity</th></tr></thead>
            <tbody>
              {res.items.map((l) => {
                const d = !l.firstContactedAt && l.stageCategory === 'open' ? due(l.responseDueAt) : null;
                return (
                  <tr key={l.id}>
                    <td>
                      <Link href={`/leads/${l.id}`}>{l.name}</Link> {l.duplicateOfId ? <span className="chip">repeat</span> : null}
                      <span className="sub">{l.phone ?? l.email ?? 'No contact details'}</span>
                    </td>
                    <td><Status value={l.stageCategory} text={l.stageName} /></td>
                    <td>{label(l.source)}{l.purpose ? <span className="sub">{label(l.purpose)}</span> : null}</td>
                    <td>{l.agentName ?? <span className="muted">Unassigned</span>}</td>
                    <td>{l.firstContactedAt ? <span className="muted">Contacted</span> : d ? <span className={`chip ${d.late ? 'danger' : 'warn'}`}>{d.text}</span> : <span className="muted">—</span>}</td>
                    <td className="muted">{when(l.lastActivityAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <Pager page={res.page} pageSize={res.pageSize} total={res.total} href={qs} />

      <div className="split section">
        {can(session, 'leads.create') ? (
          <section className="panel">
            <details className="disclose">
              <summary>Add a lead by hand</summary>
              <ActionForm action={createLead} className="form cols">
                <Field label="Name"><input name="name" required maxLength={LIMITS.personName} /></Field>
                <Field label="Phone"><input name="phone" placeholder="+971 5x xxx xxxx" inputMode="tel" pattern={PHONE_PATTERN} title="A phone number with country code, like +971 50 123 4567" maxLength={LIMITS.phone} /></Field>
                <Field label="Email"><input name="email" type="email" maxLength={LIMITS.email} /></Field>
                <Field label="Source">
                  <select name="source" defaultValue="walk_in">{LEAD_SOURCES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
                </Field>
                <Field label="Looking to">
                  <select name="purpose" defaultValue=""><option value="">Not sure yet</option>{PURPOSES.map((p) => <option key={p} value={p}>{label(p)}</option>)}</select>
                </Field>
                <Field label="Area" hint="Routes the lead to the team that covers it.">
                  <select name="areaId" defaultValue=""><option value="">Any</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                </Field>
                <Field label="Budget up to (AED)"><input name="budgetMax" type="number" min={0} max={LIMITS.price} step="any" /></Field>
                {can(session, 'leads.assign') ? (
                  <Field label="Give to" hint="Leave empty to let the routing rules decide.">
                    <select name="assignToAgentId" defaultValue=""><option value="">Route automatically</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                  </Field>
                ) : null}
                <Field label="Notes" wide><textarea name="message" maxLength={LIMITS.message} /></Field>
                <div className="wide"><Submit>Add lead</Submit></div>
              </ActionForm>
            </details>
          </section>
        ) : null}
        {can(session, 'leads.import') ? (
          <section className="panel">
            <details className="disclose">
              <summary>Import leads into the pool</summary>
              <ActionForm action={importLeads}>
                <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>
                  Choose a CSV file or paste rows, with a header line such as <code>name,phone,email,purpose</code> (up to 20,000 rows; spreadsheet exports with quotes work). Imported leads go to the pool for agents to claim. People already in the system are skipped.
                </p>
                <Field label="Where the list came from"><input name="sourceDetail" placeholder="Cityscape 2026 visitors" maxLength={LIMITS.shortText} /></Field>
                <Field label="CSV file"><input type="file" name="file" accept=".csv,text/csv" /></Field>
                <Field label="Or paste rows"><textarea name="csv" rows={6} placeholder={'name,phone,email,purpose\nLayla Hassan,0501112233,,rent'} /></Field>
                <div><Submit variant="plain">Import</Submit></div>
              </ActionForm>
            </details>
          </section>
        ) : null}
      </div>
    </>
  );
}
