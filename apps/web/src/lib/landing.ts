import 'server-only';
import { cache } from 'react';
import type { LandingContent } from '@re/shared';
import { pub } from './api';

/** A page as visitors get it: no enquiry address, no lead routing, no hidden sections. */
export type VisitorContent = Omit<LandingContent, 'enquiryEmail' | 'leads'>;
export interface VisitorPage { id: string; name: string; publishedAt: string | null; content: VisitorContent }

type HostAnswer = { host: string; available: false } | { host: string; available: true; primaryHost: string | null; page: VisitorPage };

/** The live page for a domain (re-read at most once a minute), or null when the domain isn't a landing domain. */
export const landingFor = cache((host: string) => pub<HostAnswer>(`/landing/host/${encodeURIComponent(host)}`));

/** The draft behind an admin's preview link. Never cached. */
export const landingPreview = cache((token: string) => pub<{ page: VisitorPage }>('/landing/preview', { token }, { fresh: true }));

/** Host names arrive URL-encoded in the route; anything odd is refused before it reaches the API. */
export function hostParam(raw: string): string | null {
  const h = decodeURIComponent(raw).toLowerCase();
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : null;
}
