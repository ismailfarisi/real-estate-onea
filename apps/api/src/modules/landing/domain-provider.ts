import { isApexHost, isWildcardHost, type DnsRecord, type DomainStatus } from '@re/shared';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { config } from '../../config.js';

/** How the API reaches the network, swappable in tests. */
export interface Net {
  fetch: typeof fetch;
  lookup: (host: string) => Promise<{ address: string }[]>;
}

export const realNet: Net = {
  fetch: (...a) => fetch(...a),
  lookup: (host) => dnsLookup(host, { all: true }),
};

export interface ProviderResult {
  status: DomainStatus;
  records: DnsRecord[];
  providerId?: string | null;
  error?: string | null;
}

export const CHECK_PATH = '/.well-known/re-landing-check';

/** The DNS records the domain's owner sets so the domain reaches this server. */
export function manualRecords(host: string): DnsRecord[] {
  const { cnameTarget: target, ip } = config.landing;
  if (isWildcardHost(host)) {
    if (target) return [{ type: 'CNAME', name: host, value: target, note: 'One record for every subdomain. With Cloudflare, keep the proxy on (orange cloud) so certificates are issued for each subdomain.' }];
    return ip ? [{ type: 'A', name: host, value: ip }] : [];
  }
  if (isApexHost(host)) {
    const out: DnsRecord[] = [];
    if (ip) out.push({ type: 'A', name: host, value: ip });
    if (target) out.push({ type: 'CNAME', name: host, value: target, note: ip ? 'Instead of the A record, where the DNS provider allows a CNAME on the bare domain (Cloudflare does, by flattening).' : 'Cloudflare and some other DNS providers allow this on the bare domain (CNAME flattening). Others need an A record: ask for the server address.' });
    return out;
  }
  if (target) return [{ type: 'CNAME', name: host, value: target }];
  return ip ? [{ type: 'A', name: host, value: ip }] : [];
}

const PRIVATE_V4 = [/^0\./, /^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, /^22[4-9]\./, /^2[3-5]\d\./];
export function isPrivateAddress(a: string): boolean {
  if (isIP(a) === 4) return PRIVATE_V4.some((r) => r.test(a));
  const v6 = a.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7));
  return v6 === '::' || v6 === '::1' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith('ff');
}

/**
 * Checks a domain without any provider: it must point at a public address, answer over HTTPS with a
 * valid certificate, and reply to the check address with this domain's token, which only this
 * system's website knows. The answer is only compared, never stored or shown.
 */
export async function httpCheck(net: Net, host: string, token: string): Promise<{ ok: boolean; error?: string }> {
  let addresses: { address: string }[];
  try {
    addresses = await net.lookup(host);
  } catch {
    return { ok: false, error: 'The domain has no DNS record yet. DNS changes can take from a few minutes to a few hours to spread.' };
  }
  if (!addresses.length) return { ok: false, error: 'The domain has no DNS record yet.' };
  if (addresses.some((a) => isPrivateAddress(a.address))) return { ok: false, error: 'The domain points at a private network address, not at this server.' };
  try {
    const res = await net.fetch(`https://${host}${CHECK_PATH}`, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { accept: 'text/plain' } });
    const body = res.ok ? (await res.text()).slice(0, 200).trim() : '';
    if (body === token) return { ok: true };
    return { ok: false, error: res.ok ? 'The domain answers, but from another server. Check the DNS record matches the one shown.' : `The domain answers with an error (${res.status}). Check the DNS record matches the one shown.` };
  } catch (e) {
    const m = String((e as Error)?.cause ?? (e as Error)?.message ?? e);
    if (/cert|tls|ssl/i.test(m)) return { ok: false, error: 'The domain reaches a server, but its HTTPS certificate isn’t ready yet. This usually sorts itself out within a few minutes.' };
    return { ok: false, error: 'The domain doesn’t reach this server yet. DNS changes can take from a few minutes to a few hours to spread.' };
  }
}

interface CfHostname {
  id: string;
  status?: string;
  ssl?: { status?: string; validation_errors?: { message?: string }[]; validation_records?: { txt_name?: string; txt_value?: string }[] };
  ownership_verification?: { type?: string; name?: string; value?: string };
  verification_errors?: string[];
}

/**
 * Cloudflare for SaaS: each landing domain becomes a custom hostname on this system's own Cloudflare
 * zone. The owner points it at the CNAME target; Cloudflare checks it and issues its certificate.
 */
export class CloudflareHostnames {
  constructor(private readonly net: Net) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const cf = config.landing.cloudflare!;
    const res = await this.net.fetch(`${cf.apiUrl}/zones/${cf.zoneId}/custom_hostnames${path}`, {
      method,
      headers: { authorization: `Bearer ${cf.apiToken}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { success?: boolean; result?: T; errors?: { code?: number; message?: string }[] };
    if (!res.ok || !json.success) {
      const message = json.errors?.map((e) => e.message).filter(Boolean).join('; ') || `Cloudflare answered ${res.status}`;
      throw Object.assign(new Error(message), { status: res.status, codes: json.errors?.map((e) => e.code) ?? [] });
    }
    return json.result as T;
  }

  private toResult(host: string, r: CfHostname): ProviderResult {
    const records = manualRecords(host);
    const own = r.ownership_verification;
    if (own?.type === 'txt' && own.name && own.value) records.push({ type: 'TXT', name: own.name, value: own.value, note: 'Proves the domain is yours. Needed only if the domain’s own DNS is on Cloudflare with the proxy on; harmless otherwise.' });
    for (const v of r.ssl?.validation_records ?? []) if (v.txt_name && v.txt_value) records.push({ type: 'TXT', name: v.txt_name, value: v.txt_value, note: 'For the HTTPS certificate.' });
    const active = r.status === 'active' && r.ssl?.status === 'active';
    const failed = ['blocked', 'moved', 'deleted'].includes(r.status ?? '') || /timed_out|deleted/.test(r.ssl?.status ?? '');
    const errors = [...(r.verification_errors ?? []), ...(r.ssl?.validation_errors ?? []).map((e) => e.message ?? '')].filter(Boolean);
    return { status: active ? 'active' : failed ? 'failed' : 'pending', records, providerId: r.id, error: active ? null : errors.join('; ') || (failed ? `Cloudflare marked the domain as ${r.status}` : 'Waiting for the DNS record. DNS changes can take from a few minutes to a few hours to spread.') };
  }

  async add(host: string): Promise<ProviderResult> {
    try {
      const r = await this.call<CfHostname>('POST', '', { hostname: host, ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } } });
      return this.toResult(host, r);
    } catch (e) {
      // Already registered on the zone (e.g. added before, then removed here): pick it up again.
      if ((e as { codes?: number[] }).codes?.includes(1406)) {
        const [found] = await this.call<CfHostname[]>('GET', `?hostname=${encodeURIComponent(host)}`);
        if (found) return this.toResult(host, found);
      }
      throw e;
    }
  }

  async check(host: string, id: string): Promise<ProviderResult> {
    return this.toResult(host, await this.call<CfHostname>('GET', `/${encodeURIComponent(id)}`));
  }

  async remove(id: string): Promise<void> {
    try {
      await this.call('DELETE', `/${encodeURIComponent(id)}`);
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
    }
  }
}
