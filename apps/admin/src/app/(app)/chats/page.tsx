import Link from 'next/link';
import type { Needs } from '@re/shared';
import { Empty, PageHead, Pager } from '@/components/ui';
import { api } from '@/lib/api';
import { label, money, when } from '@/lib/format';
import { requirePermission } from '@/lib/session';
import { CHANNEL_WORDS, STATE_WORDS } from './words';

export const metadata = { title: 'Chats' };

interface Row { id: string; channel: string; state: string; contact: { name?: string; phone?: string }; needs: Needs; leadId: string | null; leadName: string | null; agentName: string | null; lastMessageAt: string; waiting: number; lastText: string | null }

const VIEWS = [['waiting', 'Waiting for approval'], ['staff', 'With a person'], ['all', 'All']] as const;

export default async function ChatsPage({ searchParams }: { searchParams: Promise<{ view?: string; page?: string }> }) {
  await requirePermission('leads.read');
  const q = await searchParams;
  const page = Math.max(Number(q.page) || 1, 1);
  const view = VIEWS.some(([v]) => v === q.view) ? q.view! : 'all';
  const list = await api<{ items: Row[]; total: number; page: number; pageSize: number; waiting: number }>('/chats', { query: { view, page } });
  return (
    <>
      <PageHead title="Chats" intro="Conversations with the property assistant. Replies that wait for approval aren’t seen by the visitor until someone sends them." />
      <div className="actions" style={{ marginBottom: 'var(--space-md)' }}>
        {VIEWS.map(([v, text]) => <Link key={v} className={`chip${view === v ? ' brand' : ''}`} href={`/chats?view=${v}`}>{text}{v === 'waiting' ? ` (${list.waiting})` : ''}</Link>)}
        <Link className="chip" href="/chats/calls">Calls</Link>
      </div>
      {list.items.length ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Who</th><th>Looking for</th><th>Last message</th><th>Handled by</th><th>When</th></tr></thead>
            <tbody>
              {list.items.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/chats/${c.id}`}>{c.leadName ?? c.contact.name ?? 'Visitor'}</Link><span className="sub">{CHANNEL_WORDS[c.channel] ?? c.channel}</span></td>
                  <td>{c.needs.purpose ? label(c.needs.purpose) : '—'}<span className="sub">{[c.needs.areas?.map((a) => label(a.replace(/-/g, ' '))).join(', '), c.needs.budgetMax ? `up to ${money(c.needs.budgetMax)}` : ''].filter(Boolean).join(' · ')}</span></td>
                  <td className="clip" dir="auto">{c.lastText ?? '—'}</td>
                  <td>{c.waiting ? <span className="chip warn">Reply to approve</span> : <span className={`chip ${STATE_WORDS[c.state]?.tone ?? ''}`}>{STATE_WORDS[c.state]?.text ?? c.state}</span>}{c.agentName ? <span className="sub">{c.agentName}</span> : null}</td>
                  <td>{when(c.lastMessageAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title={view === 'waiting' ? 'No replies to approve' : 'No chats yet'}>{view === 'waiting' ? 'Replies the assistant writes show here when approval is switched on.' : 'Chats appear here once the assistant is on and someone writes to it.'}</Empty>}
      <Pager page={list.page} pageSize={list.pageSize} total={list.total} href={(p) => `/chats?view=${view}&page=${p}`} />
    </>
  );
}
