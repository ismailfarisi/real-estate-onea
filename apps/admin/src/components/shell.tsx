'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { badgeText, isActive, type NavGroup, type NavItem } from '@/lib/nav';
import { Icon } from './icons';

type Props = {
  org: string;
  user: { name: string; role: string };
  groups: NavGroup[];
  tabs: NavItem[];
  newItems: { href: string; label: string }[];
  unread: number;
  /** The side panel was collapsed to icons last time (a cookie, so the server renders it the same way). */
  collapsed: boolean;
  /** May search leads from the header. */
  canSearch: boolean;
  /** The sign-out form: a server action, so it is rendered by the layout. */
  signOut: React.ReactNode;
  children: React.ReactNode;
};

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** The admin panel's frame: side panel (a drawer on phones), header, and the phone tab bar. */
export function Shell({ org, user, groups, tabs, newItems, unread, collapsed: collapsedAtLoad, canSearch, signOut, children }: Props) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(collapsedAtLoad);
  const [drawer, setDrawer] = useState(false);
  const opener = useRef<HTMLElement | null>(null);
  const side = useRef<HTMLElement>(null);

  const current = groups.flatMap((g) => g.items).find((i) => isActive(path, i.href));

  const openDrawer = (e: React.MouseEvent<HTMLElement>) => {
    opener.current = e.currentTarget;
    setDrawer(true);
  };
  const closeDrawer = () => {
    setDrawer(false);
    opener.current?.focus();
  };

  // Going to another page closes the drawer.
  useEffect(() => setDrawer(false), [path]);

  // So does the screen growing past the phone layout (a tablet turned sideways), or the page would stay locked.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 861px)');
    const onChange = () => wide.matches && setDrawer(false);
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, []);

  // While the drawer is open: the page behind it doesn't scroll, Escape closes it, focus starts inside it.
  useEffect(() => {
    if (!drawer) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // The current page's link, not the search box, which would open the phone keyboard.
    side.current?.querySelector<HTMLElement>(".nav a[aria-current='page'], .nav a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = before;
      document.removeEventListener('keydown', onKey);
    };
  }, [drawer]);

  // Header menus (<details>) close on a click outside them, on Escape, and after choosing an item.
  useEffect(() => {
    const closeMenus = (keep?: Node | null) =>
      document.querySelectorAll<HTMLDetailsElement>('details.menu[open]').forEach((d) => {
        if (!keep || !d.contains(keep)) d.open = false;
      });
    const onDown = (e: PointerEvent) => closeMenus(e.target as Node);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  useEffect(() => document.querySelectorAll<HTMLDetailsElement>('details.menu[open]').forEach((d) => (d.open = false)), [path]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = next ? 're_side=collapsed; path=/; max-age=31536000; samesite=lax' : 're_side=; path=/; max-age=0; samesite=lax';
  };

  const search = (
    <form className="topbar-search" action="/leads" role="search">
      <Icon name="search" size={18} />
      <input type="search" name="q" placeholder="Search leads by name, phone or email" aria-label="Search leads" />
    </form>
  );

  return (
    <div className="shell" data-collapsed={collapsed ? '' : undefined} data-drawer={drawer ? 'open' : undefined}>
      <aside className="side" ref={side} id="side-panel" aria-label="Main menu">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">{initials(org).slice(0, 1) || 'B'}</span>
          <span className="brand-text">
            <b>{org}</b>
            <span>Admin panel</span>
          </span>
        </div>
        {canSearch ? <div className="side-search">{search}</div> : null}
        <nav className="nav" aria-label="Main">
          {groups.map((g) => (
            <div className="side-group" key={g.label}>
              <span className="side-group-label">{g.label}</span>
              {g.items.map((i) => (
                <Link key={i.href} href={i.href} aria-current={isActive(path, i.href) ? 'page' : undefined} title={collapsed ? i.label : undefined} aria-label={i.badge ? `${i.label}, ${i.badge} unread` : undefined}>
                  <Icon name={i.icon} />
                  <span className="nav-label">{i.label}</span>
                  {i.badge ? <span className="nav-badge" aria-hidden="true">{badgeText(i.badge)}</span> : null}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <Link className="side-user" href="/account" title="Your account and password">
            <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
            <span className="side-user-text">
              {user.name}
              <small>{user.role}</small>
            </span>
          </Link>
          <div className="side-signout">{signOut}</div>
          <button type="button" className="side-toggle" onClick={toggleCollapsed} aria-pressed={collapsed} title={collapsed ? 'Expand menu' : 'Collapse menu'}>
            <Icon name="collapse" />
            <span className="nav-label">{collapsed ? 'Expand' : 'Collapse'}</span>
          </button>
        </div>
      </aside>
      <div className="drawer-backdrop" onClick={closeDrawer} aria-hidden="true" />

      <div className="frame">
        <header className="topbar">
          <button type="button" className="icon-btn topbar-menu" onClick={openDrawer} aria-label="Open menu" aria-controls="side-panel" aria-expanded={drawer}>
            <Icon name="menu" />
          </button>
          <span className="topbar-title">{current?.label ?? org}</span>
          {canSearch ? search : <span className="topbar-spacer" />}
          {newItems.length ? (
            <details className="menu">
              <summary className="btn primary small">
                <Icon name="plus" size={18} />
                <span className="hide-phone">New</span>
              </summary>
              <div className="menu-panel" role="menu">
                {newItems.map((n) => (
                  <Link key={n.href} href={n.href} role="menuitem">{n.label}</Link>
                ))}
              </div>
            </details>
          ) : null}
          <Link className="icon-btn bell" href="/notifications" aria-label={unread ? `Alerts, ${unread} unread` : 'Alerts'}>
            <Icon name="alerts" />
            {unread ? <span className="dot-badge" aria-hidden="true">{badgeText(unread)}</span> : null}
          </Link>
          <details className="menu account">
            <summary className="account-btn" aria-label={`Account: ${user.name}`}>
              <span className="avatar" aria-hidden="true">{initials(user.name)}</span>
              <span className="hide-phone account-name">{user.name}</span>
            </summary>
            <div className="menu-panel" role="menu">
              <div className="menu-who">
                {user.name}
                <small>{user.role}</small>
              </div>
              <Link href="/account" role="menuitem">Your account and password</Link>
              {signOut}
            </div>
          </details>
        </header>

        <main className="main" id="main">{children}</main>
      </div>

      <nav className="tabbar" aria-label="Quick">
        {tabs.map((t) => (
          <Link key={t.href} href={t.href} aria-current={isActive(path, t.href) ? 'page' : undefined}>
            <span className="tab-icon">
              <Icon name={t.icon} />
              {t.badge ? <span className="dot-badge" aria-hidden="true">{badgeText(t.badge)}</span> : null}
            </span>
            <span>{t.href === '/' ? 'Home' : t.label === 'Lead pool' ? 'Pool' : t.label}</span>
          </Link>
        ))}
        <button type="button" onClick={openDrawer} aria-controls="side-panel" aria-expanded={drawer}>
          <span className="tab-icon"><Icon name="more" /></span>
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
