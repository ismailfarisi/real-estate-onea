import { contains } from '../../common/search.js';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CONTACT_ACTIVITIES, dubaiDay, isPhone, scopeFor, sourceFromAttribution, type ActivityType, type FollowUpView, type LeadAttribution, type Lang } from '@re/shared';
import { isEmail } from 'class-validator';
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, lte, or, sql, type SQL } from 'drizzle-orm';
import { allows } from '../../common/access.js';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { normalizeEmail, normalizePhone, page } from '../../common/util.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { deals, leadActivities, leads, leadStages, users } from '../../database/schema.js';
import { AssignmentService } from '../assignment/assignment.service.js';
import { responseDeadline, type Decision } from '../assignment/engine.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConversionsService } from '../tracking/conversions.service.js';
import type { BoardQuery, BulkLeadsDto, CreateLeadDto, ImportLeadsDto, ListLeadsQuery, UpdateLeadDto } from './leads.dto.js';

export interface LeadOrigin {
  /** Signed-in user creating the lead, or null for website / portal / ads. */
  actor: Actor | null;
  tenantId: string;
  /** Where the lead came from: campaign tags, ad click IDs, consent (website, portals, ad forms). */
  attribution?: LeadAttribution;
  /** The language of the page they wrote from, when it isn't English. */
  language?: Lang;
  /**
   * The portal's or ad platform's own ID for this lead (e.g. "meta:123"). A lead sent twice with the
   * same ID is only created once; webhooks are often retried.
   */
  externalRef?: string;
}

