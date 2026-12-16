import 'server-only';
import { cache } from 'react';
import type { VisitorPage } from '@/components/landing/types';
import { pub } from './api';
import type { PublicTracking } from './tracking';

export type { VisitorContent, VisitorPage } from '@/components/landing/types';

/** tracking: the brokerage's pixels and cookie banner, or null when the page turns them off. */
type HostAnswer = { host: string; available: false } | { host: string; available: true; primaryHost: string | null; page: VisitorPage; tracking: PublicTracking | null };

/** The live page for a domain (re-read at most once a minute), or null when the domain isn't a landing domain. */
export const landingFor = cache((host: string) => pub<HostAnswer>(`/landing/host/${encodeURIComponent(host)}`));

/** The draft behind an admin's preview link. Never cached. */
export const landingPreview = cache((token: string) => pub<{ page: VisitorPage; tracking: null }>('/landing/preview', { token }, { fresh: true }));

/** Host names arrive URL-encoded in the route; anything odd is refused before it reaches the API. */
export function hostParam(raw: string): string | null {
  const h = decodeURIComponent(raw).toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : null;
}
