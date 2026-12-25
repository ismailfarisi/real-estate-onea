import Link from 'next/link';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { count, day, money, when } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { scopeOf } from './access';
import { checkFeed, uploadList } from './actions';
import { InventoryTabs, LIST_WORDS, type SourceRow } from './tabs';

export const metadata = { title: 'Inventory' };

interface ListRow { id: string; state: string; fileName: string | null; rowCount: number; problems: number; createdAt: string; source: string; by: string | null; changes: number; applied: number }

/** Developers' price lists: where units come from, and what waits for approval. */
export default async function InventoryPage() {
  const session = await requirePermission('listings.read');
  const keeper = scopeOf(session) === 'all';
  const approver = can(session, 'listings.approve');
  const [sources, lists] = await Promise.all([api<SourceRow[]>('/inventory/sources'), keeper ? api<ListRow[]>('/inventory/lists') : Promise.resolve([])]);
  return (
    <>
      <PageHead title="Inventory" intro="Units from developers’ price lists. A new list is compared with what we have, and nothing changes until someone approves it.">
        {approver ? <Link className="btn primary" href="/inventory/sources/new">Add a developer project</Link> : null}
      </PageHead>
      <InventoryTabs on="sources" session={session} />
      {sources.length ? sources.map((s) => (
        <section key={s.id} className="panel">
          <div className="actions" style={{ justifyContent: 'space-between' }}>
            <h3 style={{ margin: 0 }}>{s.name}</h3>
            <span className="actions">
              {s.waitingBatchId ? <Link className="chip warn" href={`/inventory/lists/${s.waitingBatchId}`}>Changes wait for approval</Link> : null}
              {s.showOnSite && s.project ? <span className="chip ok">On the website</span> : <span className="chip">For the team only</span>}
              {!s.active ? <span className="chip">Paused</span> : null}
            </span>
          </div>
          <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>{[s.developer, s.area, s.project ? `project page: ${s.project}` : 'no project page yet'].filter(Boolean).join(' · ')}</p>
          <dl className="facts">
            <dt>Units</dt><dd><Link href={`/inventory/units?sourceId=${s.id}`}>{count(s.units.available ?? 0)} for sale</Link>, {count(s.units.reserved ?? 0)} reserved, {count(s.units.sold ?? 0)} sold</dd>
            <dt>Prices from</dt><dd>{money(s.priceFrom)}</dd>
            <dt>Last list</dt><dd>{s.checkedAt ? when(s.checkedAt) : 'None yet'}{s.provider !== 'upload' ? `, read every ${s.everyHours} hours` : ''}</dd>
            {s.oldestCheck ? <><dt>Oldest check</dt><dd>{day(s.oldestCheck)}. Units not confirmed for {s.staleAfterDays} days stop showing as for sale.</dd></> : null}
          </dl>
          {s.lastError ? <p className="notice error">The feed couldn’t be read last time: {s.lastError}</p> : null}
          <div className="actions" style={{ marginTop: 'var(--space-md)' }}>
            {keeper ? (
              <details>
                <summary>Upload a price list</summary>
                <ActionForm action={uploadList} className="form cols">
                  <input type="hidden" name="sourceId" value={s.id} />
                  <Field label="Excel (.xlsx) or CSV file" hint={s.fullList ? 'The whole list: units missing from it come off the market.' : 'Units missing from it are left as they are.'}><input type="file" name="file" accept=".xlsx,.csv,.txt" required /></Field>
                  <Field label="Sheet name" hint="Only if the file has several sheets with units."><input name="sheet" maxLength={60} /></Field>
                  <div className="wide"><Submit small>Read it</Submit></div>
                </ActionForm>
              </details>
            ) : null}
            {keeper && s.provider !== 'upload' ? <ActionForm action={checkFeed} className=""><input type="hidden" name="id" value={s.id} /><Submit small variant="plain">Read the feed now</Submit></ActionForm> : null}
            {approver ? <Link className="btn small" href={`/inventory/sources/${s.id}`}>Settings</Link> : null}
          </div>
        </section>
      )) : <Empty title="No developer projects yet">{approver ? 'Add one, then upload the developer’s price list.' : 'An admin adds the first developer project.'}</Empty>}
      {lists.length ? (
        <section className="section" style={{ marginTop: 'var(--space-xl)' }}>
          <h2>Recent lists</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Received</th><th>Project</th><th>File</th><th>By</th><th className="num">Units</th><th className="num">Changes</th><th>State</th></tr></thead>
              <tbody>
                {lists.map((l) => (
                  <tr key={l.id}>
                    <td><Link href={`/inventory/lists/${l.id}`}>{when(l.createdAt)}</Link></td><td>{l.source}</td><td>{l.fileName ?? '—'}</td><td>{l.by ?? 'The feed'}</td>
                    <td className="num">{count(l.rowCount)}</td><td className="num">{l.state === 'applied' ? `${count(l.applied)} of ${count(l.changes)}` : count(l.changes)}</td>
                    <td><span className={`chip ${LIST_WORDS[l.state]?.tone ?? ''}`}>{LIST_WORDS[l.state]?.text ?? l.state}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  );
}
