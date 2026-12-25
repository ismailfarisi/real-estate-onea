/**
 * The admin panel's navigation (apps/admin/src/lib/nav.ts): which places, tabs and "New" actions each role
 * sees. These break if a role is shown a page it can't open, or loses one it could open before.
 */
import { describe, expect, it } from 'vitest';

// Loaded at run time: the admin panel is a separate project that this one's compiler doesn't build.
interface NavItem { href: string; label: string; icon: string; badge?: number }
interface Lib {
  navFor(can: (p: string) => boolean, unread: number): { label: string; items: NavItem[] }[];
  tabsFor(groups: { label: string; items: NavItem[] }[]): NavItem[];
  newMenuFor(can: (p: string) => boolean): { href: string; label: string }[];
  isActive(path: string, href: string): boolean;
  badgeText(n: number): string;
}
const { navFor, tabsFor, newMenuFor, isActive, badgeText } = (await import(new URL('../../admin/src/lib/nav.ts', import.meta.url).href)) as Lib;

const owner = () => true;
const marketing = (p: string) => ['listings.read', 'users.read', 'cms.manage'].includes(p);
const hrefs = (items: { href: string }[]) => items.map((i) => i.href);

describe('admin navigation', () => {
  it('gives an owner every place, grouped into Work and Brokerage', () => {
    const groups = navFor(owner, 3);
    expect(groups.map((g) => g.label)).toEqual(['Work', 'Brokerage']);
    expect(hrefs(groups[0].items)).toEqual(['/', '/notifications', '/leads', '/pool', '/chats', '/viewings', '/investors', '/listings', '/inventory', '/deals']);
    expect(hrefs(groups[1].items)).toEqual(['/people', '/content', '/landing', '/assistant', '/settings', '/activity']);
    expect(groups[0].items.find((i) => i.href === '/notifications')?.badge).toBe(3);
  });

  it('puts the four most used places an owner may open in the phone tab bar', () => {
    expect(hrefs(tabsFor(navFor(owner, 0)))).toEqual(['/', '/leads', '/pool', '/notifications']);
  });

  it('offers an owner a new listing and a new lead', () => {
    expect(hrefs(newMenuFor(owner))).toEqual(['/listings/new', '/leads?add=1#add-lead']);
  });

  it('shows marketing only what marketing may open', () => {
    const groups = navFor(marketing, 0);
    expect(hrefs(groups[0].items)).toEqual(['/notifications', '/listings', '/inventory']);
    expect(hrefs(groups[1].items)).toEqual(['/people', '/content', '/landing']);
    expect(hrefs(tabsFor(groups))).toEqual(['/notifications']);
    expect(newMenuFor(marketing)).toEqual([]);
  });

  it('drops a group with nothing in it', () => {
    const agent = (p: string) => ['leads.read', 'pool.claim', 'listings.read'].includes(p);
    expect(navFor(agent, 0).map((g) => g.label)).toEqual(['Work']);
  });

  it('shows no alerts badge when nothing is unread', () => {
    expect(navFor(owner, 0)[0].items.find((i) => i.href === '/notifications')?.badge).toBeUndefined();
  });

  it('marks the current page, with the dashboard only on its own address', () => {
    expect(isActive('/', '/')).toBe(true);
    expect(isActive('/leads', '/')).toBe(false);
    expect(isActive('/leads/abc', '/leads')).toBe(true);
    expect(isActive('/leadsx', '/leads')).toBe(false);
  });

  it('caps the badge at 99+', () => {
    expect(badgeText(7)).toBe('7');
    expect(badgeText(99)).toBe('99');
    expect(badgeText(100)).toBe('99+');
  });
});
