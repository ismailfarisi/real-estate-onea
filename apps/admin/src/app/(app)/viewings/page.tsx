import Link from 'next/link';
import { dubaiDay } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { getAgents } from '@/lib/data';
import { can, requirePermission } from '@/lib/session';
import { changeViewing } from './actions';

export const metadata = { title: 'Viewings' };

interface Viewing { id: string; startsAt: string; endsAt: string; state: string; note: string | null; leadId: string; leadName: string; leadPhone: string | null; conversationId: string | null; agentId: string; agentName: string; listingId: string; title: string; reference: string; community: string | null; building: string | null }

const DAY = 86_400_000;
const STATES: Record<string, { text: string; tone: string }> = { requested: { text: 'To confirm', tone: 'warn' }, confirmed: { text: 'Confirmed', tone: 'ok' }, cancelled: { text: 'Cancelled', tone: '' }, completed: { text: 'Done', tone: 'brand' }, no_show: { text: 'Missed', tone: 'danger' } };
const dayName = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Dubai' });
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
const iso = (d: Date) => new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);

/** The viewing diary: one week at a time, a list per day, in Dubai time. */
export default async function ViewingsPage({ searchParams }: { searchParams: Promise<{ week?: string; agent?: string }> }) {
  const session = await requirePermission('leads.read');
  const q = await searchParams;
  const now = new Date();
  const today = dubaiDay(now).start;
  const start = q.week && /^\d{4}-\d{2}-\d{2}$/.test(q.week) && !Number.isNaN(Date.parse(q.week)) ? dubaiDay(new Date(`${q.week}T12:00:00+04:00`)).start : today;
  const end = new Date(start.getTime() + 7 * DAY);
  const agents = can(session, 'leads.assign') ? await getAgents() : [];
  const agent = agents.some((a) => a.id === q.agent) ? q.agent : undefined;
  const list = await api<Viewing[]>('/viewings', { query: { from: start.toISOString(), to: end.toISOString(), agentId: agent } });
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * DAY));
  const link = (d: Date) => `/viewings?week=${iso(d)}${agent ? `&agent=${agent}` : ''}`;
  const may = can(session, 'leads.update');
  return (
    <>
      <PageHead title="Viewings" intro="Times are Dubai time. Visitors are told when you confirm, move or cancel, and reminded before a confirmed viewing.">
        <Link className="btn small" href={link(new Date(start.getTime() - 7 * DAY))}>Week before</Link>
        <Link className="btn small" href={link(today)}>This week</Link>
        <Link className="btn small" href={link(end)}>Week after</Link>
      </PageHead>
      {agents.length ? (
        <form className="actions" style={{ marginBottom: 'var(--space-md)' }}>
          <input type="hidden" name="week" value={iso(start)} />
          <select name="agent" defaultValue={agent ?? ''} aria-label="Agent" style={{ width: 'auto' }}><option value="">Everyone</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
          <button className="btn small" type="submit">Show</button>
        </form>
      ) : null}
      {list.length ? days.map((d) => {
        const on = list.filter((v) => v.startsAt >= d.toISOString() && v.startsAt < new Date(d.getTime() + DAY).toISOString());
        return on.length ? (
          <section key={d.toISOString()} className="section">
            <h2>{dayName.format(d)} <small>{on.length === 1 ? '1 viewing' : `${on.length} viewings`}</small></h2>
            <ul className="alerts">
              {on.map((v) => {
                const past = v.startsAt < now.toISOString();
                const open = v.state === 'requested' || v.state === 'confirmed';
                return (
                  <li key={v.id} className={v.state === 'requested' ? 'unread' : ''}>
                    <div>
                      <b style={{ fontWeight: 500 }}>{clock.format(new Date(v.startsAt))} to {clock.format(new Date(v.endsAt))} · <Link href={`/leads/${v.leadId}`}>{v.leadName}</Link></b>
                      <p><Link href={`/listings/${v.listingId}`}>{v.title}</Link> <span className="muted">{[v.reference, v.building, v.community].filter(Boolean).join(' · ')}</span></p>
                      <small className="muted">{v.agentName}{v.leadPhone ? ` · ${v.leadPhone}` : ''}{v.note ? ` · ${v.note}` : ''}{v.conversationId ? <> · <Link href={`/chats/${v.conversationId}`}>chat</Link></> : null}</small>
                    </div>
                    <div className="actions" style={{ justifyContent: 'flex-end' }}>
                      <span className={`chip ${STATES[v.state]?.tone ?? ''}`}>{STATES[v.state]?.text ?? v.state}</span>
                      {may && open && v.state === 'requested' && !past ? <Act id={v.id} action="confirm" text="Confirm" /> : null}
                      {may && open && past ? <><Act id={v.id} action="completed" text="It happened" /><Act id={v.id} action="no_show" text="They didn’t come" plain /></> : null}
                      {may && open && !past ? (
                        <details>
                          <summary>Change</summary>
                          <ActionForm action={changeViewing} className="form">
                            <input type="hidden" name="id" value={v.id} /><input type="hidden" name="action" value="move" />
                            <Field label="New time (Dubai)"><input type="datetime-local" name="startsAt" step={900} required /></Field>
                            <div><Submit small>Move it</Submit></div>
                          </ActionForm>
                          <ActionForm action={changeViewing} className="form" confirm="Cancel this viewing? The visitor will be told.">
                            <input type="hidden" name="id" value={v.id} /><input type="hidden" name="action" value="cancel" />
                            <input name="reason" placeholder="Reason, for the team only" maxLength={300} aria-label="Reason" />
                            <div><Submit small variant="danger">Cancel viewing</Submit></div>
                          </ActionForm>
                        </details>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null;
      }) : <Empty title="No viewings this week">Viewings asked for in a chat, or booked from a lead’s page, show here.</Empty>}
    </>
  );
}

function Act({ id, action, text, plain }: { id: string; action: string; text: string; plain?: boolean }) {
  return <ActionForm action={changeViewing} className=""><input type="hidden" name="id" value={id} /><input type="hidden" name="action" value={action} /><Submit small variant={plain ? 'plain' : 'primary'}>{text}</Submit></ActionForm>;
}
