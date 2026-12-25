import { contains } from '../../common/search.js';
import { dropTranslations } from '../translations/translations.service.js';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { can, formatDay, scopeFor } from '@re/shared';
import { and, count, desc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import { allows } from '../../common/access.js';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { page, slugify } from '../../common/util.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { areas, deals, leads, listingReferenceCounters, listings, marketEvents, tenants, users } from '../../database/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { canTransition, changedAdvertisedFields, missingForApproval } from './listing-rules.js';
import type { BulkListingsDto, CreateListingDto, ListingDto, ListListingsQuery } from './listings.dto.js';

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
          agentId: listings.agentId, agentName: users.name, areaName: areas.name, images: listings.images, portals: listings.portals, featured: listings.featured, updatedAt: listings.updatedAt,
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
    return this.insertDraft(actor, { ...(this.toColumns(dto) as typeof listings.$inferInsert), title: dto.title, purpose: dto.purpose, propertyType: dto.propertyType }, agentId, 'listing.created');
  }

  /** Adds a new draft with the next reference number for this brokerage and year. */
  private async insertDraft(actor: Actor, values: typeof listings.$inferInsert, agentId: string, action: string, data?: Record<string, unknown>) {
    const { title, purpose } = values;
    return this.db.transaction(async (tx) => {
      const [tenant] = await tx.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, actor.tenantId));
      const year = new Date().getFullYear();
      const [{ value }] = await tx
        .insert(listingReferenceCounters)
        .values({ tenantId: actor.tenantId, year, value: 1 })
        .onConflictDoUpdate({ target: [listingReferenceCounters.tenantId, listingReferenceCounters.year], set: { value: sql`${listingReferenceCounters.value} + 1` } })
        .returning({ value: listingReferenceCounters.value });
      const reference = `${tenant.slug.slice(0, 4).toUpperCase()}-${purpose === 'rent' ? 'R' : purpose === 'off_plan' ? 'O' : 'S'}-${year}-${String(value).padStart(5, '0')}`;
      const [row] = await tx
        .insert(listings)
        .values({ ...values, tenantId: actor.tenantId, reference, slug: `${slugify(title)}-${reference.toLowerCase()}`, agentId, createdById: actor.id, status: 'draft' })
        .returning();
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action, entity: 'listing', entityId: row.id, data }, tx);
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
    if (row.status === 'published' && row.price !== null && row.price !== listing.price) await this.event(row, 'listing_price', listing.price);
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
    return this.transition(actor, listing, 'published', { approvedAt: new Date(), checkedAt: new Date(), approvedById: actor.id, rejectionReason: null });
  }

  /** The agent says it is still available at this price. */
  async confirm(actor: Actor, id: string) {
    const listing = await this.load(actor.tenantId, id);
    await this.access.assertOwner(actor, 'listings.update', listing.agentId);
    if (listing.status !== 'published') throw new BadRequestException('Only a live listing can be confirmed');
    const [row] = await this.db.update(listings).set({ checkedAt: new Date() }).where(eq(listings.id, id)).returning({ id: listings.id, checkedAt: listings.checkedAt });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'listing.confirmed', entity: 'listing', entityId: id });
    return row;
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

  /** Brings an archived listing back as a draft, to edit and submit again. */
  async restore(actor: Actor, id: string) {
    const listing = await this.load(actor.tenantId, id);
    await this.access.assertOwner(actor, 'listings.update', listing.agentId);
    return this.transition(actor, listing, 'draft', { submittedAt: null, rejectionReason: null });
  }

  /** A new draft with the same details (not the photos' approval, views or status). */
  async duplicate(actor: Actor, id: string) {
    const src = await this.load(actor.tenantId, id);
    await this.access.assertOwner(actor, 'listings.update', src.agentId);
    const agentId = await this.resolveAgent(actor, src.agentId);
    const {
      id: _id, tenantId: _t, reference: _r, slug: _s, status: _st, submittedAt: _sa, approvedById: _ab, approvedAt: _aa,
      rejectionReason: _rr, views: _v, createdAt: _c, updatedAt: _u, createdById: _cb, agentId: _ag, permitNumber: _p, ...rest
    } = src;
    const title = `${src.title} (copy)`.slice(0, 200);
    return this.insertDraft(actor, { ...rest, title, featured: false, portals: {} } as typeof listings.$inferInsert, agentId, 'listing.duplicated', { from: src.id });
  }

  /** Deletes a listing that never went live and that no lead or deal points to. Anything else is archived instead. */
  async remove(actor: Actor, id: string) {
    const listing = await this.load(actor.tenantId, id);
    await this.access.assertOwner(actor, 'listings.update', listing.agentId);
    if (listing.approvedAt || listing.status === 'published') throw new BadRequestException('This listing has been live, so archive it instead of deleting it');
    const [[{ n: leadCount }], [{ n: dealCount }]] = await Promise.all([
      this.db.select({ n: count() }).from(leads).where(and(eq(leads.tenantId, actor.tenantId), eq(leads.listingId, id))),
      this.db.select({ n: count() }).from(deals).where(and(eq(deals.tenantId, actor.tenantId), eq(deals.listingId, id))),
    ]);
    if (leadCount || dealCount) throw new BadRequestException('Leads or deals point to this listing, so archive it instead of deleting it');
    await this.db.transaction(async (tx) => {
      await dropTranslations(tx, actor.tenantId, 'listing', id);
      await tx.delete(listings).where(and(eq(listings.id, id), eq(listings.tenantId, actor.tenantId)));
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'listing.deleted', entity: 'listing', entityId: id, data: { reference: listing.reference, title: listing.title } }, tx);
    });
    return { deleted: true };
  }

  /** One action on many listings. Each listing is checked on its own; the ones that can't change are reported back. */
  async bulk(actor: Actor, dto: BulkListingsDto) {
    if (dto.action === 'approve' && !can(actor.role, 'listings.approve')) throw new ForbiddenException('Only admins can approve listings');
    if (dto.action === 'reassign') {
      if (!dto.agentId) throw new BadRequestException('Pick the agent to move these listings to');
      await this.resolveAgent(actor, dto.agentId);
    }
    if (dto.action === 'portals' && !dto.portals) throw new BadRequestException('Pick which portals to send these listings to');
    const rows = await this.db.select({ id: listings.id, reference: listings.reference }).from(listings).where(and(eq(listings.tenantId, actor.tenantId), inArray(listings.id, dto.ids)));
    const found = new Map(rows.map((r) => [r.id, r.reference]));
    const done: string[] = [];
    const failed: { id: string; reference?: string; reason: string }[] = [];
    for (const id of new Set(dto.ids)) {
      if (!found.has(id)) {
        failed.push({ id, reason: 'Listing not found' });
        continue;
      }
      try {
        switch (dto.action) {
          case 'approve': await this.approve(actor, id); break;
          case 'archive': await this.archive(actor, id); break;
          case 'restore': await this.restore(actor, id); break;
          case 'submit': await this.submit(actor, id); break;
          case 'reassign': await this.update(actor, id, { agentId: dto.agentId }); break;
          case 'feature': await this.update(actor, id, { featured: true }); break;
          case 'unfeature': await this.update(actor, id, { featured: false }); break;
          case 'portals': await this.update(actor, id, { portals: dto.portals }); break;
        }
        done.push(id);
      } catch (err) {
        const response = (err as { response?: { message?: string | string[] } }).response;
        const reason = Array.isArray(response?.message) ? response.message.join(', ') : (response?.message ?? (err as Error).message);
        failed.push({ id, reference: found.get(id), reason });
      }
    }
    return { done: done.length, failed };
  }

  private async transition(actor: Actor, listing: typeof listings.$inferSelect, to: (typeof listings.$inferSelect)['status'], extra: Partial<typeof listings.$inferInsert>) {
    if (!canTransition(listing.status, to)) throw new BadRequestException(`A ${listing.status.replace('_', ' ')} listing can't move to ${to.replace('_', ' ')}`);
    const [row] = await this.db.update(listings).set({ ...extra, status: to, updatedAt: new Date() }).where(eq(listings.id, listing.id)).returning();
    if (to === 'published' && row.price !== null) {
      // Back from approval after an edit is the same listing with, perhaps, a new price. The first time it is news.
      if (!listing.approvedAt) await this.event(row, 'listing_new', null);
      else await this.priceSince(row);
    }
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: `listing.${to}`, entity: 'listing', entityId: listing.id, data: { from: listing.status } });
    return row;
  }

  /** Notes what changed for the price history and investors' alerts. */
  private async event(l: typeof listings.$inferSelect, kind: 'listing_new' | 'listing_price', before: string | null) {
    await this.db.insert(marketEvents).values({ tenantId: l.tenantId, kind, listingId: l.id, before, after: l.price, source: `Our listing ${l.reference}, ${formatDay(new Date())}`, at: new Date() });
  }

  private async priceSince(l: typeof listings.$inferSelect) {
    const [last] = await this.db.select({ after: marketEvents.after }).from(marketEvents).where(eq(marketEvents.listingId, l.id)).orderBy(desc(marketEvents.at)).limit(1);
    if (last?.after && Number(last.after) !== Number(l.price)) await this.event(l, 'listing_price', last.after);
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
