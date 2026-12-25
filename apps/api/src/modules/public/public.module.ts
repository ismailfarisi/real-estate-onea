import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { type Branding, annualRent, COMPLETION_STATUSES, FURNISHING, grossYield, LIMITS, MARKET_MIN_SAMPLE, median, PROPERTY_TYPES, PURPOSES, RENT_FREQUENCIES, resolveBranding, SEARCH_MAX_CHOICES, SLUG_PATTERN, EXTRA_LANGS, type Lang, type TranslationStatus } from '@re/shared';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { IsPhone, LowerCase, OneOf } from '../../common/validation.js';
import { wordPatterns } from '../../common/search.js';
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { Public } from '../../common/decorators.js';
import { page } from '../../common/util.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { areas, contentEntries, listings, LISTING_TEXT, tenants, translations, users } from '../../database/schema.js';
import { AssistantService } from '../assistant/assistant.service.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { VoiceService } from '../voice/voice.service.js';
import { LeadsService } from '../leads/leads.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { TranslationsModule } from '../translations/translations.module.js';
import { TranslationsService } from '../translations/translations.service.js';
import { publicTracking, toAttribution, TrackingDto } from './tracking.dto.js';

/** A query value that may be sent as "a,b" or as ?x=a&x=b; becomes a list either way. */
const toList = ({ value }: { value: unknown }) => {
  const raw = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  const out = raw.flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean);
  return [...new Set(out)];
};
/** Same, but a value is never split at a comma: an amenity's name may hold one. */
const toNames = ({ value }: { value: unknown }) => {
  const raw = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  return [...new Set(raw.map((v) => String(v).trim()).filter(Boolean))];
};
const num = () => Type(() => Number);

/** Read the site in another language: text that has been translated comes back in it, the rest in English. */
class LangQuery {
  @IsOptional() @IsIn(EXTRA_LANGS) lang?: Lang;
}

export class SearchQuery extends LangQuery {
  @IsOptional() @IsIn(PURPOSES) purpose?: string;
  /** One or more property types. */
  @IsOptional() @Transform(toList) @IsArray() @ArrayMaxSize(SEARCH_MAX_CHOICES) @IsIn(PROPERTY_TYPES, { each: true }) type?: string[];
  /** One or more areas (community pages), by their address. */
  @IsOptional() @Transform(toList) @IsArray() @ArrayMaxSize(SEARCH_MAX_CHOICES) @Matches(new RegExp(`^${SLUG_PATTERN}$`), { each: true, message: 'each area must be an area address like dubai-marina' }) @MaxLength(160, { each: true }) area?: string[];
  /** Older name for minBeds. 0 is a studio. */
  @IsOptional() @num() @IsInt() @Min(0) @Max(LIMITS.rooms) beds?: number;
  @IsOptional() @num() @IsInt() @Min(0) @Max(LIMITS.rooms) minBeds?: number;
  @IsOptional() @num() @IsInt() @Min(0) @Max(LIMITS.rooms) maxBeds?: number;
  @IsOptional() @num() @IsInt() @Min(0) @Max(LIMITS.rooms) minBaths?: number;
  @IsOptional() @num() @IsInt() @Min(0) @Max(LIMITS.price) minPrice?: number;
  @IsOptional() @num() @IsInt() @Min(0) @Max(LIMITS.price) maxPrice?: number;
  /** Built-up area, sq ft. */
  @IsOptional() @num() @IsInt() @Min(0) @Max(LIMITS.sizeSqft) minSize?: number;
  @IsOptional() @num() @IsInt() @Min(0) @Max(LIMITS.sizeSqft) maxSize?: number;
  @IsOptional() @Transform(toList) @IsArray() @ArrayMaxSize(FURNISHING.length) @IsIn(FURNISHING, { each: true }) furnished?: string[];
  /** Ready also covers homes with no status set: resale homes are built. */
  @IsOptional() @IsIn(COMPLETION_STATUSES) completion?: string;
  /** Handed over by the end of this year. Finished homes always count. */
  @IsOptional() @num() @IsInt() @Min(2020) @Max(2049) handoverBy?: number;
  @IsOptional() @IsIn(RENT_FREQUENCIES) rentFrequency?: string;
  /** Every amenity named must be on the listing (letter case doesn't matter). */
  @IsOptional() @Transform(toNames) @IsArray() @ArrayMaxSize(SEARCH_MAX_CHOICES) @IsString({ each: true }) @Length(1, 80, { each: true }) amenities?: string[];
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['newest', 'price_asc', 'price_desc', 'size_desc']) sort?: string;
  @IsOptional() @num() @IsInt() @Min(1) page?: number;
  @IsOptional() @num() @IsInt() @Min(1) @Max(48) pageSize?: number;
  /** Saved homes: up to 50 listing slugs, comma-separated. */
  @IsOptional() @IsString() @MaxLength(5000) @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:,[a-z0-9]+(?:-[a-z0-9]+)*){0,47}$/, { message: 'slugs must be up to 50 listing addresses separated by commas' }) slugs?: string;
}

