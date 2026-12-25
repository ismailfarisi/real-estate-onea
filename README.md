# Real estate system

A CRM and public website for Dubai brokerages, built for one brokerage first and ready to serve several. It covers sales, rentals and off-plan, and includes:

- lead management: auto-assignment, a lead pool, no-response escalation and repeat-enquiry handling
- listing management with admin approval and Property Finder, Bayut and Dubizzle feeds
- deals with commission splits and agent payouts
- a CMS for the website, dashboards and agent KPIs
- photo, floor plan, video and brochure uploads to local disk or any S3-compatible store
- a public website in the brokerage's own theme, colours, logo and wording, with SEO search pages, a list/map toggle, full listing media, structured off-plan project pages with brochure downloads, and a valuation request flow that feeds lead routing

```
apps/api      NestJS API (Postgres, Drizzle ORM). All business rules live here.
apps/admin    Next.js admin panel for owners, admins, team leaders, agents, listing coordinators and marketing.
apps/web      Next.js public website: search, property pages, areas, off-plan projects, agents, guides, enquiries.
packages/shared  Roles, permissions, enums and default settings shared by all three apps.
packages/ui      Design tokens and base CSS (Impeccable principles) shared by both frontends, plus the website's themes (theme-mono.css, theme-harbour.css).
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
                                # the demo is an invented brokerage, Larkmoor Homes; --brand onea uses the first client's sample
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
- **Rate limits** count signed-in staff by their sign-in and visitors by their address, so an office of agents behind one admin-panel server isn't cut off. The website's server sends `SITE_API_KEY` with its page reads so they don't share one visitor's allowance; the enquiry, valuation and brochure forms stay limited per visitor. The limits are kept in each API instance's memory: with several instances, move them to a shared store (Redis).
- **Running it:** every API response has an `x-request-id` (kept from the caller when given) and the API writes one JSON line per request with its status and time (`ACCESS_LOG=false` turns it off). The website and admin panel give up on the API after `API_TIMEOUT_MS`, and the website still renders its header and footer if the API is down. All three apps send the usual safety headers (no framing by other sites, no MIME sniffing, HSTS in production).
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

Two more public forms become leads the same way, with the same limits and honeypot:

- `POST /public/{brokerage}/valuations`: "Get a valuation" from an owner who wants to sell or let. The lead's source is `valuation`, it is routed to the team for the chosen area, and the property details go in the lead's message.
- `POST /public/{brokerage}/projects/{slug}/brochure`: details left to download an off-plan brochure. It returns the brochure link and creates an off-plan lead for the project's area.

### Website pages and SEO

- **Search pages** live at `/buy`, `/rent` and `/off-plan`, each with an optional property type and area: `/buy/apartments/dubai-marina`. Each has its own heading, title, canonical link, breadcrumb and `ItemList` structured data, and links to the popular communities and types with counts. Filtered or paged views are `noindex`. Old `/properties?…` links redirect to the matching page.
- **List or map:** `?view=map` shows the results beside a map. The map is a small built-in tile viewer (no map library); set `MAP_TILE_URL` and `MAP_ATTRIBUTION` for your tile provider. The OpenStreetMap default is for trying the site only and is not allowed for production traffic.
- **Listing pages** have a photo gallery with a full-screen viewer, video (YouTube, Vimeo or an MP4), floor plans, a 360° tour link, a location map, the permit, and `RealEstateListing` structured data. Built phone first:
  - a fixed bar at the bottom with Call, WhatsApp and Book a viewing;
  - photos in a full-width strip you swipe through, with a counter;
  - the description cut to a few lines with Read more;
  - a mortgage calculator (deposit, term and rate; the minimum deposit follows the 20% / 30% above AED 5m / 50% off-plan limits) with a "Get pre-approved" enquiry, tagged `mortgage pre-approval` so it can be routed;
  - estimated rent and gross yield, and asking price per sq ft against the area average, from `GET /public/:brokerage/listings/:slug/market`. These use only the brokerage's own live listings (same area and type; same bedrooms for rent) and need at least two to compare. They are asking prices, not registered sale or rent prices;
  - back to results, share, and save. Saved homes are kept in the visitor's browser (up to 48) and shown at `/saved`, which looks them up with `GET /public/:brokerage/listings?slugs=a,b,c`; homes no longer live drop out;
  - a shorter header on phones.
- **Photos** go through Next's image optimiser, so a phone downloads a small AVIF or WebP copy instead of the full photo. Files in `/public`, the media address (`MEDIA_PUBLIC_URL`), the bucket address (`S3_PUBLIC_URL`) and any host in `IMAGE_HOSTS` are resized; anything else is shown as it is. Media served from this machine (local development) is resized only with `IMAGE_ALLOW_LOCAL=1`.
- **Off-plan projects** are edited in the admin panel with structured fields: developer, handover, starting price, payment plan steps (they must add up to 100%), unit types, brochure, gallery, floor plans and video.
- **`/sell`** is a three-step valuation request.
- **`/sitemap.xml`** lists the static pages, every search page that has homes, and each listing, project, area guide, article and advisor. `/robots.txt` points to it.

### Ready for AI agents

Built to Cloudflare's agent readiness checks (isitagentready.com):

- **`/robots.txt`** has a `Content-Signal` line (search, ai-input, ai-train) and its own group for AI search crawlers, assistants fetching a page for a person, and AI training crawlers. Set `AI_SEARCH`, `AI_INPUT` and `AI_TRAIN` (yes or no) on the website; the defaults allow AI search and answers and refuse training.
- **Markdown copies of every page:** add `.md` to any address (`/properties/x.md`, `/buy/villas.md?minBeds=4`, `/index.md` for the home page), or ask for the page with `Accept: text/markdown`. `src/proxy.ts` sends both to `app/md`, which answers with `text/markdown`, an `x-markdown-tokens` count and a canonical link to the HTML page.
- **`/llms.txt`** lists the main pages, searches, areas and projects as markdown links.
- **Link headers** on every page point to `/llms.txt`, `/.well-known/api-catalog`, `/openapi.json` and the page's markdown copy. Caddy adds `Vary: Accept`.
- **`/api/listings`** is a read-only JSON search (the same filters as the search pages, 24 homes a page at most), described by **`/openapi.json`** and listed in **`/.well-known/api-catalog`** (RFC 9727).
- **`/.well-known/agent-skills/index.json`** publishes one skill, `search-homes`, with its SHA-256 digest.
- **WebMCP:** in browsers that support `navigator.modelContext`, the site registers a read-only `search_homes` tool.
- **Structured data:** `RealEstateAgent` and `WebSite` on every page, `RealEstateListing`, `Residence`, `ItemList`, breadcrumbs, `Place` on area guides, `RealEstateAgent` on advisor pages, `BlogPosting` and `FAQPage`.

Only behind Cloudflare: automatic Markdown for Agents, AI Crawl Control and managed robots.txt, pay per crawl, Web Bot Auth checks of signed agents, and DNS-AID. There is no MCP server card or OAuth discovery, since the site has no sign-in for agents.

### Landing pages

Campaign pages are built in the admin panel under Landing pages and published on their own domains.

- **Start from a project.** Pick an off-plan project when creating a page and its photos, prices, unit types, payment plan, amenities and map are filled in. What the project doesn't have is left out, not invented.
- **Advert details** (Settings): Trakheesi permit number and QR code, developer, project number, escrow account and ORN appear in the page's footer. They are typed in, not checked with the Dubai Land Department.
- **Checklist before publishing** points out missing permit details, example text left in, an ended countdown and an untranslated Arabic page. It advises; it doesn't block.
- **Arabic**: Pages → Add an Arabic version copies the page, laid out right to left. The copied text still has to be translated by a person.
- **Trying a domain locally**: add `<name>.localtest.me` and open it on a production build (`next build`, `next start`). Under `next dev` pages on these names may not become interactive, so forms there fall back to a plain page load.

### Uploads

`POST /media` (permission `media.upload`) takes one file: JPEG, PNG or WebP photos up to 10 MB, PDF documents up to 25 MB, MP4 video up to 200 MB. The API checks the file's own bytes, not just its name, so a renamed file is refused. Files are stored under `{brokerage}/{year}/{month}/{random}.{ext}`.

- `STORAGE_DRIVER=local` (default) writes to `UPLOAD_DIR` and serves files from the API at `/media/…` with safe headers. `MEDIA_PUBLIC_URL` sets the address used in links.
- `STORAGE_DRIVER=s3` uploads to any S3-compatible store (AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO) using `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY`. `S3_PUBLIC_URL` is the public or CDN address of the bucket.

## Design

### The website's look, per brokerage

Everything that makes the website one brokerage's own is a setting, edited in the admin panel under **Website content → Look and wording** and stored on the brokerage (`tenants.branding`, rules in `packages/shared/src/branding.ts`):

- **Theme.** `mono` (the default: black ink on white, square corners, spaced capitals, numbered section marks) or `harbour` (a light header, one colour for actions, soft corners, sentence-case labels). Each is one stylesheet in `packages/ui`; a new theme is a new file plus its name and defaults in `branding.ts`.
- **Colours, fonts and corners** over the theme. Colours that would leave text or buttons hard to read are refused.
- **Logo, dark-background logo and tab icon.** Without them the name is set as text and the icon is its first letter.
- **Wording.** Two complete sets of homepage and page headlines (`advisory`, `plain`), and two headline styles ("Every Word Capitalised." or a plain sentence).
- **A notice** across the top, and a switch that keeps search engines and AI crawlers away.
- **Legal details** (licensed company, trade licence, privacy contact, how long enquiries are kept) that fill the marked gaps in the standard privacy notice and terms.

A brokerage with nothing saved gets the `mono` look. Name, contact details, tagline and promise are under Website content; emails, portal feeds, page titles, structured data, `llms.txt` and the markdown pages all take the name from there. `branding.spec.ts` fails if a client's name appears anywhere in the product's code.

### The website in other languages

English is the language a brokerage writes in. Arabic can be switched on per brokerage under **Look and wording → Languages**; until then nothing changes. Arabic pages live under `/ar` with a right-to-left layout, `hreflang` links, their own sitemap entries and a language link in the header.

- **The site's own words** are written in English in the code and wrapped in `t('…')`. `apps/web/src/lib/i18n/ar.ts` maps each to Arabic, with the plural forms Arabic needs. `languages.spec.ts` fails when a text has no Arabic. **This Arabic was written by software: have an Arabic speaker read it, then set `REVIEWED` in that file.**
- **Content** (brokerage details, areas, listings, pages, projects, advisors) has separate fields per language, in the `translations` table, edited under **Website content → Other languages**. Each is marked "needs a speaker's check" until someone who speaks the language ticks it, and long texts say so on the website. If the English changes, that field goes back to English until its translation is brought up to date.
- **To add a language:** add it to `LANGS` in `packages/shared/src/languages.ts`, copy `ar.ts`, and list the new file in `dictionaries.ts`. Stylesheets already use start and end instead of left and right.
- Landing pages keep their own language setting. The standard privacy notice and terms stay in English: legal text isn't translated by software.

The page patterns (search bar on the hero, list/map switch, card actions, gallery viewer, payment-plan steps, valuation stepper) are the common best practice across the leading Dubai brokerage sites, adapted rather than copied: no other brokerage's logos, images or text are used. The About page shows text a brokerage still has to supply as dashed "Placeholder" boxes.

The admin panel keeps the original Impeccable design:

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
pnpm test                                   # unit tests only
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/realestate_test REQUIRE_DB=1 pnpm test
                                            # the full suite against a real Postgres (351 tests)
```

