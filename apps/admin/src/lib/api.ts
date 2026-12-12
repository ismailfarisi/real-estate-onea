import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export const TOKEN_COOKIE = 're_token';
const API_URL = process.env.API_URL ?? 'http://localhost:4000';
/** How long a screen waits for the API before showing an error, so a stuck call can't hang the panel. */
const TIMEOUT_MS = Number(process.env.API_TIMEOUT_MS ?? 20000);

/** JSON, or null when a proxy or crash answered with something else (an HTML error page). */
function parse(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Problems per field, e.g. { price: "price must not be greater than …" }, when the API names them. */
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

function fieldsFrom(body: unknown): Record<string, string> {
  if (!body || typeof body !== 'object' || !('errors' in body) || !Array.isArray((body as { errors: unknown }).errors)) return {};
  const out: Record<string, string> = {};
  for (const e of (body as { errors: { field?: unknown; messages?: unknown }[] }).errors) {
    if (typeof e.field === 'string' && Array.isArray(e.messages)) out[e.field] = e.messages.map(String).join(', ');
  }
  return out;
}

function messageFrom(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'message' in body) {
    const m = (body as { message: unknown }).message;
    if (Array.isArray(m)) return m.join('. ');
    if (typeof m === 'string') return m;
  }
  return `The server answered ${status}`;
}

/**
 * Calls the API as the signed-in user. Runs on the server only, so the token
 * never reaches the browser. A 401 sends the user back to the sign-in page.
 */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string | number | undefined>; timeoutMs?: number } = {}): Promise<T> {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  if (!token) redirect('/login');
  const url = new URL(path, API_URL);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  const res = await fetch(url, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${token}`, ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(init.timeoutMs ?? TIMEOUT_MS),
  });
  if (res.status === 401) redirect('/login?expired=1');
  const body = parse(await res.text());
  if (!res.ok) throw new ApiError(res.status, messageFrom(body, res.status), fieldsFrom(body));
  return body as T;
}

/** Sign in without a token. Used by the login action only. */
export async function login(tenant: string, email: string, password: string, forwardedFor?: string) {
  const res = await fetch(new URL('/auth/login', API_URL), {
    method: 'POST',
    // The person's own address, so the sign-in limit counts each person, not this server.
    headers: { 'content-type': 'application/json', ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({ tenant, email, password }),
    cache: 'no-store',
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, messageFrom(body, res.status));
  return body as { token: string; user: { tenantName: string } };
}