class OptionsQuery extends LangQuery {
  @IsOptional() @IsIn(PURPOSES) purpose?: string;
}

class EnquiryDto {
  @IsString() @Length(2, LIMITS.personName) name: string;
  @IsOptional() @IsEmail() @MaxLength(LIMITS.email) @LowerCase() email?: string;
  @IsOptional() @IsPhone() phone?: string;
  /** Not a field to send: reports when neither a phone nor an email was given. */
  @OneOf(['phone', 'email'], { message: 'please give a phone number or an email so we can reply' }) contact?: never;
  @IsOptional() @IsString() @MaxLength(3000) message?: string;
  @IsOptional() @IsUUID() listingId?: string;
  @IsOptional() @IsString() @MaxLength(160) area?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  /** Page or campaign the form was on (e.g. utm_campaign). */
  @IsOptional() @IsString() @MaxLength(200) sourceDetail?: string;
  /** The language of the page the form was on, when it isn't English. */
  @IsOptional() @IsIn(EXTRA_LANGS) lang?: Lang;
  /** Hidden field: real people leave it empty, bots fill it. */
  @IsOptional() @IsString() @MaxLength(500) website?: string;
  @IsOptional() @ValidateNested() @Type(() => TrackingDto) tracking?: TrackingDto;
}

/** "Get a valuation": an owner who may sell or let. Becomes a lead routed like any other (by area). */
class ValuationDto {
  @IsString() @Length(2, LIMITS.personName) name: string;
  @IsOptional() @IsEmail() @MaxLength(LIMITS.email) @LowerCase() email?: string;
  @IsOptional() @IsPhone() phone?: string;
  @OneOf(['phone', 'email'], { message: 'please give a phone number or an email so we can reply' }) contact?: never;
  /** Sell or let. */
  @IsIn(['sale', 'rent']) purpose: 'sale' | 'rent';
  @IsIn(PROPERTY_TYPES) propertyType: string;
  @IsOptional() @IsString() @MaxLength(160) area?: string;
  /** Community, building or street. */
  @IsString() @Length(2, 200) location: string;
  @IsOptional() @IsInt() @Min(0) @Max(LIMITS.rooms) bedrooms?: number;
  @IsOptional() @IsInt() @Min(1) @Max(LIMITS.sizeSqft) sizeSqft?: number;
  @IsOptional() @IsIn(['original', 'upgraded', 'renovated']) condition?: string;
  @IsOptional() @IsIn(['vacant', 'tenanted', 'owner_occupied']) occupancy?: string;
  /** The owner's own idea of the price (AED). */
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(1) @Max(LIMITS.price) expectedPrice?: number;
  @IsOptional() @IsIn(['now', '3_months', '6_months', 'exploring']) timeline?: string;
  @IsOptional() @IsString() @MaxLength(3000) message?: string;
  @IsOptional() @IsString() @MaxLength(200) sourceDetail?: string;
  @IsOptional() @IsIn(EXTRA_LANGS) lang?: Lang;
  @IsOptional() @IsString() @MaxLength(500) website?: string;
  @IsOptional() @ValidateNested() @Type(() => TrackingDto) tracking?: TrackingDto;
}

/** Leaving details to download an off-plan project's brochure. */
class BrochureDto {
  @IsString() @Length(2, LIMITS.personName) name: string;
  @IsOptional() @IsEmail() @MaxLength(LIMITS.email) @LowerCase() email?: string;
  @IsOptional() @IsPhone() phone?: string;
  @OneOf(['phone', 'email'], { message: 'please give a phone number or an email so we can reply' }) contact?: never;
  @IsOptional() @IsIn(EXTRA_LANGS) lang?: Lang;
  @IsOptional() @IsString() @MaxLength(500) website?: string;
  @IsOptional() @ValidateNested() @Type(() => TrackingDto) tracking?: TrackingDto;
}

const SHORT_TYPES = ['testimonial', 'faq', 'banner'];
const label = (v?: string) => (v ? v.replace(/_/g, ' ') : undefined);

const listingCard = {
  id: listings.id, slug: listings.slug, reference: listings.reference, title: listings.title, purpose: listings.purpose, propertyType: listings.propertyType,
  price: listings.price, rentFrequency: listings.rentFrequency, bedrooms: listings.bedrooms, bathrooms: listings.bathrooms, sizeSqft: listings.sizeSqft,
  community: listings.community, building: listings.building, images: listings.images, featured: listings.featured, areaName: areas.name, areaSlug: areas.slug,
  latitude: listings.latitude, longitude: listings.longitude, areaLatitude: areas.latitude, areaLongitude: areas.longitude,
  videoUrl: listings.videoUrl, floorPlanCount: sql<number>`jsonb_array_length(${listings.floorPlans})`.mapWith(Number), approvedAt: listings.approvedAt,
};

