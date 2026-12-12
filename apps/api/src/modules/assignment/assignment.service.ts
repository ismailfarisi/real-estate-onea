import { Injectable } from '@nestjs/common';
import type { TenantSettings } from '@re/shared';
import { and, desc, eq, gte, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import type { DbOrTx } from '../../database/database.module.js';
import { areas, leads, listings, teams, users } from '../../database/schema.js';
import { decideAssignment, type Candidate, type Decision } from './engine.js';

/** Loads the facts the routing rules need and records the outcome. */
@Injectable()
export class AssignmentService {
  /** Serialise assignments per brokerage so two leads arriving together don't pick the same "next" agent. */
  async lockTenant(tx: DbOrTx, tenantId: string) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'assign:' + tenantId}))`);
  }

  async candidates(tx: DbOrTx, tenantId: string): Promise<Candidate[]> {
    return tx
      .select({ id: users.id, role: users.role, teamId: users.teamId, status: users.status, lastAssignedAt: users.lastAssignedAt })
      .from(users)
      .where(and(eq(users.tenantId, tenantId), inArray(users.role, ['agent', 'team_leader']), ne(users.status, 'terminated')));
  }

  async teamLeaderOf(tx: DbOrTx, tenantId: string, agent: Candidate, all: Candidate[]): Promise<Candidate | null> {
    if (!agent.teamId) return null;
    const [team] = await tx.select({ leaderId: teams.leaderId }).from(teams).where(and(eq(teams.tenantId, tenantId), eq(teams.id, agent.teamId)));
    return all.find((c) => c.id === team?.leaderId) ?? null;
  }

  /** Latest earlier lead for the same person that is still held by someone. */
  async findDuplicate(tx: DbOrTx, tenantId: string, keys: { phoneKey: string | null; emailKey: string | null }, settings: TenantSettings) {
    const match = [keys.phoneKey ? eq(leads.phoneKey, keys.phoneKey) : undefined, keys.emailKey ? eq(leads.emailKey, keys.emailKey) : undefined].filter(Boolean);
    if (!match.length) return null;
    const window = settings.duplicates.matchWindowDays > 0 ? gte(leads.createdAt, new Date(Date.now() - settings.duplicates.matchWindowDays * 86_400_000)) : undefined;
    const [row] = await tx
      .select({ id: leads.id, assignedAgentId: leads.assignedAgentId, inPool: leads.inPool })
      .from(leads)
      .where(and(eq(leads.tenantId, tenantId), or(...match), window))
      .orderBy(desc(isNotNull(leads.assignedAgentId)), desc(leads.createdAt))
      .limit(1);
    return row ?? null;
  }

  async decide(
    tx: DbOrTx,
    tenantId: string,
    settings: TenantSettings,
    input: { listingId?: string | null; areaId?: string | null; duplicateAgentId?: string | null; forcePool?: boolean },
  ): Promise<{ decision: Decision; areaId: string | null }> {
    const all = await this.candidates(tx, tenantId);
    let listingAgentId: string | null = null;
    let areaId = input.areaId ?? null;
    if (input.listingId) {
      const [l] = await tx.select({ agentId: listings.agentId, areaId: listings.areaId }).from(listings).where(and(eq(listings.tenantId, tenantId), eq(listings.id, input.listingId)));
      listingAgentId = l?.agentId ?? null;
      areaId = areaId ?? l?.areaId ?? null;
    }
    let areaTeamId: string | null = null;
    if (areaId) {
      const [a] = await tx.select({ teamId: areas.teamId }).from(areas).where(and(eq(areas.tenantId, tenantId), eq(areas.id, areaId)));
      areaTeamId = a?.teamId ?? null;
    }
    const decision = decideAssignment({
      settings,
      candidates: all,
      duplicateOwner: all.find((c) => c.id === input.duplicateAgentId) ?? null,
      listingAgent: all.find((c) => c.id === listingAgentId) ?? null,
      areaTeamId,
      forcePool: input.forcePool,
    });
    return { decision, areaId };
  }

  /** Moves the round-robin pointer for the agent who just got a lead. */
  async touch(tx: DbOrTx, agentId: string, at = new Date()) {
    await tx.update(users).set({ lastAssignedAt: at }).where(eq(users.id, agentId));
  }
}
