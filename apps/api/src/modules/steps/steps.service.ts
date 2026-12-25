import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { and, asc, eq, gt, inArray, lte, notInArray, or, sql } from 'drizzle-orm';
import { alerts } from '../../common/alerts.js';
import { config } from '../../config.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { steps } from '../../database/schema.js';
import { scrub } from '../outbox/outbox.service.js';

export type StepRow = typeof steps.$inferSelect;
/** Does the work and says in a few words what happened ("sent", "skipped: cancelled"). */
export type StepHandler = (step: StepRow, now: Date) => Promise<string>;

/** Temporal, when it is connected. Told about new and changed work so it can wait for the right moment. */
export interface StepEngine {
  /** The timetable of this thing changed: start or wake its workflow. Never throws. */
  wake(entity: string, entityId: string): Promise<void>;
}

const LEASE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const RETRY_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3_600_000];
/** With Temporal connected, the minute job only picks up what Temporal has left this long. */
export const TEMPORAL_GRACE_MS = 5 * 60_000;

/**
 * Work that is due later. Written to the steps table in the same transaction as the change that
 * causes it, then run by Temporal or by the API's minute job. Whoever runs a step has to claim its row
 * first, in one statement, so a step is done once even when both try, or when several servers do.
 */
@Injectable()
export class StepsService {
  private readonly log = new Logger('Steps');
  private readonly handlers = new Map<string, StepHandler>();
  engine: StepEngine | null = null;

  constructor(@InjectDb() private readonly db: Db) {}

  register(kind: string, handler: StepHandler) {
    this.handlers.set(kind, handler);
  }

  /** Adds a step. The same key is only ever added once. Call wake() after the transaction commits. */
  async add(tx: DbOrTx, s: { tenantId: string; kind: string; entity: string; entityId: string; key: string; runAt: Date; payload?: Record<string, unknown> }) {
    await tx
      .insert(steps)
      .values({ tenantId: s.tenantId, kind: s.kind, entity: s.entity, entityId: s.entityId, dedupeKey: s.key.slice(0, 200), runAt: s.runAt, payload: s.payload ?? {} })
      .onConflictDoNothing({ target: [steps.tenantId, steps.dedupeKey] });
  }

  /** Drops what is still to come for something, for example every reminder of a moved viewing. */
  async cancel(tx: DbOrTx, entity: string, entityId: string, kinds?: string[]) {
    await tx
      .update(steps)
      .set({ state: 'cancelled', finishedAt: new Date() })
      .where(and(eq(steps.entity, entity), eq(steps.entityId, entityId), eq(steps.state, 'due'), kinds ? inArray(steps.kind, kinds) : undefined));
  }

  async wake(entity: string, entityId: string) {
    await this.engine?.wake(entity, entityId);
  }

  /** The next step of one thing: what a Temporal workflow waits for. */
  async next(entity: string, entityId: string): Promise<{ id: string; runAt: Date } | null> {
    const [row] = await this.db.select({ id: steps.id, runAt: steps.runAt }).from(steps).where(and(eq(steps.entity, entity), eq(steps.entityId, entityId), eq(steps.state, 'due'))).orderBy(asc(steps.runAt), asc(steps.id)).limit(1);
    return row ?? null;
  }

  /** Claims and runs one step if it is due and nobody else has it. */
  async run(id: string, ranBy: 'jobs' | 'temporal', now = new Date()): Promise<'done' | 'retry' | 'failed' | 'not_mine'> {
    const claimed = await this.db
      .update(steps)
      .set({ state: 'running', attempts: sql`${steps.attempts} + 1`, leaseUntil: new Date(now.getTime() + LEASE_MS), ranBy })
      .where(and(eq(steps.id, id), or(and(eq(steps.state, 'due'), lte(steps.runAt, now)), and(eq(steps.state, 'running'), lte(steps.leaseUntil, now)))))
      .returning();
    const step = claimed[0];
    if (!step) return 'not_mine';
    try {
      const handler = this.handlers.get(step.kind);
      if (!handler) throw new Error(`Nothing handles ${step.kind}`);
      const result = await handler(step, now);
      await this.db.update(steps).set({ state: 'done', result: result.slice(0, 300), leaseUntil: null, finishedAt: new Date() }).where(eq(steps.id, id));
      return 'done';
    } catch (e) {
      const message = scrub((e as Error).message ?? String(e));
      const final = step.attempts >= MAX_ATTEMPTS;
      await this.db
        .update(steps)
        .set(final ? { state: 'failed', result: message.slice(0, 300), leaseUntil: null, finishedAt: new Date() } : { state: 'due', result: message.slice(0, 300), leaseUntil: null, runAt: new Date(now.getTime() + RETRY_MS[Math.min(step.attempts - 1, RETRY_MS.length - 1)]) })
        .where(eq(steps.id, id));
      this.log.warn(`${step.kind} ${id} ${final ? 'failed for good' : 'will be tried again'}: ${message}`);
      if (final) void alerts().notify(`step:${step.kind}`, `A scheduled step (${step.kind}) failed after ${step.attempts} tries: ${message}`);
      return final ? 'failed' : 'retry';
    }
  }

  /**
   * The minute job's part: runs what is due. With Temporal connected this is only a safety net for
   * steps it hasn't got to in five minutes, such as while the Temporal server is down.
   */
  async runDue(now = new Date(), limit = 200) {
    const until = config.temporal ? new Date(now.getTime() - TEMPORAL_GRACE_MS) : now;
    const tried: string[] = [];
    let done = 0;
    while (tried.length < limit) {
      const [row] = await this.db
        .select({ id: steps.id })
        .from(steps)
        .where(and(or(and(eq(steps.state, 'due'), lte(steps.runAt, until)), and(eq(steps.state, 'running'), lte(steps.leaseUntil, now))), tried.length ? notInArray(steps.id, tried) : undefined))
        .orderBy(asc(steps.runAt))
        .limit(1);
      if (!row) break;
      tried.push(row.id);
      if ((await this.run(row.id, 'jobs', now)) === 'done') done++;
    }
    return done;
  }

  /** Things with work still to come, to start their workflows again after Temporal was away. */
  async pending(limit = 1000) {
    return this.db.selectDistinct({ entity: steps.entity, entityId: steps.entityId }).from(steps).where(and(eq(steps.state, 'due'), gt(steps.runAt, new Date(0)))).limit(limit);
  }
}

@Global()
@Module({ providers: [StepsService], exports: [StepsService] })
export class StepsModule {}