/** Most amenities the filter form lists. */
const SEARCH_AMENITY_OPTIONS = 40;

/** The filters of a website search, as conditions on published listings (joined to their area). */
export function searchConditions(q: SearchQuery): SQL[] {
  const range = (label: string, min?: number, max?: number) => {
    if (min !== undefined && max !== undefined && min > max) throw new BadRequestException(`The lowest ${label} can't be more than the highest`);
  };
  const minBeds = q.minBeds ?? q.beds;
  range('bedrooms', minBeds, q.maxBeds);
  range('price', q.minPrice || undefined, q.maxPrice || undefined);
  range('size', q.minSize || undefined, q.maxSize || undefined);
  const where: SQL[] = [];
  if (q.purpose) where.push(sql`${listings.purpose} = ${q.purpose}`);
  if (q.type?.length) where.push(inArray(listings.propertyType, q.type));
  if (q.area?.length) where.push(inArray(areas.slug, q.area));
  if (minBeds !== undefined) where.push(gte(listings.bedrooms, minBeds));
  if (q.maxBeds !== undefined) where.push(lte(listings.bedrooms, q.maxBeds));
  if (q.minBaths) where.push(gte(listings.bathrooms, q.minBaths));
  if (q.minPrice) where.push(gte(listings.price, String(q.minPrice)));
  if (q.maxPrice) where.push(lte(listings.price, String(q.maxPrice)));
  if (q.minSize) where.push(gte(listings.sizeSqft, q.minSize));
  if (q.maxSize) where.push(lte(listings.sizeSqft, q.maxSize));
  if (q.furnished?.length) where.push(inArray(listings.furnished, q.furnished));
  if (q.completion === 'off_plan') where.push(eq(listings.completionStatus, 'off_plan'));
  if (q.completion === 'ready') where.push(sql`${listings.completionStatus} is distinct from 'off_plan'`);
  if (q.handoverBy) where.push(sql`((${listings.purpose} <> 'off_plan' and ${listings.completionStatus} is distinct from 'off_plan') or substring(${listings.handoverDate} from '20[0-9][0-9]')::int <= ${q.handoverBy})`);
  if (q.rentFrequency) where.push(eq(listings.rentFrequency, q.rentFrequency));
  for (const a of q.amenities ?? []) {
    where.push(sql`exists (select 1 from jsonb_array_elements_text(${listings.amenities}) am where lower(trim(am)) = ${a.toLowerCase()})`);
  }
  if (q.slugs) where.push(inArray(listings.slug, q.slugs.split(',')));
  // Every word must appear; matches the trigram index on LISTING_TEXT.
  if (q.q) for (const w of wordPatterns(q.q)) {
    // On a translated page a word may be in the translation of the listing or its area instead.
    where.push(q.lang
      ? sql`(${LISTING_TEXT} like ${w} or exists (select 1 from ${translations} tr, jsonb_each_text(tr.fields) f where tr.tenant_id = ${listings.tenantId} and tr.lang = ${q.lang}
          and ((tr.entity = 'listing' and tr.entity_id = ${listings.id} and f.key <> 'description') or (tr.entity = 'area' and tr.entity_id = ${listings.areaId})) and lower(f.value) like ${w}))`
      : sql`${LISTING_TEXT} like ${w}`);
  }
  return where;
}

type PublicUnits = Awaited<ReturnType<InventoryService['publicUnits']>>;

/**
 * A project with its units for sale. Prices typed on the page give way to the ones in the list, so the two
 * never disagree. Unit numbers stay out: some developers don't want them public.
 */
function withUnits<T extends { id: string; data: unknown }>(entry: T, all: PublicUnits, full: boolean) {
  const mine = all.filter((u) => u.projectId === entry.id);
  if (!mine.length) return entry;
  const d = entry.data as { unitTypes?: { type: string; bedrooms?: number; priceFrom?: number }[] };
  const from = (type: string, bedrooms?: number) => mine.find((u) => (u.type ?? type) === type && (bedrooms === undefined || u.bedrooms === bedrooms));
  const data = {
    ...(entry.data as object), startingPrice: Number(mine[0].price),
    ...(d.unitTypes ? { unitTypes: d.unitTypes.map(({ priceFrom: _p, ...t }) => ({ ...t, ...(from(t.type, t.bedrooms) ? { priceFrom: Number(from(t.type, t.bedrooms)!.price) } : {}) })) } : {}),
  };
  if (!full) return { ...entry, data };
  const units = {
    total: mine.length,
    checkedAt: mine.reduce((a, u) => (u.confirmedAt < a ? u.confirmedAt : a), mine[0].confirmedAt),
    items: mine.slice(0, 60).map(({ id: _i, projectId: _j, confirmedAt: _c, price, ...u }) => ({ ...u, price: Number(price) })),
  };
  return { ...entry, data, units };
}

