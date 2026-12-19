import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';
import { and, desc, eq, gte, like, lt, sql, type SQL } from 'drizzle-orm';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { auditLogs, users } from '../../database/schema.js';

/** Groups of actions the Activity page can filter by. */
export const AUDIT_GROUPS = {
  security: ['auth.', 'account.', 'user.sign', 'user.unlocked', 'user.reset', 'user.invited'],
  people: ['user.', 'team.', 'area.'],
  leads: ['lead.', 'leads.', 'pool.'],
  listings: ['listing.', 'listings.'],
  deals: ['deal.', 'payout.'],
  website: ['content.', 'landing.', 'cms.', 'site.', 'media.'],
  settings: ['settings.', 'tenant.'],
} as const;

class AuditQuery {
  @IsOptional() @IsIn(Object.keys(AUDIT_GROUPS)) group?: keyof typeof AUDIT_GROUPS;
  /** One exact action, like auth.login_failed. */
  @IsOptional() @IsString() @Matches(/^[a-z_.]{2,80}$/) action?: string;
  @IsOptional() @IsUUID() actorId?: string;
  /** Everything done to this record. */
  @IsOptional() @IsUUID() entityId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}

@Injectable()
export class AuditReadService {
  constructor(@InjectDb() private readonly db: Db) {}

  async list(actor: Actor, q: AuditQuery) {
    const where: (SQL | undefined)[] = [eq(auditLogs.tenantId, actor.tenantId)];
    if (q.group) {
      const prefixes = AUDIT_GROUPS[q.group].map((p) => like(auditLogs.action, `${p}%`));
      where.push(sql`(${sql.join(prefixes, sql` or `)})`);
    }
    if (q.action) where.push(eq(auditLogs.action, q.action));
    if (q.actorId) where.push(eq(auditLogs.actorId, q.actorId));
    if (q.entityId) where.push(eq(auditLogs.entityId, q.entityId));
    if (q.from) where.push(gte(auditLogs.createdAt, new Date(q.from)));
    if (q.to) where.push(lt(auditLogs.createdAt, new Date(q.to)));
    const pageSize = q.pageSize ?? 50;
    const page = q.page ?? 1;
    const rows = await this.db
      .select({ id: auditLogs.id, action: auditLogs.action, entity: auditLogs.entity, entityId: auditLogs.entityId, data: auditLogs.data, createdAt: auditLogs.createdAt, actorId: auditLogs.actorId, actorName: users.name })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(and(...where))
      .orderBy(desc(auditLogs.createdAt))
      .limit(pageSize + 1)
      .offset((page - 1) * pageSize);
    return { items: rows.slice(0, pageSize), page, pageSize, hasMore: rows.length > pageSize };
  }
}

@Controller('audit')
class AuditController {
  constructor(private readonly audit: AuditReadService) {}

  /** What happened in the brokerage, newest first: sign-ins, changes to people, listings, leads and settings. */
  @Get()
  @RequirePermission('audit.read')
  list(@CurrentActor() actor: Actor, @Query() q: AuditQuery) {
    return this.audit.list(actor, q);
  }
}

@Module({ controllers: [AuditController], providers: [AuditReadService] })
export class AuditModule {}
