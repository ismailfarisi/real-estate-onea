import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, Headers, HttpCode, Injectable, Logger, Module, NotFoundException, Param, Post, Query, Req, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { INBOUND_SOURCES, isPhone, LIMITS, type InboundSource, type LeadAttribution } from '@re/shared';
import { isEmail } from 'class-validator';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { alerts } from '../../common/alerts.js';
import { Public } from '../../common/decorators.js';
import { sameSecret } from '../../common/secrets.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { listings, tenants } from '../../database/schema.js';
import { LeadsService } from '../leads/leads.service.js';
import { SecretsService } from '../settings/secrets.service.js';
import { parsePortalEmail, type InboundEmail } from './email.js';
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

  // ─── Property Finder Enterprise API ───────────────────────────────────

  private pfTokens = new Map<string, { token: string; until: number }>();

  /** An access token from the brokerage's Enterprise API key and secret, kept until shortly before it expires. */
  private async pfToken(tenantId: string, apiKey: string, apiSecret: string) {
    const hit = this.pfTokens.get(tenantId);
    if (hit && hit.until > Date.now()) return hit.token;
    const pf = config.propertyFinder;
    const res = await fetch(`${pf.baseUrl}${pf.tokenPath}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ apiKey, apiSecret }),
      signal: AbortSignal.timeout(10_000),
    }).catch((e: Error) => {
      throw new ServiceUnavailableException(`Couldn't reach Property Finder: ${e.message}`);
    });
    if (!res.ok) {
      void alerts().notify('inbound:pf', `Property Finder refused the API key (${res.status}). Check the key and secret in Settings → Ad platform keys.`);
      throw new ServiceUnavailableException('Property Finder did not accept the API key');
    }
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const token = String(body.accessToken ?? body.access_token ?? body.token ?? '');
    if (!token) throw new ServiceUnavailableException('Property Finder sent no access token');
    const seconds = Number(body.expiresIn ?? body.expires_in ?? 1800);
    this.pfTokens.set(tenantId, { token, until: Date.now() + Math.max(60, seconds - 60) * 1000 });
    return token;
  }

  /** One lead's details by its Property Finder ID (webhooks may carry only the ID). */
  async pfLead(tenantId: string, id: string): Promise<Record<string, unknown>> {
    const keys = await this.secrets.all(tenantId);
    if (!keys.pfApiKey || !keys.pfApiSecret) throw new ServiceUnavailableException('Property Finder API key and secret are not saved, so the lead details cannot be fetched');
    const pf = config.propertyFinder;
    const token = await this.pfToken(tenantId, keys.pfApiKey, keys.pfApiSecret);
    const res = await fetch(`${pf.baseUrl}${pf.leadPath.replace('{id}', encodeURIComponent(id))}`, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    }).catch((e: Error) => {
      throw new ServiceUnavailableException(`Couldn't reach Property Finder: ${e.message}`);
    });
    if (res.status === 401) this.pfTokens.delete(tenantId);
    if (!res.ok) {
      this.log.warn(`Property Finder lead ${id}: ${res.status}`);
      // Property Finder retries failed webhooks, so nothing is lost while access is sorted out.
      throw new ServiceUnavailableException('Could not fetch the lead from Property Finder');
    }
    const body = (await res.json()) as Record<string, unknown>;
    return (body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : body) as Record<string, unknown>;
  }

  /**
   * Property Finder's lead webhooks (lead.created, lead.updated, lead.assigned), signed with the
   * subscription secret. When the event carries no phone or email, the lead is fetched by its ID.
   */
  async pfWebhook(tenantId: string, req: RawRequest, signature: string | undefined, body: unknown) {
    const secret = await this.secrets.get(tenantId, 'pfWebhookSecret');
    if (!secret) throw new ForbiddenException('Property Finder webhooks are not set up: save the webhook secret in Settings');
    const raw = req.rawBody ?? Buffer.alloc(0);
    const mac = createHmac('sha256', secret).update(raw).digest();
    const given = (signature ?? '').trim().replace(/^sha256=/i, '');
    const ok = !!req.rawBody && [mac.toString('hex'), mac.toString('base64')].some((want) => given.length === want.length && timingSafeEqual(Buffer.from(given), Buffer.from(want)));
    if (!ok) throw new ForbiddenException('Bad signature');
    const b = (body ?? {}) as Record<string, unknown>;
    const event = String(b.type ?? b.event ?? b.eventType ?? b.event_type ?? '');
    if (event && !/^lead\./i.test(event)) return { ok: true, ignored: event };
    const payload = (b.data ?? b.payload ?? b.lead ?? b) as Record<string, unknown>;
    let lead = normalizeInbound(payload);
    const id = lead.externalId ?? (typeof b.leadId === 'string' || typeof b.leadId === 'number' ? String(b.leadId) : undefined);
    if (!id || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new BadRequestException('The event has no lead ID');
    if (!lead.phone && !lead.email) lead = { ...normalizeInbound(await this.pfLead(tenantId, id)), externalId: id };
    try {
      const r = await this.accept(tenantId, 'property_finder', { ...lead, externalId: id }, { attribution: { platformLeadId: id } });
      return { ok: true, created: r.repeat ? 0 : 1 };
    } catch (err) {
      // A call that hung up before a number was shared can't become a lead; don't make Property Finder retry it.
      if (err instanceof UnprocessableEntityException) return { ok: true, created: 0, skipped: 'no phone or email' };
      throw err;
    }
  }

  // ─── Portal notification emails ────────────────────────────────────────

  /**
   * A portal's lead email, forwarded by an inbound email service (Cloudflare Email Routing with the
   * worker in deploy/, Postmark, Mailgun…). Anything that isn't a portal lead is acknowledged and
   * dropped, so the mail service doesn't keep retrying it.
   */
  async email(tenantId: string, body: Record<string, unknown>) {
    const s = (v: unknown) => (typeof v === 'string' ? v : undefined);
    const fromFull = body.FromFull as { Email?: string } | undefined;
    const mail: InboundEmail = {
      from: s(body.from) ?? s(fromFull?.Email) ?? s(body.From) ?? s(body.sender),
      subject: s(body.subject) ?? s(body.Subject),
      text: s(body.text) ?? s(body.TextBody) ?? s(body['body-plain']) ?? s(body['stripped-text']),
      html: s(body.html) ?? s(body.HtmlBody) ?? s(body['body-html']),
      messageId: s(body.messageId) ?? s(body.MessageID) ?? s(body['Message-Id']) ?? s(body['message-id']),
    };
    const parsed = parsePortalEmail(mail);
    if (!parsed) return { ok: true, created: 0, skipped: 'not a Property Finder, Bayut or Dubizzle email' };
    try {
      const r = await this.accept(tenantId, parsed.source, parsed.lead, { sourceDetail: `${PORTAL_NAMES[parsed.source]} email${parsed.lead.listingRef ? `: ${parsed.lead.listingRef}` : ''}` });
      return { ok: true, source: parsed.source, created: r.repeat ? 0 : 1, matchedListing: r.matchedListing };
    } catch (err) {
      if (err instanceof UnprocessableEntityException) {
        void alerts().notify('inbound:email', `A ${PORTAL_NAMES[parsed.source]} email came in but no phone number or email could be read from it. The portal may have changed its email layout.`);
        return { ok: true, created: 0, skipped: 'no phone or email found' };
      }
      throw err;
    }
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

  /** Property Finder's Enterprise API webhooks, signed with the subscription secret. */
  @Post('property-finder')
  @HttpCode(200)
  @Throttle({ default: { limit: 300, ttl: 60_000 } })
  async propertyFinder(@Param('tenant') tenant: string, @Req() req: RawRequest, @Headers('x-signature') signature: string | undefined, @Body() body: unknown) {
    return this.svc.pfWebhook(await this.svc.tenantId(tenant), req, signature, body);
  }

  /** Portal lead emails passed on by an inbound email service, with the inbound key. */
  @Post('email')
  @HttpCode(200)
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async email(
    @Param('tenant') tenant: string,
    @Query('key') queryKey: string | undefined,
    @Headers('x-api-key') headerKey: string | undefined,
    @Headers('authorization') auth: string | undefined,
    @Body() body: unknown,
  ) {
    const tenantId = await this.svc.tenantId(tenant);
    await this.svc.checkKey(tenantId, typeof queryKey === 'string' ? queryKey : headerKey ?? auth?.replace(/^Bearer\s+/i, ''));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Send the email as JSON: from, subject, text or html, messageId');
    return this.svc.email(tenantId, body as Record<string, unknown>);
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
