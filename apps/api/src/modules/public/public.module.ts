import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { LIMITS, PROPERTY_TYPES, PURPOSES } from '@re/shared';
import { Type } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { IsPhone, LowerCase, OneOf } from '../../common/validation.js';
import { and, asc, count, desc, eq, gte, ilike, lte, or, sql, type SQL } from 'drizzle-orm';
import { Public } from '../../common/decorators.js';
import { page } from '../../common/util.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { areas, contentEntries, listings, tenants, users } from '../../database/schema.js';
import { LeadsService } from '../leads/leads.service.js';

class SearchQuery {
  @IsOptional() @IsIn(PURPOSES) purpose?: string;
  @IsOptional() @IsIn(PROPERTY_TYPES) type?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(LIMITS.rooms) beds?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(LIMITS.price) minPrice?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(LIMITS.price) maxPrice?: number;
  @IsOptional() @IsString() @MaxLength(160) area?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['newest', 'price_asc', 'price_desc']) sort?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(48) pageSize?: number;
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
  /** Hidden field: real people leave it empty, bots fill it. */
  @IsOptional() @IsString() @MaxLength(500) website?: string;
}

const SHORT_TYPES = ['testimonial', 'faq', 'banner'];

const listingCard = {
  id: listings.id, slug: listings.slug, reference: listings.reference, title: listings.title, purpose: listings.purpose, propertyType: listings.propertyType,
  price: listings.price, rentFrequency: listings.rentFrequency, bedrooms: listings.bedrooms, bathrooms: listings.bathrooms, sizeSqft: listings.sizeSqft,
  community: listings.community, building: listings.building, images: listings.images, featured: listings.featured, areaName: areas.name, areaSlug: areas.slug,
};

