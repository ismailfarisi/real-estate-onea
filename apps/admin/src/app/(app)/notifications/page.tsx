import Link from 'next/link';
import { NOTIFICATION_KINDS, wantsAlert, type NotificationKind, type NotificationPrefs } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Empty, PageHead, Pager } from '@/components/ui';
import { api } from '@/lib/api';
import { when } from '@/lib/format';
import { markRead, savePrefs } from './actions';

export const metadata = { title: 'Alerts' };

interface Alert { id: string; kind: string; title: string; body: string | null; leadId: string | null; link: string | null; readAt: string | null; createdAt: string }

const KIND_WORDS: Record<NotificationKind, string> = {
  lead_assigned: 'A new lead is given to me',
  lead_escalated_to_you: 'A lead is passed to me because another agent didn’t respond',
  lead_escalated_away: 'A lead of mine is passed on because I didn’t respond in time',
  lead_returned_to_pool: 'A lead I claimed goes back to the pool',
  follow_up_due: 'A follow-up I set is due',
  chat_waiting: 'The assistant wrote a reply that waits for my approval',
  chat_handover: 'A chat is passed to me, or a visitor writes in one I have',
  viewing_requested: 'Someone asks for a viewing',
  viewing_changed: 'A viewing of mine is moved or cancelled',
  viewing_soon: 'A viewing of mine is coming up',
  import_waiting: 'A developer’s price list waits for approval, or a feed can’t be read',
  investor_waiting: 'A draft for an investor of mine is ready to read',
  listing_stale: 'Listings of mine need a check that they are still available',
};

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ page?: string; unread?: string }> }) {
  const q = await searchParams;
  const page = Math.max(Number(q.page) || 1, 1);
  const [list, prefs] = await Promise.all([
    api<{ data: Alert[]; total: number; page: number; pageSize: number; unread: number }>('/notifications', { query: { page, pageSize: 30, unread: q.unread === '1' ? 'true' : undefined } }),
    api<{ prefs: NotificationPrefs; emailAvailable: boolean; whatsappAvailable: boolean }>('/notifications/preferences'),
  ]);
  return (
    <>
      <PageHead title="Alerts" intro="New leads, leads passed to you or moved on, and follow-ups that are due. You also get them by email unless you turn that off below.">
        {list.unread ? (
          <ActionForm action={markRead} className="">
            <Submit small variant="plain">Mark all as read</Submit>
          </ActionForm>
        ) : null}
      </PageHead>

      <div className="actions" style={{ marginBottom: 'var(--space-md)' }}>
        <Link className={`chip${q.unread === '1' ? '' : ' brand'}`} href="/notifications">All</Link>
        <Link className={`chip${q.unread === '1' ? ' brand' : ''}`} href="/notifications?unread=1">Unread ({list.unread})</Link>
      </div>

      {list.data.length ? (
        <ul className="alerts">
          {list.data.map((a) => (
            <li key={a.id} className={a.readAt ? '' : 'unread'}>
              <div>
                <b style={{ fontWeight: 500 }}>{a.link || a.leadId ? <Link href={a.link ?? `/leads/${a.leadId}`}>{a.title}</Link> : a.title}</b>
                {a.body ? <p>{a.body}</p> : null}
                <small className="muted">{when(a.createdAt)}</small>
              </div>
              {a.readAt ? null : (
                <ActionForm action={markRead} className="">
                  <input type="hidden" name="id" value={a.id} />
                  <Submit small variant="plain">Mark read</Submit>
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty title={q.unread === '1' ? 'Nothing unread' : 'No alerts yet'}>New leads and due follow-ups will show here.</Empty>
      )}
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} href={(p) => `/notifications?page=${p}${q.unread === '1' ? '&unread=1' : ''}`} />

      <section className="section">
        <h2>Email me when</h2>
        <ActionForm action={savePrefs} className="panel form">
          {prefs.emailAvailable ? null : (
            <p className="notice info wide">Email alerts are off for the brokerage at the moment, so these choices apply once an admin turns them on.</p>
          )}
          {NOTIFICATION_KINDS.map((k) => (
            <label key={k} className="check wide">
              <input type="checkbox" name={`email.${k}`} defaultChecked={wantsAlert(prefs.prefs, 'email', k)} /> {KIND_WORDS[k]}
            </label>
          ))}
          <p className="muted wide" style={{ fontSize: 'var(--text-sm)' }}>Alerts always show here in the panel. WhatsApp alerts can be added later.</p>
          <div><Submit>Save</Submit></div>
        </ActionForm>
      </section>
    </>
  );
}
