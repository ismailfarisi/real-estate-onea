import { contains } from '../../common/search.js';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { can, scopeFor } from '@re/shared';
import { and, count, desc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import { allows } from '../../common/access.js';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { page, slugify } from '../../common/util.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { areas, listingReferenceCounters, listings, tenants, users } from '../../database/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { canTransition, changedAdvertisedFields, missingForApproval } from './listing-rules.js';
import type { CreateListingDto, ListingDto, ListListingsQuery } from './listings.dto.js';

/** Agent drafts → submits → admin completes contract details and approves → live on website and portals. */
@Injectable()
export class ListingsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor, q: ListListingsQuery) {
    const { limit, offset, page: p, pageSize } = page(q);
    const where: (SQL | undefined)[] = [eq(listings.tenantId, actor.tenantId)];
    // Everyone can see live listings; drafts and pending ones only within your listings.update scope.
    const editFilter = await this.access.filter(actor, 'listings.update');
    if (editFilter.kind !== 'all') {
      where.push(or(eq(listings.status, 'published'), this.access.where(editFilter, listings.agentId)));
    }
    if (q.status) where.push(sql`${listings.status} = ${q.status}`);
    if (q.purpose) where.push(sql`${listings.purpose} = ${q.purpose}`);
    if (q.agentId) where.push(eq(listings.agentId, q.agentId));
    if (q.mine) where.push(eq(listings.agentId, actor.id));
    if (q.areaId) where.push(eq(listings.areaId, q.areaId));
    if (q.q) where.push(or(ilike(listings.title, contains(q.q)), ilike(listings.reference, contains(q.q)), ilike(listings.community, contains(q.q))));
    const cond = and(...where);
    const [items, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: listings.id, reference: listings.reference, title: listings.title, purpose: listings.purpose, propertyType: listings.propertyType,
          price: listings.price, bedrooms: listings.bedrooms, sizeSqft: listings.sizeSqft, community: listings.community, status: listings.status,
          agentId: listings.agentId, agentName: users.name, areaName: areas.name, images: listings.images, portals: listings.portals, updatedAt: listings.updatedAt,
        })
        .from(listings)
        .leftJoin(users, eq(listings.agentId, users.id))
        .leftJoin(areas, eq(listings.areaId, areas.id))
        .where(cond)
        .orderBy(desc(listings.updatedAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(listings).where(cond),
    ]);
    return { items, total, page: p, pageSize };
  }

  async get(actor: Actor, id: string) {
    const listing = await this.load(actor.tenantId, id);
    if (listing.status !== 'published') {
      const f = await this.access.filter(actor, 'listings.update');
      if (!allows(f, listing.agentId) && !can(actor.role, 'listings.approve')) throw new ForbiddenException('This listing is not live yet');
    }
    const settings = await this.settings.get(actor.tenantId);
    return { ...listing, missingForApproval: missingForApproval(listing, settings.listings.requiredForApproval) };
  }

  async create(actor: Actor, dto: CreateListingDto) {
    const agentId = await this.resolveAgent(actor, dto.agentId ?? actor.id);
    return this.db.transaction(async (tx) => {
      const [tenant] = await tx.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, actor.tenantId));
      const year = new Date().getFullYear();
      const [{ value }] = await tx
        .insert(listingReferenceCounters)
        .values({ tenantId: actor.tenantId, year, value: 1 })
        .onConflictDoUpdate({ target: [listingReferenceCounters.tenantId, listingReferenceCounters.year], set: { value: sql`${listingReferenceCounters.value} + 1` } })
        .returning({ value: listingReferenceCounters.value });
      const reference = `${tenant.slug.slice(0, 4).toUpperCase()}-${dto.purpose === 'rent' ? 'R' : dto.purpose === 'off_plan' ? 'O' : 'S'}-${year}-${String(value).padStart(5, '0')}`;
      const [row] = await tx
        .insert(listings)
        .values({ ...(this.toColumns(dto) as typeof listings.$inferInsert), title: dto.title, purpose: dto.purpose, propertyType: dto.propertyType, tenantId: actor.tenantId, reference, slug: `${slugify(dto.title)}-${reference.toLowerCase()}`, agentId, createdById: actor.id, status: 'draft' })
        .returning();
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'listing.created', entity: 'listing', entityId: row.id }, tx);
      return row;
    });
  }

  async update(actor: Actor, id: string, dto: ListingDto) {
    const listing = await this.load(actor.tenantId, id);
    await this.access.assertOwner(actor, 'listings.update', listing.agentId);
    const changes: Partial<typeof listings.$inferInsert> = { ...this.toColumns(dto), updatedAt: new Date() };
    if (dto.agentId && dto.agentId !== listing.agentId) changes.agentId = await this.resolveAgent(actor, dto.agentId);
    // Approvers can edit freely; anyone else changing what is advertised sends a live listing back for approval.
    const settings = await this.settings.get(actor.tenantId);
    if (listing.status === 'published' && settings.listings.requireApproval && !can(actor.role, 'listings.approve')) {
      if (changedAdvertisedFields(listing as unknown as Record<string, unknown>, dto as Record<string, unknown>).length) {
        changes.status = 'pending_approval';
        changes.submittedAt = new Date();
      }
    }
    const [row] = await this.db.update(listings).set(changes).where(eq(listings.id, id)).returning();
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'listing.updated', entity: 'listing', entityId: id, data: { fields: Object.keys(dto), status: row.status } });
    return row;
  }

  async submit(actor: Actor, id: string) {
    const listing = await this.load(actor.tenantId, id);
    await this.access.assertOwner(actor, 'listings.update', listing.agentId);
    const settings = await this.settings.get(actor.tenantId);
    if (!settings.listings.requireApproval && can(actor.role, 'listings.approve')) return this.approve(actor, id);
    return this.transition(actor, listing, 'pending_approval', { submittedAt: new Date(), rejectionReason: null });
  }

  async approve(actor: Actor, id: string) {
    const listing = await this.load(actor.tenantId, id);
    const settings = await this.settings.get(actor.tenantId);
    const missing = missingForApproval(listing, settings.listings.requiredForApproval);
    if (missing.length) throw new BadRequestException({ message: 'Fill these in before approving', missing });
    return this.transition(actor, listing, 'published', { approvedAt: new Date(), approvedById: actor.id, rejectionReason: null });
  }

  async reject(actor: Actor, id: string, reason: string) {
    const listing = await this.load(actor.tenantId, id);
    return this.transition(actor, listing, 'rejected', { rejectionReason: reason });
  }

  async archive(actor: Actor, id: string) {
    const listing = await this.load(actor.tenantId, id);
    await this.access.assertOwner(actor, 'listings.update', listing.agentId);
    return this.transition(actor, listing, 'archived', {});
  }

  private async transition(actor: Actor, listing: typeof listings.$inferSelect, to: (typeof listings.$inferSelect)['status'], extra: Partial<typeof listings.$inferInsert>) {
    if (!canTransition(listing.status, to)) throw new BadRequestException(`A ${listing.status.replace('_', ' ')} listing can't move to ${to.replace('_', ' ')}`);
    const [row] = await this.db.update(listings).set({ ...extra, status: to, updatedAt: new Date() }).where(eq(listings.id, listing.id)).returning();
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: `listing.${to}`, entity: 'listing', entityId: listing.id, data: { from: listing.status } });
    return row;
  }

  private async resolveAgent(actor: Actor, agentId: string) {
    const scope = scopeFor(actor.role, 'listings.create');
    if (scope === 'own' && agentId !== actor.id) throw new ForbiddenException('You can only create listings for yourself');
    const f = await this.access.filter(actor, 'listings.create');
    if (!allows(f, agentId)) throw new ForbiddenException('That agent is outside your team');
    const [agent] = await this.db.select({ id: users.id, status: users.status }).from(users).where(and(eq(users.id, agentId), eq(users.tenantId, actor.tenantId)));
    if (!agent || agent.status === 'terminated') throw new BadRequestException('Pick an active agent for this listing');
    return agentId;
  }

  private toColumns(dto: ListingDto): Partial<typeof listings.$inferInsert> {
    const { price, latitude, longitude, agentId: _agentId, ...rest } = dto;
    return {
      ...rest,
      price: price?.toString(),
      latitude: latitude?.toString(),
      longitude: longitude?.toString(),
    } as Partial<typeof listings.$inferInsert>;
  }

  async load(tenantId: string, id: string) {
    const [l] = await this.db.select().from(listings).where(and(eq(listings.id, id), eq(listings.tenantId, tenantId)));
    if (!l) throw new NotFoundException('Listing not found');
    return l;
  }
}
