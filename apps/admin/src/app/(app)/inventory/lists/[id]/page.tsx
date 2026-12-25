import type { UnitRow } from '@re/shared';
import { notFound } from 'next/navigation';
import { ActionForm, Submit } from '@/components/forms';
import { PageHead } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { count, day, label, money, when } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { decideList } from '../../actions';
import { LIST_WORDS, type SourceRow, UNIT_WORDS } from '../../tabs';

export const metadata = { title: 'Price list' };

interface Change { id: string; kind: string; code: string; building: string | null; before: Partial<UnitRow> | null; after: Partial<UnitRow>; warning: string | null; state: string; listingId: string | null; unit: { type: string | null; bedrooms: number | null; sizeSqft: number | null } | null }
interface Batch { id: string; state: string; fileName: string | null; rowCount: number; problems: { row: number; text: string }[]; columns: Record<string, string>; createdAt: string; decidedAt: string | null; createdBy: string | null; decidedBy: string | null; expiresAt: string; source: SourceRow; changes: Change[] }

const GROUPS: [string, string][] = [['price', 'Price changes'], ['state', 'Sold, reserved or back for sale'], ['new', 'New units'], ['missing', 'Gone from the list'], ['details', 'Other details']];
const COLUMN_WORDS: Record<string, string> = { code: 'Unit', building: 'Building', type: 'Type', bedrooms: 'Bedrooms', size: 'Size', price: 'Price', state: 'Status', floor: 'Floor', view: 'View' };
const NAMES: Record<string, string> = { type: 'Type', bedrooms: 'Bedrooms', sizeSqft: 'Size', floor: 'Floor', view: 'View' };

const about = (u: Partial<UnitRow> | null) => (u ? [u.type ? label(u.type) : null, u.bedrooms === undefined || u.bedrooms === null ? null : u.bedrooms === 0 ? 'studio' : `${u.bedrooms} bed`, u.sizeSqft ? `${count(u.sizeSqft)} sq ft` : null, u.floor ? `floor ${u.floor}` : null, u.view].filter(Boolean).join(' · ') : '');
const state = (v?: string) => (v ? (UNIT_WORDS[v]?.text ?? label(v)) : '—');

function What({ c }: { c: Change }) {
  if (c.kind === 'price') {
    const [a, b] = [c.before?.price, c.after.price];
    const move = a && b ? ((b - a) / a) * 100 : null;
    return <>{money(a)} to <b>{money(b)}</b>{move === null ? '' : ` (${move > 0 ? '+' : ''}${move.toFixed(1)}%)`}</>;
  }
  if (c.kind === 'state' || c.kind === 'missing') return <>{state(c.before?.state)} to <b>{state(c.after.state)}</b></>;
  if (c.kind === 'new') return <><b>{money(c.after.price)}</b>, {state(c.after.state).toLowerCase()}</>;
  return <>{Object.entries(c.after).map(([k, v]) => `${NAMES[k] ?? k}: ${String((c.before as Record<string, unknown>)?.[k] ?? 'none')} to ${String(v)}`).join(', ')}</>;
}

/** One price list: what it would change, line by line, with the odd ones first. */
export default async function PriceListPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePermission('listings.update');
  const { id } = await params;
  let b: Batch;
  try {
    b = await api<Batch>(`/inventory/lists/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && [400, 403, 404].includes(e.status)) notFound();
    throw e;
  }
  const may = b.state === 'waiting' && can(session, 'listings.approve');
  const odd = b.changes.filter((c) => c.warning).length;
  const groups = GROUPS.map(([k, title]) => ({ k, title, rows: b.changes.filter((c) => c.kind === k) })).filter((g) => g.rows.length);
  return (
    <>
      <PageHead title={`${b.source.name} price list`} back={{ href: '/inventory', label: 'Inventory' }} intro={<><span className={`chip ${LIST_WORDS[b.state]?.tone ?? ''}`}>{LIST_WORDS[b.state]?.text}</span> <span className="muted">{[b.fileName, `${count(b.rowCount)} units`, `${b.createdBy ?? 'the feed'}, ${when(b.createdAt)}`, b.decidedBy ? `decided by ${b.decidedBy}, ${when(b.decidedAt)}` : null].filter(Boolean).join(' · ')}</span></>} />
      {b.state === 'waiting' ? <p className="notice info">{b.changes.length === 1 ? '1 change' : `${count(b.changes.length)} changes`}{odd ? `, ${odd} to look at twice` : ''}. {may ? 'Untick what you don’t want.' : 'An admin approves them.'} After {day(b.expiresAt)} the prices are too old to approve.</p> : null}
      {b.state === 'unchanged' ? <p className="notice ok">Every unit is just as we had it, and is now marked as checked.</p> : null}
      {b.problems.length ? (
        <section className="panel" style={{ margin: 'var(--space-lg) 0' }}>
          <h3>{b.problems.length === 1 ? '1 row wasn’t used' : `${b.problems.length} rows weren’t used`}</h3>
          <ul>{b.problems.slice(0, 30).map((p, i) => <li key={i}>Row {p.row}: {p.text}</li>)}</ul>
          {b.problems.length > 30 ? <p className="muted">and {b.problems.length - 30} more</p> : null}
        </section>
      ) : null}
      <ActionForm action={decideList} className="form">
        <input type="hidden" name="id" value={b.id} />
        {groups.map((g) => (
          <section key={g.k} className="section">
            <h2>{g.title} <small>{g.rows.length}</small></h2>
            <div className="table-wrap">
              <table>
                <thead><tr>{may ? <th style={{ width: 36 }}><span className="sr-only">Take it</span></th> : null}<th>Unit</th><th>Home</th><th>What changes</th>{may ? null : <th>Result</th>}</tr></thead>
                <tbody>
                  {g.rows.map((c) => (
                    <tr key={c.id}>
                      {may ? <td><input type="checkbox" name="change" value={c.id} defaultChecked={!c.warning} aria-label={`Take the change to unit ${c.code}`} /></td> : null}
                      <td>{c.code}{c.building ? <span className="muted"> {c.building}</span> : null}</td>
                      <td className="muted">{about(c.kind === 'new' ? c.after : (c.unit as Partial<UnitRow> | null))}</td>
                      <td><What c={c} />{c.listingId && c.kind !== 'details' ? <><br /><small className="muted">Our listing of it follows</small></> : null}{c.warning ? <><br /><span className="chip warn">{c.warning}</span></> : null}</td>
                      {may ? null : <td>{{ applied: 'Made', skipped: 'Left out', conflict: 'Not made: the unit had changed since', waiting: 'Waits' }[c.state]}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
        {may ? <div className="actions"><Submit variant="accent">Make the ticked changes</Submit></div> : null}
      </ActionForm>
      {may ? <ActionForm action={decideList} className="" confirm="Turn this list down? Nothing on it will be used."><input type="hidden" name="id" value={b.id} /><input type="hidden" name="decision" value="no" /><Submit small variant="plain">Turn the whole list down</Submit></ActionForm> : null}
      <p className="muted" style={{ fontSize: 'var(--text-sm)', marginTop: 'var(--space-lg)' }}>Columns read: {Object.entries(b.columns).map(([k, v]) => `${COLUMN_WORDS[k] ?? k} from “${v}”`).join(', ')}.</p>
    </>
  );
}
