import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Injectable, Logger, Module, NotFoundException, Param, Post, Query, Req, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { INBOUND_SOURCES, isPhone, LIMITS, type InboundSource, type LeadAttribution } from '@re/shared';
import { isEmail } from 'class-validator';
import { createHmac } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { alerts } from '../../common/alerts.js';
import { Public } from '../../common/decorators.js';
import { sameSecret } from '../../common/secrets.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { listings, tenants } from '../../database/schema.js';
import { LeadsService } from '../leads/leads.service.js';
import { SecretsService } from '../settings/secrets.service.js';
import { normalizeInbound, type InboundLead } from './normalize.js';

const PORTAL_NAMES: Record<InboundSource, string> = { property_finder: 'Property Finder', bayut: 'Bayut', dubizzle: 'Dubizzle', meta_ads: 'Meta lead form', tiktok_ads: 'TikTok lead form' };
/** Most leads accepted in one request (some tools send a batch). */
export const INBOUND_BATCH_MAX = 50;

type RawRequest = { rawBody?: Buffer };

@Injectable()
export class InboundService {
  private readonly log = new Logger('Inbound');

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly leads: LeadsService,
    private readonly secrets: SecretsService,
  ) {}

  async tenantId(slug: string) {
    const [t] = await this.db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, slug));
    if (!t) throw new NotFoundException('Unknown brokerage');
    return t.id;
  }

  /** Checks the brokerage's inbound key; without one set up, nothing is accepted. */
  async checkKey(tenantId: string, given: string | undefined) {
    const expected = await this.secrets.get(tenantId, 'inboundKey');
    if (!expected) throw new ForbiddenException('Receiving leads is not set up yet: make a key in Settings → Lead sources');
    if (!sameSecret(given, expected)) throw new ForbiddenException('Wrong or missing key');
  }

  /** Turns one received lead into a lead in the system, routed like any other. */
  async accept(tenantId: string, source: InboundSource, lead: InboundLead, extra: { attribution?: LeadAttribution; sourceDetail?: string } = {}) {
    const phone = lead.phone && isPhone(lead.phone) ? lead.phone : undefined;
    const email = lead.email && isEmail(lead.email) && lead.email.length <= LIMITS.email ? lead.email : undefined;
    if (!phone && !email) throw new UnprocessableEntityException('The lead has no phone number or email we can read');
    let listingId: string | undefined;
    if (lead.listingRef) {
      const [l] = await this.db.select({ id: listings.id }).from(listings).where(and(eq(listings.tenantId, tenantId), eq(listings.reference, lead.listingRef.slice(0, 60))));
      listingId = l?.id;
    }
    const name = (lead.name ?? '').slice(0, LIMITS.personName).trim() || `${PORTAL_NAMES[source]} enquiry`;
    const created = await this.leads.create(
      {
        actor: null,
        tenantId,
        externalRef: lead.externalId ? `${source}:${lead.externalId}`.slice(0, 200) : undefined,
        attribution: { ...extra.attribution, ...(lead.externalId ? { platformLeadId: extra.attribution?.platformLeadId ?? lead.externalId } : {}) },
      },
      {
        name,
        email,
        phone,
        message: lead.message?.slice(0, LIMITS.message),
        listingId,
        source,
        sourceDetail: (extra.sourceDetail ?? (lead.listingRef ? `${PORTAL_NAMES[source]}: ${lead.listingRef}` : PORTAL_NAMES[source])).slice(0, 200),
      },
    );
    return { ok: true, repeat: created.repeat, matchedListing: !!listingId };
  }

  // ─── Meta lead ads ─────────────────────────────────────────────────────

  async metaVerify(tenantId: string, mode?: string, token?: string, challenge?: string) {
    const expected = await this.secrets.get(tenantId, 'metaVerifyToken');
    if (mode !== 'subscribe' || !expected || !sameSecret(token, expected)) throw new ForbiddenException();
    if (!challenge || !/^[A-Za-z0-9_-]{1,200}$/.test(challenge)) throw new BadRequestException();
    return challenge;
  }

  /** Meta sends only the lead's ID; the answers are fetched from the Graph API with the page token. */
  async metaLeads(tenantId: string, req: RawRequest, signature: string | undefined, body: unknown) {
    const keys = await this.secrets.all(tenantId);
    if (!keys.metaAppSecret || !keys.metaPageToken) throw new ForbiddenException('Meta lead forms are not set up');
    const expected = `sha256=${createHmac('sha256', keys.metaAppSecret).update(req.rawBody ?? Buffer.alloc(0)).digest('hex')}`;
    if (!req.rawBody || !sameSecret(signature, expected)) throw new ForbiddenException('Bad signature');
    const changes = ((body as { entry?: { changes?: { field?: string; value?: Record<string, unknown> }[] }[] })?.entry ?? [])
      .flatMap((e) => e.changes ?? [])
      .filter((c) => c.field === 'leadgen' && c.value?.leadgen_id)
      .slice(0, INBOUND_BATCH_MAX);
    let created = 0;
    for (const c of changes) {
      const id = String(c.value!.leadgen_id);
      if (!/^\d{5,30}$/.test(id)) continue;
      const res = await fetch(`https://graph.facebook.com/${config.metaGraphVersion}/${id}?fields=field_data,created_time,ad_id,form_id,campaign_id`, {
        headers: { authorization: `Bearer ${keys.metaPageToken}` },
        signal: AbortSignal.timeout(10_000),
      }).catch((e: Error) => {
        throw new ServiceUnavailableException(`Couldn't reach Meta: ${e.message}`);
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => '')).slice(0, 200);
        this.log.warn(`Meta lead ${id}: ${res.status} ${detail}`);
        void alerts().notify('inbound:meta', `A Meta lead couldn't be fetched (${res.status}); Meta will send it again. Check the page access token. ${detail}`);
        // Meta retries a failed delivery for up to a day, so nothing is lost while the token is fixed.
        throw new ServiceUnavailableException('Could not fetch the lead from Meta');
      }
      const data = (await res.json()) as { field_data?: unknown; ad_id?: string; form_id?: string; campaign_id?: string };
      const lead = { ...normalizeInbound(data.field_data ?? []), externalId: id };
      try {
        const r = await this.accept(tenantId, 'meta_ads', lead, {
          attribution: { platformLeadId: id, adId: data.ad_id, formId: data.form_id, campaignId: data.campaign_id },
          sourceDetail: data.form_id ? `Meta lead form ${data.form_id}` : 'Meta lead form',
        });
        if (!r.repeat) created++;
      } catch (err) {
        // A form without a phone or email can't become a lead; don't make Meta retry it forever.
        if (err instanceof UnprocessableEntityException) this.log.warn(`Meta lead ${id} skipped: no phone or email`);
        else throw err;
      }
    }
    return { ok: true, received: changes.length, created };
  }
}

