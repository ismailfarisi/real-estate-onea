# Landing Page Builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the form-based landing page editor into a full website builder: live side-by-side preview, per-section design controls, 9 more section types (19 in all), templates, extra pages (thank-you, privacy) and ad tracking on landing domains.

**Architecture:** Pages stay one JSON document per landing page (`landing_pages.draft` / `.published`), checked by `checkLandingContent` in the API, typed in `@re/shared`, rendered by `apps/web/src/components/landing`. Everything new is optional fields on that document, so existing pages keep working with no migration. The live preview is the website's own renderer in an iframe inside the admin, fed the unsaved draft over `postMessage`.

**Tech Stack:** NestJS + class-validator (API), Next.js 16 / React 19 (admin and website), Drizzle/Postgres, Vitest (API tests only; admin and website have no test runner and are checked in a browser).

**Spec:** this plan (the user asked to "dive in"; the design decisions are recorded under Design below).

## Design

- **Builder layout (admin):** editor on the left in tabs (Sections · Design · Pages · Settings), live preview on the right with Desktop / Phone toggle. Clicking a section in the preview opens it in the editor. Undo / redo (buttons and Ctrl+Z / Ctrl+Shift+Z), Ctrl+S saves, a warning before leaving with unsaved changes. A section library (cards with a description) inserts a section after any section. Duplicate section.
- **Section style (all types):** `style?: { background?: 'default' | 'alt' | 'primary' | 'dark' | 'image'; image?: string; spacing?: 'compact' | 'normal' | 'roomy'; align?: 'left' | 'center' }` and `navLabel?: string` (puts the section in the header menu, linked to `#s-<id>`).
- **Layout variants:** hero `layout?: 'full' | 'split'` and `height?: 'medium' | 'tall'`; gallery `layout?: 'carousel' | 'grid'`.
- **Branding additions:** `buttonShape?: 'square' | 'rounded' | 'pill'`; `headerButton?: { label: string; action: HeroAction; link?: string }`.
- **New section types:** `testimonials`, `cta`, `floor_plans`, `listings` (live CRM listings by purpose/area), `brochure` (PDF behind a contact form: the file URL never reaches visitors until they send their details, which makes a lead), `countdown`, `text`, `logos`, `team` (agents from the CRM by slug).
- **Templates:** `off_plan_launch`, `property`, `lead_capture`, `event`, `blank`, offered when creating a page.
- **Extra pages:** `pages?: { id; path; title; seo?; sections }[]` (max 10) beside the home page's `sections`. `/thank-you` style paths render on the landing domain. `afterEnquiry?: { redirectPath?: string }` sends visitors to a page after an enquiry (URL-based ad conversions).
- **Tracking:** landing domains load the brokerage's ad pixels and consent banner (today they load none, so landing page leads report no conversion). `tracking?: { off?: boolean }` per page turns it off.

## Global Constraints

- Text typed in the editor is never rendered as HTML.
- Old pages (no `style`, `pages`, new branding keys) must validate, render and publish exactly as before.
- Limits: sections 30 per page, extra pages 10, testimonials 12, floor plans 20, logos 24, team 12, listings shown 3–12.
- The preview route may be framed only by `ADMIN_URL`; every other page keeps `X-Frame-Options: SAMEORIGIN`.
- The brochure file URL is removed from what visitors receive; only `POST /public/:tenant/landing/enquiries` with that `sectionId` returns it.
- No new runtime dependencies.

## Review Focus

- An old page saved before this change opens in the new editor and saves unchanged → test `keeps pages from before the builder valid` (Task 1).
- A brochure section on a page whose enquiry is refused (bad phone) never reveals the file → asserted in Task 3's brochure test.
- An extra page path that clashes (`/`, `robots.txt`, duplicates, `../`) is refused → asserted in Task 4.
- `afterEnquiry.redirectPath` pointing at a page that doesn't exist is refused at publish → asserted in Task 4.
- The live preview page with a missing/expired token renders nothing and accepts no messages → checked in the browser in Task 6.

