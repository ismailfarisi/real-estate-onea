# Real estate system

A CRM and public website for Dubai brokerages, built for one brokerage first and ready to serve several. It covers sales, rentals and off-plan, and includes:

- lead management: auto-assignment, a lead pool, no-response escalation and repeat-enquiry handling
- listing management with admin approval and Property Finder, Bayut and Dubizzle feeds
- deals with commission splits and agent payouts
- a CMS for the website, dashboards and agent KPIs

```
apps/api      NestJS API (Postgres, Drizzle ORM). All business rules live here.
apps/admin    Next.js admin panel for owners, admins, team leaders, agents, listing coordinators and marketing.
apps/web      Next.js public website: search, property pages, areas, off-plan projects, agents, guides, enquiries.
packages/shared  Roles, permissions, enums and default settings shared by all three apps.
packages/ui      Design tokens and base CSS (Impeccable principles) shared by both frontends.
```

## Run it locally

You need Node 22+, pnpm 10 and Postgres 16. The quickest way to get Postgres is `docker compose up -d`.

```bash
cp .env.example .env            # set JWT_SECRET to a long random string
pnpm install
pnpm build                      # builds shared, the API and both frontends
pnpm db:migrate                 # creates the tables
pnpm db:seed                    # demo brokerage "demo" with people, listings, leads and deals
                                # (pnpm db:seed --reset wipes and recreates it)
pnpm dev:api                    # http://localhost:4000
pnpm dev:admin                  # http://localhost:3001
pnpm dev:web                    # http://localhost:3000
```

The frontends default to `API_URL=http://localhost:4000` and `TENANT_SLUG=demo`. Set them in the shell (or an `.env.local` in each app) for anything else.

### Demo sign-ins

Brokerage: `demo`. The password for every demo account is `ChangeMe-2026!`.

| Role | Email | What they see |
| --- | --- | --- |
| Owner | owner@demo.test | Everything |
| Admin | admin@demo.test | Everything; approves listings |
| Team leader | tl.marina@demo.test, tl.downtown@demo.test | Their team's leads, listings, deals and numbers |
| Agent | sara@, james@, mei@, rahul@, fatima@, ivan@demo.test | Their own leads and deals; all listings |
| Listing coordinator | listings@demo.test | Creates and edits listings for anyone; can't approve |
| Marketing | marketing@demo.test | Website content and agent profiles |

## How it fits together

- **Multi-brokerage from day one.** Every table has a `tenant_id`. The tenant always comes from the signed-in user's token, never from the request, so one brokerage can't read another's data. The website addresses a brokerage by its slug.
- **Roles are fixed** (owner, admin, team leader, agent, listing coordinator, marketing). Each permission has a scope: `own`, `team` or `all`. The whole matrix is one table in `packages/shared/src/roles.ts`, and the API resolves scopes into query filters in `apps/api/src/common/access.service.ts`.
- **Sign-in** uses a JWT. On every request the API re-reads the user, so ending someone's access or changing their role takes effect immediately, not when the token runs out. The admin panel keeps the token in an httpOnly cookie and calls the API from the server, so the token never reaches the browser.
- **Routing rules are pure functions** in `apps/api/src/modules/assignment/engine.ts`, which makes them easy to test. Assignment takes a per-brokerage database lock, so two leads arriving at once can't both be given to the same "next" agent.
- **Background jobs** run once a minute: no-response escalation, returning unworked pool claims, and starting and ending leave. They take a Postgres advisory lock, so only one API instance runs them. Set `JOBS_ENABLED=false` on extra replicas if you like.
- **Settings** are stored per brokerage and merged over the defaults in `packages/shared/src/settings.ts`. They're editable in the admin panel under Settings.

### The rules, and where to change them