/**
 * Where portals and ad platforms send leads. No sign-in: each brokerage has its own key (made in
 * Settings), sent as ?key=, an x-api-key header or a Bearer token. Meta signs its deliveries instead.
 */
@Public()
@Controller('inbound/:tenant')
class InboundController {
  constructor(private readonly svc: InboundService) {}

  @Post('leads/:source')
  @HttpCode(200)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async receive(
    @Param('tenant') tenant: string,
    @Param('source') source: string,
    @Query('key') queryKey: string | undefined,
    @Headers('x-api-key') headerKey: string | undefined,
    @Headers('authorization') auth: string | undefined,
    @Body() body: unknown,
  ) {
    if (!INBOUND_SOURCES.includes(source as InboundSource)) throw new NotFoundException(`Unknown lead source. Use one of: ${INBOUND_SOURCES.join(', ')}`);
    const tenantId = await this.svc.tenantId(tenant);
    await this.svc.checkKey(tenantId, typeof queryKey === 'string' ? queryKey : headerKey ?? auth?.replace(/^Bearer\s+/i, ''));
    const items = Array.isArray(body) ? body : [body];
    if (!items.length || items.length > INBOUND_BATCH_MAX) throw new BadRequestException(`Send 1 to ${INBOUND_BATCH_MAX} leads at a time`);
    const results = [];
    for (const item of items) results.push(await this.svc.accept(tenantId, source as InboundSource, normalizeInbound(item)));
    return Array.isArray(body) ? { ok: true, results } : results[0];
  }

  /** Meta checks the address once when the webhook is set up, with the verify token you chose. */
  @Get('meta')
  @Header('content-type', 'text/plain; charset=utf-8')
  async metaVerify(@Param('tenant') tenant: string, @Query('hub.mode') mode?: string, @Query('hub.verify_token') token?: string, @Query('hub.challenge') challenge?: string) {
    return this.svc.metaVerify(await this.svc.tenantId(tenant), mode, token, challenge);
  }

  @Post('meta')
  @HttpCode(200)
  @Throttle({ default: { limit: 300, ttl: 60_000 } })
  async meta(@Param('tenant') tenant: string, @Req() req: RawRequest, @Headers('x-hub-signature-256') signature: string | undefined, @Body() body: unknown) {
    return this.svc.metaLeads(await this.svc.tenantId(tenant), req, signature, body);
  }
}

@Module({ controllers: [InboundController], providers: [InboundService] })
export class InboundModule {}
