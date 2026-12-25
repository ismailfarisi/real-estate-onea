import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { LANDING_LIMITS, LANDING_TEMPLATE_IDS, LIMITS, SECTION_ID_PATTERN, withBrokerage, type LandingContent } from '@re/shared';
import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { and, eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, Public, RequirePermission } from '../../common/decorators.js';
import { IsPhone, IsSlug, IsSmallJson, LowerCase, OneOf } from '../../common/validation.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { areas, landingPages, tenants } from '../../database/schema.js';
import { LeadsService } from '../leads/leads.service.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { TrackingDto, publicTracking, toAttribution } from '../public/tracking.dto.js';
import { SettingsService } from '../settings/settings.service.js';
import { LandingDomainsService } from './landing-domains.service.js';
import { LandingService, previewSecret } from './landing.service.js';

// ---- Request bodies ----

class CreatePageDto {
  @IsString() @Length(2, LANDING_LIMITS.name) name: string;
  @IsOptional() @IsSlug() @MaxLength(150) slug?: string;
  /** Start as a copy of another page. */
  @IsOptional() @IsUUID() copyFrom?: string;
  /** Start from a ready-made page (ignored when copying). */
  @IsOptional() @IsIn(LANDING_TEMPLATE_IDS) template?: string;
  /** An off-plan project from Website content, whose details fill the template. */
  @IsOptional() @IsUUID() projectId?: string;
}

class UpdatePageDto {
  @IsOptional() @IsString() @Length(2, LANDING_LIMITS.name) name?: string;
  @IsOptional() @IsSlug() @MaxLength(150) slug?: string;
  /** The whole page (branding, SEO, sections). Checked section by section on save. */
  @IsOptional() @IsSmallJson(400_000, 10, { message: 'content must be a page under 400 KB' }) content?: Record<string, unknown>;
}

class AddDomainDto {
  @IsString() @Length(3, 260) hostname: string;
  @IsOptional() @IsUUID() landingPageId?: string;
}

class UpdateDomainDto {
  /** A page id, or null to disconnect the domain from its page. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID() landingPageId?: string | null;
  @IsOptional() @IsBoolean() primary?: boolean;
}

class LandingEnquiryDto {
  @IsUUID() pageId: string;
  /** The section whose form was sent. A brochure section answers with its file. */
  @IsOptional() @Matches(new RegExp(`^${SECTION_ID_PATTERN}$`)) sectionId?: string;
  @IsString() @Length(2, LIMITS.personName) name: string;
  @IsOptional() @IsEmail() @MaxLength(LIMITS.email) @LowerCase() email?: string;
  @IsOptional() @IsPhone() phone?: string;
  @OneOf(['phone', 'email'], { message: 'please give a phone number or an email so we can reply' }) contact?: never;
  @IsOptional() @IsString() @MaxLength(3000) message?: string;
  /** The domain the form was sent from, kept on the lead. */
  @IsOptional() @IsString() @MaxLength(253) host?: string;
  /** Hidden field: real people leave it empty, bots fill it. */
  @IsOptional() @IsString() @MaxLength(500) website?: string;
  @IsOptional() @ValidateNested() @Type(() => TrackingDto) tracking?: TrackingDto;
}

class PreviewQuery {
  @IsString() @Length(20, 2000) token: string;
}

class AskQuery {
  @IsString() @Length(1, 260) domain: string;
}

// ---- What the website and HTTPS server read (no sign-in) ----

/** Sections visitors get: none that are hidden, and no brochure file (it comes back with the enquiry). */
function visibleSections(sections: LandingContent['sections']): LandingContent['sections'] {
  return sections
    .filter((s) => !s.hidden)
    .map((s) => {
      if (s.type !== 'brochure') return s;
      const { file: _f, ...data } = s.data;
      return { ...s, data: data as typeof s.data };
    });
}

