import { BadRequestException, Body, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { dropTranslations } from '../translations/translations.service.js';
import { brandingProblems, CONTENT_TYPES, type Branding } from '@re/shared';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { IsSlug, IsSmallJson } from '../../common/validation.js';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { slugify } from '../../common/util.js';
import { checkProjectData } from './project-data.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { contentEntries, marketEvents, tenants } from '../../database/schema.js';

class SeoDto {
  @IsOptional() @IsString() @MaxLength(70) title?: string;
  @IsOptional() @IsString() @MaxLength(160) description?: string;
}

const ImageUrl = () => Matches(/^(https?:\/\/[^\s<>"']+|\/[^\s<>"']+)$/, { message: '$property must be a web address starting with https:// (or a path on this site starting with /)' });

/**
 * Bodies are plain text with "## " headings. The website shows them as text,
 * never as HTML, so nothing typed here can run as a script on the site.
 */
class ContentFieldsDto {
  @IsOptional() @IsSlug() @MaxLength(220) slug?: string;
  @IsOptional() @IsString() @MaxLength(1000) excerpt?: string;
  @IsOptional() @IsString() @MaxLength(100000) body?: string;
  @IsOptional() @ImageUrl() @MaxLength(500) coverImage?: string;
  /** Extra fields for some types, e.g. a project's developer and starting price. */
  @IsOptional() @IsSmallJson() data?: Record<string, unknown>;
  @IsOptional() @ValidateNested() @Type(() => SeoDto) seo?: SeoDto;
  @IsOptional() @IsIn(['draft', 'published']) status?: 'draft' | 'published';
  @IsOptional() @IsInt() @Min(0) @Max(10000) position?: number;
}

/** Editing an entry: every field optional. */
class ContentDto extends ContentFieldsDto {
  @IsOptional() @IsIn(CONTENT_TYPES) type?: string;
  @IsOptional() @IsString() @Length(1, 220) title?: string;
}

/** A new entry needs its type and title. */
class CreateContentDto extends ContentFieldsDto {
  @IsIn(CONTENT_TYPES) type!: string;
  @IsString() @Length(1, 220) title!: string;
}

/** Brand, contact details and homepage copy for the public website. */
class SiteProfileDto {
  @IsOptional() @IsString() @Length(1, 200) name?: string;
  @IsOptional() @IsSmallJson() profile?: Record<string, unknown>;
}

@Injectable()
export class CmsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  list(tenantId: string, type?: string) {
    return this.db
      .select({ id: contentEntries.id, type: contentEntries.type, slug: contentEntries.slug, title: contentEntries.title, status: contentEntries.status, position: contentEntries.position, publishedAt: contentEntries.publishedAt, updatedAt: contentEntries.updatedAt })
      .from(contentEntries)
      .where(and(eq(contentEntries.tenantId, tenantId), type ? eq(contentEntries.type, type) : undefined))
      .orderBy(asc(contentEntries.type), asc(contentEntries.position), desc(contentEntries.updatedAt));
  }

  async get(tenantId: string, id: string) {
    const [row] = await this.db.select().from(contentEntries).where(and(eq(contentEntries.id, id), eq(contentEntries.tenantId, tenantId)));
    if (!row) throw new NotFoundException();
    return row;
  }

  async save(actor: Actor, dto: ContentDto, id?: string) {
    const now = new Date();
    const values = { ...dto, slug: dto.slug ? slugify(dto.slug) : dto.title ? slugify(dto.title) : undefined, updatedAt: now };
    let row;
    const current = id ? await this.get(actor.tenantId, id) : undefined;
    // A project's extra fields have a fixed shape (payment plan, unit types…), checked strictly.
    if ((dto.type ?? current?.type) === 'project' && (dto.data !== undefined || dto.type === 'project')) {
      await checkProjectData(dto.data ?? current?.data);
    }
    if (id && current) {
      [row] = await this.db
        .update(contentEntries)
        .set({ ...values, publishedAt: dto.status === 'published' && !current.publishedAt ? now : undefined })
        .where(eq(contentEntries.id, id))
        .returning();
    } else {
      if (!dto.type || !dto.title) throw new NotFoundException('type and title are required');
      [row] = await this.db
        .insert(contentEntries)
        .values({ ...values, type: dto.type, title: dto.title, slug: values.slug!, tenantId: actor.tenantId, authorId: actor.id, publishedAt: dto.status === 'published' ? now : null })
        .returning();
    }
    if (row.type === 'project' && row.status === 'published' && !current?.publishedAt) await this.db.insert(marketEvents).values({ tenantId: actor.tenantId, kind: 'launch', projectId: row.id, source: `Our project page ${row.title}`.slice(0, 200), at: now });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: id ? 'content.updated' : 'content.created', entity: 'content', entityId: row.id, data: { type: row.type, status: row.status } });
    return row;
  }

  async remove(actor: Actor, id: string) {
    const gone = await this.db.delete(contentEntries).where(and(eq(contentEntries.id, id), eq(contentEntries.tenantId, actor.tenantId))).returning({ id: contentEntries.id });
    if (!gone.length) throw new NotFoundException();
    await dropTranslations(this.db, actor.tenantId, 'content', id);
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'content.deleted', entity: 'content', entityId: id });
    return { ok: true };
  }

  async site(tenantId: string) {
    const [t] = await this.db.select({ name: tenants.name, slug: tenants.slug, domain: tenants.domain, profile: tenants.profile, branding: tenants.branding }).from(tenants).where(eq(tenants.id, tenantId));
    return t;
  }

  async saveBranding(actor: Actor, branding: Branding) {
    const unknown = Object.keys(branding).filter((k) => !BRANDING_KEYS.includes(k));
    const problems = { ...Object.fromEntries(unknown.map((k) => [k, 'is not a branding setting'])), ...brandingProblems(branding) };
    if (Object.keys(problems).length) {
      throw new BadRequestException({ message: Object.values(problems), errors: Object.entries(problems).map(([field, m]) => ({ field, messages: [m] })) });
    }
    const [t] = await this.db.update(tenants).set({ branding }).where(eq(tenants.id, actor.tenantId)).returning({ branding: tenants.branding });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'site.branding_updated', entity: 'tenant', entityId: actor.tenantId });
    return t;
  }

  async saveSite(actor: Actor, dto: SiteProfileDto) {
    const [t] = await this.db
      .update(tenants)
      .set({ name: dto.name, profile: dto.profile ? sql`${tenants.profile} || ${JSON.stringify(dto.profile)}::jsonb` : undefined })
      .where(eq(tenants.id, actor.tenantId))
      .returning({ name: tenants.name, profile: tenants.profile });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'site.updated', entity: 'tenant', entityId: actor.tenantId });
    return t;
  }
}

