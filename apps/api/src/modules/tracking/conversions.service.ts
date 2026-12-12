import { Injectable, OnModuleInit } from '@nestjs/common';
import { CRM_EVENT_SOURCE, type ConversionStep, type LeadAttribution, type TenantSettings } from '@re/shared';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { config } from '../../config.js';
import { normalizePhone } from '../../common/util.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { leads, leadStages } from '../../database/schema.js';
import { OutboxService, PermanentError, type OutboxRow } from '../outbox/outbox.service.js';
import { SecretsService } from '../settings/secrets.service.js';
import { SettingsService } from '../settings/settings.service.js';

type Lead = typeof leads.$inferSelect;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/** Hashed email and phone, as both platforms ask: lower-case email; phone with country code. */
function hashedContact(lead: Pick<Lead, 'email' | 'phone'>) {
  const email = lead.email?.trim().toLowerCase() || null;
  const phone = normalizePhone(lead.phone);
  return { email: email ? sha256(email) : null, phoneDigits: phone ? sha256(phone) : null, phoneE164: phone ? sha256(`+${phone}`) : null };
}

/**
 * Tells Meta and TikTok when an ad brought a lead, and later when that lead became qualified or was
 * won, so the ad platforms can find more people like the ones who buy.
 *
 * Privacy: nothing is sent about a website visitor who didn't accept marketing cookies. Leads that
 * came through a platform's own lead form are reported back to that platform only (it already has
 * them). Email and phone are hashed (SHA-256) before they leave. Events go through the outbox, so a
 * platform outage never slows lead handling, and each event has a fixed ID so it counts once even
 * though the browser pixel reports the same enquiry.
 */