---

### Task 1: Shared types and API validation for styles, variants, branding and new sections

**Files:**
- Modify: `packages/shared/src/landing.ts` (types, `LANDING_SECTION_TYPES`, `LANDING_SECTION_INFO`, `LANDING_LIMITS`, `starterSection`)
- Modify: `apps/api/src/modules/landing/landing-content.ts` (DTOs, `SECTION_DTOS`, `SectionDto`, `BrandingDto`, `publishProblems`)
- Test: `apps/api/test/landing.spec.ts`

**Interfaces:**
- Produces: `SectionStyle`, `LANDING_BACKGROUNDS`, `LANDING_SPACINGS`, `BUTTON_SHAPES`, data types `TestimonialsData`, `CtaData`, `FloorPlansData`, `ListingsData`, `BrochureData`, `CountdownData`, `TextData`, `LogosData`, `TeamData`; `LandingSection` gains `style?: SectionStyle; navLabel?: string`.

- [ ] Test `saves every one of the 19 section types with styles and layout variants` (extends the `every()` fixture with the 9 new types; asserts 19 sections round-trip, `style` and `navLabel` kept).
- [ ] Test `refuses bad styles and new-section fields` (unknown background → `content.sections.0.style.background`; `background: 'image'` without `style.image` → `content.sections.0.style.image`; countdown `endsAt: 'soon'`; listings `limit: 50`; brochure `file: 'javascript:…'`).
- [ ] Test `keeps pages from before the builder valid` (the old 10-section `content()` saves and publishes unchanged).
- [ ] Run: `pnpm --filter @re/api exec vitest run test/landing.spec.ts` → the new tests FAIL.
- [ ] Implement types + DTOs. Publish rules: testimonials/logos/floor_plans/team empty → "is empty"; brochure needs `file`; countdown needs `endsAt`.
- [ ] Run tests → PASS. Commit `feat(landing): section styles, layout variants and nine new section types`.

### Task 2: Templates

**Files:** Create `packages/shared/src/landing-templates.ts` (export from `index.ts`); modify `apps/api/src/modules/landing/landing.module.ts` (`CreatePageDto.template?`), `landing.service.ts` (`create`); test in `landing.spec.ts`.

**Interfaces:** Produces `LANDING_TEMPLATES: { id: LandingTemplateId; name: string; description: string; build(makeId: () => string): LandingContent }[]`, `LandingTemplateId = 'blank' | 'off_plan_launch' | 'property' | 'lead_capture' | 'event'`.

- [ ] Test `starts a page from each template, and every template passes the content check` (each id creates a page whose draft validates; `off_plan_launch` includes `payment_plan` and `brochure`; unknown template → 400).
- [ ] Run → FAIL. Implement. Run → PASS. Commit `feat(landing): page templates`.

### Task 3: Visitor content: brochure gating, listings/team data, tracking

**Files:** Modify `packages/shared/src/landing.ts` (`withBrokerage(content, brokerage)` moved here from the API), `apps/api/src/modules/landing/landing.module.ts` (`forVisitors`, `enquire`, host response `tracking`), test `landing.spec.ts`.

**Interfaces:**
- Produces: `withBrokerage(c, { name, phone?, whatsapp? })`; host/preview responses gain `tracking: PublicTracking | null` (null when `content.tracking.off`); `LandingEnquiryDto.sectionId?`; enquiry response `{ ok: true, file?: string }`.

