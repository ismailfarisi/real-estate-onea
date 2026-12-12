import { Injectable, Logger } from '@nestjs/common';
import { InjectDb, type Db, type DbOrTx } from '../database/database.module.js';
import { auditLogs } from '../database/schema.js';

@Injectable()
export class AuditService {
  private readonly log = new Logger('Audit');
  constructor(@InjectDb() private readonly db: Db) {}

  async record(
    entry: { tenantId: string; actorId?: string | null; action: string; entity: string; entityId?: string | null; data?: Record<string, unknown> },
    tx: DbOrTx = this.db,
  ) {
    try {
      await tx.insert(auditLogs).values({ ...entry, actorId: entry.actorId ?? null, entityId: entry.entityId ?? null, data: entry.data ?? {} });
    } catch (err) {
      // An audit failure must never break the business action, but it must be visible.
      this.log.error(`Failed to record ${entry.action}: ${(err as Error).message}`);
    }
  }
}
