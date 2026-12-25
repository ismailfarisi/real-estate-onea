import Link from 'next/link';
import { Empty, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { count, when } from '@/lib/format';
import { requirePermission } from '@/lib/session';
import { callLength, callOutcome, type CallsReport } from '../words';

export const metadata = { title: 'Calls' };

export default async function CallsPage() {
  await requirePermission('leads.read');
  const r = await api<CallsReport>('/calls');
  return (
    <>
      <PageHead title="Calls" back={{ href: '/chats', label: 'Chats' }} intro="Calls with the property assistant, newest first. What was said is kept in writing under each one." />
      {r.ready ? <p className="muted" style={{ marginBottom: 'var(--space-md)' }}>{count(r.usedMinutes)} of {count(r.dailyMinutes)} minutes used today.</p> : null}
      {r.calls.length ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>When</th><th>Kind</th><th>Length</th><th>How it ended</th><th>Lead</th><th>Recording</th></tr></thead>
            <tbody>
              {r.calls.map((c) => (
                <tr key={c.id}>
                  <td>{c.conversationId ? <Link href={`/chats/${c.conversationId}`}>{when(c.at)}</Link> : when(c.at)}</td>
                  <td>{c.direction === 'web' ? 'From the website' : 'We phoned'}{c.by || c.about ? <span className="sub">{[c.by, c.about].filter(Boolean).join(': ')}</span> : null}</td>
                  <td className="mono">{callLength(c.seconds)}</td>
                  <td>{callOutcome(c)}</td>
                  <td>{c.leadId ? <Link href={`/leads/${c.leadId}`}>Open</Link> : '—'}</td>
                  <td>{c.recorded ? 'Kept' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty title="No calls yet">Calls appear here once visitors talk to the assistant. Agents see the calls of their own leads on the lead’s page.</Empty>}
    </>
  );
}
