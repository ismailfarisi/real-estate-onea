import { ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { createAlerter, routeKey, type Alerter } from '@re/shared';

let alerter: Alerter | undefined;

/** The API's alert sender, set from ALERT_WEBHOOK_URL and ALERT_ENV the first time it's needed. */
export function alerts(): Alerter {
  alerter ??= createAlerter({
    url: process.env.ALERT_WEBHOOK_URL,
    env: process.env.ALERT_ENV,
    source: 'api',
    send: async (url, body) => {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`webhook ${res.status}`);
    },
  });
  return alerter;
}

/** For tests: forget the sender so the next call reads the settings again. */
export function resetAlerts() {
  alerter = undefined;
}

const DB_DOWN_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET', '57P01', '57P02', '57P03', '08000', '08001', '08003', '08006']);

/** True when an error (or what caused it) means the database can't be reached, as opposed to a bad query. */
export function databaseUnreachable(err: unknown): boolean {
  for (let e = err as { code?: string; message?: string; cause?: unknown } | undefined, i = 0; e && i < 5; e = e.cause as typeof e, i++) {
    if (e.code && DB_DOWN_CODES.has(e.code)) return true;
    if (/timeout exceeded when trying to connect|Connection terminated|connect ECONNREFUSED/i.test(e.message ?? '')) return true;
  }
  return false;
}

type Req = { method: string; originalUrl?: string; url: string; route?: { path?: string }; requestId?: string };

/**
 * Sends an alert for every server error (500s), at most one per route every 10 minutes, then
 * answers exactly as Nest normally would. 4xx answers (bad input, no access) never alert.
 */
@Catch()
export class AlertingExceptionFilter extends BaseExceptionFilter {
  private readonly log = new Logger('Alerts');

  override catch(exception: unknown, host: ArgumentsHost) {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500 && host.getType() === 'http') {
      const req = host.switchToHttp().getRequest<Req>();
      const path = (req.originalUrl ?? req.url).split('?')[0];
      const what = exception instanceof Error ? `${exception.name}: ${exception.message}` : String(exception);
      // A database outage fails every page at once: one alert for it, not one per page.
      const [key, message] = databaseUnreachable(exception)
        ? ['database:unreachable', `The database isn't answering, so pages that need it fail (first seen on ${req.method} ${path}, request ${req.requestId ?? 'unknown'}).`]
        : [routeKey(req.method, req.route?.path ?? path), `${req.method} ${path} answered ${status}. ${what} (request ${req.requestId ?? 'unknown'})`];
      alerts()
        .notify(key, message)
        .catch((e: Error) => this.log.warn(`alert not sent: ${e.message}`));
    }
    super.catch(exception, host);
  }
}