@Injectable()
export class LandingPublicService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly domains: LandingDomainsService,
    private readonly leads: LeadsService,
    private readonly outbox: OutboxService,
    private readonly jwt: JwtService,
    private readonly settings: SettingsService,
  ) {}

  private async tenant(slug: string) {
    const [t] = await this.db.select({ id: tenants.id, name: tenants.name, profile: tenants.profile }).from(tenants).where(eq(tenants.slug, slug));
    if (!t) throw new NotFoundException('Unknown site');
    return t;
  }

  /** Whether the website should show a landing page for this host (and not the main site). */
  async isLandingHost(slug: string, host: string) {
    const t = await this.tenant(slug);
    const d = await this.domains.byHost(host, { tenantId: t.id });
    return { landing: !!d && !d.wildcard };
  }

  /** The live page for a domain, with the address other domains of the page should send visitors to. */
  async pageForHost(slug: string, host: string) {
    const t = await this.tenant(slug);
    const d = await this.domains.byHost(host, { tenantId: t.id });
    if (!d || d.wildcard) throw new NotFoundException('No landing page on this domain');
    if (!d.landingPageId) return { host: d.hostname, available: false as const };
    const [p] = await this.db.select().from(landingPages).where(and(eq(landingPages.id, d.landingPageId), eq(landingPages.tenantId, t.id)));
    if (!p || p.status !== 'published' || !p.published) return { host: d.hostname, available: false as const };
    const primaryHost = await this.domains.primaryHost(p.id);
    const tracking = p.published.tracking?.off ? null : publicTracking((await this.settings.get(t.id)).tracking);
    return {
      host: d.hostname, available: true as const, primaryHost: primaryHost && primaryHost !== d.hostname ? primaryHost : null,
      page: { id: p.id, name: p.name, publishedAt: p.publishedAt, content: this.forVisitors(p.published, t) },
      tracking,
    };
  }

  /** The page's draft, for the admin's preview link. */
  async preview(slug: string, token: string) {
    const t = await this.tenant(slug);
    let claims: { pid?: string; tid?: string; typ?: string };
    try {
      claims = await this.jwt.verifyAsync(token, { secret: previewSecret() });
    } catch {
      throw new NotFoundException('This preview link has expired. Open a new one from the editor.');
    }
    if (claims.typ !== 'landing-preview' || claims.tid !== t.id || !claims.pid) throw new NotFoundException('This preview link has expired. Open a new one from the editor.');
    const [p] = await this.db.select().from(landingPages).where(and(eq(landingPages.id, claims.pid), eq(landingPages.tenantId, t.id)));
    if (!p) throw new NotFoundException('This page was deleted');
    // The preview never loads ad pixels: the team opening it isn't a visitor.
    return { page: { id: p.id, name: p.name, publishedAt: p.publishedAt, content: this.forVisitors(p.draft, t) }, tracking: null };
  }

  /**
   * What visitors get. The enquiry email stays on the server, so visitors never see where their
   * message goes, and a brochure's file only comes back once they send their details. The brokerage's
   * name and numbers fill whatever the page leaves out (withBrokerage).
   */
  private forVisitors(c: LandingContent, t: { name: string; profile: unknown }) {
    const { enquiryEmail: _e, leads: _l, tracking: _t, ...rest } = c;
    const profile = (t.profile ?? {}) as { phone?: string; whatsapp?: string; reraOrn?: string };
    const pages = rest.pages?.map((pg) => ({ ...pg, sections: visibleSections(pg.sections) }));
    return withBrokerage({ ...rest, sections: visibleSections(rest.sections), ...(pages ? { pages } : {}) }, { name: t.name, phone: profile.phone, whatsapp: profile.whatsapp, orn: profile.reraOrn });
  }

  /** The token the website shows at the check address of a domain, so the admin's Check can prove the domain reaches us. */
  async checkToken(slug: string, host: string) {
    const t = await this.tenant(slug);
    const d = await this.domains.byHost(host, { tenantId: t.id, allowWildcard: true });
    if (!d) throw new NotFoundException('Unknown domain');
    return { token: d.checkToken };
  }

  /** For the HTTPS server: only domains added here get a certificate, so strangers can't make it request certificates. */
  async ask(domain: string) {
    const d = await this.domains.byHost(domain, { allowWildcard: true });
    if (!d) throw new NotFoundException('Unknown domain');
    return { ok: true };
  }

  async enquire(slug: string, dto: LandingEnquiryDto) {
    if (dto.website) return { ok: true }; // honeypot: quietly drop bots
    const t = await this.tenant(slug);
    const [p] = await this.db.select().from(landingPages).where(and(eq(landingPages.id, dto.pageId), eq(landingPages.tenantId, t.id)));
    if (!p || p.status !== 'published' || !p.published) throw new NotFoundException('This page isn’t taking enquiries');
    const content = p.published;
    // A brochure section's form: the lead says so, and the visitor gets the file.
    const all = [...content.sections, ...(content.pages ?? []).flatMap((pg) => pg.sections)];
    const section = dto.sectionId ? all.find((s) => s.id === dto.sectionId && !s.hidden) : undefined;
    const brochure = section?.type === 'brochure' && section.data.file ? section.data.file : undefined;
    let areaId: string | undefined;
    if (content.leads?.areaSlug) {
      const [a] = await this.db.select({ id: areas.id }).from(areas).where(and(eq(areas.tenantId, t.id), eq(areas.slug, content.leads.areaSlug)));
      areaId = a?.id;
    }
    const lead = await this.leads.create(
      { actor: null, tenantId: t.id, attribution: toAttribution(dto.tracking) },
      {
        name: dto.name, email: dto.email, phone: dto.phone, message: dto.message, areaId, purpose: content.leads?.purpose,
        source: 'website', sourceDetail: `Landing page: ${p.name}${brochure ? ' (brochure)' : ''}`.slice(0, 200), tags: brochure ? ['landing-page', 'brochure'] : ['landing-page'],
      },
    );
    if (content.enquiryEmail && config.email.provider !== 'off') {
      const lines = [
        `New ${brochure ? 'brochure download' : 'enquiry'} from the landing page “${p.name}”${dto.host ? ` (${dto.host})` : ''}.`,
        '',
        `Name: ${dto.name}`,
        dto.phone ? `Phone: ${dto.phone}` : undefined,
        dto.email ? `Email: ${dto.email}` : undefined,
        dto.message ? `\nMessage:\n${dto.message}` : undefined,
        '',
        `It is also in the system as a lead: ${config.adminUrl}/leads/${(lead as { id: string }).id}`,
      ].filter((l) => l !== undefined);
      await this.outbox.enqueue(this.db, {
        tenantId: t.id, channel: 'email', dedupeKey: `landing:${p.id}:${randomBytes(8).toString('hex')}`, leadId: (lead as { id: string }).id,
        payload: { to: content.enquiryEmail, subject: `New enquiry: ${p.name}`.slice(0, 200), text: lines.join('\n') },
      });
    }
    return brochure ? { ok: true, file: brochure } : { ok: true };
  }
}

