import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { eq, sql } from 'drizzle-orm';
import { alerts } from '../../common/alerts.js';
import { config } from '../../config.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { outbox } from '../../database/schema.js';

export type OutboxRow = typeof outbox.$inferSelect;
/** Sends one message. Throw to retry later; throw PermanentError when retrying can't help. */
export type Sender = (row: OutboxRow) => Promise<void>;

/**
 * Messages marked `sensitive` (password reset and invitation links) are blanked once they are sent or
 * given up on, so the database never keeps a working link longer than it has to.
 */
function redacted(row: OutboxRow): { payload?: Record<string, unknown> } {
  const p = row.payload as Record<string, unknown> | null;
  if (!p || p.sensitive !== true) return {};
  return { payload: { to: p.to, subject: p.subject, redacted: true } };
}

/** A failure that retrying won't fix, such as a missing key or a refused request. */
export class PermanentError extends Error {}

/** Minutes to wait before each retry. After the last one the message is given up on. */
const BACKOFF_MINUTES = [1, 5, 30, 120, 360];
export const MAX_ATTEMPTS = BACKOFF_MINUTES.length + 1;

/** Removes anything that looks like a key from an error before it is stored or alerted. */
export function scrub(message: string) {
  return message.replace(/(access_token|token|key|secret)=[^&\s"]+/gi, '$1=…').slice(0, 500);
}

/**
 * Messages to the outside world (alert emails, ad platform conversions) are written to this table in
 * the same transaction as the change that causes them, then sent by a background worker. A slow or
 * failing email service or ad platform never slows down or breaks lead handling, nothing is lost if
 * the server restarts, and each message is sent once even with several API servers running
 * (rows are claimed with SKIP LOCKED).
 */
@Injectable()
export class OutboxService {
  private readonly log = new Logger('Outbox');
  private readonly senders = new Map<string, Sender>();
  private running = false;

  constructor(@InjectDb() private readonly db: Db) {}

  /** Each channel (email, meta, tiktok, later whatsapp) registers how it sends. */
  register(channel: string, sender: Sender) {
    this.senders.set(channel, sender);
  }

  /** Queues a message. The same dedupe key within a brokerage is only ever queued once. */
  async enqueue(tx: DbOrTx, m: { tenantId: string; channel: string; dedupeKey: string; payload: Record<string, unknown>; leadId?: string | null }) {
    await tx
      .insert(outbox)
      .values({ tenantId: m.tenantId, channel: m.channel, dedupeKey: m.dedupeKey.slice(0, 200), payload: m.payload, leadId: m.leadId ?? null })
      .onConflictDoNothing({ target: [outbox.tenantId, outbox.dedupeKey] });
  }

  @Interval(15_000)
  async tick() {
    if (!config.jobsEnabled || this.running) return;
    this.running = true;
    try {
      await this.processDue();
    } catch (err) {
      this.log.error((err as Error).stack ?? String(err));
    } finally {
      this.running = false;
    }
  }

  /** Sends what is due. Returns how many were sent and how many failed this round. */
  async processDue(now = new Date(), limit = 50) {
    // Claim a batch: push its next try 10 minutes out so a crash mid-send just retries later.
    const claimed = await this.db.execute<{ id: string }>(sql`
      update ${outbox} set next_attempt_at = ${new Date(now.getTime() + 10 * 60_000)}, attempts = attempts + 1
      where id in (
        select id from ${outbox} where status = 'pending' and next_attempt_at <= ${now}
        order by next_attempt_at limit ${limit} for update skip locked
      ) returning id`);
    let sent = 0;
    let failed = 0;
    for (const { id } of claimed.rows) {
      const [row] = await this.db.select().from(outbox).where(eq(outbox.id, id));
      if (!row) continue;
      try {
        const sender = this.senders.get(row.channel);
        if (!sender) throw new PermanentError(`No way to send ${row.channel} messages is set up`);
        await sender(row);
        await this.db.update(outbox).set({ status: 'sent', sentAt: new Date(), lastError: null, ...redacted(row) }).where(eq(outbox.id, id));
        sent++;
      } catch (err) {
        const message = scrub((err as Error).message ?? String(err));
        const final = err instanceof PermanentError || row.attempts >= MAX_ATTEMPTS;
        const wait = BACKOFF_MINUTES[Math.min(row.attempts - 1, BACKOFF_MINUTES.length - 1)];
        await this.db
          .update(outbox)
          .set(final ? { status: 'failed', lastError: message, ...redacted(row) } : { lastError: message, nextAttemptAt: new Date(now.getTime() + wait * 60_000) })
          .where(eq(outbox.id, id));
        if (final) {
          failed++;
          this.log.warn(`${row.channel} message ${row.id} failed for good: ${message}`);
          void alerts().notify(`outbox:${row.channel}`, `A ${row.channel} message could not be sent after ${row.attempts} tries: ${message}`);
        }
      }
    }
    return { sent, failed, claimed: claimed.rows.length };
  }
}

@Global()
@Module({ providers: [OutboxService], exports: [OutboxService] })
export class OutboxModule {}