- [ ] Test `hides the brochure file until the visitor sends their details` (host response's brochure data has no `file`; enquiry with `sectionId` returns `file` and makes a lead tagged `brochure`; an enquiry refused with 400 returns no file).
- [ ] Test `gives landing domains the brokerage's tracking unless the page turns it off`.
- [ ] Run → FAIL. Implement. Run → PASS. Commit.

### Task 4: Extra pages and redirect after enquiry

**Files:** Modify `packages/shared/src/landing.ts` (`LandingSubPage`, `LANDING_PAGE_PATH_PATTERN = '[a-z0-9]+(-[a-z0-9]+)*'`, `LANDING_RESERVED_PATHS`), `landing-content.ts` (`pages`, `afterEnquiry`), `landing.module.ts` (`forVisitors` strips hidden sections and brochure files in sub-pages too), test.

- [ ] Test `adds extra pages with their own sections, and sends enquiries on to a thank-you page` (paths unique, reserved `robots.txt`/`sitemap.xml`/`lp-robots` refused, `../x` refused, max 10; publish refuses `redirectPath` that is not an extra page; host response includes pages).
- [ ] Run → FAIL. Implement. Run → PASS. Commit.

### Task 5: Website rendering

**Files:**
- Split `apps/web/src/components/landing/page.tsx` into `page.tsx` (frame, header menu, header button, footer) and `sections.tsx` (one component per section type), plus client parts `countdown.tsx`, `brochure.tsx`.
- `LandingPage` props become `{ page; map: { tileUrl; attribution }; extras: LandingExtras; host?; preview?: 'static' | 'live'; path?: string }` with `LandingExtras = { listings: Record<string, Card[]>; agents: AgentCard[]; siteUrl: string }`. No `server-only` imports, so the live preview can render it in the browser.
- Create `apps/web/src/lib/landing-extras.ts` (`loadExtras(sections): Promise<LandingExtras>` server-side).
- Modify routes: `lp/[host]/page.tsx`, `lp/[host]/[...rest]/page.tsx` (extra pages), `lp-sitemap` (lists extra pages), `landing-preview/page.tsx`; `landing.css` (styles, variants, new sections, menu, button shapes); `layout.tsx` (tracking); `enquiry.tsx` (redirect after enquiry, brochure mode).
- [ ] Typecheck web. Verify locally in the browser: all 19 sections, styles, menu, phone width, extra page, brochure gating, thank-you redirect. Commit.

### Task 6: Live preview channel

**Files:** Create `apps/web/src/app/(landing)/landing-preview/live/page.tsx` (server: checks token via the API preview endpoint, renders `<LivePreview>`), `apps/web/src/components/landing/live.tsx` (client: listens for `{ type: 're-landing', content, path }` from `ADMIN_URL` only, posts `{ type: 're-landing-select', id }` on section click, fetches extras through `apps/web/src/app/(landing)/landing-preview/extras/route.ts`); modify `apps/web/src/proxy.ts` (CSP `frame-ancestors` = `ADMIN_URL` on `/landing-preview/live`), `apps/web/next.config.ts` (exclude that path from `X-Frame-Options`), `deploy/docker-compose.prod.yml` + `.env.example` (`ADMIN_URL` for web).
- [ ] Browser check: preview updates as fields change; wrong token → not found; message from another origin ignored. Commit.

### Task 7: Builder editor

**Files:** Split `apps/admin/src/app/(app)/landing/[id]/editor.tsx` into `editor.tsx` (state, history, save, tabs, layout), `fields.tsx` (`Text`, `Upload`, `Rows`, `Choice`), `section-fields.tsx` (per-type fields incl. new types), `style-fields.tsx`, `library.tsx` (section picker), `preview.tsx` (iframe, device toggle, messaging), `pages-panel.tsx`; modify `apps/admin/src/app/(app)/landing/[id]/page.tsx` (layout, preview token), `page.tsx` (template picker on create), `actions.ts`, `apps/admin/src/app/admin.css`.
- [ ] Browser check: insert from library, duplicate, undo/redo, Ctrl+S, leave warning, style controls reflect in preview, page switcher edits extra pages, template create. Commit.

### Task 8: Whole-feature check

- [ ] Full API suite, typecheck, a local end-to-end run (create from template → edit → publish → visit on a local landing host → enquiry → thank-you redirect → lead), then report to the user before any push.