@Injectable()
export class PublicService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly leads: LeadsService,
  ) {}

  async tenant(slug: string) {
    const [t] = await this.db.select().from(tenants).where(eq(tenants.slug, slug));
    if (!t) throw new NotFoundException('Unknown site');
    return t;
  }

  async site(slug: string) {
    const t = await this.tenant(slug);
    const [banners, featured, areaList] = await Promise.all([
      this.content(t.id, 'banner'),
      this.db.select(listingCard).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(and(eq(listings.tenantId, t.id), eq(listings.status, 'published'), eq(listings.featured, true))).orderBy(desc(listings.approvedAt)).limit(6),
      this.db.select({ name: areas.name, slug: areas.slug }).from(areas).where(eq(areas.tenantId, t.id)).orderBy(asc(areas.name)),
    ]);
    return { name: t.name, profile: t.profile, banners, featured, areas: areaList };
  }

  async search(slug: string, q: SearchQuery) {
    const t = await this.tenant(slug);
    const { limit, offset, page: p, pageSize } = page({ page: q.page, pageSize: q.pageSize ?? 12 });
    const where: (SQL | undefined)[] = [eq(listings.tenantId, t.id), eq(listings.status, 'published')];
    if (q.purpose) where.push(sql`${listings.purpose} = ${q.purpose}`);
    if (q.type) where.push(eq(listings.propertyType, q.type));
    if (q.beds !== undefined) where.push(gte(listings.bedrooms, q.beds));
    if (q.minPrice) where.push(gte(listings.price, String(q.minPrice)));
    if (q.maxPrice) where.push(lte(listings.price, String(q.maxPrice)));
    if (q.area) where.push(eq(areas.slug, q.area));
    if (q.q) where.push(or(ilike(listings.title, `%${q.q}%`), ilike(listings.community, `%${q.q}%`), ilike(listings.building, `%${q.q}%`)));
    const order = q.sort === 'price_asc' ? asc(listings.price) : q.sort === 'price_desc' ? desc(listings.price) : desc(listings.approvedAt);
    const cond = and(...where);
    const [items, [{ total }]] = await Promise.all([
      this.db.select(listingCard).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(cond).orderBy(order).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(cond),
    ]);
    return { items, total, page: p, pageSize };
  }

  async listing(slug: string, listingSlug: string) {
    const t = await this.tenant(slug);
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
    return { ...pub, areaName: row.areaName, agent: row.agent };
  }

  async content(tenantId: string, type: string) {
    return this.db
      .select({
        id: contentEntries.id, slug: contentEntries.slug, title: contentEntries.title, excerpt: contentEntries.excerpt, coverImage: contentEntries.coverImage, data: contentEntries.data, publishedAt: contentEntries.publishedAt,
        // Short types (a quote, a question) are shown whole in lists, so send their text too.
        body: SHORT_TYPES.includes(type) ? contentEntries.body : sql<null>`null`,
      })
      .from(contentEntries)
      .where(and(eq(contentEntries.tenantId, tenantId), eq(contentEntries.type, type), eq(contentEntries.status, 'published')))
      .orderBy(asc(contentEntries.position), desc(contentEntries.publishedAt));
  }

  async contentItem(slug: string, type: string, itemSlug: string) {
    const t = await this.tenant(slug);
    const [row] = await this.db
      .select()
      .from(contentEntries)
      .where(and(eq(contentEntries.tenantId, t.id), eq(contentEntries.type, type), eq(contentEntries.slug, itemSlug), eq(contentEntries.status, 'published')));
    if (!row) throw new NotFoundException();
    return row;
  }

  async agents(slug: string) {
    const t = await this.tenant(slug);
    return this.db
      .select({ name: users.name, slug: users.slug, photoUrl: users.photoUrl, languages: users.languages, brn: users.brn, role: users.role })
      .from(users)
      .where(and(eq(users.tenantId, t.id), eq(users.publicProfile, true), eq(users.status, 'active')))
      .orderBy(asc(users.name));
  }

  async agent(slug: string, agentSlug: string) {
    const t = await this.tenant(slug);
    const [a] = await this.db
      .select({ id: users.id, name: users.name, slug: users.slug, photoUrl: users.photoUrl, languages: users.languages, brn: users.brn, bio: users.bio, phone: users.phone, email: users.email })
      .from(users)
      .where(and(eq(users.tenantId, t.id), eq(users.slug, agentSlug), eq(users.publicProfile, true), eq(users.status, 'active')));
    if (!a) throw new NotFoundException();
    const agentListings = await this.db.select(listingCard).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(and(eq(listings.agentId, a.id), eq(listings.status, 'published'))).limit(24);
    const { id: _id, ...rest } = a;
    return { ...rest, listings: agentListings };
  }

  async enquire(slug: string, dto: EnquiryDto) {
    if (dto.website) return { ok: true }; // honeypot: quietly drop bots
    if (!dto.email && !dto.phone) throw new BadRequestException('Please give a phone number or an email');
    const t = await this.tenant(slug);
    let areaId: string | undefined;
    if (dto.area) {
      const [a] = await this.db.select({ id: areas.id }).from(areas).where(and(eq(areas.tenantId, t.id), eq(areas.slug, dto.area)));
      areaId = a?.id;
    }
    if (dto.listingId) {
      const [l] = await this.db.select({ id: listings.id }).from(listings).where(and(eq(listings.id, dto.listingId), eq(listings.tenantId, t.id), eq(listings.status, 'published')));
      if (!l) dto.listingId = undefined;
    }
    await this.leads.create(
      { actor: null, tenantId: t.id },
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

  @Get('site') site(@Param('tenant') t: string) {
    return this.svc.site(t);
  }
  @Get('listings') search(@Param('tenant') t: string, @Query() q: SearchQuery) {
    return this.svc.search(t, q);
  }
  @Get('listings/:slug') listing(@Param('tenant') t: string, @Param('slug') s: string) {
    return this.svc.listing(t, s);
  }
  @Get('content/:type') async content(@Param('tenant') t: string, @Param('type') type: string) {
    const tenant = await this.svc.tenant(t);
    return this.svc.content(tenant.id, type);
  }
  @Get('content/:type/:slug') contentItem(@Param('tenant') t: string, @Param('type') type: string, @Param('slug') s: string) {
    return this.svc.contentItem(t, type, s);
  }
  @Get('agents') agents(@Param('tenant') t: string) {
    return this.svc.agents(t);
  }
  @Get('agents/:slug') agent(@Param('tenant') t: string, @Param('slug') s: string) {
    return this.svc.agent(t, s);
  }

  @Post('enquiries')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  enquire(@Param('tenant') t: string, @Body() dto: EnquiryDto) {
    return this.svc.enquire(t, dto);
  }
}

@Module({ controllers: [PublicController], providers: [PublicService] })
export class PublicModule {}