@Injectable()
export class ConversionsService implements OnModuleInit {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly outbox: OutboxService,
    private readonly settings: SettingsService,
    private readonly secrets: SecretsService,
  ) {}

  onModuleInit() {
    this.outbox.register('meta', (row) => this.sendMeta(row));
    this.outbox.register('tiktok', (row) => this.sendTikTok(row));
  }

  /** A new lead: report website enquiries from visitors who accepted cookies. */
  async onLeadCreated(tx: DbOrTx, lead: Lead) {
    const a = lead.attribution ?? {};
    if (a.consent !== true || a.platformLeadId) return;
    await this.queue(tx, lead, 'lead');
  }

  /** A lead moved stage: qualified (a stage named in the settings) or won. */
  async onStageChange(tx: DbOrTx, tenantId: string, leadId: string, stageId: string) {
    const [stage] = await tx.select({ name: leadStages.name, category: leadStages.category }).from(leadStages).where(eq(leadStages.id, stageId));
    if (!stage) return;
    const settings = await this.settings.get(tenantId, tx);
    const qualified = settings.tracking.qualifiedStages.some((n) => n.trim().toLowerCase() === stage.name.trim().toLowerCase());
    const step: ConversionStep | null = stage.category === 'won' ? 'won' : stage.category === 'open' && qualified ? 'qualified' : null;
    if (!step) return;
    const [lead] = await tx.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.tenantId, tenantId)));
    if (lead) await this.queue(tx, lead, step, settings);
  }

  private async queue(tx: DbOrTx, lead: Lead, step: ConversionStep, settings?: TenantSettings) {
    const s = settings ?? (await this.settings.get(lead.tenantId, tx));
    const a: LeadAttribution = lead.attribution ?? {};
    const keys = await this.secrets.all(lead.tenantId);
    const fromForm = (source: string) => !!a.platformLeadId && lead.source === source;
    const allowed = (source: string) => a.consent === true || fromForm(source);
    const name = s.tracking.events[step];
    const time = step === 'lead' ? lead.createdAt : new Date();

    const meta = s.tracking.meta;
    if (meta.enabled && meta.pixelId && keys.metaAccessToken && allowed('meta_ads') && (!a.platformLeadId || lead.source === 'meta_ads')) {
      await this.outbox.enqueue(tx, { tenantId: lead.tenantId, channel: 'meta', dedupeKey: `meta:${step}:${lead.id}`, leadId: lead.id, payload: this.metaEvent(lead, a, step, name, time, meta) });
    }
    const tiktok = s.tracking.tiktok;
    if (tiktok.enabled && (tiktok.pixelId || tiktok.crmEventSetId) && keys.tiktokAccessToken && allowed('tiktok_ads') && (!a.platformLeadId || lead.source === 'tiktok_ads')) {
      await this.outbox.enqueue(tx, { tenantId: lead.tenantId, channel: 'tiktok', dedupeKey: `tiktok:${step}:${lead.id}`, leadId: lead.id, payload: this.tiktokEvent(lead, a, step, name, time, tiktok) });
    }
  }

  /** One Conversions API event, built now so the later send needs nothing but the access token. */
  metaEvent(lead: Lead, a: LeadAttribution, step: ConversionStep, name: string, time: Date, meta: TenantSettings['tracking']['meta']) {
    const h = hashedContact(lead);
    const web = step === 'lead';
    const fbc = a.fbc ?? (a.fbclid ? `fb.1.${lead.createdAt.getTime()}.${a.fbclid}` : undefined);
    const event = {
      event_name: name,
      event_time: Math.floor(time.getTime() / 1000),
      // The browser pixel sends the enquiry with this same ID, so Meta counts it once.
      event_id: web ? (a.eventId ?? `lead-${lead.id}`) : `${step}-${lead.id}`,
      action_source: web ? 'website' : 'system_generated',
      ...(web && a.pageUrl ? { event_source_url: a.pageUrl } : {}),
      user_data: clean({
        em: h.email ? [h.email] : undefined,
        ph: h.phoneDigits ? [h.phoneDigits] : undefined,
        client_ip_address: web ? a.ip : undefined,
        client_user_agent: web ? a.userAgent : undefined,
        fbc,
        fbp: a.fbp,
        lead_id: a.platformLeadId && lead.source === 'meta_ads' ? a.platformLeadId : undefined,
      }),
      custom_data: web ? { lead_source: lead.source } : { event_source: 'crm', lead_event_source: CRM_EVENT_SOURCE },
    };
    return { pixelId: meta.pixelId, testEventCode: meta.testEventCode || undefined, event };
  }

  tiktokEvent(lead: Lead, a: LeadAttribution, step: ConversionStep, name: string, time: Date, tiktok: TenantSettings['tracking']['tiktok']) {
    const h = hashedContact(lead);
    const web = step === 'lead' || !tiktok.crmEventSetId;
    const fromForm = !!a.platformLeadId && lead.source === 'tiktok_ads';
    const event = {
      event: name,
      event_time: Math.floor(time.getTime() / 1000),
      event_id: step === 'lead' ? (a.eventId ?? `lead-${lead.id}`) : `${step}-${lead.id}`,
      user: clean({ email: h.email ?? undefined, phone: h.phoneE164 ?? undefined, ttclid: a.ttclid, ttp: a.ttp, ip: step === 'lead' ? a.ip : undefined, user_agent: step === 'lead' ? a.userAgent : undefined }),
      ...(step === 'lead' && a.pageUrl ? { page: clean({ url: a.pageUrl, referrer: a.referrer }) } : {}),
      ...(!web || fromForm ? { lead: clean({ lead_id: fromForm ? a.platformLeadId : lead.id, lead_event_source: CRM_EVENT_SOURCE }) } : {}),
    };
    return { eventSource: web ? 'web' : 'crm', eventSourceId: web ? tiktok.pixelId : tiktok.crmEventSetId, event };
  }

  private async sendMeta(row: OutboxRow) {
    const p = row.payload as { pixelId: string; testEventCode?: string; event: unknown };
    const token = await this.secrets.get(row.tenantId, 'metaAccessToken');
    if (!token) throw new PermanentError('The Meta access token has been removed');
    // The token goes in the body, never the address, so it can't end up in a proxy log.
    const res = await fetch(`https://graph.facebook.com/${config.metaGraphVersion}/${encodeURIComponent(p.pixelId)}/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ data: [p.event], access_token: token, ...(p.testEventCode ? { test_event_code: p.testEventCode } : {}) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return;
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new PermanentError(`Meta refused the event (${res.status}): ${detail}`);
    throw new Error(`Meta answered ${res.status}: ${detail}`);
  }

  private async sendTikTok(row: OutboxRow) {
    const p = row.payload as { eventSource: string; eventSourceId: string; event: unknown };
    const token = await this.secrets.get(row.tenantId, 'tiktokAccessToken');
    if (!token) throw new PermanentError('The TikTok access token has been removed');
    const res = await fetch('https://business-api.tiktok.com/open_api/v1.3/event/track/', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'access-token': token },
      body: JSON.stringify({ event_source: p.eventSource, event_source_id: p.eventSourceId, data: [p.event] }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => null)) as { code?: number; message?: string } | null;
    if (res.ok && body?.code === 0) return;
    const detail = `${body?.code ?? res.status}: ${body?.message ?? ''}`.slice(0, 300);
    // TikTok answers 200 with a code; 40xxx codes are problems with the request or the token.
    if ((body?.code && body.code >= 40000 && body.code < 50000 && body.code !== 40100) || (res.status >= 400 && res.status < 500 && res.status !== 429)) throw new PermanentError(`TikTok refused the event (${detail})`);
    throw new Error(`TikTok answered ${detail}`);
  }
}

function clean<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Partial<T>;
}