@Injectable()
export class LeadsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly assignment: AssignmentService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly conversions: ConversionsService,
  ) {}

  // ─── Stages ────────────────────────────────────────────────────────────

  stages(tenantId: string) {
    return this.db.select().from(leadStages).where(and(eq(leadStages.tenantId, tenantId), eq(leadStages.archived, false))).orderBy(asc(leadStages.position));
  }

  async defaultStage(tx: DbOrTx, tenantId: string, category: 'open' | 'won' | 'lost' = 'open') {
    const [stage] = await tx
      .select()
      .from(leadStages)
      .where(and(eq(leadStages.tenantId, tenantId), eq(leadStages.category, category), eq(leadStages.archived, false)))
      .orderBy(desc(leadStages.isDefault), asc(leadStages.position))
      .limit(1);
    if (!stage) throw new BadRequestException(`No ${category} lead stage is set up`);
    return stage;
  }

  // ─── Create & route ────────────────────────────────────────────────────

  /**
   * Creates a lead and routes it: repeat person → listing agent → area team → round-robin / pool.
   * Runs in one transaction under a per-brokerage lock so rotation stays fair under load.
   */
  async create(origin: LeadOrigin, dto: CreateLeadDto) {
    const { tenantId, actor } = origin;
    if (!dto.email && !dto.phone) throw new BadRequestException('A lead needs a phone number or an email');
    if (dto.assignToAgentId && (!actor || !scopeFor(actor.role, 'leads.assign'))) throw new ForbiddenException('You cannot choose who gets this lead');

    return this.db.transaction(async (tx) => {
      const settings = await this.settings.get(tenantId, tx);
      await this.assignment.lockTenant(tx, tenantId);
      if (origin.externalRef) {
        const [already] = await tx.select().from(leads).where(and(eq(leads.tenantId, tenantId), eq(leads.externalRef, origin.externalRef)));
        if (already) return { ...already, routing: null, repeat: true as const };
      }
      const keys = { phoneKey: normalizePhone(dto.phone), emailKey: normalizeEmail(dto.email) };
      const duplicate = await this.assignment.findDuplicate(tx, tenantId, keys, settings);

      let decision: Decision;
      let areaId = dto.areaId ?? null;
      if (dto.assignToAgentId) {
        await this.assertAssignable(tx, actor!, dto.assignToAgentId);
        decision = { agentId: dto.assignToAgentId, reason: 'manual' };
      } else if (actor && actor.role === 'agent') {
        // An agent adding their own contact keeps it.
        decision = { agentId: actor.id, reason: 'manual' };
      } else {
        const r = await this.assignment.decide(tx, tenantId, settings, { listingId: dto.listingId, areaId: dto.areaId, duplicateAgentId: duplicate?.assignedAgentId });
        decision = r.decision;
        areaId = r.areaId;
      }

      const now = new Date();
      const stage = await this.defaultStage(tx, tenantId);
      const [lead] = await tx
        .insert(leads)
        .values({
          tenantId,
          name: dto.name.trim(),
          email: dto.email?.trim() || null,
          phone: dto.phone?.trim() || null,
          ...keys,
          // A website enquiry that arrived from an ad click is credited to that ad.
          source: (!dto.source || dto.source === 'website') && !actor ? (sourceFromAttribution(origin.attribution ?? {}) ?? dto.source ?? 'website') : (dto.source ?? (actor ? 'other' : 'website')),
          attribution: origin.attribution ?? {},
          externalRef: origin.externalRef ?? null,
          sourceDetail: dto.sourceDetail,
          language: origin.language ?? null,
          purpose: dto.purpose,
          budgetMin: dto.budgetMin?.toString(),
          budgetMax: dto.budgetMax?.toString(),
          message: dto.message,
          listingId: dto.listingId,
          areaId,
          stageId: stage.id,
          assignedAgentId: decision.agentId,
          assignedAt: decision.agentId ? now : null,
          assignmentReason: decision.reason,
          inPool: decision.agentId === null,
          responseDueAt: decision.agentId && decision.reason !== 'manual' ? responseDeadline(now, settings) : null,
          duplicateOfId: duplicate?.id ?? null,
          tags: dto.tags ?? [],
          lastActivityAt: now,
        })
        .returning();

      if (decision.agentId && ['round_robin', 'area_team'].includes(decision.reason)) await this.assignment.touch(tx, decision.agentId, now);
      await this.activity(tx, lead.id, tenantId, actor?.id ?? null, 'created', null, { source: lead.source });
      if (duplicate) await this.activity(tx, lead.id, tenantId, null, 'duplicate_received', null, { earlierLeadId: duplicate.id });
      await this.activity(tx, lead.id, tenantId, actor?.id ?? null, decision.agentId ? 'assigned' : 'returned_to_pool', null, { agentId: decision.agentId, reason: decision.reason });
      await this.conversions.onLeadCreated(tx, lead);
      return { ...lead, routing: decision, repeat: false as const };
    });
  }

  /** Bulk import (e.g. 10,000 numbers bought or collected): de-duplicated, then dropped into the pool. */
  async import(actor: Actor, dto: ImportLeadsDto) {
    const tenantId = actor.tenantId;
    const batchId = crypto.randomUUID();
    const stage = await this.defaultStage(this.db, tenantId);
    const seen = new Set<string>();
    const rows = [];
    let skipped = 0;
    for (const r of dto.rows) {
      // A malformed phone or email counts as missing.
      const phone = r.phone && isPhone(r.phone) ? r.phone : undefined;
      const email = r.email && isEmail(r.email) ? r.email.toLowerCase() : undefined;
      const phoneKey = normalizePhone(phone);
      const emailKey = normalizeEmail(email);
      const key = phoneKey ?? emailKey;
      if (!key || seen.has(key)) {
        skipped++;
        continue;
      }
      seen.add(key);
      rows.push({ tenantId, name: r.name.trim(), email: email ?? null, phone: phone ?? null, phoneKey, emailKey, purpose: r.purpose, message: r.message, source: 'import', sourceDetail: dto.sourceDetail, stageId: stage.id, inPool: true, importBatchId: batchId, assignmentReason: 'pool' });
    }
    // Skip people already in the system; they stay with whoever has them.
    const existing = new Set<string>();
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000);
      const phones = chunk.map((r) => r.phoneKey).filter((x): x is string => !!x);
      const emails = chunk.map((r) => r.emailKey).filter((x): x is string => !!x);
      const found = await this.db
        .select({ p: leads.phoneKey, e: leads.emailKey })
        .from(leads)
        .where(and(eq(leads.tenantId, tenantId), or(phones.length ? inArray(leads.phoneKey, phones) : undefined, emails.length ? inArray(leads.emailKey, emails) : undefined)));
      for (const f of found) {
        if (f.p) existing.add(f.p);
        if (f.e) existing.add(f.e);
      }
    }
    const fresh = rows.filter((r) => !(r.phoneKey && existing.has(r.phoneKey)) && !(r.emailKey && existing.has(r.emailKey)));
    await this.db.transaction(async (tx) => {
      for (let i = 0; i < fresh.length; i += 1000) await tx.insert(leads).values(fresh.slice(i, i + 1000));
    });
    await this.audit.record({ tenantId, actorId: actor.id, action: 'leads.imported', entity: 'lead_batch', entityId: batchId, data: { received: dto.rows.length, imported: fresh.length } });
    return { batchId, received: dto.rows.length, imported: fresh.length, skippedInvalidOrRepeated: skipped, skippedAlreadyInSystem: rows.length - fresh.length };
  }

  // ─── Read ──────────────────────────────────────────────────────────────

  /** The filters shared by the list and the board, already limited to what this person may see. */
  private async conditions(actor: Actor, q: ListLeadsQuery | BoardQuery, now = new Date()) {
    const filter = await this.access.filter(actor, 'leads.read');
    const where: (SQL | undefined)[] = [eq(leads.tenantId, actor.tenantId), eq(leads.inPool, false), this.access.where(filter, leads.assignedAgentId)];
    if ('stageId' in q && q.stageId) where.push(eq(leads.stageId, q.stageId));
    if (q.agentId) where.push(eq(leads.assignedAgentId, q.agentId));
    if (q.source) where.push(eq(leads.source, q.source));
    if ('category' in q && q.category) where.push(eq(leadStages.category, q.category));
    if (q.overdue === 'true') where.push(and(isNull(leads.firstContactedAt), lt(leads.responseDueAt, now)));
    if (q.followUp) where.push(followUpCondition(q.followUp, now));
    if (q.q) {
      const term = contains(q.q);
      where.push(or(ilike(leads.name, term), ilike(leads.email, term), ilike(leads.phone, term)));
    }
    return and(...where);
  }

  private readonly cardFields = {
    id: leads.id, name: leads.name, email: leads.email, phone: leads.phone, source: leads.source, purpose: leads.purpose,
    budgetMin: leads.budgetMin, budgetMax: leads.budgetMax,
    stageId: leads.stageId,
    assignedAgentId: leads.assignedAgentId, agentName: sql<string | null>`${users.name}`.as('agent_name'), assignedAt: leads.assignedAt,
    firstContactedAt: leads.firstContactedAt, responseDueAt: leads.responseDueAt, lastActivityAt: leads.lastActivityAt,
    followUpAt: leads.followUpAt, followUpNote: leads.followUpNote,
    duplicateOfId: leads.duplicateOfId, createdAt: leads.createdAt,
  };

  async list(actor: Actor, q: ListLeadsQuery) {
    const { limit, offset, page: p, pageSize } = page(q);
    const cond = await this.conditions(actor, q);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({ ...this.cardFields, stageName: leadStages.name, stageCategory: leadStages.category })
        .from(leads)
        .innerJoin(leadStages, eq(leads.stageId, leadStages.id))
        .leftJoin(users, eq(leads.assignedAgentId, users.id))
        .where(cond)
        // Follow-up views list the earliest reminder first; everything else is newest first.
        .orderBy(...(q.followUp ? [asc(leads.followUpAt)] : []), desc(leads.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(leads).innerJoin(leadStages, eq(leads.stageId, leadStages.id)).where(cond),
    ]);
    return { items: rows, total, page: p, pageSize };
  }

  /**
   * The board: one column per stage, in the brokerage's order, each with its total and its
   * most recently worked leads. One query ranks the leads inside each stage.
   */
  async board(actor: Actor, q: BoardQuery) {
    const perStage = q.perStage ?? 50;
    const cond = await this.conditions(actor, q);
    const ranked = this.db
      .select({
        ...this.cardFields,
        rank: sql<number>`row_number() over (partition by ${leads.stageId} order by ${leads.lastActivityAt} desc nulls last, ${leads.createdAt} desc)`.as('rank'),
      })
      .from(leads)
      .innerJoin(leadStages, eq(leads.stageId, leadStages.id))
      .leftJoin(users, eq(leads.assignedAgentId, users.id))
      .where(cond)
      .as('ranked');
    const [stages, cards, totals] = await Promise.all([
      this.stages(actor.tenantId),
      this.db.select().from(ranked).where(lte(ranked.rank, perStage)).orderBy(asc(ranked.rank)),
      this.db.select({ stageId: leads.stageId, total: count() }).from(leads).innerJoin(leadStages, eq(leads.stageId, leadStages.id)).where(cond).groupBy(leads.stageId),
    ]);
    const totalOf = new Map(totals.map((t) => [t.stageId, Number(t.total)]));
    return {
      perStage,
      columns: stages.map((st) => ({
        id: st.id, name: st.name, category: st.category, position: st.position,
        total: totalOf.get(st.id) ?? 0,
        items: cards.filter((c) => c.stageId === st.id).map(({ rank: _rank, ...card }) => card),
      })),
    };
  }

  async get(actor: Actor, id: string) {
    const lead = await this.load(this.db, actor.tenantId, id);
    if (!lead.inPool) await this.access.assertOwner(actor, 'leads.read', lead.assignedAgentId);
    else if (!scopeFor(actor.role, 'pool.claim') && !scopeFor(actor.role, 'pool.manage')) throw new ForbiddenException();
    const [activities, related] = await Promise.all([
      this.db
        .select({ id: leadActivities.id, type: leadActivities.type, body: leadActivities.body, data: leadActivities.data, createdAt: leadActivities.createdAt, actorName: users.name })
        .from(leadActivities)
        .leftJoin(users, eq(leadActivities.actorId, users.id))
        .where(eq(leadActivities.leadId, id))
        .orderBy(desc(leadActivities.createdAt))
        .limit(200),
      this.relatedLeads(actor, lead),
    ]);
    const [agent] = lead.assignedAgentId ? await this.db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, lead.assignedAgentId)) : [];
    return { ...lead, attribution: shownAttribution(lead.attribution), agent: agent ?? null, activities, related };
  }

  /** Other enquiries from the same person that the viewer is allowed to see. */
  private async relatedLeads(actor: Actor, lead: typeof leads.$inferSelect) {
    const match = [lead.phoneKey ? eq(leads.phoneKey, lead.phoneKey) : undefined, lead.emailKey ? eq(leads.emailKey, lead.emailKey) : undefined].filter(Boolean);
    if (!match.length) return [];
    const filter = await this.access.filter(actor, 'leads.read');
    return this.db
      .select({ id: leads.id, createdAt: leads.createdAt, source: leads.source, assignedAgentId: leads.assignedAgentId })
      .from(leads)
      .where(and(eq(leads.tenantId, actor.tenantId), or(...match), sql`${leads.id} <> ${lead.id}`, this.access.where(filter, leads.assignedAgentId)))
      .orderBy(desc(leads.createdAt))
      .limit(20);
  }

  // ─── Update ────────────────────────────────────────────────────────────

  async update(actor: Actor, id: string, dto: UpdateLeadDto) {
    const lead = await this.load(this.db, actor.tenantId, id);
    await this.access.assertOwner(actor, 'leads.update', lead.assignedAgentId);
    const [row] = await this.db
      .update(leads)
      .set({
        ...dto,
        budgetMin: dto.budgetMin?.toString(),
        budgetMax: dto.budgetMax?.toString(),
        phoneKey: dto.phone !== undefined ? normalizePhone(dto.phone) : undefined,
        emailKey: dto.email !== undefined ? normalizeEmail(dto.email) : undefined,
        updatedAt: new Date(),
      })
      .where(eq(leads.id, id))
      .returning();
    return row;
  }

  /** Deletes a lead for good, with its activity. Leads tied to a deal are kept, so the deal's history stays whole. */
  async remove(actor: Actor, id: string) {
    const lead = await this.load(this.db, actor.tenantId, id);
    const [{ n }] = await this.db.select({ n: count() }).from(deals).where(and(eq(deals.tenantId, actor.tenantId), eq(deals.leadId, id)));
    if (n) throw new BadRequestException('A deal is recorded on this lead, so it can\'t be deleted. Mark it lost instead.');
    await this.db.transaction(async (tx) => {
      await tx.delete(leads).where(and(eq(leads.id, id), eq(leads.tenantId, actor.tenantId)));
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'lead.deleted', entity: 'lead', entityId: id, data: { source: lead.source } }, tx);
    });
    return { deleted: true };
  }

  async changeStage(actor: Actor, id: string, stageId: string, note?: string) {
    return this.db.transaction(async (tx) => {
      const lead = await this.load(tx, actor.tenantId, id, true);
      await this.access.assertOwner(actor, 'leads.update', lead.assignedAgentId);
      const stage = await this.stageFor(tx, actor.tenantId, stageId, note);
      const changed = await this.applyStage(tx, actor, lead, stage, note);
      // A won lead usually becomes a deal; the board offers to record it.
      return { ok: true, changed, stage, recordDeal: stage.category === 'won' };
    });
  }

  private async stageFor(tx: DbOrTx, tenantId: string, stageId: string, note?: string) {
    const [stage] = await tx.select().from(leadStages).where(and(eq(leadStages.id, stageId), eq(leadStages.tenantId, tenantId)));
    if (!stage || stage.archived) throw new BadRequestException('Unknown stage');
    if (stage.category === 'lost' && !note?.trim()) throw new BadRequestException('Say why the lead was lost, so the reports can show why deals fall through');
    return stage;
  }

  /** Moves one lead to a stage and logs it. Returns false when it was already there. */
  private async applyStage(tx: DbOrTx, actor: Actor, lead: typeof leads.$inferSelect, stage: typeof leadStages.$inferSelect, note?: string) {
    if (lead.stageId === stage.id) return false;
    const now = new Date();
    const closed = stage.category !== 'open';
    // Moving a lead forward counts as working it: stop the no-response timer.
    // A won or lost lead needs no more reminders.
    await tx
      .update(leads)
      .set({
        stageId: stage.id, lastActivityAt: now, updatedAt: now, responseDueAt: null,
        firstContactedAt: lead.firstContactedAt ?? (stage.position > 0 ? now : null),
        ...(closed ? { followUpAt: null, followUpNote: null } : {}),
      })
      .where(eq(leads.id, lead.id));
    await this.activity(tx, lead.id, actor.tenantId, actor.id, 'stage_change', note?.trim() || null, { from: lead.stageId, to: stage.id, category: stage.category });
    return true;
  }

  // ─── Follow-up reminders ───────────────────────────────────────────────

  async setFollowUp(actor: Actor, id: string, at: string, note?: string) {
    const when = new Date(at);
    const now = Date.now();
    if (when.getTime() < now - 24 * 3_600_000) throw new BadRequestException('Pick a follow-up time from today onwards');
    if (when.getTime() > now + 2 * 365 * 24 * 3_600_000) throw new BadRequestException('Pick a follow-up time within the next two years');
    return this.db.transaction(async (tx) => {
      const lead = await this.load(tx, actor.tenantId, id, true);
      if (lead.inPool) throw new BadRequestException('Claim this lead before setting a follow-up');
      await this.access.assertOwner(actor, 'leads.update', lead.assignedAgentId);
      const text = note?.trim() || null;
      await tx.update(leads).set({ followUpAt: when, followUpNote: text, updatedAt: new Date() }).where(eq(leads.id, id));
      await this.activity(tx, id, actor.tenantId, actor.id, 'follow_up_set', text, { at: when.toISOString() });
      return { ok: true, followUpAt: when, followUpNote: text };
    });
  }

  /** Marks the reminder done (or just removes it). */
  async clearFollowUp(actor: Actor, id: string) {
    return this.db.transaction(async (tx) => {
      const lead = await this.load(tx, actor.tenantId, id, true);
      await this.access.assertOwner(actor, 'leads.update', lead.assignedAgentId);
      if (!lead.followUpAt) return { ok: true, changed: false };
      const now = new Date();
      await tx.update(leads).set({ followUpAt: null, followUpNote: null, lastActivityAt: now, updatedAt: now }).where(eq(leads.id, id));
      await this.activity(tx, id, actor.tenantId, actor.id, 'follow_up_done', null, { was: lead.followUpAt.toISOString() });
      return { ok: true, changed: true };
    });
  }

  // ─── Bulk changes ──────────────────────────────────────────────────────

  /**
   * One change to many leads, all or nothing: if any lead is missing or outside the person's
   * access, nothing changes, so a half-done batch never needs untangling.
   */
  async bulk(actor: Actor, dto: BulkLeadsDto) {
    const permission = dto.action === 'reassign' ? 'leads.assign' : 'leads.update';
    if (!scopeFor(actor.role, permission)) throw new ForbiddenException(dto.action === 'reassign' ? 'You cannot reassign leads' : undefined);
    const filter = await this.access.filter(actor, permission);
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(leads)
        .where(and(eq(leads.tenantId, actor.tenantId), inArray(leads.id, dto.ids)))
        .orderBy(asc(leads.id))
        .for('update');
      if (rows.length !== dto.ids.length) throw new NotFoundException(`${dto.ids.length - rows.length} of these leads no longer exist`);
      if (rows.some((l) => l.inPool)) throw new BadRequestException('Some of these leads are in the pool. Leave them out and try again.');
      const outside = rows.filter((l) => !allows(filter, l.assignedAgentId)).length;
      if (outside) throw new ForbiddenException(`${outside} of these leads are outside your access`);

      let changed = 0;
      if (dto.action === 'reassign') {
        await this.assertAssignable(tx, actor, dto.agentId!);
        for (const lead of rows) {
          if (lead.assignedAgentId === dto.agentId) continue;
          await this.moveLead(tx, actor.tenantId, lead, dto.agentId!, 'reassigned', actor.id, { reason: 'bulk', ...(dto.note?.trim() ? { note: dto.note.trim() } : {}) });
          changed++;
        }
      } else if (dto.action === 'stage') {
        const stage = await this.stageFor(tx, actor.tenantId, dto.stageId!, dto.note);
        for (const lead of rows) if (await this.applyStage(tx, actor, lead, stage, dto.note)) changed++;
      } else {
        for (const lead of rows) {
          await this.moveLead(tx, actor.tenantId, lead, null, 'returned_to_pool', actor.id, { reason: 'released' });
          changed++;
        }
      }
      await this.audit.record(
        { tenantId: actor.tenantId, actorId: actor.id, action: `leads.bulk_${dto.action}`, entity: 'lead', entityId: rows[0].id, data: { count: rows.length, changed, agentId: dto.agentId, stageId: dto.stageId } },
        tx,
      );
      return { action: dto.action, selected: rows.length, changed, unchanged: rows.length - changed };
    });
  }

  async addActivity(actor: Actor, id: string, type: ActivityType, body?: string) {
    return this.db.transaction(async (tx) => {
      const lead = await this.load(tx, actor.tenantId, id, true);
      await this.access.assertOwner(actor, 'leads.update', lead.assignedAgentId);
      const now = new Date();
      const isContact = CONTACT_ACTIVITIES.includes(type);
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now, ...(isContact && !lead.firstContactedAt ? { firstContactedAt: now, responseDueAt: null } : {}) })
        .where(eq(leads.id, id));
      return this.activity(tx, id, actor.tenantId, actor.id, type, body ?? null, {});
    });
  }

  // ─── Assignment by people ──────────────────────────────────────────────

  /** Team leaders can hand their agents' leads to any active agent; admins any lead. */
  async assign(actor: Actor, id: string, agentId: string, reason?: string) {
    return this.db.transaction(async (tx) => {
      const lead = await this.load(tx, actor.tenantId, id, true);
      const filter = await this.access.filter(actor, 'leads.assign');
      if (!lead.inPool && !allows(filter, lead.assignedAgentId)) throw new ForbiddenException('This lead is outside your access');
      if (lead.inPool && filter.kind !== 'all' && actor.role !== 'team_leader') throw new ForbiddenException();
      await this.assertAssignable(tx, actor, agentId);
      await this.moveLead(tx, actor.tenantId, lead, agentId, 'reassigned', actor.id, { reason: reason ?? 'manual' });
      return { ok: true };
    });
  }

  async bulkReassign(actor: Actor, fromAgentId: string, toAgentId: string) {
    const filter = await this.access.filter(actor, 'leads.assign');
    if (!allows(filter, fromAgentId)) throw new ForbiddenException('That agent is outside your access');
    return this.db.transaction(async (tx) => {
      await this.assertAssignable(tx, actor, toAgentId);
      const open = await this.openLeadsOf(tx, actor.tenantId, fromAgentId);
      for (const lead of open) await this.moveLead(tx, actor.tenantId, lead, toAgentId, 'reassigned', actor.id, { reason: 'bulk' });
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'leads.bulk_reassigned', entity: 'user', entityId: fromAgentId, data: { toAgentId, count: open.length } }, tx);
      return { moved: open.length };
    });
  }

  // ─── Shared helpers (also used by pool, jobs and agent lifecycle) ──────

  async openLeadsOf(tx: DbOrTx, tenantId: string, agentId: string) {
    return tx
      .select({ lead: leads })
      .from(leads)
      .innerJoin(leadStages, eq(leads.stageId, leadStages.id))
      .where(and(eq(leads.tenantId, tenantId), eq(leads.assignedAgentId, agentId), eq(leadStages.category, 'open')))
      .then((rows) => rows.map((r) => r.lead));
  }

  /** Moves a lead to an agent (or the pool when agentId is null) and logs it. */
  async moveLead(
    tx: DbOrTx,
    tenantId: string,
    lead: typeof leads.$inferSelect,
    agentId: string | null,
    type: 'reassigned' | 'escalated' | 'returned_to_pool' | 'claimed',
    actorId: string | null,
    data: Record<string, unknown>,
    opts: { responseDueAt?: Date | null; escalationCount?: number; claimedFromPoolAt?: Date | null } = {},
  ) {
    const now = new Date();
    await tx
      .update(leads)
      .set({
        assignedAgentId: agentId,
        assignedAt: agentId ? now : null,
        inPool: agentId === null,
        assignmentReason: String(data.reason ?? type),
        responseDueAt: opts.responseDueAt ?? null,
        escalationCount: opts.escalationCount ?? lead.escalationCount,
        claimedFromPoolAt: opts.claimedFromPoolAt !== undefined ? opts.claimedFromPoolAt : agentId ? lead.claimedFromPoolAt : null,
        // A lead going back to the pool drops its owner's reminder; a new owner keeps it.
        ...(agentId === null ? { followUpAt: null, followUpNote: null } : {}),
        updatedAt: now,
      })
      .where(eq(leads.id, lead.id));
    await this.activity(tx, lead.id, tenantId, actorId, agentId === null ? 'returned_to_pool' : type, null, { from: lead.assignedAgentId, to: agentId, ...data });
  }

  async activity(tx: DbOrTx, leadId: string, tenantId: string, actorId: string | null, type: ActivityType, body: string | null, data: Record<string, unknown>) {
    const [row] = await tx.insert(leadActivities).values({ leadId, tenantId, actorId, type, body, data }).returning();
    // Every change to a lead passes here, so alerts and ad conversions can't be missed by a new path.
    await this.notifications.onActivity(tx, { tenantId, leadId, actorId, type, data });
    if (type === 'stage_change' && typeof data.to === 'string') await this.conversions.onStageChange(tx, tenantId, leadId, data.to);
    return row;
  }

  async load(tx: DbOrTx, tenantId: string, id: string, forUpdate = false) {
    const q = tx.select().from(leads).where(and(eq(leads.id, id), eq(leads.tenantId, tenantId)));
    const [lead] = forUpdate ? await q.for('update') : await q;
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  private async assertAssignable(tx: DbOrTx, actor: Actor, agentId: string) {
    const [agent] = await tx
      .select({ id: users.id, role: users.role, status: users.status })
      .from(users)
      .where(and(eq(users.id, agentId), eq(users.tenantId, actor.tenantId), isNotNull(users.id)));
    if (!agent || !['agent', 'team_leader'].includes(agent.role)) throw new BadRequestException('Leads can only go to agents or team leaders');
    if (agent.status === 'terminated') throw new BadRequestException('That agent has left the brokerage');
  }
}

/** SQL for the follow-up views, on Dubai's calendar day. */
export function followUpCondition(view: FollowUpView, now = new Date()) {
  const { end } = dubaiDay(now);
  if (view === 'overdue') return lt(leads.followUpAt, now);
  if (view === 'today') return and(gte(leads.followUpAt, now), lt(leads.followUpAt, end));
  return lt(leads.followUpAt, end);
}

/**
 * What staff see of where a lead came from: the campaign and ad, not the visitor's network address,
 * browser or tracking cookies (those are kept only to match the ad platforms' records).
 */
export function shownAttribution(a: LeadAttribution | null | undefined) {
  const { ip: _ip, userAgent: _ua, fbp: _fbp, fbc: _fbc, ttp: _ttp, eventId: _e, ...shown } = a ?? {};
  return shown;
}
