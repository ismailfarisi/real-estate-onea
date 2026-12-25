import Link from 'next/link';
import { Empty, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { when } from '@/lib/format';
import { requirePermission } from '@/lib/session';

export const metadata = { title: 'Activity log' };

interface Item { id: string; action: string; entity: string; entityId: string | null; data: Record<string, unknown>; createdAt: string; actorId: string | null; actorName: string | null }
interface Page { items: Item[]; page: number; pageSize: number; hasMore: boolean }

const GROUPS: [string, string][] = [
  ['', 'Everything'], ['security', 'Sign-ins and passwords'], ['people', 'People and teams'], ['leads', 'Leads'],
  ['listings', 'Listings'], ['deals', 'Deals'], ['website', 'Website and landing pages'], ['settings', 'Settings'],
];

/** Plain words for the actions people look for most; the rest are shown from their code name. */
const WORDS: Record<string, string> = {
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'auth.login_failed': 'Wrong password',
  'auth.locked': 'Locked after too many wrong passwords',
  'auth.login_refused_locked': 'Tried to sign in while locked',
  'auth.login_refused': 'Sign-in refused (blocked or left)',
  'auth.reset_requested': 'Asked for a password reset link',
  'auth.session_ended': 'Ended a sign-in',
  'auth.other_sessions_ended': 'Signed out on other devices',
  'account.password_changed': 'Changed their password',
  'account.password_change_failed': 'Gave a wrong current password',
  'account.password_reset': 'Reset their password by email link',
  'account.invite_accepted': 'Accepted the invitation',
  'account.profile_updated': 'Updated their details',
  'account.recovery_link_made': 'Recovery link made on the server',
  'user.created': 'Added a person',
  'user.invited': 'Invited a person',
  'user.updated': 'Changed a person',
  'user.reset_link_sent': 'Emailed someone a reset link',
  'user.signed_out_everywhere': 'Signed someone out everywhere',
  'user.sign_in_blocked': 'Blocked someone’s sign-in',
  'user.sign_in_unblocked': 'Let someone sign in again',
  'user.unlocked': 'Unlocked someone',
  'site.updated': 'Changed the website’s details',
  'site.branding_updated': 'Changed the website’s look and wording',
  'user.terminated': 'Ended someone’s access',
};
const describe = (a: string) => WORDS[a] ?? a.replace(/[._]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** A few useful details, never whole records. */
function details(d: Record<string, unknown>) {
  const bits: string[] = [];
  if (typeof d.ip === 'string') bits.push(`from ${d.ip}`);
  if (typeof d.failures === 'number') bits.push(`${d.failures} in a row`);
  if (typeof d.reason === 'string') bits.push(d.reason);
  if (typeof d.role === 'string') bits.push(d.role.replace(/_/g, ' '));
  if (Array.isArray(d.fields) && d.fields.length) bits.push(`changed ${d.fields.join(', ')}`);
  if (d.passwordChanged === true) bits.push('new password');
  if (typeof d.ended === 'number') bits.push(`${d.ended} ended`);
  if (typeof d.name === 'string') bits.push(d.name);
  return bits.join(' · ');
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<{ group?: string; page?: string }> }) {
  await requirePermission('audit.read');
  const sp = await searchParams;
  const group = GROUPS.some(([g]) => g === sp.group) ? sp.group : '';
  const page = Math.min(1000, Math.max(1, Number(sp.page) || 1));
  const data = await api<Page>('/audit', { query: { group: group || undefined, page, pageSize: 50 } });
  const href = (p: number) => `/activity?${new URLSearchParams({ ...(group ? { group } : {}), page: String(p) })}`;

  return (
    <>
      <PageHead title="Activity log" intro="Who did what and when: sign-ins, password changes, changes to people, listings, leads and settings. Kept for the record; nobody can edit it." />
      <form className="filters" method="get">
        <select name="group" defaultValue={group} aria-label="Show">
          {GROUPS.map(([g, l]) => <option key={g} value={g}>{l}</option>)}
        </select>
        <button className="btn" type="submit">Show</button>
      </form>
      {data.items.length ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{when(i.createdAt)}</td>
                  <td>{i.actorName ?? (i.actorId ? 'Someone who has left' : 'The system')}</td>
                  <td>{describe(i.action)}</td>
                  <td className="sub">{details(i.data)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="Nothing recorded yet">Activity shows up here as people sign in and make changes.</Empty>
      )}
      <nav className="actions section" aria-label="Pages">
        {data.page > 1 ? <Link className="btn small" href={href(data.page - 1)}>Newer</Link> : null}
        {data.hasMore ? <Link className="btn small" href={href(data.page + 1)}>Older</Link> : null}
      </nav>
    </>
  );
}
