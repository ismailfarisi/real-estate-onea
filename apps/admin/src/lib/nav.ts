/**
 * What each person sees in the admin panel's frame: the side panel's groups, the phone tab bar and the
 * "New" menu. Every item needs the same permission as the page it opens, so nobody is shown a page they
 * can't use. Pure functions with no run-time imports, so the API's test suite can load this file.
 */
import type { Permission } from '@re/shared';

export type IconName =
  | 'dashboard' | 'alerts' | 'leads' | 'pool' | 'listings' | 'deals' | 'people' | 'content' | 'landing' | 'settings' | 'activity' | 'chats' | 'viewings' | 'assistant' | 'inventory' | 'investors'
  | 'plus' | 'search' | 'menu' | 'more' | 'collapse' | 'eye' | 'eye-off';

export type NavItem = { href: string; label: string; icon: IconName; badge?: number };
export type NavGroup = { label: string; items: NavItem[] };
type Can = (p: Permission) => boolean;

const GROUPS: { label: string; items: (Omit<NavItem, 'badge'> & { needs?: Permission })[] }[] = [
  {
    label: 'Work',
    items: [
      { href: '/', label: 'Dashboard', icon: 'dashboard', needs: 'reports.read' },
      { href: '/notifications', label: 'Alerts', icon: 'alerts' },
      { href: '/leads', label: 'Leads', icon: 'leads', needs: 'leads.read' },
      { href: '/pool', label: 'Lead pool', icon: 'pool', needs: 'pool.claim' },
      { href: '/chats', label: 'Chats', icon: 'chats', needs: 'leads.read' },
      { href: '/viewings', label: 'Viewings', icon: 'viewings', needs: 'leads.read' },
      { href: '/investors', label: 'Investors', icon: 'investors', needs: 'leads.read' },
      { href: '/listings', label: 'Listings', icon: 'listings', needs: 'listings.read' },
      { href: '/inventory', label: 'Inventory', icon: 'inventory', needs: 'listings.read' },
      { href: '/deals', label: 'Deals', icon: 'deals', needs: 'deals.read' },
    ],
  },
  {
    label: 'Brokerage',
    items: [
      { href: '/people', label: 'People & teams', icon: 'people', needs: 'users.read' },
      { href: '/content', label: 'Website content', icon: 'content', needs: 'cms.manage' },
      { href: '/landing', label: 'Landing pages', icon: 'landing', needs: 'cms.manage' },
      { href: '/assistant', label: 'Assistant', icon: 'assistant', needs: 'settings.manage' },
      { href: '/settings', label: 'Settings', icon: 'settings', needs: 'settings.manage' },
      { href: '/activity', label: 'Activity log', icon: 'activity', needs: 'audit.read' },
    ],
  },
];

/** The phone tab bar's places, most used first. */
const TABS = ['/', '/leads', '/pool', '/notifications'];

export function navFor(can: Can, unread: number): NavGroup[] {
  return GROUPS.map((g) => ({
    label: g.label,
    items: g.items
      .filter((i) => !i.needs || can(i.needs))
      .map(({ needs: _needs, ...i }) => (i.href === '/notifications' && unread > 0 ? { ...i, badge: unread } : i)),
  })).filter((g) => g.items.length > 0);
}

export function tabsFor(groups: NavGroup[]): NavItem[] {
  const all = groups.flatMap((g) => g.items);
  return TABS.map((href) => all.find((i) => i.href === href)).filter((i): i is NavItem => !!i).slice(0, 4);
}

export function newMenuFor(can: Can): { href: string; label: string }[] {
  return [
    ...(can('listings.create') ? [{ href: '/listings/new', label: 'New listing' }] : []),
    ...(can('leads.create') ? [{ href: '/leads?add=1#add-lead', label: 'Add a lead' }] : []),
  ];
}

export function isActive(path: string, href: string): boolean {
  return href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
}

export function badgeText(n: number): string {
  return n > 99 ? '99+' : String(n);
}
