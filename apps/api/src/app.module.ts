import { Controller, Get, Module } from '@nestjs/common';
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
import { AuthModule } from './modules/auth/auth.module.js';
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
import { ListingsModule } from './modules/listings/listings.module.js';
import { PoolModule } from './modules/pool/pool.module.js';
import { PublicModule } from './modules/public/public.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Controller('health')
class HealthController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Public()
  @SkipThrottle()
  @Get()
  async health() {
    await this.db.execute(sql`select 1`);
    return { ok: true, time: new Date().toISOString() };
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
    AuthModule,
    UsersModule,
    LeadsModule,
    PoolModule,
    ListingsModule,
    DealsModule,
    CmsModule,
    LandingModule,
    MediaModule,
    ReportsModule,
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