@Injectable()
export class PublicService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly leads: LeadsService,
    private readonly settings: SettingsService,
    private readonly translations: TranslationsService,
    private readonly assistant: AssistantService,
    private readonly inventory: InventoryService,
    private readonly voice: VoiceService,
  ) {}

  /** The language to answer in: only one the brokerage's website is shown in, otherwise English. */
  private langOf(t: { branding: unknown }, lang?: Lang): Lang | undefined {
    return lang && resolveBranding(t.branding as Branding).languages.includes(lang) ? lang : undefined;
  }

  /** Listing cards with their translated text and area names. In English they're returned as they are. */
  private async cards<T extends { id: string; title: string; community: string | null; building: string | null; areaName: string | null; areaSlug: string | null }>(tenantId: string, lang: Lang | undefined, rows: T[]): Promise<(T & { translation?: TranslationStatus | null })[]> {
    if (!lang) return rows;
    const [ts, names] = await Promise.all([this.translations.forRows(tenantId, lang, 'listing', rows), this.translations.areaNames(tenantId, lang)]);
    return rows.map((r) => {
      const t = ts.get(r.id);
      return { ...r, title: t?.fields.title ?? r.title, community: t?.fields.community ?? r.community, building: t?.fields.building ?? r.building, areaName: names.get(r.areaSlug ?? '') ?? r.areaName, translation: t?.fields.title ? t.status : null };
    });
  }

  /** Website content with its translated text. translation says who made it: null means it's still in English. */
  private async entries<T extends { id: string; title: string; excerpt: string | null; body: string | null; data: unknown }>(tenantId: string, lang: Lang | undefined, rows: T[]): Promise<(T & { translation?: TranslationStatus | null })[]> {
    if (!lang) return rows;
    const ts = await this.translations.forRows(tenantId, lang, 'content', rows);
    return rows.map((r) => {
      const t = ts.get(r.id);
      if (!t) return { ...r, translation: null };
      const { title, excerpt, body, seoTitle, seoDescription, developer, location, handover } = t.fields;
      const data = { ...(r.data as object), ...(developer ? { developer } : {}), ...(location ? { location } : {}), ...(handover ? { handover } : {}) };
      const seo = 'seo' in r ? { seo: { ...(title ? {} : (r.seo as object)), ...(seoTitle ? { title: seoTitle } : {}), ...(seoDescription ? { description: seoDescription } : {}) } } : {};
      return { ...r, title: title ?? r.title, excerpt: excerpt ?? r.excerpt, body: r.body === null ? null : (body ?? r.body), data, ...seo, translation: t.status };
    });
  }

  async tenant(slug: string) {
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, slug));
    if (!t) throw new NotFoundException('Unknown site');
    return t;
  }

  async site(slug: string, wanted?: Lang) {
    const t = await this.tenant(slug);
    const lang = this.langOf(t, wanted);
    const [banners, featured, areaList] = await Promise.all([
      this.content(t.id, 'banner', lang),
      this.db.select(listingCard).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(and(eq(listings.tenantId, t.id), eq(listings.status, 'published'), eq(listings.featured, true))).orderBy(desc(listings.approvedAt)).limit(6),
      this.db.select({ name: areas.name, slug: areas.slug, latitude: areas.latitude, longitude: areas.longitude }).from(areas).where(eq(areas.tenantId, t.id)).orderBy(asc(areas.name)),
    ]);
    const settings = await this.settings.get(t.id);
    const helper = await this.assistant.on(t.id);
    const base = { ...(helper.chat || helper.search ? { assistant: { ...helper, ...(helper.chat && (await this.voice.webOn(t.id)) ? { voice: true } : {}) } } : {}), name: t.name, profile: t.profile as Record<string, unknown>, branding: t.branding, banners, featured, areas: areaList, tracking: publicTracking(settings.tracking) };
    if (!lang) return base;
    const [own, names, cards] = await Promise.all([this.translations.forRows(t.id, lang, 'tenant', [t]), this.translations.areaNames(t.id, lang), this.cards(t.id, lang, featured)]);
    const { name, notice, ...profile } = own.get(t.id)?.fields ?? {};
    return {
      ...base,
      name: name ?? t.name,
      profile: { ...base.profile, ...profile },
      branding: notice ? { ...t.branding, notice } : t.branding,
      featured: cards,
      areas: areaList.map((a) => ({ ...a, name: names.get(a.slug) ?? a.name })),
    };
  }

  async search(slug: string, query: SearchQuery) {
    const t = await this.tenant(slug);
    const q = { ...query, lang: this.langOf(t, query.lang) };
    const { limit, offset, page: p, pageSize } = page({ page: q.page, pageSize: q.pageSize ?? 12 });
    const cond = and(eq(listings.tenantId, t.id), eq(listings.status, 'published'), ...searchConditions(q));
    const order = q.sort === 'price_asc' ? [asc(listings.price), desc(listings.approvedAt)]
      : q.sort === 'price_desc' ? [sql`${listings.price} desc nulls last`, desc(listings.approvedAt)]
      : q.sort === 'size_desc' ? [sql`${listings.sizeSqft} desc nulls last`, desc(listings.approvedAt)]
      : [desc(listings.approvedAt)];
    const [items, [{ total }]] = await Promise.all([
      this.db.select(listingCard).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(cond).orderBy(...order, asc(listings.id)).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(cond),
    ]);
    return { items: await this.cards(t.id, q.lang, items), total, page: p, pageSize };
  }

  /** What the website's filter form can offer: the amenities on live listings (most common first). */
  async searchOptions(slug: string, q: OptionsQuery) {
    const t = await this.tenant(slug);
    const purpose = q.purpose ? sql`and l.purpose = ${q.purpose}` : sql``;
    const res = await this.db.execute(sql`
      select min(trim(a)) as name, count(*)::int as count
      from ${listings} l, jsonb_array_elements_text(l.amenities) a
      where l.tenant_id = ${t.id} and l.status = 'published' ${purpose} and length(trim(a)) between 1 and 80
      group by lower(trim(a))
      order by count(*) desc, lower(trim(a))
      limit ${SEARCH_AMENITY_OPTIONS}`);
    const rows = res.rows as { name: string; count: number }[];
    const out = { amenities: rows.map((r) => ({ name: r.name, count: Number(r.count) })) };
    if (q.purpose !== 'off_plan' || !(await this.settings.get(t.id)).listings.handoverFilter) return out;
    const years = await this.db.execute<{ year: number }>(sql`select distinct substring(handover_date from '20[0-9][0-9]')::int as year from ${listings} where tenant_id = ${t.id} and status = 'published' and purpose = 'off_plan' and handover_date ~ '20[0-9][0-9]' order by 1`);
    return { ...out, handoverYears: years.rows.map((r) => r.year) };
  }

  async listing(slug: string, listingSlug: string, wanted?: Lang) {
    const t = await this.tenant(slug);
    const lang = this.langOf(t, wanted);
    const [row] = await this.db
      .select({ l: listings, areaName: areas.name, agent: { name: users.name, slug: users.slug, phone: users.phone, email: users.email, photoUrl: users.photoUrl, brn: users.brn, languages: users.languages } })
      .from(listings)
      .innerJoin(users, eq(listings.agentId, users.id))
      .leftJoin(areas, eq(listings.areaId, areas.id))
      .where(and(eq(listings.tenantId, t.id), eq(listings.slug, listingSlug), eq(listings.status, 'published')));
    if (!row) throw new NotFoundException();
    await this.db.update(listings).set({ views: sql`${listings.views} + 1` }).where(eq(listings.id, row.l.id));
    // Never expose the contract (owner details) on the website.
    const { contract: _c, createdById: _cb, approvedById: _ab, rejectionReason: _r, portals: _p, ...pub } = row.l;
    const [area] = row.l.areaId ? await this.db.select({ slug: areas.slug, latitude: areas.latitude, longitude: areas.longitude }).from(areas).where(eq(areas.id, row.l.areaId)) : [];
    const out = { ...pub, areaName: row.areaName, areaSlug: area?.slug ?? null, areaLatitude: area?.latitude ?? null, areaLongitude: area?.longitude ?? null, agent: row.agent };
    if (!lang) return out;
    const [card] = await this.cards(t.id, lang, [out]);
    const own = (await this.translations.forRows(t.id, lang, 'listing', [out])).get(row.l.id);
    const person = (await this.translations.forRows(t.id, lang, 'agent', [{ id: row.l.agentId, name: row.agent.name }])).get(row.l.agentId);
    return { ...card, description: own?.fields.description ?? out.description, descriptionTranslated: !!own?.fields.description, agent: { ...out.agent, name: person?.fields.name ?? out.agent.name } };
  }

  /**
   * Market context for one listing, from the brokerage's own live listings in the same area and of the
   * same type: the median rent of comparable rentals (same bedrooms), the gross yield that rent gives
   * on this price, and the average asking price per sq ft. Registered sale prices need an outside
   * source, so they are not included. Each figure needs MARKET_MIN_SAMPLE comparables.
   */
  async market(slug: string, listingSlug: string) {
    const t = await this.tenant(slug);
    const [l] = await this.db
      .select({ id: listings.id, purpose: listings.purpose, propertyType: listings.propertyType, price: listings.price, sizeSqft: listings.sizeSqft, bedrooms: listings.bedrooms, areaId: listings.areaId })
      .from(listings)
      .where(and(eq(listings.tenantId, t.id), eq(listings.slug, listingSlug), eq(listings.status, 'published')));
    if (!l) throw new NotFoundException();
    const price = l.price ? Number(l.price) : null;
    const thisPsf = price && l.sizeSqft ? Math.round(price / l.sizeSqft) : null;
    const empty = { rent: null, grossYield: null, askingPsf: null, thisPsf, minSample: MARKET_MIN_SAMPLE };
    if (!l.areaId) return empty;
    const same = and(eq(listings.tenantId, t.id), eq(listings.status, 'published'), eq(listings.areaId, l.areaId), eq(listings.propertyType, l.propertyType), ne(listings.id, l.id), isNotNull(listings.price));
    const [rentals, asking] = await Promise.all([
      this.db
        .select({ price: listings.price, frequency: listings.rentFrequency })
        .from(listings)
        .where(and(same, eq(listings.purpose, 'rent'), l.bedrooms === null ? isNull(listings.bedrooms) : eq(listings.bedrooms, l.bedrooms))),
      l.purpose === 'rent'
        ? Promise.resolve([])
        : this.db.select({ price: listings.price, size: listings.sizeSqft }).from(listings).where(and(same, eq(listings.purpose, l.purpose), isNotNull(listings.sizeSqft))),
    ]);
    const yearly = rentals.map((r) => annualRent(Number(r.price), r.frequency));
    const mid = yearly.length >= MARKET_MIN_SAMPLE ? median(yearly) : null;
    const rent = mid === null ? null : { median: Math.round(mid), low: Math.round(Math.min(...yearly)), high: Math.round(Math.max(...yearly)), count: yearly.length };
    const psfs = asking.filter((a) => a.size).map((a) => Number(a.price) / a.size!);
    const askingPsf = psfs.length >= MARKET_MIN_SAMPLE ? { average: Math.round(psfs.reduce((n, v) => n + v, 0) / psfs.length), count: psfs.length } : null;
    return { rent, grossYield: rent && price && l.purpose !== 'rent' ? grossYield(rent.median, price) : null, askingPsf, thisPsf, minSample: MARKET_MIN_SAMPLE };
  }

  /** How many live listings there are by purpose, type and area: drives the search landing pages and the sitemap. */
  async facets(slug: string, wanted?: Lang) {
    const t = await this.tenant(slug);
    const names = await this.translations.areaNames(t.id, this.langOf(t, wanted));
    const live = and(eq(listings.tenantId, t.id), eq(listings.status, 'published'));
    const [byType, byArea, projects] = await Promise.all([
      this.db.select({ purpose: listings.purpose, type: listings.propertyType, count: count() }).from(listings).where(live).groupBy(listings.purpose, listings.propertyType),
      this.db
        .select({ purpose: listings.purpose, type: listings.propertyType, area: areas.slug, areaName: areas.name, count: count(), lastUpdated: sql<string>`max(${listings.updatedAt})` })
        .from(listings)
        .innerJoin(areas, eq(listings.areaId, areas.id))
        .where(live)
        .groupBy(listings.purpose, listings.propertyType, areas.slug, areas.name),
      this.db.select({ slug: contentEntries.slug, updatedAt: contentEntries.updatedAt }).from(contentEntries).where(and(eq(contentEntries.tenantId, t.id), eq(contentEntries.type, 'project'), eq(contentEntries.status, 'published'))),
    ]);
    const listingPages = await this.db.select({ slug: listings.slug, updatedAt: listings.updatedAt }).from(listings).where(live);
    return { byType, byArea: names.size ? byArea.map((r) => ({ ...r, areaName: names.get(r.area) ?? r.areaName })) : byArea, listings: listingPages, projects };
  }

  async valuation(slug: string, dto: ValuationDto) {
    if (dto.website) return { ok: true };
    const t = await this.tenant(slug);
    const areaId = await this.areaId(t.id, dto.area);
    const facts = [
      `${dto.purpose === 'sale' ? 'Wants to sell' : 'Wants to let'}: ${label(dto.propertyType)} in ${dto.location}`,
      dto.bedrooms !== undefined ? `Bedrooms: ${dto.bedrooms === 0 ? 'studio' : dto.bedrooms}` : undefined,
      dto.sizeSqft ? `Size: ${dto.sizeSqft} sq ft` : undefined,
      dto.condition ? `Condition: ${label(dto.condition)}` : undefined,
      dto.occupancy ? `Occupancy: ${label(dto.occupancy)}` : undefined,
      dto.expectedPrice ? `Owner's expected price: AED ${dto.expectedPrice.toLocaleString('en-US')}` : undefined,
      dto.timeline ? `Timeline: ${label(dto.timeline)}` : undefined,
      dto.message ? `Message: ${dto.message}` : undefined,
    ].filter(Boolean);
    await this.leads.create(
      { actor: null, tenantId: t.id, attribution: toAttribution(dto.tracking), language: dto.lang },
      { name: dto.name, email: dto.email, phone: dto.phone, message: facts.join('\n'), areaId, purpose: dto.purpose, source: 'valuation', sourceDetail: dto.sourceDetail ?? 'Valuation request', tags: ['valuation'] },
    );
    return { ok: true };
  }

  async brochure(slug: string, projectSlug: string, dto: BrochureDto) {
    const t = await this.tenant(slug);
    const [p] = await this.db
      .select({ title: contentEntries.title, data: contentEntries.data })
      .from(contentEntries)
      .where(and(eq(contentEntries.tenantId, t.id), eq(contentEntries.type, 'project'), eq(contentEntries.slug, projectSlug), eq(contentEntries.status, 'published')));
    const data = (p?.data ?? {}) as { brochureUrl?: string; areaSlug?: string };
    if (!p || !data.brochureUrl) throw new NotFoundException('This project has no brochure');
    if (dto.website) return { brochureUrl: data.brochureUrl };
    await this.leads.create(
      { actor: null, tenantId: t.id, attribution: toAttribution(dto.tracking), language: dto.lang },
      { name: dto.name, email: dto.email, phone: dto.phone, areaId: await this.areaId(t.id, data.areaSlug), purpose: 'off_plan', source: 'website', sourceDetail: `Brochure: ${p.title}`.slice(0, 200), message: `Downloaded the ${p.title} brochure`, tags: ['brochure'] },
    );
    return { brochureUrl: data.brochureUrl };
  }

  private async areaId(tenantId: string, areaSlug?: string) {
    if (!areaSlug) return undefined;
    const [a] = await this.db.select({ id: areas.id }).from(areas).where(and(eq(areas.tenantId, tenantId), eq(areas.slug, areaSlug)));
    return a?.id;
  }

  async content(tenantId: string, type: string, lang?: Lang) {
    const rows = await this.db
      .select({
        id: contentEntries.id, slug: contentEntries.slug, title: contentEntries.title, excerpt: contentEntries.excerpt, coverImage: contentEntries.coverImage, data: contentEntries.data, publishedAt: contentEntries.publishedAt,
        // Short types (a quote, a question) are shown whole in lists, so send their text too.
        body: SHORT_TYPES.includes(type) ? contentEntries.body : sql<null>`null`,
      })
      .from(contentEntries)
      .where(and(eq(contentEntries.tenantId, tenantId), eq(contentEntries.type, type), eq(contentEntries.status, 'published')))
      .orderBy(asc(contentEntries.position), desc(contentEntries.publishedAt));
    return this.entries(tenantId, lang, rows);
  }

  async contentOf(slug: string, type: string, wanted?: Lang) {
    const t = await this.tenant(slug);
    const rows = await this.content(t.id, type, this.langOf(t, wanted));
    if (type !== 'project' || !rows.length) return rows;
    const all = await this.inventory.publicUnits(t.id, rows.map((r) => r.id));
    return rows.map((r) => withUnits(r, all, false));
  }

  async contentItem(slug: string, type: string, itemSlug: string, wanted?: Lang) {
    const t = await this.tenant(slug);
    const [row] = await this.db
      .select()
      .from(contentEntries)
      .where(and(eq(contentEntries.tenantId, t.id), eq(contentEntries.type, type), eq(contentEntries.slug, itemSlug), eq(contentEntries.status, 'published')));
    if (!row) throw new NotFoundException();
    const [entry] = await this.entries(t.id, this.langOf(t, wanted), [row]);
    if (type !== 'project') return entry;
    return withUnits(entry, await this.inventory.publicUnits(t.id, [row.id]), true);
  }

  async agents(slug: string, wanted?: Lang) {
    const t = await this.tenant(slug);
    const rows = await this.db
      .select({ id: users.id, name: users.name, slug: users.slug, photoUrl: users.photoUrl, languages: users.languages, brn: users.brn, role: users.role })
      .from(users)
      .where(and(eq(users.tenantId, t.id), eq(users.publicProfile, true), eq(users.status, 'active')))
      .orderBy(asc(users.name));
    const ts = await this.translations.forRows(t.id, this.langOf(t, wanted), 'agent', rows);
    return rows.map(({ id, ...r }) => ({ ...r, name: ts.get(id)?.fields.name ?? r.name }));
  }

  async agent(slug: string, agentSlug: string, wanted?: Lang) {
    const t = await this.tenant(slug);
    const lang = this.langOf(t, wanted);
    const [a] = await this.db
      .select({ id: users.id, name: users.name, slug: users.slug, photoUrl: users.photoUrl, languages: users.languages, brn: users.brn, bio: users.bio, phone: users.phone, email: users.email })
      .from(users)
      .where(and(eq(users.tenantId, t.id), eq(users.slug, agentSlug), eq(users.publicProfile, true), eq(users.status, 'active')));
    if (!a) throw new NotFoundException();
    const agentListings = await this.db.select(listingCard).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(and(eq(listings.agentId, a.id), eq(listings.status, 'published'))).limit(24);
    const { id: _id, ...rest } = a;
    const own = (await this.translations.forRows(t.id, lang, 'agent', [a])).get(a.id)?.fields;
    return { ...rest, name: own?.name ?? a.name, bio: own?.bio ?? a.bio, listings: await this.cards(t.id, lang, agentListings) };
  }

  async enquire(slug: string, dto: EnquiryDto) {
    if (dto.website) return { ok: true }; // honeypot: quietly drop bots
    if (!dto.email && !dto.phone) throw new BadRequestException('Please give a phone number or an email');
    const t = await this.tenant(slug);
    const areaId = await this.areaId(t.id, dto.area);
    if (dto.listingId) {
      const [l] = await this.db.select({ id: listings.id }).from(listings).where(and(eq(listings.id, dto.listingId), eq(listings.tenantId, t.id), eq(listings.status, 'published')));
      if (!l) dto.listingId = undefined;
    }
    await this.leads.create(
      { actor: null, tenantId: t.id, attribution: toAttribution(dto.tracking), language: dto.lang },
      { name: dto.name, email: dto.email, phone: dto.phone, message: dto.message, listingId: dto.listingId, areaId, purpose: dto.purpose, source: 'website', sourceDetail: dto.sourceDetail },
    );
    // Don't reveal routing details to the public.
    return { ok: true };
  }
}

