import Link from 'next/link';
import { FOLLOW_UP_VIEWS, LEAD_SOURCES, LIMITS, PHONE_PATTERN, PURPOSES } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead, Pager } from '@/components/ui';
import { api } from '@/lib/api';
import { getAgents, getAreas, getStages } from '@/lib/data';
import { label } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { createLead, importLeads } from './actions';
import { LeadBoard } from './board';
import { LeadTable } from './table';
import type { BoardColumn, LeadCard } from './types';

type Query = { q?: string; stageId?: string; agentId?: string; source?: string; overdue?: string; followUp?: string; view?: string; page?: string; add?: string };

const FOLLOW_UP_LABELS: Record<(typeof FOLLOW_UP_VIEWS)[number], string> = { due: 'Follow-ups due or missed', today: 'Follow-ups due today', overdue: 'Missed follow-ups' };

export const metadata = { title: 'Leads' };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const sp = await searchParams;
  const session = await requirePermission('leads.read');
  const board = sp.view === 'board';
  const page = Number(sp.page ?? 1) || 1;
  // Only known filters go to the API, so a stray parameter in the address can't break the page.
  const followUp = (FOLLOW_UP_VIEWS as readonly string[]).includes(sp.followUp ?? '') ? sp.followUp : undefined;
  const filters = { q: sp.q || undefined, agentId: sp.agentId || undefined, source: sp.source || undefined, overdue: sp.overdue === 'true' ? 'true' : undefined, followUp };
  const [list, boardData, dueCount, stages, agents, areas] = await Promise.all([
    board ? null : api<{ items: LeadCard[]; total: number; page: number; pageSize: number }>('/leads', { query: { ...filters, stageId: sp.stageId || undefined, page, pageSize: 50 } }),
    board ? api<{ columns: BoardColumn[] }>('/leads/board', { query: filters }) : null,
    api<{ total: number }>('/leads', { query: { followUp: 'due', pageSize: 1 } }),
    getStages(),
    getAgents(),
    getAreas(),
  ]);
  const scope = session.grants['leads.read'];
  const kept = (extra: Record<string, string | undefined>) => {
    const merged = { ...sp, ...extra };
    return new URLSearchParams(Object.entries(merged).filter((e): e is [string, string] => !!e[1]));
  };
  const qs = (p: number) => `/leads?${kept({ page: String(p) })}`;
  const liveStages = stages.filter((s) => !s.archived);

  return (
    <>
      <PageHead
        title="Leads"
        intro={scope === 'own' ? 'Leads assigned to you. New ones arrive here automatically.' : scope === 'team' ? 'Leads held by you and your team.' : 'Every lead in the brokerage.'}
      >
        <nav className="seg" aria-label="View">
          <Link href={`/leads?${kept({ view: undefined, page: undefined })}`} aria-current={board ? undefined : 'page'}>List</Link>
          <Link href={`/leads?${kept({ view: 'board', page: undefined, stageId: undefined })}`} aria-current={board ? 'page' : undefined}>Board</Link>
        </nav>
      </PageHead>

      {dueCount.total > 0 && followUp !== 'due' ? (
        <p className="notice info section-tight">
          {dueCount.total} {dueCount.total === 1 ? 'follow-up is' : 'follow-ups are'} due today or missed.{' '}
          <Link href={`/leads?${kept({ followUp: 'due', page: undefined })}`}>Show them</Link>
        </p>
      ) : null}

      <form className="filters" method="get">
        {board ? <input type="hidden" name="view" value="board" /> : null}
        <input type="search" name="q" placeholder="Name, phone or email" defaultValue={sp.q} aria-label="Search leads" />
        {board ? null : (
          <select name="stageId" defaultValue={sp.stageId ?? ''} aria-label="Stage">
            <option value="">Any stage</option>
            {liveStages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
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
        <select name="followUp" defaultValue={followUp ?? ''} aria-label="Follow-ups">
          <option value="">Any follow-up</option>
          {FOLLOW_UP_VIEWS.map((v) => <option key={v} value={v}>{FOLLOW_UP_LABELS[v]}</option>)}
        </select>
        <label className="check"><input type="checkbox" name="overdue" value="true" defaultChecked={sp.overdue === 'true'} /> Waiting too long</label>
        <button className="btn" type="submit">Filter</button>
      </form>

      {boardData ? (
        <LeadBoard
          columns={boardData.columns}
          showAgent={scope !== 'own'}
          canRecordDeal={can(session, 'deals.manage')}
          listQuery={kept({ view: undefined, stageId: undefined, page: undefined }).toString()}
        />
      ) : list ? (
        <>
          {list.items.length === 0 ? (
            <div className="table-wrap">
              <Empty title="No leads match">Clear the filters to see everything, or add a lead below. Leads from the website and portals arrive on their own.</Empty>
            </div>
          ) : (
            <LeadTable
              items={list.items}
              stages={liveStages.map((s) => ({ id: s.id, name: s.name, category: s.category }))}
              agents={agents.map((a) => ({ id: a.id, name: a.name, status: a.status }))}
              canAssign={can(session, 'leads.assign')}
              showAgent={scope !== 'own'}
            />
          )}
          <Pager page={list.page} pageSize={list.pageSize} total={list.total} href={qs} />
        </>
      ) : null}

      <div className="split section">
        {can(session, 'leads.create') ? (
          <section className="panel">
            <details className="disclose" id="add-lead" open={sp.add === '1'}>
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
