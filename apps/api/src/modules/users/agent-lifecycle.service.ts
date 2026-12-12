import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, inArray, lte, ne, sql } from 'drizzle-orm';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { deals, dealSplits, listings, users } from '../../database/schema.js';
import { AssignmentService } from '../assignment/assignment.service.js';
import { decideHandover, type Candidate, type ExitStrategy } from '../assignment/engine.js';
import { LeadsService } from '../leads/leads.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { LeaveDto, TerminateDto } from './users.dto.js';

/**
 * What happens to an agent's work when they leave the brokerage or go on leave.
 * Open leads follow the brokerage's rule (or the agent the manager picks), listings
 * follow the same person (a listing always needs an agent), and in-progress deals are
 * listed back so the manager can split the commission.
 */
@Injectable()
export class AgentLifecycleService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly leads: LeadsService,
    private readonly assignment: AssignmentService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async terminate(actor: Actor, agentId: string, dto: TerminateDto) {
    if (agentId === actor.id) throw new BadRequestException("You can't terminate yourself");
    return this.db.transaction(async (tx) => {
      const settings = await this.settings.get(actor.tenantId, tx);
      await this.assignment.lockTenant(tx, actor.tenantId);
      const [agent] = await tx.select().from(users).where(and(eq(users.id, agentId), eq(users.tenantId, actor.tenantId))).for('update');
      if (!agent) throw new BadRequestException('Unknown user');
      if (agent.status === 'terminated') throw new BadRequestException('Already terminated');
      if (agent.role === 'owner') throw new ForbiddenException('The owner cannot be terminated');

      // Locks them out immediately: the auth guard checks status and token version.
      await tx.update(users).set({ status: 'terminated', terminatedAt: new Date(), tokenVersion: agent.tokenVersion + 1, publicProfile: false, updatedAt: new Date() }).where(eq(users.id, agentId));
      const strategy: ExitStrategy = dto.strategy ?? settings.agentExit.onTerminate;
      const result = await this.handOver(tx, actor, agent, strategy, dto.reassignToAgentId ?? null, 'terminated');

      // Team they led loses its leader.
      await tx.execute(sql`update teams set leader_id = null where tenant_id = ${actor.tenantId} and leader_id = ${agentId}`);
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.terminated', entity: 'user', entityId: agentId, data: { strategy, ...result.summary, note: dto.note } }, tx);
      return result;
    });
  }

  async startLeave(actor: Actor, agentId: string, dto: LeaveDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (endsAt <= startsAt) throw new BadRequestException('Leave must end after it starts');
    return this.db.transaction(async (tx) => {
      const settings = await this.settings.get(actor.tenantId, tx);
      const [agent] = await tx.select().from(users).where(and(eq(users.id, agentId), eq(users.tenantId, actor.tenantId))).for('update');
      if (!agent || agent.status === 'terminated') throw new BadRequestException('Unknown or terminated user');
      const startsNow = startsAt.getTime() <= Date.now();
      await tx.update(users).set({ leaveStartsAt: startsAt, leaveEndsAt: endsAt, status: startsNow ? 'on_leave' : agent.status, updatedAt: new Date() }).where(eq(users.id, agentId));
      let summary = {};
      if (startsNow) {
        const strategy = dto.coverAgentId ? 'round_robin' : (dto.strategy ?? settings.agentExit.onLeave);
        if (strategy !== 'keep' || dto.coverAgentId) summary = (await this.handOver(tx, actor, agent, strategy, dto.coverAgentId ?? null, 'on_leave', { listings: false })).summary;
      }
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.leave_set', entity: 'user', entityId: agentId, data: { startsAt, endsAt, ...summary } }, tx);
      return { ok: true, status: startsNow ? 'on_leave' : agent.status, ...summary };
    });
  }

  async endLeave(actor: Actor | null, tenantId: string, agentId: string) {
    const ended = await this.db
      .update(users)
      .set({ status: 'active', leaveStartsAt: null, leaveEndsAt: null, updatedAt: new Date() })
      .where(and(eq(users.id, agentId), eq(users.tenantId, tenantId), eq(users.status, 'on_leave')))
      .returning({ id: users.id });
    if (!ended.length) {
      const [person] = await this.db.select({ id: users.id }).from(users).where(and(eq(users.id, agentId), eq(users.tenantId, tenantId)));
      if (!person) throw new NotFoundException();
      throw new BadRequestException("That person isn't on leave");
    }
    await this.audit.record({ tenantId, actorId: actor?.id ?? null, action: 'user.leave_ended', entity: 'user', entityId: agentId });
    return { ok: true };
  }

  /** Background job: start scheduled leave and end finished leave. */
  async syncLeave(now = new Date()) {
    const ended = await this.db
      .update(users)
      .set({ status: 'active', leaveStartsAt: null, leaveEndsAt: null })
      .where(and(eq(users.status, 'on_leave'), lte(users.leaveEndsAt, now)))
      .returning({ id: users.id });
    const started = await this.db
      .update(users)
      .set({ status: 'on_leave' })
      .where(and(eq(users.status, 'active'), lte(users.leaveStartsAt, now), sql`${users.leaveEndsAt} > ${now}`))
      .returning({ id: users.id });
    return { ended: ended.length, started: started.length };
  }

  private async handOver(
    tx: DbOrTx,
    actor: Actor,
    agent: typeof users.$inferSelect,
    strategy: ExitStrategy,
    explicitTargetId: string | null,
    why: string,
    opts: { listings: boolean } = { listings: true },
  ) {
    const settings = await this.settings.get(actor.tenantId, tx);
    const candidates = await this.assignment.candidates(tx, actor.tenantId);
    const leaving: Candidate = { id: agent.id, role: agent.role, teamId: agent.teamId, status: 'terminated', lastAssignedAt: agent.lastAssignedAt };
    const others = candidates.filter((c) => c.id !== agent.id);
    const teamLeader = await this.assignment.teamLeaderOf(tx, actor.tenantId, leaving, candidates);
    if (explicitTargetId && !others.some((c) => c.id === explicitTargetId)) throw new BadRequestException('Pick an active agent to hand the work to');

    const open = await this.leads.openLeadsOf(tx, actor.tenantId, agent.id);
    const movedTo: Record<string, number> = {};
    for (const lead of open) {
      // Re-read rotation each time so leads spread across agents instead of piling on one.
      const fresh = await this.assignment.candidates(tx, actor.tenantId);
      const d = decideHandover({ settings, strategy, leaving, teamLeader, candidates: fresh.filter((c) => c.id !== agent.id), explicitTargetId });
      if (d.agentId === agent.id) continue;
      await this.leads.moveLead(tx, actor.tenantId, lead, d.agentId, 'reassigned', actor.id, { reason: why, rule: d.reason });
      if (d.agentId) await this.assignment.touch(tx, d.agentId);
      const key = d.agentId ?? 'pool';
      movedTo[key] = (movedTo[key] ?? 0) + 1;
    }

    let listingsMoved = 0;
    if (opts.listings) {
      // A listing must always have an agent: the chosen agent, else the team leader, else the person terminating.
      const listingOwner = explicitTargetId ?? (teamLeader && teamLeader.id !== agent.id ? teamLeader.id : actor.id);
      const moved = await tx
        .update(listings)
        .set({ agentId: listingOwner, updatedAt: new Date() })
        .where(and(eq(listings.tenantId, actor.tenantId), eq(listings.agentId, agent.id), ne(listings.status, 'archived')))
        .returning({ id: listings.id });
      listingsMoved = moved.length;
    }

    const openDeals = await tx
      .select({ dealId: deals.id, value: deals.value, status: deals.status })
      .from(dealSplits)
      .innerJoin(deals, eq(dealSplits.dealId, deals.id))
      .where(and(eq(dealSplits.agentId, agent.id), eq(deals.tenantId, actor.tenantId), inArray(deals.status, ['in_progress', 'agreement_signed'])));

    return {
      summary: { leadsMoved: open.length, leadsMovedTo: movedTo, listingsMoved },
      /** Deals still in progress: review the commission split for each. */
      dealsToReview: openDeals,
    };
  }
}
