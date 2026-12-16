/**
 * Which hosts show a landing page instead of the main site. Read by the proxy on every page request,
 * so answers are kept for a minute. Anything unknown, or any failure, falls back to the main site:
 * a landing page problem can never take the main site down.
 */
const API_URL = process.env.API_URL ?? 'http://localhost:4000';
const TENANT = process.env.TENANT_SLUG ?? 'demo';
const SITE_KEY = process.env.SITE_API_KEY;
const TTL_MS = 60_000;
const ERROR_TTL_MS = 10_000;
const MAX_ENTRIES = 2000;

const cache = new Map<string, { landing: boolean; until: number }>();

/** The host a request was made to, lower-case and without the port. */
export function requestHost(headers: Headers): string {
  const raw = headers.get('x-forwarded-host') ?? headers.get('host') ?? '';
  return raw.split(',')[0].trim().toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
}

/** The main site's own hosts: SITE_URL's, its www twin, any in SITE_HOSTS, and local addresses. */
export function mainHosts(): Set<string> {
  const out = new Set(['localhost', '127.0.0.1', '[::1]']);
  try {
    const h = new URL(process.env.SITE_URL ?? 'http://localhost:3000').hostname.toLowerCase();
    out.add(h);
    out.add(h.startsWith('www.') ? h.slice(4) : `www.${h}`);
  } catch {
    // A broken SITE_URL is reported elsewhere; landing pages just keep working.
  }
  for (const h of (process.env.SITE_HOSTS ?? '').split(',')) if (h.trim()) out.add(h.trim().toLowerCase());
  return out;
}

const looksLikeDomain = (h: string) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) && !/^\d+(\.\d+){3}$/.test(h);

export async function isLandingHost(host: string): Promise<boolean> {
  if (!host || mainHosts().has(host) || !looksLikeDomain(host)) return false;
  const now = Date.now();
  const hit = cache.get(host);
  if (hit && hit.until > now) return hit.landing;
  let landing = false;
  let ttl = TTL_MS;
  try {
    const res = await fetch(new URL(`/public/${TENANT}/landing/hosts/${encodeURIComponent(host)}`, API_URL), {
      headers: SITE_KEY ? { 'x-site-key': SITE_KEY } : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (res.ok) landing = ((await res.json()) as { landing?: boolean }).landing === true;
    else ttl = ERROR_TTL_MS;
  } catch {
    ttl = ERROR_TTL_MS;
  }
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(host, { landing, until: now + ttl });
  return landing;
}
