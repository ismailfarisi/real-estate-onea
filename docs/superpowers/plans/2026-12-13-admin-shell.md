# Admin Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the admin panel a grouped, collapsible side panel, a sticky header, and a phone layout with a drawer and tab bar, without changing any page.

**Architecture:** What each role sees (groups, tabs, "New" items, active link) is decided by pure functions in `apps/admin/src/lib/nav.ts`, tested from the API's vitest suite like `web-filters.spec.ts`. `app/(app)/layout.tsx` stays a server component that reads the session, unread count and collapse cookie, and renders one client component, `components/shell.tsx`, which owns the drawer, collapse toggle and menus. Styles live in `app/admin.css`.

**Tech Stack:** Next.js 16 (App Router), React 19, plain CSS on `packages/ui/tokens.css`, vitest 5 (in `apps/api`).

**Spec:** `docs/superpowers/specs/2026-12-13-admin-shell-design.md`

## Global Constraints

- No change to any page's content, data or rules; only the frame and the one `id`/`open` on the add-lead form.
- Same tokens, fonts and colours; no new dependencies, no icon library (inline SVG, 20px, `currentColor`).
- Phone layout applies at `max-width: 860px` (the breakpoint `admin.css` already uses).
- Groups: Work = Dashboard, Alerts, Leads, Lead pool, Listings, Deals; Brokerage = People & teams, Website content, Settings. Permissions per item unchanged from today's `NAV`.
- Tab bar: up to four of `/`, `/leads`, `/pool`, `/notifications` that the role may see, in that order, then More.
- New menu: New listing `/listings/new` (`listings.create`); Add a lead `/leads?add=1#add-lead` (`leads.create`).
- Header search: `GET /leads?q=` , only with `leads.read`.
- Collapse cookie: `re_side=collapsed`, path `/`, one year; ignored on phones.
- Links stay links; menus are `<details>` so they open without JS.

## Review Focus

- A role with few permissions (marketing: no leads, no pool) → no search box, no empty New menu, tab bar shows only what it may open plus More.
- Opening a page from the drawer → the drawer closes, focus returns, page scroll unlocked; Escape closes it too.
- A collapsed side panel on desktop, then a phone-width window → full drawer, not the icon strip.
- Unread count above 99 → badge reads `99+` in the side panel, bell and tab bar alike.
- A wide table (dashboard agents, leads list) on a 390px screen → scrolls inside its box; the page never scrolls sideways.

---

### Task 1: Navigation model

**Files:**
- Create: `apps/admin/src/lib/nav.ts`
- Test: `apps/api/test/admin-nav.spec.ts`

**Interfaces:**
- Produces:
  - `type NavItem = { href: string; label: string; icon: IconName; badge?: number }`
  - `type IconName = 'dashboard' | 'alerts' | 'leads' | 'pool' | 'listings' | 'deals' | 'people' | 'content' | 'settings' | 'plus' | 'search' | 'menu' | 'more' | 'collapse'`
  - `navFor(can: (p: string) => boolean, unread: number): { label: string; items: NavItem[] }[]` — groups with no visible item are dropped; Alerts carries `badge: unread` when > 0.
  - `tabsFor(groups): NavItem[]` — at most 4.
  - `newMenuFor(can): { href: string; label: string }[]`
  - `isActive(path: string, href: string): boolean` — `/` only on `/`; others on exact or `href + '/'` prefix.
  - `badgeText(n: number): string` — `'99+'` above 99.
  - Imports nothing at run time (`import type` only), so the API's vitest can load it.