@Public()
@Controller('public/:tenant')
class PublicController {
  constructor(private readonly svc: PublicService) {}

  @Get('site') site(@Param('tenant') t: string, @Query() q: LangQuery) {
    return this.svc.site(t, q.lang);
  }
  @Get('listings') search(@Param('tenant') t: string, @Query() q: SearchQuery) {
    return this.svc.search(t, q);
  }
  @Get('listings/options') options(@Param('tenant') t: string, @Query() q: OptionsQuery) {
    return this.svc.searchOptions(t, q);
  }
  @Get('listings/:slug/market') market(@Param('tenant') t: string, @Param('slug') s: string) {
    return this.svc.market(t, s);
  }
  @Get('listings/:slug') listing(@Param('tenant') t: string, @Param('slug') s: string, @Query() q: LangQuery) {
    return this.svc.listing(t, s, q.lang);
  }
  @Get('content/:type') content(@Param('tenant') t: string, @Param('type') type: string, @Query() q: LangQuery) {
    return this.svc.contentOf(t, type, q.lang);
  }
  @Get('content/:type/:slug') contentItem(@Param('tenant') t: string, @Param('type') type: string, @Param('slug') s: string, @Query() q: LangQuery) {
    return this.svc.contentItem(t, type, s, q.lang);
  }
  @Get('agents') agents(@Param('tenant') t: string, @Query() q: LangQuery) {
    return this.svc.agents(t, q.lang);
  }
  @Get('agents/:slug') agent(@Param('tenant') t: string, @Param('slug') s: string, @Query() q: LangQuery) {
    return this.svc.agent(t, s, q.lang);
  }

  @Post('enquiries')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  enquire(@Param('tenant') t: string, @Body() dto: EnquiryDto) {
    return this.svc.enquire(t, dto);
  }

  @Get('facets') facets(@Param('tenant') t: string, @Query() q: LangQuery) {
    return this.svc.facets(t, q.lang);
  }

  @Post('valuations')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  valuation(@Param('tenant') t: string, @Body() dto: ValuationDto) {
    return this.svc.valuation(t, dto);
  }

  @Post('projects/:slug/brochure')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  brochure(@Param('tenant') t: string, @Param('slug') s: string, @Body() dto: BrochureDto) {
    return this.svc.brochure(t, s, dto);
  }
}

@Module({ imports: [TranslationsModule], controllers: [PublicController], providers: [PublicService], exports: [PublicService] })
export class PublicModule {}
