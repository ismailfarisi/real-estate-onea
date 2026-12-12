/**
 * Error alerts to a chat webhook (Slack incoming webhook, Discord webhook, or anything that
 * takes a JSON body with "text" or "content"). Used by the API, the website and the admin panel.
 *
 * - No webhook set: does nothing.
 * - The same problem (same key) is sent at most once per `dedupeMs` (10 minutes by default);
 *   the next alert says how many were held back in between.
 * - Never throws and never waits longer than the sender allows, so a broken webhook can't break a page.
 * - Messages are cut to 1,500 characters and lose any "params:" part, so lead details in a failed
 *   database query don't end up in the chat.
 */

export interface AlertOptions {
  url?: string;
  /** "production", "staging"… shown in front of every alert. */
  env?: string;
  /** "api", "website", "admin". */
  source: string;
  dedupeMs?: number;
  /** Posts the JSON body to the webhook. */
  send: (url: string, body: string) => Promise<unknown>;
  now?: () => number;
}

export interface Alerter {
  readonly enabled: boolean;
  /** Resolves true when an alert was sent, false when held back, off, or the webhook failed. */
  notify(key: string, message: string): Promise<boolean>;
}

export const ALERT_DEDUPE_MS = 10 * 60_000;
const MAX_KEYS = 500;
const MAX_LENGTH = 1500;

/** "GET /listings/3f2a…/media/7" → "GET /listings/:id/media/:id", so one broken route is one alert. */
export function routeKey(method: string, path: string): string {
  const clean = path
    .split('?')[0]
    .split('/')
    .map((part) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(part) || /^\d+$/.test(part) ? ':id' : part))
    .join('/');
  return `${method.toUpperCase()} ${clean}`;
}

export function cleanMessage(message: string): string {
  const cut = message.split(/\n\s*params:/i)[0].trim();
  return cut.length > MAX_LENGTH ? `${cut.slice(0, MAX_LENGTH - 1)}…` : cut;
}

export function createAlerter(o: AlertOptions): Alerter {
  const url = (o.url ?? '').trim();
  const enabled = /^https?:\/\//i.test(url);
  const dedupeMs = o.dedupeMs ?? ALERT_DEDUPE_MS;
  const now = o.now ?? (() => Date.now());
  const seen = new Map<string, { at: number; held: number }>();

  return {
    enabled,
    async notify(key, message) {
      if (!enabled) return false;
      const t = now();
      const last = seen.get(key);
      if (last && t - last.at < dedupeMs) {
        last.held += 1;
        return false;
      }
      if (!last && seen.size >= MAX_KEYS) seen.delete(seen.keys().next().value as string);
      const held = last?.held ?? 0;
      seen.set(key, { at: t, held: 0 });
      const prefix = `[${o.env || 'production'} · ${o.source}]`;
      const more = held ? `\n(${held} more like this since the last alert)` : '';
      const text = `${prefix} ${cleanMessage(message)}${more}`;
      try {
        await o.send(url, JSON.stringify({ text, content: text }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
