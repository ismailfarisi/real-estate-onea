import { cookies } from 'next/headers';
import { ROLE_LABELS } from '@re/shared';
import { Shell } from '@/components/shell';
import { api } from '@/lib/api';
import { navFor, newMenuFor, tabsFor } from '@/lib/nav';
import { can, getSession } from '@/lib/session';
import { signOut } from '../login/actions';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const jar = await cookies();
  const org = jar.get('re_org')?.value ?? 'Brokerage';
  // The unread count is a nicety: if it can't be read, the panel still works.
  const unread = Number(await api<number>('/notifications/unread-count', { timeoutMs: 3000 }).catch(() => 0)) || 0;
  const allowed = (p: Parameters<typeof can>[1]) => can(session, p);
  const groups = navFor(allowed, unread);
  return (
    <Shell
      org={org}
      user={{ name: session.user.name, role: ROLE_LABELS[session.user.role] }}
      groups={groups}
      tabs={tabsFor(groups)}
      newItems={newMenuFor(allowed)}
      unread={unread}
      collapsed={jar.get('re_side')?.value === 'collapsed'}
      canSearch={can(session, 'leads.read')}
      signOut={
        <form action={signOut}>
          <button className="btn small" type="submit">Sign out</button>
        </form>
      }
    >
      {children}
    </Shell>
  );
}
