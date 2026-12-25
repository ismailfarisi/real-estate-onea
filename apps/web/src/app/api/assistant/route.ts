import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { CHAT_MAX_TEXT, cleanTracking, isLang } from '@re/shared';
import { assistant, CHAT_COOKIE, CHAT_COOKIE_DAYS, type ChatView } from '@/lib/assistant';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
/** What the chat window needs to know about a refusal; the words are its own, in the visitor's language. */
const refuse = (status: number) => json({ error: status === 429 ? 'busy' : status === 400 ? 'message' : status === 404 ? 'ended' : 'down' }, status === 429 || status === 400 || status === 404 ? status : 502);

/** Reads the visitor's chat: all of it, or what is new since a message. */
export async function GET(req: NextRequest) {
  const token = (await cookies()).get(CHAT_COOKIE)?.value;
  if (!token) return json({ chat: null });
  const after = Number(req.nextUrl.searchParams.get('after')) || 0;
  try {
    const res = await assistant(`/chats/messages${after > 0 ? `?after=${Math.floor(after)}` : ''}`, { method: 'GET', token });
    if (res.status === 404) return json({ chat: null });
    if (!res.ok) return refuse(res.status);
    return json({ chat: (await res.json()) as ChatView });
  } catch {
    return refuse(502);
  }
}

/** Sends a message. The first one starts the chat and leaves its key in a cookie scripts can't read. */
export async function POST(req: NextRequest) {
  // Only this site's own pages: a form on another site can't send JSON here with the visitor's cookie.
  if (!req.headers.get('content-type')?.startsWith('application/json')) return refuse(400);
  const body = (await req.json().catch(() => null)) as { text?: unknown; lang?: unknown; listing?: unknown; tracking?: unknown; after?: unknown } | null;
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > CHAT_MAX_TEXT) return refuse(400);
  const jar = await cookies();
  const token = jar.get(CHAT_COOKIE)?.value;
  try {
    if (token) {
      const after = Number(body?.after) || 0;
      const res = await assistant(`/chats/messages${after > 0 ? `?after=${Math.floor(after)}` : ''}`, { body: { text }, token });
      if (res.ok) return json({ chat: (await res.json()) as ChatView });
      if (res.status !== 404) return refuse(res.status);
    }
    const start = { text, ...(isLang(body?.lang) ? { lang: body.lang } : {}), ...(typeof body?.listing === 'string' && /^[a-z0-9-]{1,220}$/.test(body.listing) ? { listing: body.listing } : {}) };
    const ip = (req.headers.get('x-forwarded-for') ?? req.headers.get('x-real-ip') ?? '').split(',')[0].trim();
    const tracking = cleanTracking({ ...((body?.tracking as object | undefined) ?? {}), ip: ip || undefined, userAgent: req.headers.get('user-agent') ?? undefined });
    let res = await assistant('/chats', { body: { ...start, ...(Object.keys(tracking).length ? { tracking } : {}) } });
    if (res.status === 400) res = await assistant('/chats', { body: start });
    if (!res.ok) return refuse(res.status);
    const { token: key, ...chat } = (await res.json()) as ChatView & { token: string };
    jar.set(CHAT_COOKIE, key, { httpOnly: true, sameSite: 'lax', secure: req.headers.get('x-forwarded-proto') === 'https' || req.nextUrl.protocol === 'https:', path: '/', maxAge: CHAT_COOKIE_DAYS * 86_400 });
    return json({ chat, started: true });
  } catch {
    return refuse(502);
  }
}

/** "Start again": forgets the chat on this device. The brokerage keeps its copy. */
export async function DELETE() {
  (await cookies()).delete(CHAT_COOKIE);
  return json({ ok: true });
}
