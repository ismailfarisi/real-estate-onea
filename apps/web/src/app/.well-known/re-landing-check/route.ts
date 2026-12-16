import { pub } from '@/lib/api';
import { requestHost } from '@/lib/landing-hosts';

export const dynamic = 'force-dynamic';

/**
 * The address the admin panel's "Check" opens on a new landing domain. It answers with that domain's
 * own token, which only this system knows, so a match proves the domain reaches this server.
 */
export async function GET(req: Request) {
  const host = requestHost(req.headers);
  const r = host ? await pub<{ token: string }>(`/landing/check/${encodeURIComponent(host)}`, {}, { fresh: true }).catch(() => null) : null;
  if (!r) return new Response('Unknown domain', { status: 404, headers: { 'cache-control': 'no-store' } });
  return new Response(r.token, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
