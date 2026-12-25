/**
 * Postgres schema (Drizzle). Every business table carries tenant_id so one deployment
 * can serve several brokerages. Queries must always filter by tenant_id; the services
 * take it from the signed-in user, never from the request body.
 */
import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import type { CallEnd, CallState, ConsentWay, InvestorStage, MarketFigureKind, PropertyType, ReportItem, ReportState, BatchState, Branding, ChangeKind, RowProblem, UnitRow, UnitState, ChatAuthor, ChatChannel, ChatMessageState, ChatState, DnsRecord, Needs, ViewingState, DomainStatus, Lang, LandingContent, LeadAttribution, NotificationPrefs, TranslatableEntity, TranslationStatus } from '@re/shared';

/** The text the website's keyword search matches; the trigram index is built on exactly this expression. */
export const LISTING_TEXT = sql.raw(`lower(coalesce(title, '') || ' ' || coalesce(community, '') || ' ' || coalesce(building, ''))`);

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const tenantId = () => uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' });
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow();

export const roleEnum = pgEnum('role', ['owner', 'admin', 'team_leader', 'agent', 'listing_coordinator', 'marketing']);
export const userStatusEnum = pgEnum('user_status', ['active', 'on_leave', 'terminated']);
export const stageCategoryEnum = pgEnum('stage_category', ['open', 'won', 'lost']);
export const purposeEnum = pgEnum('purpose', ['sale', 'rent', 'off_plan']);
export const listingStatusEnum = pgEnum('listing_status', ['draft', 'pending_approval', 'published', 'rejected', 'archived']);
export const dealStatusEnum = pgEnum('deal_status', ['in_progress', 'agreement_signed', 'completed', 'cancelled']);
export const payoutStatusEnum = pgEnum('payout_status', ['pending', 'approved', 'paid']);
export const contentStatusEnum = pgEnum('content_status', ['draft', 'published']);

// ─── Tenancy ────────────────────────────────────────────────────────────────

