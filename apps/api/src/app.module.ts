import { BeforeApplicationShutdown, Controller, Get, Module, ServiceUnavailableException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { SkipThrottle, ThrottlerModule } from '@nestjs/throttler';
import { sql } from 'drizzle-orm';
import { CommonModule } from './common/common.module.js';
import { Public } from './common/decorators.js';
import { AuthGuard, PermissionGuard } from './common/guards.js';
import { SiteAwareThrottlerGuard } from './common/http.js';
import { config } from './config.js';
import { DatabaseModule, InjectDb, type Db } from './database/database.module.js';
import { AssignmentModule } from './modules/assignment/assignment.module.js';
import { AccountsModule } from './modules/auth/accounts.service.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AiModule } from './modules/ai/ai.service.js';
import { AssistantModule } from './modules/assistant/assistant.controller.js';
import { StepsModule } from './modules/steps/steps.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { CmsModule } from './modules/cms/cms.module.js';
import { LandingModule } from './modules/landing/landing.module.js';
import { DealsModule } from './modules/deals/deals.module.js';
import { JobsModule } from './modules/jobs/jobs.module.js';
import { MediaModule } from './modules/media/media.module.js';
import { InboundModule } from './modules/inbound/inbound.module.js';
import { NotificationsModule } from './modules/notifications/notifications.controller.js';
import { OutboxModule } from './modules/outbox/outbox.service.js';
import { TrackingModule } from './modules/tracking/tracking.module.js';
import { LeadsModule } from './modules/leads/leads.module.js';
import { InventoryModule } from './modules/inventory/inventory.controller.js';
import { InvestorsModule } from './modules/investors/investors.controller.js';
import { VoiceModule } from './modules/voice/voice.controller.js';
import { ListingsModule } from './modules/listings/listings.module.js';
import { PoolModule } from './modules/pool/pool.module.js';
import { PublicModule } from './modules/public/public.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { TranslationsModule } from './modules/translations/translations.module.js';
import { UsersModule } from './modules/users/users.module.js';

/** Migrations shipped with this build (drizzle/meta/_journal.json), or null when the file isn't there. */
function shippedMigrations(): number | null {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const journal = JSON.parse(readFileSync(join(here, '../drizzle/meta/_journal.json'), 'utf8')) as { entries: unknown[] };
    return journal.entries.length;
  } catch {
    return null;
  }
}

/**
 * /health: the API and its database answer (used by the deploy check and uptime monitor).
 * /health/live: the process is up, without touching the database (for a container restart policy).
 * /health/ready: safe to send traffic: database answers, every migration in this build is applied,
 * and the server isn't shutting down.
 */
@Controller('health')
class HealthController implements BeforeApplicationShutdown {
  private readonly expected = shippedMigrations();
  private shuttingDown = false;
  constructor(@InjectDb() private readonly db: Db) {}

  beforeApplicationShutdown() {
    this.shuttingDown = true;
  }

  @Public()
  @SkipThrottle()
  @Get()
  async health() {
    await this.db.execute(sql`select 1`);
    return { ok: true, time: new Date().toISOString() };
  }

  @Public()
  @SkipThrottle()
  @Get('live')
  live() {
    return { ok: true, uptimeSeconds: Math.round(process.uptime()) };
  }

  @Public()
  @SkipThrottle()
  @Get('ready')
  async ready() {
    if (this.shuttingDown) throw new ServiceUnavailableException({ ok: false, reason: 'shutting down' });
    try {
      await this.db.execute(sql`select 1`);
    } catch {
      throw new ServiceUnavailableException({ ok: false, reason: 'database not answering' });
    }
    if (this.expected !== null) {
      const applied = await this.db
        .execute<{ n: number }>(sql`select count(*)::int as n from drizzle.__drizzle_migrations`)
        .then((r) => r.rows[0]?.n ?? 0)
        .catch(() => 0);
      if (applied < this.expected) throw new ServiceUnavailableException({ ok: false, reason: `database migrations pending (${applied} of ${this.expected} applied)` });
    }
    return { ok: true, version: process.env.APP_VERSION ?? null };
  }
}

@Module({
  imports: [
    DatabaseModule,
    CommonModule,
    JwtModule.register({ global: true, secret: config.jwtSecret, signOptions: { expiresIn: config.jwtExpiresIn as never } }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    ScheduleModule.forRoot(),
    // Domain modules: each owns its tables, rules and routes.
    SettingsModule,
    OutboxModule,
    NotificationsModule,
    TrackingModule,
    AssignmentModule,
    AccountsModule,
    AuthModule,
    AuditModule,
    UsersModule,
    LeadsModule,
    PoolModule,
    ListingsModule,
    InventoryModule,
    InvestorsModule,
    VoiceModule,
    DealsModule,
    CmsModule,
    TranslationsModule,
    LandingModule,
    MediaModule,
    ReportsModule,
    StepsModule,
    AiModule,
    AssistantModule,
    PublicModule,
    InboundModule,
    JobsModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: SiteAwareThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
  ],
})
export class AppModule {}
