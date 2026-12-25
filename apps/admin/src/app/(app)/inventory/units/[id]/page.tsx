import { UNIT_STATES } from '@re/shared';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { getAgents } from '@/lib/data';
import { count, day, label, money } from '@/lib/format';
import { can, requirePermission } from '@/lib/session';
import { listUnit, setUnit } from '../../actions';
import { type SourceRow, UNIT_WORDS } from '../../tabs';

export const metadata = { title: 'Unit' };

interface UnitFull { id: string; code: string; building: string | null; type: string | null; bedrooms: number | null; sizeSqft: number | null; price: number | null; floor: string | null; view: string | null; state: string; confirmedAt: string; listingId: string | null; stale: boolean; source: SourceRow; history: { kind: string; before: string | null; after: string | null; source: string; at: string }[] }

export default async function UnitPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePermission('listings.read');
  const { id } = await params;
  let u: UnitFull;
  try {
    u = await api<UnitFull>(`/inventory/units/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && [400, 404].includes(e.status)) notFound();
    throw e;
  }
  const create = session.grants['listings.create'];
  const agents = create && create !== 'own' ? await getAgents() : [];
  const text = (k: string, v: string | null) => (v === null ? '—' : k === 'unit_state' ? (UNIT_WORDS[v]?.text ?? v) : money(v));
  return (
    <>
      <PageHead title={`Unit ${u.code}, ${u.source.name}`} back={{ href: `/inventory/units?sourceId=${u.source.id}`, label: 'Units' }} intro={<span className={`chip ${UNIT_WORDS[u.state]?.tone ?? ''}`}>{UNIT_WORDS[u.state]?.text}</span>} />
      <div className="split">
        <section className="panel">
          <dl className="facts">
            <dt>Price</dt><dd>{money(u.price)}</dd>
            <dt>Per sq ft</dt><dd>{u.price && u.sizeSqft ? money(Math.round(u.price / u.sizeSqft)) : '—'}</dd>
            <dt>Type</dt><dd>{label(u.type)}</dd>
            <dt>Bedrooms</dt><dd>{u.bedrooms === 0 ? 'Studio' : (u.bedrooms ?? '—')}</dd>
            <dt>Size</dt><dd>{u.sizeSqft ? `${count(u.sizeSqft)} sq ft` : '—'}</dd>
            <dt>Building</dt><dd>{u.building ?? '—'}</dd>
            <dt>Floor</dt><dd>{u.floor ?? '—'}</dd>
            <dt>View</dt><dd>{u.view ?? '—'}</dd>
            <dt>Checked</dt><dd>{day(u.confirmedAt)}{u.stale && u.state === 'available' ? '. That is too long ago to call it available: ask the developer.' : ''}</dd>
          </dl>
          <h3 style={{ marginTop: 'var(--space-lg)' }}>History</h3>
          {u.history.length ? <ul>{u.history.map((h, i) => <li key={i}>{day(h.at)}: {h.kind === 'unit_new' ? `first listed at ${text(h.kind, h.after)}` : `${text(h.kind, h.before)} to ${text(h.kind, h.after)}`} <small className="muted">{h.source}</small></li>)}</ul> : <p className="muted">No changes yet.</p>}
        </section>
        <aside>
          {can(session, 'listings.approve') ? (
            <section className="panel">
              <h3>Heard from the developer?</h3>
              <ActionForm action={setUnit}>
                <input type="hidden" name="id" value={u.id} />
                <Field label="Price (AED)" name="price"><input name="price" inputMode="decimal" defaultValue={u.price ?? ''} /></Field>
                <Field label="State" name="state"><select name="state" defaultValue={u.state}>{UNIT_STATES.map((s) => <option key={s} value={s}>{UNIT_WORDS[s].text}</option>)}</select></Field>
                <div><Submit small>Save as checked today</Submit></div>
              </ActionForm>
            </section>
          ) : null}
          <section className="panel">
            <h3>Our listing</h3>
            {u.listingId ? <p><Link href={`/listings/${u.listingId}`}>Open the listing</Link>. Its price follows this unit, and it comes off the website when the unit is no longer for sale.</p> : create && u.state === 'available' && u.price ? (
              <ActionForm action={listUnit}>
                <input type="hidden" name="id" value={u.id} />
                {agents.length ? <Field label="Agent" name="agentId"><select name="agentId" defaultValue="">{create === 'all' || agents.some((a) => a.id === session.user.id) ? <option value="">Me</option> : null}{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field> : null}
                <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>Makes a draft with these details. It goes live after the usual approval.</p>
                <div><Submit small variant="plain">Make a listing</Submit></div>
              </ActionForm>
            ) : <p className="muted">None.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
