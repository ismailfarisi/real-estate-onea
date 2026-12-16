import type { LandingContent } from '@re/shared';
import type { AgentCard, Card } from '@/lib/api';

/** A page as visitors get it: no enquiry address, lead routing or tracking switch, no hidden sections, no brochure files. */
export type VisitorContent = Omit<LandingContent, 'enquiryEmail' | 'leads' | 'tracking'>;
export interface VisitorPage { id: string; name: string; publishedAt: string | null; content: VisitorContent }

/** What some sections show from the CRM: listings by section id, the advisors, and the main website's address for links. */
export interface LandingExtras { listings: Record<string, Card[]>; agents: AgentCard[]; siteUrl: string }
export interface LandingMapSettings { tileUrl: string; attribution: string }

export const NO_EXTRAS: LandingExtras = { listings: {}, agents: [], siteUrl: '' };