| Situation | Default | Setting |
| --- | --- | --- |
| New lead on a listing | Goes to the listing's agent | `assignment.useListingAgent` |
| New lead for an area | Goes to the team that covers the area (agents before the leader, in turn) | `assignment.useAreaTeam` |
| Anything else | Round-robin among available agents (or straight to the pool) | `assignment.fallback` |
| Same person again (phone or email) | Goes to the agent who already has them, even if they claimed them from the pool and haven't called yet | `duplicates.strategy`, `duplicates.matchWindowDays` |
| No first contact in time | After 30 minutes, moves to the next agent in the team; after 3 moves, to the team leader | `noResponse.*` (action can be `team_leader` straight away) |
| Lead pool | 20 claims per agent per day; unworked claims return after 72 hours | `pool.*` |
| Agent leaves the company | Access ends at once; open leads go to the team leader (or round-robin, or the pool); listings move too; deals in progress are listed for a split review | `agentExit.onTerminate` |
| Agent goes on leave | Keeps their leads, gets no new ones (or hand to team leader or round-robin, or one named cover agent) | `agentExit.onLeave`, `agentExit.pauseAssignmentsOnLeave` |
| Listing goes live | Needs admin approval with a permit, contract type, contract end date, price and a photo | `listings.*` |
| Agent edits a live listing | If price, photos, title, description or size change, it goes back for approval | `listings.requireApproval` |
| Commission | 2% for sales and 5% for rent unless entered; split between agents by share, each at their own rate | `commission.defaultAgentSharePercent` |
| WhatsApp and call tracking | Off; offered as an option, never compulsory | `integrations.*` |

Lead stages are per brokerage. The defaults are New, Contacted, Viewing, Offer, Won and Lost. Each stage is tagged open, won or lost, so reports keep working when a brokerage adds its own stages. A stage that is in use is archived instead of deleted.

### Portal feeds

Each brokerage gets public XML feeds of approved listings, for each portal the listing is ticked for:

```
GET /feeds/{brokerage}/property-finder.xml
GET /feeds/{brokerage}/bayut.xml
GET /feeds/{brokerage}/dubizzle.xml
```

The field names follow the common shape of these feeds. Check them against each portal's current spec, which they share with brokerages, before going live. Adding a secret token to the feed address is on the list below.

### Website enquiries

`POST /public/{brokerage}/enquiries` creates a lead and routes it like any other. It is rate-limited per visitor and has a hidden honeypot field for bots. The website's server forwards the visitor's address, and the API only believes forwarded addresses from proxies listed in `TRUST_PROXY` (loopback by default).

## Design

Both frontends follow the [Impeccable](https://github.com/pbakaus/impeccable) design principles. The tokens are in `packages/ui/tokens.css`.

- **Colour:** OKLCH throughout.
  - Neutrals are tinted toward a warm sand hue, with no pure black or white.
  - One brand colour (deep palm green) and one accent (terracotta), kept for the single most important action on a screen.
  - Status colours are used only for status.
- **Type:**
  - The website uses fluid `clamp()` sizes, with Gloock for display and Hanken Grotesk for text.
  - The admin panel uses a fixed rem scale with tabular numbers.
- **Space:** a 4pt scale with semantic names.
- **Restraint:**
  - The dashboard is a single KPI strip and plain tables, not a grid of cards.
  - The website's listings are image-led, with no boxes around them.
  - The areas section is a text list.
  - There are no gradients, glass effects or nested cards.
- **Motion:** only transform and opacity, with exponential ease-out, and it respects reduced motion.
- **Copy:** empty states tell people what to do next. Rarely used forms sit behind "Add…" disclosures, so everyday screens stay short.

## Tests

```bash
pnpm test                                   # unit tests
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/realestate_test pnpm test
                                            # adds the integration tests against a real Postgres
```

The unit tests cover:

- routing, escalation and hand-over rules
- the role and scope matrix
- commission splits in fils, so totals always add up
- listing approval rules
- phone number matching

The integration tests seed a database and call the HTTP API as each role. They check who sees what, pool claims and the daily cap, repeat enquiries, termination, and that one brokerage can't see another's data.

## Not built yet

- Photo and document upload (S3 or similar). Listings take photo links for now.
- Pulling leads back in from the portals (Property Finder, Bayut and Dubizzle lead APIs or email parsing).
- WhatsApp Business and call-tracking integrations (the settings switches exist).
- Notifications to agents (new lead, about to escalate) by email, push or WhatsApp.
- A CSV upload screen for big lead imports. The API takes up to 20,000 rows per call, and the admin panel has a paste box.
- An audit log screen (every change is already recorded in `audit_logs`).
- Two-factor sign-in for owners and admins, password reset by email, and a secret token on portal feed addresses.
- A Dockerfile per app, CI, backups and monitoring.
