import { BadGatewayException, BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { isWildcardHost, normalizeHostname, wildcardFor, type DnsRecord } from '@re/shared';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { landingDomains, landingPages } from '../../database/schema.js';
import { CloudflareHostnames, httpCheck, manualRecords, realNet, type Net, type ProviderResult } from './domain-provider.js';

type DomainRow = typeof landingDomains.$inferSelect;

/** What the admin screen shows for a domain. The check token stays on the server. */
const publicView = (d: DomainRow & { pageName?: string | null }) => ({
  id: d.id, hostname: d.hostname, wildcard: d.wildcard, primary: d.primary, status: d.status, provider: d.provider,
  records: d.records, lastError: d.lastError, checkedAt: d.checkedAt, createdAt: d.createdAt,
  landingPageId: d.landingPageId, pageName: d.pageName ?? null,
});

const hostError = (e: unknown) => new BadRequestException({ statusCode: 400, error: 'Bad Request', message: (e as Error).message, errors: [{ field: 'hostname', messages: [(e as Error).message] }] });

@Injectable()
export class LandingDomainsService {
  private readonly log = new Logger('LandingDomains');
  /** How the service reaches DNS and other servers. Tests swap this. */
  net: Net = realNet;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /** Cloudflare for SaaS when its keys are set; otherwise the owner adds the records and we check over HTTPS. */
  setup() {
    const l = config.landing;
    return { mode: l.cloudflare ? ('cloudflare' as const) : ('manual' as const), cnameTarget: l.cnameTarget || null, ip: l.ip || null, ready: !!(l.cnameTarget || l.ip) };
  }

  private get cloudflare() {
    return config.landing.cloudflare ? new CloudflareHostnames(this.net) : null;
  }

  async list(tenantId: string) {
    const rows = await this.db
      .select({ d: landingDomains, pageName: landingPages.name })
      .from(landingDomains)
      .leftJoin(landingPages, eq(landingPages.id, landingDomains.landingPageId))
      .where(eq(landingDomains.tenantId, tenantId))
      .orderBy(desc(landingDomains.wildcard), asc(landingDomains.hostname));
    return { domains: rows.map((r) => publicView({ ...r.d, pageName: r.pageName })), setup: this.setup() };
  }

  private async row(tenantId: string, id: string) {
    const [d] = await this.db.select().from(landingDomains).where(and(eq(landingDomains.id, id), eq(landingDomains.tenantId, tenantId)));
    if (!d) throw new NotFoundException('No such domain');
    return d;
  }

  private async view(tenantId: string, id: string) {
    const d = await this.row(tenantId, id);
    const [p] = d.landingPageId ? await this.db.select({ name: landingPages.name }).from(landingPages).where(eq(landingPages.id, d.landingPageId)) : [];
    return publicView({ ...d, pageName: p?.name ?? null });
  }

  private async assertPage(tenantId: string, pageId: string) {
    const [p] = await this.db.select({ id: landingPages.id }).from(landingPages).where(and(eq(landingPages.id, pageId), eq(landingPages.tenantId, tenantId)));
    if (!p) throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: 'No such landing page', errors: [{ field: 'landingPageId', messages: ['No such landing page'] }] });
  }

  /** The active wildcard of this tenant that covers a host, if any. */
  private async coveringWildcard(tenantId: string, host: string) {
    const w = wildcardFor(host);
    if (!w) return undefined;
    const [row] = await this.db.select().from(landingDomains).where(and(eq(landingDomains.tenantId, tenantId), eq(landingDomains.hostname, w)));
    return row;
  }

  /** Keeps exactly one primary domain per page (the oldest, when the primary goes). */
  private async fixPrimary(pageId: string | null) {
    if (!pageId) return;
    const rows = await this.db.select().from(landingDomains).where(eq(landingDomains.landingPageId, pageId)).orderBy(asc(landingDomains.createdAt));
    if (!rows.length || rows.some((r) => r.primary)) return;
    await this.db.update(landingDomains).set({ primary: true }).where(eq(landingDomains.id, rows[0].id));
  }

  async add(actor: Actor, dto: { hostname: string; landingPageId?: string }) {
    const host = normalizeHostname(dto.hostname);
    if (!host) throw hostError(new Error('Enter a domain name like offers.example.com (or *.example.com for every subdomain)'));
    const wildcard = isWildcardHost(host);
    if (wildcard && dto.landingPageId) throw hostError(new Error('A wildcard covers every subdomain. Add it without a page, then add each subdomain to its page.'));
    if (dto.landingPageId) await this.assertPage(actor.tenantId, dto.landingPageId);

    if (dto.landingPageId) {
      const [count] = await this.db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(landingDomains).where(eq(landingDomains.landingPageId, dto.landingPageId));
      if (count.n >= 10) throw hostError(new Error('A page can have at most 10 domains'));
    }
    const [taken] = await this.db.select({ id: landingDomains.id, tenantId: landingDomains.tenantId, landingPageId: landingDomains.landingPageId }).from(landingDomains).where(eq(landingDomains.hostname, host));
    if (taken && taken.tenantId !== actor.tenantId) throw new ConflictException(`${host} is already connected to another site`);
    if (taken) {
      // Added again from a page's editor while it shows no page: connect it to that page.
      if (dto.landingPageId && !taken.landingPageId) return this.update(actor, taken.id, { landingPageId: dto.landingPageId });
      const [shows] = taken.landingPageId ? await this.db.select({ name: landingPages.name }).from(landingPages).where(eq(landingPages.id, taken.landingPageId)) : [];
      throw new ConflictException(shows ? `${host} already shows “${shows.name}”. To show another page on it, change that on the Domains screen.` : `${host} is already added`);
    }

    let result: ProviderResult;
    let provider = 'manual';
    const cover = wildcard ? undefined : await this.coveringWildcard(actor.tenantId, host);
    if (cover?.status === 'active') {
      // The wildcard's DNS record and certificate already cover this subdomain.
      result = { status: 'active', records: [] };
      provider = 'wildcard';
    } else if (cover) {
      result = { status: 'pending', records: [], error: `Finish connecting ${cover.hostname} first: this subdomain goes live with it.` };
      provider = 'wildcard';
    } else if (this.cloudflare && !wildcard) {
      try {
        result = await this.cloudflare.add(host);
      } catch (e) {
        this.log.warn(`Cloudflare refused ${host}: ${(e as Error).message}`);
        throw new BadGatewayException(`Cloudflare couldn’t add ${host}: ${(e as Error).message}`);
      }
      provider = 'cloudflare';
    } else {
      result = { status: 'pending', records: manualRecords(host), error: null };
    }

    const [first] = dto.landingPageId ? await this.db.select({ id: landingDomains.id }).from(landingDomains).where(eq(landingDomains.landingPageId, dto.landingPageId)).limit(1) : [];
    const [row] = await this.db
      .insert(landingDomains)
      .values({
        tenantId: actor.tenantId, landingPageId: dto.landingPageId ?? null, hostname: host, wildcard, primary: !!dto.landingPageId && !first,
        status: result.status, provider, providerId: result.providerId ?? null, records: result.records, checkToken: randomBytes(24).toString('hex'),
        lastError: result.error ?? null, checkedAt: provider === 'manual' ? null : new Date(),
      })
      .returning();
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.domain_added', entity: 'landing_domain', entityId: row.id, data: { hostname: host, page: dto.landingPageId } });
    return this.view(actor.tenantId, row.id);
  }

  /** Moves a domain to another page (or none), or makes it the page's main address. */
  async update(actor: Actor, id: string, dto: { landingPageId?: string | null; primary?: boolean }) {
    const d = await this.row(actor.tenantId, id);
    if (dto.landingPageId !== undefined && dto.landingPageId !== d.landingPageId) {
      if (d.wildcard && dto.landingPageId) throw hostError(new Error('A wildcard can’t show a page itself. Add each subdomain to its page.'));
      if (dto.landingPageId) await this.assertPage(actor.tenantId, dto.landingPageId);
      await this.db.update(landingDomains).set({ landingPageId: dto.landingPageId, primary: false }).where(eq(landingDomains.id, id));
      await this.fixPrimary(d.landingPageId);
      await this.fixPrimary(dto.landingPageId);
    }
    if (dto.primary) {
      const now = await this.row(actor.tenantId, id);
      if (!now.landingPageId) throw hostError(new Error('Connect the domain to a page first'));
      await this.db.transaction(async (tx) => {
        await tx.update(landingDomains).set({ primary: false }).where(and(eq(landingDomains.landingPageId, now.landingPageId!), ne(landingDomains.id, id)));
        await tx.update(landingDomains).set({ primary: true }).where(eq(landingDomains.id, id));
      });
    }
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.domain_updated', entity: 'landing_domain', entityId: id, data: { ...dto } });
    return this.view(actor.tenantId, id);
  }

  async remove(actor: Actor, id: string) {
    const d = await this.row(actor.tenantId, id);
    if (d.provider === 'cloudflare' && d.providerId && this.cloudflare) {
      try {
        await this.cloudflare.remove(d.providerId);
      } catch (e) {
        throw new BadGatewayException(`Cloudflare couldn’t remove ${d.hostname}: ${(e as Error).message}. Try again in a minute.`);
      }
    }
    await this.db.delete(landingDomains).where(eq(landingDomains.id, id));
    await this.fixPrimary(d.landingPageId);
    if (d.wildcard) {
      // Subdomains that rode on the wildcard now need their own DNS record.
      const subs = await this.db.select().from(landingDomains).where(and(eq(landingDomains.tenantId, actor.tenantId), eq(landingDomains.provider, 'wildcard')));
      for (const s of subs.filter((x) => wildcardFor(x.hostname) === d.hostname)) {
        await this.db.update(landingDomains).set({ provider: 'manual', status: 'pending', records: manualRecords(s.hostname), lastError: `${d.hostname} was removed, so this subdomain needs its own DNS record.` }).where(eq(landingDomains.id, s.id));
      }
    }
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.domain_removed', entity: 'landing_domain', entityId: id, data: { hostname: d.hostname } });
    return { ok: true };
  }

  /** Looks again at whether the domain reaches this system, and updates its status. */
  async check(actor: Actor, id: string) {
    const d = await this.row(actor.tenantId, id);
    let status = d.status;
    let records: DnsRecord[] = d.records;
    let error: string | null = null;
    let provider = d.provider;
    let providerId = d.providerId;

    if (d.provider === 'wildcard') {
      const cover = await this.coveringWildcard(actor.tenantId, d.hostname);
      if (cover?.status === 'active') status = 'active';
      else {
        status = 'pending';
        error = cover ? `Finish connecting ${cover.hostname} first: this subdomain goes live with it.` : 'The wildcard for this subdomain is gone. Remove and add the domain again.';
      }
    } else if (d.provider === 'cloudflare' && d.providerId && this.cloudflare) {
      try {
        const r = await this.cloudflare.check(d.hostname, d.providerId);
        status = r.status;
        records = r.records;
        error = r.error ?? null;
      } catch (e) {
        throw new BadGatewayException(`Cloudflare couldn’t be reached: ${(e as Error).message}. Try again in a minute.`);
      }
    } else if (d.provider === 'manual' && this.cloudflare && !d.wildcard) {
      // Cloudflare was set up after this domain was added: register it there now.
      try {
        const r = await this.cloudflare.add(d.hostname);
        ({ status, records } = r);
        error = r.error ?? null;
        provider = 'cloudflare';
        providerId = r.providerId ?? null;
      } catch (e) {
        throw new BadGatewayException(`Cloudflare couldn’t add ${d.hostname}: ${(e as Error).message}`);
      }
    } else {
      // A wildcard is checked through a made-up subdomain, which only answers if the wildcard record works.
      const probe = d.wildcard ? `re-check-${randomBytes(4).toString('hex')}.${d.hostname.slice(2)}` : d.hostname;
      const r = await httpCheck(this.net, probe, d.checkToken);
      status = r.ok ? 'active' : d.status === 'active' ? 'failed' : 'pending';
      error = r.ok ? null : (r.error ?? 'The domain didn’t answer');
      records = manualRecords(d.hostname);
    }

    await this.db.update(landingDomains).set({ status, records, lastError: error, checkedAt: new Date(), provider, providerId }).where(eq(landingDomains.id, id));
    if (d.wildcard && status === 'active' && d.status !== 'active') {
      // Its subdomains go live with it.
      const subs = await this.db.select({ id: landingDomains.id, hostname: landingDomains.hostname }).from(landingDomains).where(and(eq(landingDomains.tenantId, actor.tenantId), eq(landingDomains.provider, 'wildcard')));
      const ids = subs.filter((s) => wildcardFor(s.hostname) === d.hostname).map((s) => s.id);
      if (ids.length) await this.db.update(landingDomains).set({ status: 'active', lastError: null, checkedAt: new Date() }).where(inArray(landingDomains.id, ids));
    }
    if (status !== d.status) {
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'landing.domain_checked', entity: 'landing_domain', entityId: id, data: { hostname: d.hostname, status } });
    }
    return this.view(actor.tenantId, id);
  }

  // ---- Lookups for the website and the HTTPS server (no sign-in) ----

  /** The domain row that serves a host: the host itself, or its wildcard (for the HTTPS check only). */
  async byHost(host: string, opts: { tenantId?: string; allowWildcard?: boolean } = {}) {
    const h = normalizeHostname(host);
    if (!h || isWildcardHost(h)) return undefined;
    const where = (name: string) => (opts.tenantId ? and(eq(landingDomains.hostname, name), eq(landingDomains.tenantId, opts.tenantId)) : eq(landingDomains.hostname, name));
    const [exact] = await this.db.select().from(landingDomains).where(where(h));
    if (exact || !opts.allowWildcard) return exact;
    const w = wildcardFor(h);
    if (!w) return undefined;
    const [wild] = await this.db.select().from(landingDomains).where(where(w));
    return wild;
  }

  /** The page's main address, for redirecting its other domains there. */
  async primaryHost(pageId: string) {
    const [p] = await this.db.select({ hostname: landingDomains.hostname }).from(landingDomains).where(and(eq(landingDomains.landingPageId, pageId), eq(landingDomains.primary, true)));
    return p?.hostname ?? null;
  }
}
