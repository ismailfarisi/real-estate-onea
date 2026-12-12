import { contains } from '../../common/search.js';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CONTACT_ACTIVITIES, isPhone, scopeFor, type ActivityType } from '@re/shared';
import { isEmail } from 'class-validator';
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { allows } from '../../common/access.js';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { normalizeEmail, normalizePhone, page } from '../../common/util.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { leadActivities, leads, leadStages, users } from '../../database/schema.js';
import { AssignmentService } from '../assignment/assignment.service.js';
import { responseDeadline, type Decision } from '../assignment/engine.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CreateLeadDto, ImportLeadsDto, ListLeadsQuery, UpdateLeadDto } from './leads.dto.js';

export interface LeadOrigin {
  /** Signed-in user creating the lead, or null for website / portal / ads. */
  actor: Actor | null;
  tenantId: string;
}

@Injectable()
export class LeadsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly assignment: AssignmentService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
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
          source: dto.source ?? (actor ? 'other' : 'website'),
          sourceDetail: dto.sourceDetail,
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
      return { ...lead, routing: decision };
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

  async list(actor: Actor, q: ListLeadsQuery) {
    const filter = await this.access.filter(actor, 'leads.read');
    const { limit, offset, page: p, pageSize } = page(q);
    const where: (SQL | undefined)[] = [eq(leads.tenantId, actor.tenantId), eq(leads.inPool, false), this.access.where(filter, leads.assignedAgentId)];
    if (q.stageId) where.push(eq(leads.stageId, q.stageId));
    if (q.agentId) where.push(eq(leads.assignedAgentId, q.agentId));
    if (q.source) where.push(eq(leads.source, q.source));
    if (q.category) where.push(eq(leadStages.category, q.category));
    if (q.overdue === 'true') where.push(and(isNull(leads.firstContactedAt), lt(leads.responseDueAt, new Date())));
    if (q.q) {
      const term = contains(q.q);
      where.push(or(ilike(leads.name, term), ilike(leads.email, term), ilike(leads.phone, term)));
    }
    const cond = and(...where);
    const [rows, [{ total }]] = await Promise.all([
      this.db
        .select({
          id: leads.id, name: leads.name, email: leads.email, phone: leads.phone, source: leads.source, purpose: leads.purpose,
          stageId: leads.stageId, stageName: leadStages.name, stageCategory: leadStages.category,
          assignedAgentId: leads.assignedAgentId, agentName: users.name, assignedAt: leads.assignedAt,
          firstContactedAt: leads.firstContactedAt, responseDueAt: leads.responseDueAt, lastActivityAt: leads.lastActivityAt,
          duplicateOfId: leads.duplicateOfId, createdAt: leads.createdAt,
        })
        .from(leads)
        .innerJoin(leadStages, eq(leads.stageId, leadStages.id))
        .leftJoin(users, eq(leads.assignedAgentId, users.id))
        .where(cond)
        .orderBy(desc(leads.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(leads).innerJoin(leadStages, eq(leads.stageId, leadStages.id)).where(cond),
    ]);
    return { items: rows, total, page: p, pageSize };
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
    return { ...lead, agent: agent ?? null, activities, related };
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

  async changeStage(actor: Actor, id: string, stageId: string, note?: string) {
    return this.db.transaction(async (tx) => {
      const lead = await this.load(tx, actor.tenantId, id, true);
      await this.access.assertOwner(actor, 'leads.update', lead.assignedAgentId);
      const [stage] = await tx.select().from(leadStages).where(and(eq(leadStages.id, stageId), eq(leadStages.tenantId, actor.tenantId)));
      if (!stage || stage.archived) throw new BadRequestException('Unknown stage');
      const now = new Date();
      // Moving a lead forward counts as working it: stop the no-response timer.
      await tx.update(leads).set({ stageId, lastActivityAt: now, updatedAt: now, responseDueAt: null, firstContactedAt: lead.firstContactedAt ?? (stage.position > 0 ? now : null) }).where(eq(leads.id, id));
      await this.activity(tx, id, actor.tenantId, actor.id, 'stage_change', note ?? null, { from: lead.stageId, to: stageId, category: stage.category });
      return { ok: true, stage };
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
        updatedAt: now,
      })
      .where(eq(leads.id, lead.id));
    await this.activity(tx, lead.id, tenantId, actorId, agentId === null ? 'returned_to_pool' : type, null, { from: lead.assignedAgentId, to: agentId, ...data });
  }

  async activity(tx: DbOrTx, leadId: string, tenantId: string, actorId: string | null, type: ActivityType, body: string | null, data: Record<string, unknown>) {
    const [row] = await tx.insert(leadActivities).values({ leadId, tenantId, actorId, type, body, data }).returning();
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