export const tenants = pgTable('tenants', {
  id: id(),
  name: varchar('name', { length: 200 }).notNull(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  domain: varchar('domain', { length: 200 }).unique(),
  /** Partial TenantSettings; merged over defaults in code. */
  settings: jsonb('settings').notNull().default({}),
  /** Branding / contact details used by the website. */
  profile: jsonb('profile').notNull().default({}),
  /** The website's theme, colours, fonts, logo and wording. Empty: the default look. */
  branding: jsonb('branding').$type<Branding>().notNull().default({}),
  /** Keys for ad platforms and lead webhooks, encrypted (see common/secrets.ts). Never sent to a browser. */
  secrets: jsonb('secrets').$type<Record<string, string>>().notNull().default({}),
  createdAt: createdAt(),
});

// ─── People ─────────────────────────────────────────────────────────────────

export const teams = pgTable(
  'teams',
  {
    id: id(),
    tenantId: tenantId(),
    name: varchar('name', { length: 120 }).notNull(),
    leaderId: uuid('leader_id'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('teams_tenant_name').on(t.tenantId, t.name)],
);

export const users = pgTable(
  'users',
  {
    id: id(),
    tenantId: tenantId(),
    email: varchar('email', { length: 200 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    name: varchar('name', { length: 160 }).notNull(),
    phone: varchar('phone', { length: 40 }),
    role: roleEnum('role').notNull(),
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    status: userStatusEnum('status').notNull().default('active'),
    leaveStartsAt: timestamp('leave_starts_at', { withTimezone: true }),
    leaveEndsAt: timestamp('leave_ends_at', { withTimezone: true }),
    terminatedAt: timestamp('terminated_at', { withTimezone: true }),
    /** Dubai broker registration number. */
    brn: varchar('brn', { length: 40 }),
    languages: jsonb('languages').$type<string[]>().notNull().default([]),
    photoUrl: text('photo_url'),
    bio: text('bio'),
    /** Shown on the public website's agents page. */
    publicProfile: boolean('public_profile').notNull().default(false),
    slug: varchar('slug', { length: 160 }),
    /** Round-robin pointer: the agent who waited longest gets the next lead. */
    lastAssignedAt: timestamp('last_assigned_at', { withTimezone: true }),
    /** Which alerts go out by email (and later WhatsApp); in-app alerts are always on. */
    notificationPrefs: jsonb('notification_prefs').$type<NotificationPrefs>().notNull().default({}),
    tokenVersion: integer('token_version').notNull().default(0),
    /** Wrong passwords in a row; reset by a good sign-in. Enough of them lock the account for a while. */
    failedLogins: integer('failed_logins').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    /** Set when an admin chose the password: the person must pick their own before doing anything else. */
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    /** An admin stopped this person signing in (without terminating them or moving their work). */
    signInBlocked: boolean('sign_in_blocked').notNull().default(false),
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('users_tenant_email').on(t.tenantId, t.email),
    index('users_tenant_team').on(t.tenantId, t.teamId),
  ],
);

/**
 * One row per sign-in (browser or device). The sign-in token names its row, so signing out, "sign out
 * everywhere" and an admin's lock-out take effect at once rather than when the token runs out.
 */
export const userSessions = pgTable(
  'user_sessions',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ip: varchar('ip', { length: 64 }),
    userAgent: varchar('user_agent', { length: 300 }),
  },
  (t) => [index('user_sessions_user').on(t.userId, t.createdAt)],
);

/**
 * Single-use links for "forgot password" and for inviting someone to set their first password.
 * Only a SHA-256 of the token is kept, so a copy of the database can't be used to take over accounts.
 */
export const passwordTokens = pgTable(
  'password_tokens',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull(),
    /** reset (forgot password, or an admin sent a reset link) or invite (first password). */
    purpose: varchar('purpose', { length: 12 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    requestedIp: varchar('requested_ip', { length: 64 }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('password_tokens_hash').on(t.tokenHash), index('password_tokens_user').on(t.userId)],
);

export const areas = pgTable(
  'areas',
  {
    id: id(),
    tenantId: tenantId(),
    name: varchar('name', { length: 160 }).notNull(),
    slug: varchar('slug', { length: 160 }).notNull(),
    /** Team that receives leads for this area. */
    teamId: uuid('team_id').references(() => teams.id, { onDelete: 'set null' }),
    /** Centre of the area, for maps and search pages. */
    latitude: numeric('latitude', { precision: 9, scale: 6 }),
    longitude: numeric('longitude', { precision: 9, scale: 6 }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('areas_tenant_slug').on(t.tenantId, t.slug)],
);

// ─── Leads ──────────────────────────────────────────────────────────────────

export const leadStages = pgTable(
  'lead_stages',
  {
    id: id(),
    tenantId: tenantId(),
    name: varchar('name', { length: 80 }).notNull(),
    category: stageCategoryEnum('category').notNull(),
    position: integer('position').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    archived: boolean('archived').notNull().default(false),
  },
  (t) => [uniqueIndex('lead_stages_tenant_name').on(t.tenantId, t.name)],
);

export const leads = pgTable(
  'leads',
  {
    id: id(),
    tenantId: tenantId(),
    name: varchar('name', { length: 200 }).notNull(),
    email: varchar('email', { length: 200 }),
    phone: varchar('phone', { length: 40 }),
    /** Normalised copies used for duplicate matching. */
    emailKey: varchar('email_key', { length: 200 }),
    phoneKey: varchar('phone_key', { length: 40 }),
    source: varchar('source', { length: 40 }).notNull().default('website'),
    sourceDetail: varchar('source_detail', { length: 200 }),
    purpose: purposeEnum('purpose'),
    budgetMin: numeric('budget_min', { precision: 14, scale: 2 }),
    budgetMax: numeric('budget_max', { precision: 14, scale: 2 }),
    message: text('message'),
    /** What they are looking for, as the property assistant wrote it down. */
    needs: jsonb('needs').$type<Needs>().notNull().default({}),
    /** The language of the page they wrote from, when it isn't English ("ar"). */
    language: varchar('language', { length: 5 }).$type<Lang>(),
    listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'set null' }),
    areaId: uuid('area_id').references(() => areas.id, { onDelete: 'set null' }),
    stageId: uuid('stage_id').notNull().references(() => leadStages.id),
    /** null while the lead sits in the pool. */
    assignedAgentId: uuid('assigned_agent_id').references(() => users.id, { onDelete: 'set null' }),
    assignedAt: timestamp('assigned_at', { withTimezone: true }),
    assignmentReason: varchar('assignment_reason', { length: 40 }),
    inPool: boolean('in_pool').notNull().default(false),
    claimedFromPoolAt: timestamp('claimed_from_pool_at', { withTimezone: true }),
    firstContactedAt: timestamp('first_contacted_at', { withTimezone: true }),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true }),
    /** When the no-response timer runs out (null once contacted). */
    responseDueAt: timestamp('response_due_at', { withTimezone: true }),
    escalationCount: integer('escalation_count').notNull().default(0),
    /** The earlier lead for the same person, when this one is a repeat. */
    duplicateOfId: uuid('duplicate_of_id'),
    importBatchId: uuid('import_batch_id'),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    /** The agent's next follow-up reminder, cleared when done or when the lead closes. */
    followUpAt: timestamp('follow_up_at', { withTimezone: true }),
    followUpNote: varchar('follow_up_note', { length: 300 }),
    /** Where the lead came from: campaign tags, ad click IDs, consent. See LeadAttribution. */
    attribution: jsonb('attribution').$type<LeadAttribution>().notNull().default({}),
    /** The portal's or ad platform's own id for this lead ("property_finder:123"), so a resent lead isn't added twice. */
    externalRef: varchar('external_ref', { length: 200 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('leads_tenant_external_ref').on(t.tenantId, t.externalRef).where(sql`external_ref is not null`),
    index('leads_tenant_agent').on(t.tenantId, t.assignedAgentId),
    index('leads_tenant_follow_up').on(t.tenantId, t.followUpAt).where(sql`follow_up_at is not null`),
    index('leads_tenant_pool').on(t.tenantId, t.inPool),
    index('leads_tenant_stage').on(t.tenantId, t.stageId),
    index('leads_tenant_phone').on(t.tenantId, t.phoneKey),
    index('leads_tenant_email').on(t.tenantId, t.emailKey),
    index('leads_response_due').on(t.responseDueAt),
    index('leads_tenant_created').on(t.tenantId, t.createdAt),
  ],
);

export const leadActivities = pgTable(
  'lead_activities',
  {
    id: id(),
    tenantId: tenantId(),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    type: varchar('type', { length: 40 }).notNull(),
    body: text('body'),
    data: jsonb('data').notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('lead_activities_lead').on(t.leadId, t.createdAt)],
);

/** One row per pool claim, used to enforce the daily claim cap. */
export const poolClaims = pgTable(
  'pool_claims',
  {
    id: id(),
    tenantId: tenantId(),
    agentId: uuid('agent_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [index('pool_claims_agent_day').on(t.tenantId, t.agentId, t.createdAt)],
);

// ─── Listings ───────────────────────────────────────────────────────────────

export interface ListingContract {
  /** e.g. Form A (exclusive / non-exclusive) for sales, or the landlord agreement for rentals. */
  type?: string;
  exclusive?: boolean;
  ownerName?: string;
  ownerPhone?: string;
  signedAt?: string;
  expiresAt?: string;
  documentUrl?: string;
}

export const listings = pgTable(
  'listings',
  {
    id: id(),
    tenantId: tenantId(),
    reference: varchar('reference', { length: 40 }).notNull(),
    slug: varchar('slug', { length: 220 }).notNull(),
    title: varchar('title', { length: 220 }).notNull(),
    description: text('description'),
    purpose: purposeEnum('purpose').notNull(),
    propertyType: varchar('property_type', { length: 40 }).notNull(),
    price: numeric('price', { precision: 14, scale: 2 }),
    /** For rentals: yearly, monthly, … */
    rentFrequency: varchar('rent_frequency', { length: 20 }),
    bedrooms: integer('bedrooms'),
    bathrooms: integer('bathrooms'),
    sizeSqft: integer('size_sqft'),
    areaId: uuid('area_id').references(() => areas.id, { onDelete: 'set null' }),
    community: varchar('community', { length: 160 }),
    building: varchar('building', { length: 160 }),
    latitude: numeric('latitude', { precision: 9, scale: 6 }),
    longitude: numeric('longitude', { precision: 9, scale: 6 }),
    furnished: varchar('furnished', { length: 20 }),
    completionStatus: varchar('completion_status', { length: 20 }),
    developer: varchar('developer', { length: 160 }),
    handoverDate: varchar('handover_date', { length: 20 }),
    amenities: jsonb('amenities').$type<string[]>().notNull().default([]),
    images: jsonb('images').$type<string[]>().notNull().default([]),
    /** A video walk-through (YouTube, Vimeo or an uploaded mp4). */
    videoUrl: varchar('video_url', { length: 500 }),
    /** A 360° virtual tour. */
    tourUrl: varchar('tour_url', { length: 500 }),
    floorPlans: jsonb('floor_plans').$type<string[]>().notNull().default([]),
    /** Trakheesi / RERA advertising permit. */
    permitNumber: varchar('permit_number', { length: 60 }),
    contract: jsonb('contract').$type<ListingContract>().notNull().default({}),
    /** Which portals this listing is sent to. */
    portals: jsonb('portals').$type<{ propertyFinder?: boolean; bayut?: boolean; dubizzle?: boolean }>().notNull().default({}),
    featured: boolean('featured').notNull().default(false),
    agentId: uuid('agent_id').notNull().references(() => users.id),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    status: listingStatusEnum('status').notNull().default('draft'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    approvedById: uuid('approved_by_id').references(() => users.id, { onDelete: 'set null' }),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
    /** When someone last said it is still available (approving it counts). */
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    views: integer('views').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('listings_tenant_reference').on(t.tenantId, t.reference),
    uniqueIndex('listings_tenant_slug').on(t.tenantId, t.slug),
    index('listings_tenant_status').on(t.tenantId, t.status),
    index('listings_tenant_agent').on(t.tenantId, t.agentId),
    // Website search only ever reads published listings, so these indexes cover just those rows.
    index('listings_public_newest').on(t.tenantId, t.purpose, t.approvedAt).where(sql`status = 'published'`),
    index('listings_public_price').on(t.tenantId, t.purpose, t.price).where(sql`status = 'published'`),
    index('listings_public_area').on(t.tenantId, t.areaId).where(sql`status = 'published'`),
    // Free-text search ("marina", "jbr tower 2") on title, community and building.
    index('listings_public_text')
      .using('gin', sql`(${LISTING_TEXT}) gin_trgm_ops`)
      .where(sql`status = 'published'`),
  ],
);

// ─── Deals ──────────────────────────────────────────────────────────────────

export const deals = pgTable(
  'deals',
  {
    id: id(),
    tenantId: tenantId(),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'set null' }),
    purpose: purposeEnum('purpose').notNull(),
    value: numeric('value', { precision: 14, scale: 2 }).notNull(),
    /** Commission the brokerage earns on the deal. */
    commissionTotal: numeric('commission_total', { precision: 14, scale: 2 }).notNull(),
    status: dealStatusEnum('status').notNull().default('in_progress'),
    agreement: jsonb('agreement').$type<{ type?: string; signedAt?: string; documentUrl?: string; notes?: string }>().notNull().default({}),
    expectedCloseAt: timestamp('expected_close_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('deals_tenant_status').on(t.tenantId, t.status)],
);

/** How a deal's commission is split between agents, and each agent's payout. */
export const dealSplits = pgTable(
  'deal_splits',
  {
    id: id(),
    tenantId: tenantId(),
    dealId: uuid('deal_id').notNull().references(() => deals.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id').notNull().references(() => users.id),
    /** Share of the deal's commission credited to this agent (sums to 100 per deal). */
    sharePercent: numeric('share_percent', { precision: 5, scale: 2 }).notNull(),
    /** Agent's payout = commission × share × agent rate. */
    agentRatePercent: numeric('agent_rate_percent', { precision: 5, scale: 2 }).notNull(),
    payoutAmount: numeric('payout_amount', { precision: 14, scale: 2 }).notNull(),
    payoutStatus: payoutStatusEnum('payout_status').notNull().default('pending'),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    note: text('note'),
  },
  (t) => [index('deal_splits_deal').on(t.dealId), index('deal_splits_agent').on(t.tenantId, t.agentId)],
);

// ─── Website content ────────────────────────────────────────────────────────

export const contentEntries = pgTable(
  'content_entries',
  {
    id: id(),
    tenantId: tenantId(),
    type: varchar('type', { length: 30 }).notNull(),
    slug: varchar('slug', { length: 220 }).notNull(),
    title: varchar('title', { length: 220 }).notNull(),
    excerpt: text('excerpt'),
    /** Markdown body. */
    body: text('body'),
    coverImage: text('cover_image'),
    /** Type-specific fields (e.g. developer and handover date for an off-plan project, link for a banner). */
    data: jsonb('data').notNull().default({}),
    seo: jsonb('seo').$type<{ title?: string; description?: string }>().notNull().default({}),
    status: contentStatusEnum('status').notNull().default('draft'),
    position: integer('position').notNull().default(0),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('content_tenant_type_slug').on(t.tenantId, t.type, t.slug)],
);

/**
 * Text in the website's other languages, kept beside the English it was written from. One row per item
 * and language. source holds a fingerprint of the English each field was translated from: when the
 * English changes, that field goes back to English until someone brings the translation up to date.
 */
export const translations = pgTable(
  'translations',
  {
    id: id(),
    tenantId: tenantId(),
    entity: varchar('entity', { length: 20 }).$type<TranslatableEntity>().notNull(),
    entityId: uuid('entity_id').notNull(),
    lang: varchar('lang', { length: 5 }).$type<Lang>().notNull(),
    fields: jsonb('fields').$type<Record<string, string>>().notNull().default({}),
    source: jsonb('source').$type<Record<string, string>>().notNull().default({}),
    status: varchar('status', { length: 10 }).$type<TranslationStatus>().notNull().default('machine'),
    checkedById: uuid('checked_by_id').references(() => users.id, { onDelete: 'set null' }),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('translations_item').on(t.tenantId, t.entity, t.entityId, t.lang)],
);

// ─── Landing pages ──────────────────────────────────────────────────────────

/**
 * One-page sites built from the section library, each served on its own domains. The editor saves
 * to draft; publishing copies draft to published, which is what visitors see, so half-finished edits
 * never go live.
 */
export const landingPages = pgTable(
  'landing_pages',
  {
    id: id(),
    tenantId: tenantId(),
    name: varchar('name', { length: 160 }).notNull(),
    slug: varchar('slug', { length: 160 }).notNull(),
    status: contentStatusEnum('status').notNull().default('draft'),
    draft: jsonb('draft').$type<LandingContent>().notNull(),
    published: jsonb('published').$type<LandingContent>(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('landing_pages_tenant_slug').on(t.tenantId, t.slug)],
);

/**
 * Domains and subdomains that open a landing page. A host name belongs to one page in the whole
 * deployment. A wildcard (*.example.com, no page) means its subdomains are already pointed here, so
 * a new subdomain under it works with no DNS change.
 */
export const landingDomains = pgTable(
  'landing_domains',
  {
    id: id(),
    tenantId: tenantId(),
    landingPageId: uuid('landing_page_id').references(() => landingPages.id, { onDelete: 'cascade' }),
    hostname: varchar('hostname', { length: 253 }).notNull().unique(),
    wildcard: boolean('wildcard').notNull().default(false),
    /** The address a page's other domains send visitors to. One per page. */
    primary: boolean('is_primary').notNull().default(false),
    status: varchar('status', { length: 20 }).$type<DomainStatus>().notNull().default('pending'),
    /** manual (DNS set by hand, checked over HTTPS) or cloudflare (Cloudflare for SaaS custom hostname). */
    provider: varchar('provider', { length: 20 }).notNull().default('manual'),
    providerId: varchar('provider_id', { length: 100 }),
    records: jsonb('records').$type<DnsRecord[]>().notNull().default([]),
    /** What https://<host>/.well-known/re-landing-check must answer, proving the domain reaches this server. */
    checkToken: varchar('check_token', { length: 64 }).notNull(),
    lastError: text('last_error'),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('landing_domains_tenant').on(t.tenantId), index('landing_domains_page').on(t.landingPageId)],
);

// ─── Audit ──────────────────────────────────────────────────────────────────

/**
 * A conversation with the property assistant: on the website, on WhatsApp or by voice. The lead is
 * created once the visitor leaves a phone number or email; until then the chat stands on its own.
 */
export const conversations = pgTable(
  'conversations',
  {
    id: id(),
    tenantId: tenantId(),
    channel: varchar('channel', { length: 20 }).$type<ChatChannel>().notNull().default('website'),
    language: varchar('language', { length: 5 }).$type<Lang>().notNull().default('en'),
    /** Hash of the key a website visitor's browser holds; the key itself is never stored. */
    tokenHash: varchar('token_hash', { length: 64 }),
    /** The other side's own id for the chat, such as a WhatsApp number or a call id. */
    externalId: varchar('external_id', { length: 120 }),
    state: varchar('state', { length: 20 }).$type<ChatState>().notNull().default('assistant'),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    /** The person it was handed to. Once there is a lead, the lead's agent has it. */
    assignedAgentId: uuid('assigned_agent_id').references(() => users.id, { onDelete: 'set null' }),
    handoverReason: varchar('handover_reason', { length: 300 }),
    needs: jsonb('needs').$type<Needs>().notNull().default({}),
    contact: jsonb('contact').$type<{ name?: string; phone?: string; email?: string }>().notNull().default({}),
    /** The home whose page the chat was opened on. */
    listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'set null' }),
    attribution: jsonb('attribution').$type<LeadAttribution>().notNull().default({}),
    /** The visitor asked not to be messaged again. */
    optedOut: boolean('opted_out').notNull().default(false),
    lastVisitorAt: timestamp('last_visitor_at', { withTimezone: true }),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('conversations_token').on(t.tokenHash).where(sql`token_hash is not null`),
    uniqueIndex('conversations_external').on(t.tenantId, t.channel, t.externalId).where(sql`external_id is not null`),
    index('conversations_tenant_recent').on(t.tenantId, t.lastMessageAt),
    index('conversations_lead').on(t.leadId),
  ],
);

export const conversationMessages = pgTable(
  'conversation_messages',
  {
    id: id(),
    tenantId: tenantId(),
    conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
    /** Keeps the order when several are written in the same millisecond. */
    seq: integer('seq').generatedAlwaysAsIdentity(),
    author: varchar('author', { length: 20 }).$type<ChatAuthor>().notNull(),
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    text: text('text').notNull(),
    state: varchar('state', { length: 20 }).$type<ChatMessageState>().notNull().default('sent'),
    /** Homes shown with the message. Their price is read from the listing each time, never kept here. */
    homes: jsonb('homes').$type<{ id: string; price: string | null; why?: unknown[]; but?: unknown[] }[]>().notNull().default([]),
    /** Short answers offered as buttons, such as viewing times. */
    choices: jsonb('choices').$type<string[]>().notNull().default([]),
    /** How it was written: the model, what it looked up, and why a first try was held back. */
    trace: jsonb('trace').$type<Record<string, unknown>>().notNull().default({}),
    /** The other side's id for a message that came in, so one delivered twice is answered once. */
    externalId: varchar('external_id', { length: 200 }),
    createdAt: createdAt(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
  },
  (t) => [
    index('conversation_messages_chat').on(t.conversationId, t.seq),
    uniqueIndex('conversation_messages_external').on(t.tenantId, t.externalId).where(sql`external_id is not null`),
    index('conversation_messages_waiting').on(t.tenantId, t.createdAt).where(sql`state = 'waiting'`),
  ],
);

/** A visit to a home, asked for in a chat or added by staff. */
export const viewings = pgTable(
  'viewings',
  {
    id: id(),
    tenantId: tenantId(),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id').notNull().references(() => listings.id, { onDelete: 'cascade' }),
    agentId: uuid('agent_id').notNull().references(() => users.id),
    conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
    state: varchar('state', { length: 20 }).$type<ViewingState>().notNull().default('requested'),
    /** Goes up each time the time or state changes, so a reminder for an old time is never sent. */
    version: integer('version').notNull().default(1),
    note: varchar('note', { length: 500 }),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('viewings_tenant_time').on(t.tenantId, t.startsAt),
    index('viewings_agent_time').on(t.agentId, t.startsAt),
    index('viewings_lead').on(t.leadId),
    // An agent can't be in two places: one open viewing per agent and start time.
    uniqueIndex('viewings_agent_slot').on(t.agentId, t.startsAt).where(sql`state in ('requested', 'confirmed')`),
  ],
);

/**
 * Work that is due later: a viewing reminder, a follow-up, an approval that ran out. This table is
 * the record of what is due and what ran. Either Temporal or the API's minute job runs a step, and
 * whichever claims the row first does it, so nothing runs twice.
 */
export const steps = pgTable(
  'steps',
  {
    id: id(),
    tenantId: tenantId(),
    kind: varchar('kind', { length: 40 }).notNull(),
    /** What it belongs to, such as viewing + its id. Cancelling by this drops everything still to come. */
    entity: varchar('entity', { length: 40 }).notNull(),
    entityId: uuid('entity_id').notNull(),
    dedupeKey: varchar('dedupe_key', { length: 200 }).notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    runAt: timestamp('run_at', { withTimezone: true }).notNull(),
    state: varchar('state', { length: 20 }).$type<'due' | 'running' | 'done' | 'cancelled' | 'failed'>().notNull().default('due'),
    attempts: integer('attempts').notNull().default(0),
    /** A run that hasn't finished by then is taken to have crashed and is tried again. */
    leaseUntil: timestamp('lease_until', { withTimezone: true }),
    ranBy: varchar('ran_by', { length: 20 }),
    result: varchar('result', { length: 300 }),
    createdAt: createdAt(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('steps_dedupe').on(t.tenantId, t.dedupeKey),
    index('steps_due').on(t.runAt).where(sql`state in ('due', 'running')`),
    index('steps_entity').on(t.entity, t.entityId),
  ],
);

/** One row per call to an AI model: what it was for, how much it used and what it cost. Never the text. */
export const aiUsage = pgTable(
  'ai_usage',
  {
    id: id(),
    tenantId: tenantId(),
    purpose: varchar('purpose', { length: 30 }).notNull(),
    model: varchar('model', { length: 120 }).notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull().default('0'),
    /** The provider didn't say what it cost, so the cost is a cautious estimate. */
    estimated: boolean('estimated').notNull().default(false),
    ok: boolean('ok').notNull().default(true),
    error: varchar('error', { length: 300 }),
    ms: integer('ms').notNull().default(0),
    conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('ai_usage_tenant_time').on(t.tenantId, t.createdAt)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    tenantId: tenantId(),
    actorId: uuid('actor_id'),
    action: varchar('action', { length: 80 }).notNull(),
    entity: varchar('entity', { length: 40 }).notNull(),
    entityId: uuid('entity_id'),
    data: jsonb('data').notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('audit_tenant_created').on(t.tenantId, t.createdAt), index('audit_entity').on(t.entity, t.entityId)],
);

// ─── Alerts to staff ────────────────────────────────────────────────────────

/** An alert shown in the admin panel (the bell). */
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    tenantId: tenantId(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 40 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    body: varchar('body', { length: 500 }),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'cascade' }),
    /** The admin page it opens, when that isn't the lead. */
    link: varchar('link', { length: 200 }),
    /** Stops the same alert twice (a follow-up reminder for one due time). */
    dedupeKey: varchar('dedupe_key', { length: 200 }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('notifications_user_created').on(t.userId, t.createdAt),
    index('notifications_user_unread').on(t.userId).where(sql`read_at is null`),
    uniqueIndex('notifications_user_dedupe').on(t.userId, t.dedupeKey).where(sql`dedupe_key is not null`),
  ],
);

/**
 * Work waiting to go to another system: alert emails, conversions for ad platforms. Written in the same
 * transaction as the change that caused it, then sent by a worker with retries (an "outbox").
 */
export const outbox = pgTable(
  'outbox',
  {
    id: id(),
    tenantId: tenantId(),
    /** email, whatsapp, meta, tiktok… */
    channel: varchar('channel', { length: 20 }).notNull(),
    /** Stops the same message twice (one conversion per lead, step and platform). */
    dedupeKey: varchar('dedupe_key', { length: 200 }).notNull(),
    payload: jsonb('payload').notNull(),
    status: varchar('status', { length: 12 }).notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: varchar('last_error', { length: 500 }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('outbox_tenant_dedupe').on(t.tenantId, t.dedupeKey),
    index('outbox_pending').on(t.nextAttemptAt).where(sql`status = 'pending'`),
    index('outbox_lead').on(t.leadId),
  ],
);

export const listingReferenceCounters = pgTable(
  'listing_reference_counters',
  { tenantId: tenantId(), year: integer('year').notNull(), value: integer('value').notNull().default(0) },
  (t) => [primaryKey({ columns: [t.tenantId, t.year] })],
);

// ─── Inventory: units from developers' price lists and feeds ─────────────

/** Where units come from: one developer project, filled by uploaded price lists or by a feed. */
export const inventorySources = pgTable(
  'inventory_sources',
  {
    id: id(),
    tenantId: tenantId(),
    name: varchar('name', { length: 160 }).notNull(),
    developer: varchar('developer', { length: 160 }),
    /** The project page these units belong to. */
    projectId: uuid('project_id').references(() => contentEntries.id, { onDelete: 'set null' }),
    areaId: uuid('area_id').references(() => areas.id, { onDelete: 'set null' }),
    /** upload, or the key of a provider (see inventory/providers.ts). */
    provider: varchar('provider', { length: 30 }).notNull().default('upload'),
    feedUrl: varchar('feed_url', { length: 1000 }),
    /** Encrypted. */
    feedToken: text('feed_token'),
    everyHours: integer('every_hours').notNull().default(24),
    /** Each list has every unit still for sale, so a unit that is gone from it is off the market. */
    fullList: boolean('full_list').notNull().default(true),
    /** Units nobody confirmed for this long are no longer shown as available. */
    staleAfterDays: integer('stale_after_days').notNull().default(14),
    showOnSite: boolean('show_on_site').notNull().default(false),
    active: boolean('active').notNull().default(true),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    lastError: varchar('last_error', { length: 300 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('inventory_sources_tenant').on(t.tenantId), index('inventory_sources_project').on(t.projectId)],
);

export const units = pgTable(
  'units',
  {
    id: id(),
    tenantId: tenantId(),
    sourceId: uuid('source_id').notNull().references(() => inventorySources.id, { onDelete: 'cascade' }),
    /** The unit number as the developer writes it, and one spelling of it (with the building) for matching. */
    code: varchar('code', { length: 40 }).notNull(),
    key: varchar('key', { length: 220 }).notNull(),
    building: varchar('building', { length: 160 }),
    type: varchar('type', { length: 40 }),
    bedrooms: integer('bedrooms'),
    sizeSqft: integer('size_sqft'),
    price: numeric('price', { precision: 14, scale: 2 }),
    floor: varchar('floor', { length: 20 }),
    view: varchar('view', { length: 120 }),
    state: varchar('state', { length: 20 }).$type<UnitState>().notNull().default('available'),
    /** The date of the last list or person that confirmed these details. */
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }).notNull(),
    /** Our own listing of this unit: its price follows the unit, and it comes off the website when sold. */
    listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('units_source_key').on(t.sourceId, t.key), index('units_tenant_state').on(t.tenantId, t.state), index('units_listing').on(t.listingId)],
);

/** One price list or feed reading. Nothing in it reaches the units until a person approves it. */
export const inventoryBatches = pgTable(
  'inventory_batches',
  {
    id: id(),
    tenantId: tenantId(),
    sourceId: uuid('source_id').notNull().references(() => inventorySources.id, { onDelete: 'cascade' }),
    state: varchar('state', { length: 20 }).$type<BatchState>().notNull(),
    fileName: varchar('file_name', { length: 200 }),
    rowCount: integer('row_count').notNull(),
    problems: jsonb('problems').$type<RowProblem[]>().notNull().default([]),
    columns: jsonb('columns').$type<Record<string, string>>().notNull().default({}),
    /** Units in the list exactly as we have them, or once its changes are made: confirmed again on approval. */
    seenUnits: jsonb('seen_units').$type<string[]>().notNull().default([]),
    /** The same changes give the same fingerprint, so a feed doesn't ask again every hour. */
    fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    decidedById: uuid('decided_by_id').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('inventory_batches_tenant').on(t.tenantId, t.createdAt), index('inventory_batches_source').on(t.sourceId, t.createdAt)],
);

export const inventoryChanges = pgTable(
  'inventory_changes',
  {
    id: id(),
    batchId: uuid('batch_id').notNull().references(() => inventoryBatches.id, { onDelete: 'cascade' }),
    unitId: uuid('unit_id').references(() => units.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 20 }).$type<ChangeKind>().notNull(),
    code: varchar('code', { length: 40 }).notNull(),
    building: varchar('building', { length: 160 }),
    before: jsonb('before').$type<Partial<UnitRow>>(),
    after: jsonb('after').$type<Partial<UnitRow>>().notNull(),
    warning: varchar('warning', { length: 300 }),
    state: varchar('state', { length: 20 }).$type<'waiting' | 'applied' | 'skipped' | 'conflict'>().notNull().default('waiting'),
  },
  (t) => [index('inventory_changes_batch').on(t.batchId)],
);

/**
 * What happened on the market we can see: new units, price and availability changes, and homes that came
 * up for resale. The price history of a unit, and what investor alerts are made from.
 */
export const marketEvents = pgTable(
  'market_events',
  {
    id: id(),
    tenantId: tenantId(),
    kind: varchar('kind', { length: 20 }).$type<'unit_new' | 'unit_price' | 'unit_state' | 'listing_new' | 'listing_price' | 'launch'>().notNull(),
    unitId: uuid('unit_id').references(() => units.id, { onDelete: 'cascade' }),
    listingId: uuid('listing_id').references(() => listings.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => contentEntries.id, { onDelete: 'cascade' }),
    before: varchar('before', { length: 60 }),
    after: varchar('after', { length: 60 }),
    /** Whose figure it is, in words a client could read: "Developer price list, 3 May 2027". */
    source: varchar('source', { length: 200 }).notNull(),
    at: timestamp('at', { withTimezone: true }).notNull(),
    /** When it was held against the investors' profiles. */
    scannedAt: timestamp('scanned_at', { withTimezone: true }),
  },
  (t) => [index('market_events_new').on(t.tenantId, t.at).where(sql`scanned_at is null`), index('market_events_tenant').on(t.tenantId, t.at), index('market_events_unit').on(t.unitId, t.at)],
);

// ─── Investors ───────────────────────────────────────────────────────────

/** What an investor wants, kept on their lead: contact details, owner and history stay there. */
export const investors = pgTable(
  'investors',
  {
    id: id(),
    tenantId: tenantId(),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    budgetMin: numeric('budget_min', { precision: 14, scale: 2 }),
    budgetMax: numeric('budget_max', { precision: 14, scale: 2 }),
    targetYield: numeric('target_yield', { precision: 4, scale: 1 }),
    areas: jsonb('areas').$type<string[]>().notNull().default([]),
    types: jsonb('types').$type<PropertyType[]>().notNull().default([]),
    minBeds: integer('min_beds'),
    maxBeds: integer('max_beds'),
    stage: varchar('stage', { length: 20 }).$type<InvestorStage>().notNull().default('any'),
    holdYears: integer('hold_years'),
    language: varchar('language', { length: 5 }).$type<Lang>().notNull().default('en'),
    note: varchar('note', { length: 1000 }),
    /** Drafts are made for them when something new fits. */
    active: boolean('active').notNull().default(true),
    /** When, and to whom, they said yes to alerts. Without it an alert can't be sent to them. */
    alertsOkAt: timestamp('alerts_ok_at', { withTimezone: true }),
    alertsOkById: uuid('alerts_ok_by_id').references(() => users.id, { onDelete: 'set null' }),
    /** chat: filled in from what they told the assistant. */
    origin: varchar('origin', { length: 20 }).$type<'staff' | 'chat'>().notNull().default('staff'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('investors_lead').on(t.leadId), index('investors_tenant').on(t.tenantId)],
);

/** A comparison or an alert. Written as a draft; a person approves it before it goes anywhere. */
export const investorReports = pgTable(
  'investor_reports',
  {
    id: id(),
    tenantId: tenantId(),
    investorId: uuid('investor_id').notNull().references(() => investors.id, { onDelete: 'cascade' }),
    kind: varchar('kind', { length: 20 }).$type<'report' | 'alert'>().notNull(),
    state: varchar('state', { length: 20 }).$type<ReportState>().notNull().default('waiting'),
    title: varchar('title', { length: 200 }).notNull(),
    text: text('text').notNull(),
    items: jsonb('items').$type<ReportItem[]>().notNull(),
    language: varchar('language', { length: 5 }).$type<Lang>().notNull().default('en'),
    /** Which model put the figures into words, or "built-in". */
    writtenBy: varchar('written_by', { length: 120 }).notNull(),
    createdById: uuid('created_by_id').references(() => users.id, { onDelete: 'set null' }),
    decidedById: uuid('decided_by_id').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    /** email, or self: the advisor sent it their own way. */
    sentBy: varchar('sent_by', { length: 20 }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('investor_reports_investor').on(t.investorId, t.createdAt), index('investor_reports_waiting').on(t.tenantId).where(sql`state = 'waiting'`)],
);

/** Service charges, rents and price levels from outside sources, typed in by the team with where they are from. */
export const marketFigures = pgTable(
  'market_figures',
  {
    id: id(),
    tenantId: tenantId(),
    kind: varchar('kind', { length: 20 }).$type<MarketFigureKind>().notNull(),
    areaId: uuid('area_id').references(() => areas.id, { onDelete: 'cascade' }),
    projectId: uuid('project_id').references(() => contentEntries.id, { onDelete: 'cascade' }),
    building: varchar('building', { length: 160 }),
    propertyType: varchar('property_type', { length: 40 }),
    bedrooms: integer('bedrooms'),
    /** Rent: AED a year. The others: AED per sq ft (a year, for the service charge). */
    value: numeric('value', { precision: 14, scale: 2 }).notNull(),
    source: varchar('source', { length: 160 }).notNull(),
    asOf: varchar('as_of', { length: 10 }).notNull(),
    addedById: uuid('added_by_id').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('market_figures_tenant').on(t.tenantId, t.kind)],
);

// ─── Voice calls ─────────────────────────────────────────────────────────

/** One voice call. What was said is in its conversation, like any chat. */
export const calls = pgTable(
  'calls',
  {
    id: id(),
    tenantId: tenantId(),
    direction: varchar('direction', { length: 10 }).$type<'web' | 'phone'>().notNull(),
    state: varchar('state', { length: 20 }).$type<CallState>().notNull().default('starting'),
    end: varchar('end_reason', { length: 20 }).$type<CallEnd>(),
    conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    room: varchar('room', { length: 80 }).notNull(),
    language: varchar('language', { length: 5 }).$type<Lang>().notNull().default('en'),
    /** Phone calls: what it is about, and whether they agreed to go on. */
    about: varchar('about', { length: 160 }),
    agreed: boolean('agreed').notNull().default(false),
    asked: integer('asked').notNull().default(0),
    /** The recording's own id, for a phone call. Website calls aren't recorded. */
    recordingId: varchar('recording_id', { length: 120 }),
    startedById: uuid('started_by_id').references(() => users.id, { onDelete: 'set null' }),
    maxSeconds: integer('max_seconds').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    seconds: integer('seconds').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('calls_room').on(t.room), index('calls_tenant').on(t.tenantId, t.createdAt), index('calls_lead').on(t.leadId, t.createdAt)],
);

/** Someone's yes to being phoned: how they gave it, in what words, and who wrote it down. */
export const callConsents = pgTable(
  'call_consents',
  {
    id: id(),
    tenantId: tenantId(),
    leadId: uuid('lead_id').notNull().references(() => leads.id, { onDelete: 'cascade' }),
    phone: varchar('phone', { length: 30 }).notNull(),
    way: varchar('way', { length: 20 }).$type<ConsentWay>().notNull(),
    words: varchar('words', { length: 500 }).notNull(),
    givenAt: timestamp('given_at', { withTimezone: true }).notNull(),
    recordedById: uuid('recorded_by_id').references(() => users.id, { onDelete: 'set null' }),
    /** When someone last looked the number up in the Do Not Call Registry and it wasn't there. */
    dncrCheckedAt: timestamp('dncr_checked_at', { withTimezone: true }),
    dncrCheckedById: uuid('dncr_checked_by_id').references(() => users.id, { onDelete: 'set null' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('call_consents_lead').on(t.leadId, t.createdAt)],
);