With `REQUIRE_DB=1` a missing database fails the run instead of skipping the integration tests, so they can't be skipped by accident. CI (`.github/workflows/ci.yml`) runs typecheck, the full suite against Postgres 16, and a build of all three apps on every push and pull request.

- `rules.spec.ts`: routing, escalation and hand-over rules, commission splits in fils, listing approval rules, phone matching.
- `rbac.spec.ts`: every endpoint called as every role, checked against who should be allowed.
- `integration.spec.ts`: who sees what, pool claims and the daily cap, repeat enquiries, termination and "Move their leads", and that one brokerage can't see another's data.
- `validation.spec.ts`: strict input checks on every form: unknown fields refused, lengths, formats and numbers bounded, clear error messages.
- `features.spec.ts`: uploads (type sniffing, size limits, refused SVG and HTML), S3 request signing against AWS's test vector, listing media, search facets, valuation and brochure leads and their routing, and structured off-plan project data.
- `hardening.spec.ts`: a 10,000-row lead import in one request, CSV files with quotes and commas, request ids and safety headers, and rate limits that count each person (the website's server with its key, staff by sign-in, forms per visitor).
- `board.spec.ts`: the lead board (a column per stage, totals that match the list, only the leads each role may see), moving cards and the lost-reason rule, follow-up reminders and their due views on Dubai time, and all-or-nothing bulk changes.
- `search.spec.ts`: keyword search in any word order, `%` and `_` typed by visitors matched literally, drafts never shown, and that each website search uses its index.
- `filters.spec.ts`: the website listing filters (several areas and types, bedrooms exact or as a range with studios, bathrooms, size, price, furnishing, completion, rent period, amenities), that drafts never show, that a low above a high is refused, and the amenity list for the filter form.
- `web-filters.spec.ts`: the website keeps one area and one type in the path and the rest as query values, round-trips every filter through the address, drops bad values before they reach the API, and builds a removable chip per filter.
- `alerts.spec.ts`: one alert per kind of failure with a count of repeats, no alerts for 4xx answers, the API surviving a lost database connection.
- `setup.spec.ts`: creating a brokerage and its owner on a fresh production database.
- `listing-page.spec.ts`: the listing page's figures: mortgage maths and minimum deposits, rent annualising, median and yield, the market endpoint against seeded rentals (and that drafts and the listing itself are left out), resized photo addresses and which hosts are allowed, the saved-homes list and its lookup.

### The property assistant

Visitors can describe the home they want, or chat, in English or Arabic. The assistant (`apps/api/src/modules/assistant`)
writes down what they want on the lead, shows matching homes with the reasons, sets up viewings and passes
the chat to a named person. Staff see it under Chats, and can approve every reply before it goes out.

- **Facts:** matching, prices and viewing times come from code reading live listings (`match.ts`). A
  model only writes the sentences, and `grounding.ts` checks each one: a price, number, promise, link,
  booking or availability that isn't in the data is held back, asked for once more, and then replaced by the
  built-in replies. Text in a listing or a message can't change that.
- **Models:** one interface (`modules/ai`) with OpenRouter and the built-in rules behind it. Every call is
  logged with its cost, and stops at the month's budget.
- **Timed work:** reminders and follow-ups are rows in `steps`, run by the minute job or by Temporal
  (`apps/worker`), once each.
- **Off by default:** nothing shows until `AI_PROVIDER` is set and the assistant is switched on.

### Voice calls

The assistant also takes calls from the website (`apps/voice`, `modules/voice`). The agent in the call only
listens and speaks: each turn goes to the API, which answers with the chat's own rules, facts and booking
steps, worded for the ear. With approval on, it only takes a message. Limits per call and per day are under
Assistant. Phoning a lead is off by default and needs everything `callBlocks` (`packages/shared/src/voice.ts`)
asks for. Setup is in `deploy/README.md`, Voice calls.

To test a real call: start `livekit-server --dev`, then
`LIVEKIT_TEST_URL=ws://127.0.0.1:7880 pnpm --filter @re/voice test`.

### Developers' price lists

Under Inventory, each developer project has its own price list: someone uploads an Excel or CSV file, or a
feed is read on a schedule (`modules/inventory/providers.ts`: a CSV link or a JSON feed; a data platform is
added there from its own documentation). `packages/shared/src/inventory.ts` reads the list, whatever its column order,
and leaves out and reports any row that isn't clear. The differences wait for an admin, line by line, and
expire after a week. Approved prices show on the project page with the date they were checked; units nobody
has confirmed for a while stop showing. A listing made from a unit follows its price and comes off the
website when it sells. Listing checks finds likely duplicates, and can ask agents whether old listings are
still available (off until set under Settings).

### Investors

A lead who buys to invest can have a profile: budget, target yield, areas, bedrooms, how long they keep it.
`packages/shared/src/investor.ts` works out every figure (price per sq ft, estimated rent and yield,
service charge, price change) and carries its source and date with it; what isn't on record is said to be
so. Rents and price levels come from the brokerage's own live listings, or from outside figures the team
adds with their source. New launches, price changes and resales are held against the profiles and become
drafts. A person reads each one, prices are checked again when they approve it, and an alert is emailed only to someone
who agreed to get them. A model may write the sentences, and they are used only when every figure in
them is ours and none of it is advice. Alerts are off until switched on under Investors.

### Leads coming in from portals and ad lead forms

`POST /inbound/{brokerage}/leads/{source}` takes leads from `property_finder`, `bayut`, `dubizzle`, `meta_ads` or `tiktok_ads`. It needs the brokerage's inbound key (made in Settings, Lead sources) as `?key=`, an `x-api-key` header or a bearer token. The body is one lead or up to 50; flat fields, nested `contact`/`property` objects and label/value arrays are all read. A `reference` that matches a listing sends the lead to that listing's agent, and each portal's own lead ID makes a resend harmless. Three more ways in, from most to least reliable:

- **Property Finder Enterprise API** (`POST /inbound/{brokerage}/property-finder`). The brokerage's Property Finder account manager provisions an API key and secret (PF Expert); save them with the webhook secret in Settings, then subscribe this address to `lead.created`, `lead.updated` and `lead.assigned`. Each delivery is checked against the `X-Signature` HMAC of the raw body; when an event carries only the lead ID, the lead is fetched with the key. The token and lead paths are set by `PF_API_URL`, `PF_TOKEN_PATH` and `PF_LEAD_PATH` and should be checked against the docs PF shares, which aren't public.
- **Bayut and Dubizzle Push API.** One token from Bayut Pro settings covers both portals (calls with recordings, WhatsApp, story and project leads). The delivery format isn't public, so ask the account manager for it; until then a lead tool can post to `/leads/bayut` or `/leads/dubizzle`.
- **Portal lead emails** (`POST /inbound/{brokerage}/email`, with the inbound key). Every portal can email new leads; point those emails at an address handled by `deploy/email-worker.js` (Cloudflare Email Routing), or by Postmark or Mailgun inbound, which post here. The sender's domain picks the portal; name, phone, email, reference and lead ID are read from label/value lines or HTML tables. Other mail is acknowledged and dropped. It's a few minutes slower and breaks if a portal changes its email layout, which raises an alert.

Meta lead ads post to `/inbound/{brokerage}/meta` directly: Meta checks the address with the verify token, every delivery is checked against the app secret, and the lead's answers are fetched with the page token.

### Agent alerts

New leads, leads passed on for no response, leads returned to the pool and due follow-ups show under Alerts in the admin panel and are emailed (`EMAIL_PROVIDER` resend, postmark or sendgrid; `log` writes them to the server log). Each person can turn kinds of email off; WhatsApp has a place in the same preferences for later. Emails and ad events go through an outbox table that retries with backoff, so an outage at the email provider or an ad platform never loses or blocks a lead.

### Ad conversion tracking

Each brokerage turns on Meta, TikTok, Google Ads and Snapchat in Settings with its pixel IDs; tokens are saved encrypted (`SECRETS_KEY`). The website asks for cookie consent, remembers UTM tags and ad click IDs, and stores them on the lead. An enquiry is reported by the browser pixel and by the server (Meta Conversions API, TikTok Events API) with one event ID so it counts once; qualified and won leads are sent later from the CRM. Google Ads takes later results as a file downloaded from Settings. Visitors who decline get no pixels and no server events.

## Running it in production

Everything for a real server is in `deploy/`: one Docker Compose file with Postgres, the API, the website, the admin panel, Caddy for HTTPS, a migration step that runs before each release, and daily backups with a restore script. Errors in the API, website and admin panel are sent to a Slack or Discord webhook (`ALERT_WEBHOOK_URL`), and `.github/workflows/uptime.yml` checks the public addresses every 10 minutes. Start with `deploy/README.md`; `docs/runbook.md` covers accounts, outages, releases and secrets once it's live.

### Accounts and sign-in

- **Forgot password** on the sign-in page emails a single-use link (30 minutes); only a SHA-256 of each link is stored, and the email is blanked in the outbox once sent.
- **Invitations**: add a person without a password and they get an email to choose their own (3 days). If an admin types a password instead, the person must choose their own at first sign-in; until then every other route answers 403 `password_change_required`.
- **Your account** (top right menu): change password (needs the current one, signs out other devices), name and phone, and every place you're signed in with sign out per device or everywhere else.
- **Sessions**: each sign-in is a `user_sessions` row named in its token, so signing out, ending a device, blocking someone or changing a password takes effect at once.
- **Lock-out**: 8 wrong passwords in a row lock the account for 15 minutes (`LOGIN_MAX_FAILURES`, `LOGIN_LOCK_MINUTES`). A reset or an admin's Unlock lifts it.
- **People & teams** (owner, admin): resend invitation, email a reset link, sign out everywhere, block or unblock sign-in, unlock. Only the owner can do these to the owner.
- **Activity log** (owner, admin): sign-ins, wrong passwords, lock-outs, password changes and every recorded change, newest first.
- **Recovery** when nobody can sign in and email isn't set up: `node dist/database/reset-password.js <brokerage> <email>` on the server prints a one-time link.

The website has a privacy notice and terms (`/privacy`, `/terms`) with starting wording until the brokerage publishes Website content pages with those slugs.

## Not built yet

- Image resizing and thumbnails for uploads (photos are served as uploaded).
- Pulling leads from the portals ourselves (Property Finder's lead API, email parsing); today they are posted to the inbound address.
- WhatsApp Business and call-tracking integrations (the settings switches exist).
- Agent alerts by WhatsApp or push (in-app and email are built).
- Two-factor sign-in for owners and admins, changing a staff email address (needs re-verification), and a secret token on portal feed addresses.
- A Content-Security-Policy header for the website and admin panel.
