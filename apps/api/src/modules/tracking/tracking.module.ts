import { Controller, Get, Global, Header, Module, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { leadActivities, leads, leadStages, outbox } from '../../database/schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { ConversionsService } from './conversions.service.js';

class CsvQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90) days?: number;
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** Google's offline conversion time format, in UTC. */
const googleTime = (d: Date) => `${d.toISOString().slice(0, 19).replace('T', ' ')}+00:00`;

@Controller('tracking')
@RequirePermission('settings.manage')
export class TrackingController {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
  ) {}

  /**
   * Leads that came from a Google ad (they carry a gclid), and when each became a lead, qualified and
   * won, as a file to upload in Google Ads (Goals → Conversions → Uploads). Only visitors who
   * accepted cookies. Google keeps clicks for 90 days, so that is the longest period offered.
   */
  @Get('google-conversions.csv')
  @Header('content-type', 'text/csv; charset=utf-8')
  @Header('content-disposition', 'attachment; filename="google-offline-conversions.csv"')
  async googleCsv(@CurrentActor() actor: Actor, @Query() q: CsvQuery) {
    const s = await this.settings.get(actor.tenantId);
    const since = new Date(Date.now() - (q.days ?? 30) * 86_400_000);
    const rows = await this.db
      .select({ id: leads.id, createdAt: leads.createdAt, gclid: sql<string>`${leads.attribution}->>'gclid'` })
      .from(leads)
      .where(and(eq(leads.tenantId, actor.tenantId), gte(leads.createdAt, new Date(since.getTime() - 90 * 86_400_000)), sql`${leads.attribution}->>'gclid' is not null`, sql`${leads.attribution}->>'consent' = 'true'`))
      .limit(20_000);
    const out = [['Google Click ID', 'Conversion Name', 'Conversion Time', 'Conversion Value', 'Conversion Currency']];
    const add = (gclid: string, step: 'lead' | 'qualified' | 'won', at: Date) => {
      if (at >= since) out.push([gclid, s.tracking.events[step], googleTime(at), '', 'AED']);
    };
    const stages = new Map((await this.db.select().from(leadStages).where(eq(leadStages.tenantId, actor.tenantId))).map((st) => [st.id, st]));
    const qualified = new Set(s.tracking.qualifiedStages.map((n) => n.trim().toLowerCase()));
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000);
      const moves = await this.db
        .select({ leadId: leadActivities.leadId, data: leadActivities.data, at: leadActivities.createdAt })
        .from(leadActivities)
        .where(and(inArray(leadActivities.leadId, chunk.map((r) => r.id)), eq(leadActivities.type, 'stage_change')))
        .orderBy(asc(leadActivities.createdAt));
      for (const lead of chunk) {
        add(lead.gclid, 'lead', lead.createdAt);
        let q1: Date | null = null;
        let won: Date | null = null;
        for (const m of moves.filter((x) => x.leadId === lead.id)) {
          const st = stages.get((m.data as { to?: string }).to ?? '');
          if (!st) continue;
          if (st.category === 'won') won ??= m.at;
          else if (st.category === 'open' && qualified.has(st.name.trim().toLowerCase())) q1 ??= m.at;
        }
        if (q1) add(lead.gclid, 'qualified', q1);
        if (won) add(lead.gclid, 'won', won);
      }
    }
    return out.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
  }

  /** How conversions and alert emails are getting on: counts, and the latest failures. */
  @Get('deliveries')
  async deliveries(@CurrentActor() actor: Actor) {
    const [counts, failures] = await Promise.all([
      this.db
        .select({ channel: outbox.channel, status: outbox.status, n: sql<number>`count(*)`.mapWith(Number) })
        .from(outbox)
        .where(and(eq(outbox.tenantId, actor.tenantId), gte(outbox.createdAt, new Date(Date.now() - 30 * 86_400_000))))
        .groupBy(outbox.channel, outbox.status),
      this.db
        .select({ id: outbox.id, channel: outbox.channel, lastError: outbox.lastError, attempts: outbox.attempts, createdAt: outbox.createdAt, leadId: outbox.leadId })
        .from(outbox)
        .where(and(eq(outbox.tenantId, actor.tenantId), eq(outbox.status, 'failed')))
        .orderBy(desc(outbox.createdAt))
        .limit(20),
    ]);
    return { last30Days: counts, failures };
  }
}

@Global()
@Module({ controllers: [TrackingController], providers: [ConversionsService], exports: [ConversionsService] })
export class TrackingModule {}
