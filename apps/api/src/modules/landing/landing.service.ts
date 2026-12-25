import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { fillFromProject, landingTemplate, type ProjectSource, starterContent, type LandingContent } from '@re/shared';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { slugify } from '../../common/util.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { contentEntries, landingDomains, landingPages } from '../../database/schema.js';
import { checkLandingContent, failPublish, publishProblems } from './landing-content.js';
import { LandingDomainsService } from './landing-domains.service.js';

/** A section id: 10 random lower-case letters and digits. */
export const sectionId = () => randomBytes(6).toString('hex');

const PREVIEW_TTL = '30m';
/** Preview links are signed with their own key, so one can never be used to sign in. */
export const previewSecret = () => `${config.jwtSecret}:landing-preview`;

const summary = {
  id: landingPages.id, name: landingPages.name, slug: landingPages.slug, status: landingPages.status,
  publishedAt: landingPages.publishedAt, updatedAt: landingPages.updatedAt, createdAt: landingPages.createdAt,
};

@Injectable()
export class LandingService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
    private readonly jwt: JwtService,
    private readonly domains: LandingDomainsService,
  ) {}

  private async domainsOf(tenantId: string, pageIds: string[]) {
    if (!pageIds.length) return [];
    return this.db
      .select({ id: landingDomains.id, landingPageId: landingDomains.landingPageId, hostname: landingDomains.hostname, primary: landingDomains.primary, status: landingDomains.status })
      .from(landingDomains)
      .where(and(eq(landingDomains.tenantId, tenantId), inArray(landingDomains.landingPageId, pageIds)))
      .orderBy(desc(landingDomains.primary), asc(landingDomains.createdAt));
  }

  async list(tenantId: string) {
    const pages = await this.db.select(summary).from(landingPages).where(eq(landingPages.tenantId, tenantId)).orderBy(desc(landingPages.updatedAt));
    const domains = await this.domainsOf(tenantId, pages.map((p) => p.id));
    return pages.map((p) => ({ ...p, domains: domains.filter((d) => d.landingPageId === p.id) }));
  }

  async get(tenantId: string, id: string) {
    const [page] = await this.db.select().from(landingPages).where(and(eq(landingPages.id, id), eq(landingPages.tenantId, tenantId)));
    if (!page) throw new NotFoundException('No such landing page');
    // A live page whose draft differs has changes waiting to be published.
    const unpublishedChanges = page.status === 'published' && JSON.stringify(page.draft) !== JSON.stringify(page.published);
    return { ...page, unpublishedChanges, domains: await this.domainsOf(tenantId, [id]) };
  }

  private async freeSlug(tenantId: string, wanted: string, exceptId?: string) {
    const base = slugify(wanted).slice(0, 150) || 'landing-page';
    for (let i = 0; i < 50; i++) {
      const slug = i ? `${base}-${i + 1}` : base;
      const [taken] = await this.db.select({ id: landingPages.id }).from(landingPages).where(and(eq(landingPages.tenantId, tenantId), eq(landingPages.slug, slug)));
      if (!taken || taken.id === exceptId) return slug;
    }
    throw new ConflictException('Choose another name: too many pages already use this one');
  }

  async create(actor: Actor, dto: { name: string; slug?: string; copyFrom?: string; template?: string; projectId?: string }) {
    const template = dto.template ? landingTemplate(dto.template) : undefined;
    let draft: LandingContent = template ? await checkLandingContent(template.build(sectionId)) : starterContent(sectionId);
    if (dto.projectId && !dto.copyFrom) {
      const [project] = await this.db.select().from(contentEntries).where(and(eq(contentEntries.id, dto.projectId), eq(contentEntries.tenantId, actor.tenantId), eq(contentEntries.type, 'project')));
      if (!project) throw new NotFoundException('No such project');
      // A project's details fit the launch templates; any other choice starts from the usual one.
      const base = landingTemplate(dto.template?.startsWith('off_plan') ? dto.template : 'off_plan_launch')!;
      draft = await checkLandingContent(fillFromProject(base.build(sectionId), project as ProjectSource));
    }
    if (dto.copyFrom) {
      const src = await this.get(actor.tenantId, dto.copyFrom);
      draft = structuredClone(src.draft);
    }
    if (dto.slug) {
      const [taken] = await this.db.select({ id: landingPages.id }).from(landingPages).where(and(eq(landingPages.tenantId, actor.tenantId), eq(landingPages.slug, dto.slug)));
      if (taken) throw new ConflictException(`Another landing page already uses the address name “${dto.slug}”`);
    }
    const slug = dto.slug ?? (await this.freeSlug(actor.tenantId, dto.name));
    const [row] = await this.db.insert(landingPages).values({ tenantId: actor.tenantId, name: dto.name, slug, draft, updatedBy: actor.id }).returning();
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: dto.copyFrom ? 'landing.copied' : 'landing.created', entity: 'landing_page', entityId: row.id, data: { name: row.name, from: dto.copyFrom } });
    return this.get(actor.tenantId, row.id);
  }

  /** Saves the editor's work to the draft. Visitors keep seeing the published version until Publish. */
  async update(actor: Actor, id: string, dto: { name?: string; slug?: string; content?: unknown }) {
    const current = await this.get(actor.tenantId, id);
    const content = dto.content !== undefined ? await checkLandingContent(dto.content) : undefined;
    if (dto.slug && dto.slug !== current.slug) {
      const [taken] = await this.db.select({ id: landingPages.id }).from(landingPages).where(and(eq(landingPages.tenantId, actor.tenantId), eq(landingPages.slug, dto.slug)));
      if (taken) throw new ConflictException(`Another landing page already uses the address name “${dto.slug}”`);
    }
    await this.db
      .update(landingPages)
      .set({ name: dto.name, slug: dto.slug, draft: content, updatedBy: actor.id, updatedAt: new Date() })
      .where(and(eq(landingPages.id, id), eq(landingPages.tenantId, actor.tenantId)));
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.updated', entity: 'landing_page', entityId: id, data: { fields: Object.keys(dto) } });
    return this.get(actor.tenantId, id);
  }

  async publish(actor: Actor, id: string) {
    const page = await this.get(actor.tenantId, id);
    // Checked again in full: the rules may have tightened since the draft was saved.
    const content = await checkLandingContent(page.draft);
    const problems = publishProblems(content);
    if (problems.length) failPublish(problems);
    const now = new Date();
    await this.db
      .update(landingPages)
      .set({ status: 'published', published: content, draft: content, publishedAt: now, updatedAt: now, updatedBy: actor.id })
      .where(eq(landingPages.id, id));
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.published', entity: 'landing_page', entityId: id });
    return this.get(actor.tenantId, id);
  }

  /** Takes the page offline. Its domains then show a "not available" page; the content is kept. */
  async unpublish(actor: Actor, id: string) {
    const page = await this.get(actor.tenantId, id);
    if (page.status !== 'published') throw new BadRequestException('This page isn’t live');
    await this.db.update(landingPages).set({ status: 'draft', updatedAt: new Date(), updatedBy: actor.id }).where(eq(landingPages.id, id));
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.unpublished', entity: 'landing_page', entityId: id });
    return this.get(actor.tenantId, id);
  }

  /** Throws away draft changes, going back to what is live. */
  async discard(actor: Actor, id: string) {
    const page = await this.get(actor.tenantId, id);
    if (!page.published) throw new BadRequestException('This page has never been published, so there is nothing to go back to');
    await this.db.update(landingPages).set({ draft: page.published, updatedAt: new Date(), updatedBy: actor.id }).where(eq(landingPages.id, id));
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.discarded', entity: 'landing_page', entityId: id });
    return this.get(actor.tenantId, id);
  }

  /** Deletes the page and disconnects its domains (including from Cloudflare). */
  async remove(actor: Actor, id: string) {
    const page = await this.get(actor.tenantId, id);
    for (const d of page.domains) await this.domains.remove(actor, d.id);
    await this.db.delete(landingPages).where(and(eq(landingPages.id, id), eq(landingPages.tenantId, actor.tenantId)));
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.deleted', entity: 'landing_page', entityId: id, data: { name: page.name } });
    return { ok: true };
  }

  /** A link that shows the draft, for 30 minutes, without publishing it. */
  async previewToken(actor: Actor, id: string) {
    await this.get(actor.tenantId, id);
    const token = await this.jwt.signAsync({ pid: id, tid: actor.tenantId, typ: 'landing-preview' }, { secret: previewSecret(), expiresIn: PREVIEW_TTL });
    return { token, expiresInMinutes: 30 };
  }
}
