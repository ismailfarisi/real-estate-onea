import { contains } from '../../common/search.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { and, asc, count, eq, gte, ilike, isNotNull, or, sql } from 'drizzle-orm';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { allows } from '../../common/access.js';
import { page } from '../../common/util.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { leads, leadStages, poolClaims } from '../../database/schema.js';
import { canClaimFromPool, shouldReturnToPool } from '../assignment/engine.js';
import { LeadsService } from '../leads/leads.service.js';
import { SettingsService } from '../settings/settings.service.js';

/** Unassigned and bulk-imported leads that agents pick up themselves, within a daily cap. */
@Injectable()
export class PoolService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly leads: LeadsService,
    private readonly settings: SettingsService,
    private readonly access: AccessService,
  ) {}

  async list(actor: Actor, q: { q?: string; purpose?: string; page?: number; pageSize?: number }) {
    const { limit, offset, page: p, pageSize } = page(q);
    const where = and(
      eq(leads.tenantId, actor.tenantId),
      eq(leads.inPool, true),
      q.purpose ? sql`${leads.purpose} = ${q.purpose}` : undefined,
      q.q ? or(ilike(leads.name, contains(q.q)), ilike(leads.sourceDetail, contains(q.q))) : undefined,
    );
    // Agents see who the lead is and why it came in, but not the phone/email until they claim it.
    const [items, [{ total }], claimed] = await Promise.all([
      this.db
        .select({ id: leads.id, name: leads.name, source: leads.source, sourceDetail: leads.sourceDetail, purpose: leads.purpose, message: leads.message, createdAt: leads.createdAt })
        .from(leads)
        .where(where)
        .orderBy(asc(leads.createdAt))
        .limit(limit)
        .offset(offset),
      this.db.select({ total: count() }).from(leads).where(where),
      this.claimedToday(actor),
    ]);
    const settings = await this.settings.get(actor.tenantId);
    return { items: items.map((i) => ({ ...i, name: maskName(i.name) })), total, page: p, pageSize, claimedToday: claimed, dailyCap: settings.pool.dailyClaimCap };
  }

  async claim(actor: Actor, leadId: string) {
    return this.db.transaction(async (tx) => {
      // Lock the agent's claim rows first so two quick clicks can't both pass the cap.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'claim:' + actor.id}))`);
      const settings = await this.settings.get(actor.tenantId, tx);
      const [{ n }] = await tx.select({ n: count() }).from(poolClaims).where(and(eq(poolClaims.agentId, actor.id), gte(poolClaims.createdAt, startOfDay())));
      const check = canClaimFromPool(n, settings);
      if (!check.ok) throw new ForbiddenException(check.reason);

      const lead = await this.leads.load(tx, actor.tenantId, leadId, true);
      if (!lead.inPool) throw new ConflictException('Someone else already claimed this lead');
      const now = new Date();
      await this.leads.moveLead(tx, actor.tenantId, lead, actor.id, 'claimed', actor.id, { reason: 'pool_claim' }, { claimedFromPoolAt: now });
      await tx.update(leads).set({ lastActivityAt: now }).where(eq(leads.id, lead.id));
      await tx.insert(poolClaims).values({ tenantId: actor.tenantId, agentId: actor.id, leadId });
      return { ok: true, claimedToday: n + 1, dailyCap: settings.pool.dailyClaimCap };
    });
  }

  /** Give a lead back to the pool (the agent, their team leader or an admin). */
  async release(actor: Actor, leadId: string) {
    return this.db.transaction(async (tx) => {
      const lead = await this.leads.load(tx, actor.tenantId, leadId, true);
      if (lead.inPool) throw new BadRequestException('This lead is already in the pool');
      const filter = await this.access.filter(actor, 'leads.update');
      if (!allows(filter, lead.assignedAgentId)) throw new ForbiddenException();
      await this.leads.moveLead(tx, actor.tenantId, lead, null, 'returned_to_pool', actor.id, { reason: 'released' });
      return { ok: true };
    });
  }

  /** Background job: claimed leads nobody worked on for the set time go back to the pool. */
  async returnStaleLeads(tenantId: string, now = new Date()) {
    const settings = await this.settings.get(tenantId);
    if (!settings.pool.returnAfterHours) return 0;
    const cutoff = new Date(now.getTime() - settings.pool.returnAfterHours * 3_600_000);
    const candidates = await this.db
      .select({ lead: leads })
      .from(leads)
      .innerJoin(leadStages, eq(leads.stageId, leadStages.id))
      .where(
        and(
          eq(leads.tenantId, tenantId),
          eq(leads.inPool, false),
          isNotNull(leads.claimedFromPoolAt),
          eq(leadStages.category, 'open'),
          sql`coalesce(${leads.lastActivityAt}, ${leads.claimedFromPoolAt}) <= ${cutoff}`,
        ),
      )
      .limit(500);
    let moved = 0;
    for (const { lead } of candidates) {
      if (!shouldReturnToPool(lead, now, settings)) continue;
      await this.db.transaction(async (tx) => {
        const fresh = await this.leads.load(tx, tenantId, lead.id, true);
        if (fresh.inPool || !shouldReturnToPool(fresh, now, settings)) return;
        await this.leads.moveLead(tx, tenantId, fresh, null, 'returned_to_pool', null, { reason: 'not_worked', hours: settings.pool.returnAfterHours });
        moved++;
      });
    }
    return moved;
  }

  private async claimedToday(actor: Actor) {
    const [{ n }] = await this.db.select({ n: count() }).from(poolClaims).where(and(eq(poolClaims.agentId, actor.id), gte(poolClaims.createdAt, startOfDay())));
    return n;
  }
}

/** Day boundary in Dubai time (UTC+4, no DST) so the cap resets at local midnight. */
export function startOfDay(now = new Date(), offsetHours = 4) {
  const local = new Date(now.getTime() + offsetHours * 3_600_000);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - offsetHours * 3_600_000);
}

function maskName(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest.map((r) => r[0] + '.').join(' ')}` : first;
}
