import type { Instrumentation } from 'next';
import { createAlerter, routeKey } from '@re/shared';

/**
 * Server errors on the website post to ALERT_WEBHOOK_URL (when set), at most one per page every
 * 10 minutes. The visitor still sees the normal error page.
 */
const alerter = createAlerter({
  url: process.env.ALERT_WEBHOOK_URL,
  env: process.env.ALERT_ENV,
  source: 'website',
  send: async (url, body) => {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`webhook ${res.status}`);
  },
});

export function register() {}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const e = err as Error & { digest?: string };
  const path = request.path.split('?')[0];
  await alerter.notify(
    routeKey(request.method, context.routePath),
    `${request.method} ${path} failed (${context.routeType}). ${e.name}: ${e.message}${e.digest ? ` (reference ${e.digest})` : ''}`,
  );
};
