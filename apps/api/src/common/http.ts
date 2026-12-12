import { Injectable, Logger, type ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

type Req = { method: string; originalUrl?: string; url: string; headers: Record<string, string | string[] | undefined>; requestId?: string };
type Res = { statusCode: number; setHeader: (k: string, v: string) => void; removeHeader: (k: string) => void; on: (e: 'finish', cb: () => void) => void };

const REQUEST_ID = /^[A-Za-z0-9._:-]{8,100}$/;

/**
 * Every response: a request id (kept from the caller when it sent a sensible one, so the website,
 * admin panel and API logs can be matched up), the usual safety headers for a JSON API, and one
 * log line per request with its status and time.
 */
export function httpBasics(opts: { log?: boolean } = {}) {
  const log = new Logger('HTTP');
  return (req: Req, res: Res, next: () => void) => {
    const given = req.headers['x-request-id'];
    const id = typeof given === 'string' && REQUEST_ID.test(given) ? given : randomUUID();
    req.requestId = id;
    res.setHeader('x-request-id', id);
    res.removeHeader('x-powered-by');
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('x-frame-options', 'DENY');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('cross-origin-resource-policy', 'same-site');
    if (process.env.NODE_ENV === 'production') res.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
    if (opts.log) {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        // Path only: query strings can hold search terms and are not needed to trace a request.
        const path = (req.originalUrl ?? req.url).split('?')[0];
        const line = JSON.stringify({ id, method: req.method, path, status: res.statusCode, ms: Math.round(ms) });
        if (res.statusCode >= 500) log.error(line);
        else if (ms > 1000) log.warn(line);
        else log.log(line);
      });
    }
    next();
  };
}

function sameSecret(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Rate limits per person. Signed-in staff are counted by their sign-in, not their address: the admin
 * panel's server calls the API for everyone from one address, so counting by address would let a
 * busy office of agents use up a single allowance. Visitors are counted by address.
 *
 * The website's own server renders pages for every visitor from one address,
 * so without this it would share one visitor's allowance and start getting "too many requests" under
 * normal traffic. When it sends the shared SITE_API_KEY, its page reads are not limited.
 * Enquiry forms still are: the website forwards each visitor's address for those.
 */
@Injectable()
export class SiteAwareThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, any>): Promise<string> {
    const auth = (req as Req).headers.authorization;
    // A hash of the token, so the limiter never stores the token itself. A made-up token gets its own
    // count but is refused by the sign-in check straight after.
    if (typeof auth === 'string' && auth.startsWith('Bearer ') && auth.length > 20) return `token:${createHash('sha256').update(auth.slice(7)).digest('hex').slice(0, 32)}`;
    return super.getTracker(req);
  }

  protected override async shouldSkip(ctx: ExecutionContext): Promise<boolean> {
    const key = config.siteApiKey;
    if (!key) return false;
    const req = ctx.switchToHttp().getRequest<Req>();
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const given = req.headers['x-site-key'];
    return typeof given === 'string' && sameSecret(given, key);
  }
}
