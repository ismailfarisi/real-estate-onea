# Admin panel shell: side panel, header, phone layout

Approved 2026-12-13. A small change: only the frame around the admin pages changes; every page keeps working as it does.

## Why

Agents and managers use the admin panel on laptops and, more and more, on phones between viewings. Today the
side panel is a plain list with no icons or grouping, there is no header (no search, alerts or account menu
in reach), and on a phone the whole menu stacks above the page so the first screen is all links, and the page
scrolls sideways.

## Goals

- Desktop: a grouped side panel with icons and the alerts count, which collapses to an icon strip and remembers it.
- A header that stays at the top: lead search (name, phone or email), a "New" menu (listing and lead, by
  permission), the alerts bell with its count, and an account menu (name, role, sign out).
- Phone (up to 860px): a top bar with a menu button that slides the full side panel in as a drawer, the page
  title, and the bell; a bottom tab bar with the most used places, filtered by role; no sideways scrolling;
  full-width filters, a two-column KPI strip, thumb-sized targets.

## Non-goals

No change to any page's content, data or rules. No new design language: same tokens, fonts and colours
(`packages/ui/tokens.css`, `apps/admin/src/app/admin.css`).

## Anti-goals

- Anything that needs JavaScript to reach a page: links stay links; the drawer and menus degrade to usable
  markup without JS.
- Hiding a page a role could reach before; the tab bar and menus follow the same permissions as the side panel.

## Approaches

1. **Keep the visual language, rebuild the shell (chosen).** One layout used by every page; a small client
   component for the drawer, collapse and menus; CSS for the rest.
2. Adopt a UI kit (a sidebar/drawer library). Rejected: a dependency and a second design language for a
   handful of components.
3. Separate mobile pages. Rejected: two places to keep in step; the pages already reflow.

## Decided

- Groups: **Work** (Dashboard, Alerts, Leads, Lead pool, Listings, Deals) and **Brokerage** (People & teams,
  Website content, Settings). Same permission per item as today.
- Phone tab bar: up to four of Dashboard, Leads, Lead pool, Alerts (those the role may see), then **More**,
  which opens the drawer.
- "New" menu: New listing (`/listings/new`, `listings.create`), Add a lead (`/leads?add=1#add-lead`, which opens
  the existing "Add a lead by hand" form; `leads.create`). Hidden when the role has neither.
- Header search sends `q` to `/leads` (the leads page already filters by it); shown to roles with `leads.read`.
- The collapsed state is kept in a cookie so the server renders it without a flash.

## Left to the builder

Icon drawing (inline SVG line icons, 20px, `currentColor`), exact spacing within the existing scale, focus and
Escape handling for the drawer and menus, and the reduced-motion behaviour (no slide when it's set).