// ---- Controllers ----

@Controller('landing-pages')
class LandingPagesController {
  constructor(private readonly svc: LandingService) {}

  @Get() @RequirePermission('cms.manage')
  list(@CurrentActor() a: Actor) {
    return this.svc.list(a.tenantId);
  }
  @Post() @RequirePermission('cms.manage')
  create(@CurrentActor() a: Actor, @Body() dto: CreatePageDto) {
    return this.svc.create(a, dto);
  }
  @Get(':id') @RequirePermission('cms.manage')
  get(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(a.tenantId, id);
  }
  @Patch(':id') @RequirePermission('cms.manage')
  update(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePageDto) {
    return this.svc.update(a, id, dto);
  }
  @Delete(':id') @RequirePermission('cms.manage')
  remove(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remove(a, id);
  }
  @Post(':id/publish') @HttpCode(200) @RequirePermission('cms.manage')
  publish(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.publish(a, id);
  }
  @Post(':id/unpublish') @HttpCode(200) @RequirePermission('cms.manage')
  unpublish(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.unpublish(a, id);
  }
  @Post(':id/discard') @HttpCode(200) @RequirePermission('cms.manage')
  discard(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.discard(a, id);
  }
  @Post(':id/preview-token') @HttpCode(200) @RequirePermission('cms.manage')
  preview(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.previewToken(a, id);
  }
}

/** Marketing can see domains and check them; connecting or removing one is for owners and admins. */
@Controller('landing-domains')
class LandingDomainsController {
  constructor(private readonly svc: LandingDomainsService) {}

  @Get() @RequirePermission('cms.manage')
  list(@CurrentActor() a: Actor) {
    return this.svc.list(a.tenantId);
  }
  @Post() @RequirePermission('settings.manage')
  add(@CurrentActor() a: Actor, @Body() dto: AddDomainDto) {
    return this.svc.add(a, dto);
  }
  @Patch(':id') @RequirePermission('settings.manage')
  update(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDomainDto) {
    return this.svc.update(a, id, dto);
  }
  @Delete(':id') @RequirePermission('settings.manage')
  remove(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remove(a, id);
  }
  @Post(':id/check') @HttpCode(200) @RequirePermission('cms.manage')
  check(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.check(a, id);
  }
}

@Public()
@Controller('public/:tenant/landing')
class LandingPublicController {
  constructor(private readonly svc: LandingPublicService) {}

  @Get('hosts/:host') isLanding(@Param('tenant') t: string, @Param('host') host: string) {
    return this.svc.isLandingHost(t, host);
  }
  @Get('host/:host') page(@Param('tenant') t: string, @Param('host') host: string) {
    return this.svc.pageForHost(t, host);
  }
  @Get('preview') preview(@Param('tenant') t: string, @Query() q: PreviewQuery) {
    return this.svc.preview(t, q.token);
  }
  @Get('check/:host') check(@Param('tenant') t: string, @Param('host') host: string) {
    return this.svc.checkToken(t, host);
  }
  @Post('enquiries')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  enquire(@Param('tenant') t: string, @Body() dto: LandingEnquiryDto) {
    return this.svc.enquire(t, dto);
  }
}

/** Asked by the HTTPS server (Caddy on-demand TLS) before it gets a certificate for a new domain. */
@Public()
@Controller('public')
class LandingAskController {
  constructor(private readonly svc: LandingPublicService) {}

  @Get('landing-ask') ask(@Query() q: AskQuery) {
    return this.svc.ask(q.domain);
  }
}

@Module({
  controllers: [LandingPagesController, LandingDomainsController, LandingPublicController, LandingAskController],
  providers: [LandingService, LandingDomainsService, LandingPublicService],
  exports: [LandingDomainsService],
})
export class LandingModule {}
