import { Inject, Injectable, Logger, Module } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { and, asc, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import pg from 'pg';
import { alerts } from '../../common/alerts.js';
import { config } from '../../config.js';
import { InjectDb, PG_POOL, type Db, type DbOrTx } from '../../database/database.module.js';
import { leadActivities, leads, tenants } from '../../database/schema.js';
import { AssignmentService } from '../assignment/assignment.service.js';
import { decideEscalation, responseDeadline } from '../assignment/engine.js';
import { InventoryService } from '../inventory/inventory.service.js';
import { InvestorsService } from '../investors/investors.service.js';
import { LeadsService } from '../leads/leads.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PoolModule } from '../pool/pool.module.js';
import { PoolService } from '../pool/pool.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { StepsService } from '../steps/steps.service.js';
import { UsersModule } from '../users/users.module.js';
import { AgentLifecycleService } from '../users/agent-lifecycle.service.js';

/**
 * Background work, once a minute: escalate leads nobody responded to, return unworked
 * pool leads, start/end scheduled leave, and run timed steps (viewing reminders, chat follow-ups). A Postgres advisory lock makes sure only one
 * API instance runs it when several are deployed; every step is safe to re-run.
 */
@Injectable()
export class JobsService {
  private readonly log = new Logger('Jobs');
  private running = false;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    private readonly leads: LeadsService,
    private readonly assignment: AssignmentService,
    private readonly settings: SettingsService,
    private readonly poolService: PoolService,
    private readonly lifecycle: AgentLifecycleService,
    private readonly notifications: NotificationsService,
    private readonly steps: StepsService,
    private readonly inventory: InventoryService,
    private readonly investors: InvestorsService,
  ) {}

  @Interval(60_000)
  async tick() {
    if (!config.jobsEnabled || this.running) return;
    this.running = true;
    let client: pg.PoolClient | undefined;
    try {
      client = await this.pool.connect();
      const { rows } = await client.query<{ ok: boolean }>("select pg_try_advisory_lock(hashtext('re-jobs')) as ok");
      if (!rows[0]?.ok) return;
      try {
        await this.runAll();
      } finally {
        await client.query("select pg_advisory_unlock(hashtext('re-jobs'))");
      }
    } catch (err) {
      this.log.error((err as Error).stack ?? String(err));
      void alerts().notify('jobs', `Background jobs failed (lead escalation, pool returns, leave): ${(err as Error).message}`);
    } finally {
      client?.release();
      this.running = false;
    }
  }

  async runAll(now = new Date()) {
    const leave = await this.lifecycle.syncLeave(now);
    const tenantRows = await this.db.select({ id: tenants.id }).from(tenants);
    let escalated = 0;
    let returned = 0;
    let reminded = 0;
    for (const { id } of tenantRows) {
      escalated += await this.escalateOverdue(id, now);
      returned += await this.poolService.returnStaleLeads(id, now);
      reminded += await this.notifications.remindFollowUps(id, now);
      await this.inventory.planDaily(id, now);
      await this.investors.plan(id, now);
    }
    const stepsDone = await this.steps.runDue(now);
    if (stepsDone || escalated || returned || reminded || leave.started || leave.ended) this.log.log(`escalated=${escalated} returnedToPool=${returned} followUpReminders=${reminded} leaveStarted=${leave.started} leaveEnded=${leave.ended} steps=${stepsDone}`);
    return { escalated, returned, reminded, ...leave };
  }

  /** Leads whose agent did not log a first contact in time move on per the brokerage's rule. */
  async escalateOverdue(tenantId: string, now = new Date()) {
    const settings = await this.settings.get(tenantId);
    if (!settings.noResponse.enabled) return 0;
    const due = await this.db
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.tenantId, tenantId), isNull(leads.firstContactedAt), isNotNull(leads.assignedAgentId), lt(leads.responseDueAt, now)))
      .orderBy(asc(leads.responseDueAt))
      .limit(200);
    let moved = 0;
    for (const { id } of due) {
      await this.db.transaction(async (tx) => {
        await this.assignment.lockTenant(tx, tenantId);
        const lead = await this.leads.load(tx, tenantId, id, true);
        if (lead.firstContactedAt || !lead.assignedAgentId || !lead.responseDueAt || lead.responseDueAt > now) return;
        const all = await this.assignment.candidates(tx, tenantId);
        const current = all.find((c) => c.id === lead.assignedAgentId) ?? { id: lead.assignedAgentId, role: 'agent' as const, teamId: null, status: 'terminated' as const, lastAssignedAt: null };
        const leader = await this.assignment.teamLeaderOf(tx, tenantId, current, all);
        const tried = await this.triedAgents(tx, lead.id);
        const d = decideEscalation({ settings, current, teamLeader: leader, candidates: all, escalationCount: lead.escalationCount, alreadyTried: tried });
        await this.leads.moveLead(tx, tenantId, lead, d.agentId, 'escalated', null, { reason: d.reason, after: settings.noResponse.minutes }, {
          responseDueAt: d.agentId ? responseDeadline(now, settings) : null,
          escalationCount: lead.escalationCount + 1,
        });
        if (d.agentId && d.reason === 'round_robin') await this.assignment.touch(tx, d.agentId, now);
        moved++;
      });
    }
    return moved;
  }

  private async triedAgents(tx: DbOrTx, leadId: string) {
    const rows = await tx.select({ data: leadActivities.data }).from(leadActivities).where(and(eq(leadActivities.leadId, leadId), eq(leadActivities.type, 'escalated')));
    return rows.map((r) => (r.data as { from?: string }).from).filter((x): x is string => !!x);
  }
}

@Module({ imports: [PoolModule, UsersModule], providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
