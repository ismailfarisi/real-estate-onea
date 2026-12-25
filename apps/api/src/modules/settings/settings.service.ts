import { BadRequestException, Injectable } from '@nestjs/common';
import { mergeSettings, type TenantSettings, type TenantSettingsPatch } from '@re/shared';
import { eq } from 'drizzle-orm';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { tenants } from '../../database/schema.js';
import { AuditService } from '../../common/audit.service.js';

/** Per-brokerage settings with a short in-memory cache (settings change rarely, leads arrive often). */
@Injectable()
export class SettingsService {
  private cache = new Map<string, { value: TenantSettings; at: number }>();
  private readonly ttlMs = 30_000;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  async get(tenantId: string, tx: DbOrTx = this.db): Promise<TenantSettings> {
    const hit = this.cache.get(tenantId);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value;
    const [row] = await tx.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    const value = mergeSettings((row?.settings ?? {}) as TenantSettingsPatch);
    this.cache.set(tenantId, { value, at: Date.now() });
    return value;
  }

  async update(tenantId: string, actorId: string, patch: TenantSettingsPatch): Promise<TenantSettings> {
    const current = await this.get(tenantId);
    const next = mergeSettings({ ...current, ...patch } as TenantSettingsPatch);
    // Deep-merge one level down so a patch of one field keeps its siblings.
    for (const [section, values] of Object.entries(patch)) {
      (next as unknown as Record<string, unknown>)[section] = { ...(current as unknown as Record<string, object>)[section], ...(values as object) };
    }
    validate(next);
    await this.db.update(tenants).set({ settings: next }).where(eq(tenants.id, tenantId));
    this.cache.delete(tenantId);
    await this.audit.record({ tenantId, actorId, action: 'settings.updated', entity: 'tenant', entityId: tenantId, data: { patch } });
    return next;
  }
}

function validate(s: TenantSettings) {
  const errors: string[] = [];
  if (s.noResponse.minutes < 1 || s.noResponse.minutes > 7 * 24 * 60) errors.push('noResponse.minutes must be between 1 and 10080');
  if (!['next_agent', 'team_leader'].includes(s.noResponse.action)) errors.push('noResponse.action must be next_agent or team_leader');
  if (s.noResponse.maxEscalations < 0 || s.noResponse.maxEscalations > 20) errors.push('noResponse.maxEscalations must be 0 to 20');
  if (s.pool.dailyClaimCap < 0 || s.pool.dailyClaimCap > 1000) errors.push('pool.dailyClaimCap must be 0 to 1000');
  if (s.pool.returnAfterHours < 0) errors.push('pool.returnAfterHours cannot be negative');
  if (!['existing_agent', 'new_assignment'].includes(s.duplicates.strategy)) errors.push('duplicates.strategy is invalid');
  if (!['round_robin', 'pool'].includes(s.assignment.fallback)) errors.push('assignment.fallback is invalid');
  if (!['team_leader', 'round_robin', 'pool'].includes(s.agentExit.onTerminate)) errors.push('agentExit.onTerminate is invalid');
  if (!['keep', 'team_leader', 'round_robin'].includes(s.agentExit.onLeave)) errors.push('agentExit.onLeave is invalid');
  if (s.commission.defaultAgentSharePercent < 0 || s.commission.defaultAgentSharePercent > 100) errors.push('commission.defaultAgentSharePercent must be 0 to 100');
  if (s.viewings.from >= s.viewings.to) errors.push('Viewings have to end later than they start');
  if (s.whatsapp.enabled && !s.whatsapp.phoneNumberId) errors.push('Add the WhatsApp phone number ID before switching WhatsApp on');
  const t = s.tracking;
  if (t.meta.enabled && !t.meta.pixelId) errors.push('Add the Meta pixel ID before switching Meta on');
  if (t.tiktok.enabled && !t.tiktok.pixelId) errors.push('Add the TikTok pixel code before switching TikTok on');
  if (t.google.enabled && !(t.google.adsId && t.google.leadLabel)) errors.push('Add the Google Ads ID and conversion label before switching Google on');
  if (t.snapchat.enabled && !t.snapchat.pixelId) errors.push('Add the Snap pixel ID before switching Snapchat on');
  if (errors.length) throw new BadRequestException(errors);
}
