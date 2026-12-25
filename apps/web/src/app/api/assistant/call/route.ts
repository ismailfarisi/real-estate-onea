import type { NextRequest } from 'next/server';
import { isLang } from '@re/shared';
import { assistant } from '@/lib/assistant';

export const dynamic = 'force-dynamic';

/** Starts a call: answers a key to one room, for this visitor's microphone, good for a few minutes. */
export async function POST(req: NextRequest) {
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  if (!req.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'down' }, 400);
  const body = (await req.json().catch(() => null)) as { lang?: unknown; listing?: unknown } | null;
  try {
    const res = await assistant('/calls', { body: { ...(isLang(body?.lang) ? { lang: body.lang } : {}), ...(typeof body?.listing === 'string' && /^[a-z0-9-]{1,220}$/.test(body.listing) ? { listing: body.listing } : {}) } });
    if (!res.ok) return json({ error: res.status === 429 ? 'busy' : 'down' }, res.status === 429 ? 429 : 502);
    const { url, token } = (await res.json()) as { url: string; token: string };
    return json({ url, token });
  } catch {
    return json({ error: 'down' }, 502);
  }
}
