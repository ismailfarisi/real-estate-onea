import 'server-only';
import { headers } from 'next/headers';
import type { Needs } from '@re/shared';
import { API_URL, TENANT } from './api';

/** The visitor's key to their own chat. The page's scripts never see it. */
export const CHAT_COOKIE = 're-chat';
export const CHAT_COOKIE_DAYS = 30;

export interface ChatHome {
  id: string; slug: string; reference: string; title: string; purpose: 'sale' | 'rent' | 'off_plan'; live: boolean; price: string | null; priceWas?: string | null; rentFrequency: string | null;
  bedrooms: number | null; bathrooms: number | null; sizeSqft: number | null; areaName: string | null; image: string | null; why: string[]; but: string[];
}
export interface ChatMessage { n: number; from: 'visitor' | 'assistant' | 'staff'; name: string | null; text: string; at: string; homes: ChatHome[]; choices: string[] }
export interface ChatView { state: 'assistant' | 'staff' | 'closed'; waiting: boolean; lead: boolean; messages: ChatMessage[] }
export interface Found { understood: boolean; by: 'ai' | 'rules'; needs: Needs; /** Taken from the budget when they didn't say whether to buy or rent. */ assumed: 'buy' | 'rent' | null; says: string | null; exactTotal: number; homes: ChatHome[] }

/** A model can take a while to answer, longer than a page read is allowed. */
const TIMEOUT_MS = 90_000;

/** Calls the assistant for this visitor. Their address goes along, so limits count each person and not the website. */
export async function assistant(path: string, init: { method?: 'GET' | 'POST'; body?: unknown; token?: string } = {}): Promise<Response> {
  const h = await headers();
  const forwarded = h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? undefined;
  return fetch(new URL(`/public/${TENANT}/assistant${path}`, API_URL), {
    method: init.method ?? 'POST',
    headers: { ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(forwarded ? { 'x-forwarded-for': forwarded } : {}), ...(init.token ? { 'x-chat-token': init.token } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}