/** The website's look and wording. Sent whole: what's left out goes back to the theme's own. */
class BrandingDto {
  @IsSmallJson(4000, 3) branding: Branding;
}

const BRANDING_KEYS = ['theme', 'colors', 'font', 'headingFont', 'corners', 'headlines', 'logo', 'logoOnDark', 'icon', 'wording', 'notice', 'hideFromSearch', 'languages'];

@Controller('cms')
class CmsController {
  constructor(private readonly cms: CmsService) {}

  @Get('site')
  @RequirePermission('cms.manage')
  site(@CurrentActor() actor: Actor) {
    return this.cms.site(actor.tenantId);
  }

  @Patch('site')
  @RequirePermission('cms.manage')
  saveSite(@CurrentActor() actor: Actor, @Body() dto: SiteProfileDto) {
    return this.cms.saveSite(actor, dto);
  }

  @Put('branding')
  @RequirePermission('cms.manage')
  saveBranding(@CurrentActor() actor: Actor, @Body() dto: BrandingDto) {
    return this.cms.saveBranding(actor, dto.branding);
  }

  @Get('entries')
  @RequirePermission('cms.manage')
  list(@CurrentActor() actor: Actor, @Query('type') type?: string) {
    return this.cms.list(actor.tenantId, type);
  }

  @Get('entries/:id')
  @RequirePermission('cms.manage')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.cms.get(actor.tenantId, id);
  }

  @Post('entries')
  @RequirePermission('cms.manage')
  create(@CurrentActor() actor: Actor, @Body() dto: CreateContentDto) {
    return this.cms.save(actor, dto);
  }

  @Patch('entries/:id')
  @RequirePermission('cms.manage')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContentDto) {
    return this.cms.save(actor, dto, id);
  }

  @Delete('entries/:id')
  @RequirePermission('cms.manage')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.cms.remove(actor, id);
  }
}

@Module({ controllers: [CmsController], providers: [CmsService], exports: [CmsService] })
export class CmsModule {}
