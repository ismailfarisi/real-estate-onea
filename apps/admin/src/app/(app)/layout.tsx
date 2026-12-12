import { cookies } from 'next/headers';
import { ROLE_LABELS, type Permission } from '@re/shared';
import { Nav } from '@/components/nav';
import { api } from '@/lib/api';
import { can, getSession } from '@/lib/session';
import { signOut } from '../login/actions';

const NAV: { href: string; label: string; needs?: Permission }[] = [
  { href: '/', label: 'Dashboard', needs: 'reports.read' },
  { href: '/notifications', label: 'Alerts' },
  { href: '/leads', label: 'Leads', needs: 'leads.read' },
  { href: '/pool', label: 'Lead pool', needs: 'pool.claim' },
  { href: '/listings', label: 'Listings', needs: 'listings.read' },
  { href: '/deals', label: 'Deals', needs: 'deals.read' },
  { href: '/people', label: 'People & teams', needs: 'users.read' },
  { href: '/content', label: 'Website content', needs: 'cms.manage' },
  { href: '/settings', label: 'Settings', needs: 'settings.manage' },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const org = (await cookies()).get('re_org')?.value ?? 'Brokerage';
  // The unread count is a nicety: if it can't be read, the panel still works.
  const unread = await api<number>('/notifications/unread-count', { timeoutMs: 3000 }).catch(() => 0);
  const items = NAV.filter((n) => !n.needs || can(session, n.needs)).map((n) => (n.href === '/notifications' ? { ...n, badge: Number(unread) || 0 } : n));
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <b>{org}</b>
          <span>Admin panel</span>
        </div>
        <Nav items={items} />
        <div className="side-foot">
          <div>
            {session.user.name}
            <small style={{ display: 'block' }}>{ROLE_LABELS[session.user.role]}</small>
          </div>
          <form action={signOut}>
            <button className="btn small" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
