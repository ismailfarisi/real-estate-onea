import 'server-only';
import type { LandingSection } from '@re/shared';
import type { LandingExtras, VisitorContent } from '@/components/landing/types';
import { pub, type AgentCard, type Card } from './api';

/** Everything a page's Listings and Team sections show, read from the CRM like the main website does. */
export async function loadExtras(content: VisitorContent): Promise<LandingExtras> {
  const sections: LandingSection[] = [...content.sections, ...(content.pages ?? []).flatMap((p) => p.sections)];
  const listings: LandingExtras['listings'] = {};
  await Promise.all(
    sections.map(async (s) => {
      if (s.type !== 'listings') return;
      const r = await pub<{ items: Card[] }>('/listings', { purpose: s.data.purpose, area: s.data.areaSlug ? [s.data.areaSlug] : undefined, pageSize: s.data.limit ?? 6, sort: 'newest' });
      listings[s.id] = r?.items ?? [];
    }),
  );
  const agents = sections.some((s) => s.type === 'team') ? ((await pub<AgentCard[]>('/agents')) ?? []) : [];
  return { listings, agents, siteUrl: (process.env.SITE_URL ?? '').replace(/\/$/, '') };
}