- [ ] **Step 1: Write the failing tests** in `admin-nav.spec.ts`, loading the file with `await import(new URL('../../admin/src/lib/nav.ts', import.meta.url).href)`:
  - owner (`can = () => true`, unread 3): two groups labelled `Work`, `Brokerage`; Work hrefs `['/', '/notifications', '/leads', '/pool', '/listings', '/deals']`; Alerts badge 3; `tabsFor` hrefs `['/', '/leads', '/pool', '/notifications']`; `newMenuFor` hrefs `['/listings/new', '/leads?add=1#add-lead']`.
  - marketing (`can = p => ['listings.read', 'users.read', 'cms.manage'].includes(p)`): Work hrefs `['/notifications', '/listings']`; `tabsFor` hrefs `['/notifications']`; `newMenuFor` is `[]`.
  - unread 0 → Alerts has no `badge`.
  - `isActive('/', '/')` true; `isActive('/leads', '/')` false; `isActive('/leads/abc', '/leads')` true; `isActive('/leadsx', '/leads')` false.
  - `badgeText(7) === '7'`, `badgeText(100) === '99+'`.

- [ ] **Step 2: Run** `pnpm --filter @re/api exec vitest run test/admin-nav.spec.ts` — expect FAIL (module not found).
- [ ] **Step 3: Implement `nav.ts`** with the item table from Global Constraints (permissions as in today's `layout.tsx` `NAV`).
- [ ] **Step 4: Run** the same command — expect PASS.
- [ ] **Step 5: Commit** `feat(admin): navigation model for the new shell`.

### Task 2: Shell components and layout

**Files:**
- Create: `apps/admin/src/components/icons.tsx` — `Icon({ name: IconName, size?: number })`.
- Create: `apps/admin/src/components/shell.tsx` (`'use client'`) — `Shell({ org, user: { name, role }, groups, tabs, newItems, unread, collapsed, canSearch, signOut: React.ReactNode, children })`.
- Modify: `apps/admin/src/app/(app)/layout.tsx` — build props with Task 1 functions, read `re_side` cookie, pass the existing sign-out `<form action={signOut}>` as `signOut`.
- Delete: `apps/admin/src/components/nav.tsx` (replaced).
- Modify: `apps/admin/src/app/(app)/leads/page.tsx:119` — `<details className="disclose" id="add-lead" open={sp.add === '1'}>`.

**Interfaces:**
- Consumes: Task 1 `navFor`, `tabsFor`, `newMenuFor`, `isActive`, `badgeText`, `NavItem`, `IconName`.
- Produces class names Task 3 styles: `.shell[data-collapsed]`, `.side`, `.side-group`, `.side-toggle`, `.topbar`, `.topbar-search`, `.menu` (a `<details>`), `.bell`, `.drawer-backdrop`, `.shell[data-drawer='open']`, `.tabbar`, `.main`.

Behaviour the implementer must get right: the drawer closes on `usePathname()` change and on Escape, locks `document.body` scroll while open and returns focus to the menu button; the collapse toggle flips `data-collapsed` and writes the cookie; `<details>` menus close when a link inside is clicked; the side panel in collapsed mode shows each label as `title` and keeps `aria-label`s.

- [ ] **Step 1:** Implement the files above.
- [ ] **Step 2: Typecheck** `pnpm --filter @re/admin typecheck` — expect no errors.
- [ ] **Step 3: Commit** `feat(admin): side panel, header, drawer and tab bar`.

### Task 3: Styles and phone layout

**Files:**
- Modify: `apps/admin/src/app/admin.css` — replace the `.shell`/`.side`/`.brand`/`.nav`/`.side-foot` block (lines 4–21) and the shell part of the `max-width: 860px` rule (line 143); add topbar, menus, tab bar, drawer; phones: `.kpis` two columns, filter forms full width, 44px targets, `.main` bottom padding for the tab bar, `overflow-x: clip` on `.shell`; `prefers-reduced-motion` drops the slide.

- [ ] **Step 1:** Write the styles.
- [ ] **Step 2: Build** `pnpm --filter @re/admin build` — expect success.
- [ ] **Step 3: Look at it** at 1366×900 and 390×844 against the live API (`API_URL=https://onea-api.switeaz.com pnpm --filter @re/admin dev`), signed in as owner and as marketing: dashboard, leads list, leads board, a lead, listings, settings; drawer open/close, collapse, both menus, `document.documentElement.scrollWidth <= innerWidth` on every page at 390px.
- [ ] **Step 4: Commit** `feat(admin): phone layout and shell styles`, push to `main` (deploys after CI).
