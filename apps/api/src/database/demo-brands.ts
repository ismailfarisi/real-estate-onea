/**
 * The brokerages the demo data can be made for. "larkmoor" is an invented one with a neutral look, for
 * showing the product to anyone; "onea" is the sample the first client saw.
 */
import type { Branding, TenantSettingsPatch } from '@re/shared';

export interface DemoBrand {
  name: string;
  profile: Record<string, string>;
  branding: Branding;
  hero: { title: string; excerpt: string };
  about: { title: string; excerpt: string; body: string; data?: Record<string, unknown> };
  /** Settings that differ from the defaults. */
  settings?: TenantSettingsPatch;
}

export const DEMO_BRANDS = {
  larkmoor: {
    name: 'Larkmoor Homes',
    profile: {
      tagline: 'Find a home that fits your life in Dubai',
      descriptor: 'Homes to buy and rent in Dubai',
      promise: 'Clear prices, real permits, one person to call',
      phone: '+971 4 000 0000',
      email: 'hello@example.com',
      address: 'Example Tower, Business Bay, Dubai',
      whatsapp: '+971 50 000 0000',
      reraOrn: '',
      legalName: 'Larkmoor Example Real Estate LLC',
      tradeLicence: 'DEMO-000000',
      registeredAddress: 'Example Tower, Business Bay, Dubai',
      privacyEmail: 'privacy@example.com',
      retention: 'two years',
    },
    branding: {
      theme: 'harbour',
      notice: 'Demonstration site: the company, people, homes and prices are invented.',
      hideFromSearch: true,
      languages: ['ar'],
    },
    // The assistant answers by itself here, so the demo can be tried without anyone approving replies.
    settings: { listings: { handoverFilter: true }, assistant: { enabled: true, mode: 'auto' }, investors: { enabled: true }, voice: { enabled: true } },
    hero: { title: 'Find a home that fits your life in Dubai', excerpt: 'Search homes to buy and rent, compare new projects, and book a viewing with someone who knows the area.' },
    about: {
      title: 'About Larkmoor Homes',
      excerpt: 'An invented brokerage, used to show how this website works.',
      body: 'Larkmoor Homes is a made-up company. Its team, listings and reviews are sample data, so you can see how the website and the office system behave with real-looking content.\n\n## What the team does\nWe help people buy, rent, sell and let homes across Dubai, and we explain new projects before anyone signs.\n\n## Where we work\nDubai Marina, Palm Jumeirah, JBR, Downtown, Business Bay, Dubai Hills Estate and Jumeirah Village Circle.',
    },
  },
  onea: {
    // The public name, lines and office address come from oneaproperties.com. Phone, email, WhatsApp
    // and the RERA ORN are placeholders until ONEA confirms them.
    name: 'ONEA Properties',
    profile: {
      tagline: 'The Art Of The Right Move.',
      descriptor: 'Dubai Real Estate Advisory',
      promise: 'Above Expectations, Beyond Transactions.',
      phone: '+971 4 000 0000',
      email: 'hello@example.com',
      address: 'Bay Square Building 1, Level 8, Office 804, Business Bay, Dubai',
      whatsapp: '+971 50 000 0000',
      reraOrn: '',
    },
    branding: {},
    hero: { title: 'The Art Of The Right Move.', excerpt: 'Dubai real estate advisory for buying, selling, renting and off-plan.' },
    about: {
      title: 'About ONEA',
      excerpt: 'Dubai real estate advisory: honest advice, the client first, full transparency, selective by design.',
      // ONEA's website doesn't publish its founding story, founders or figures. These lines stay
      // marked as placeholders until ONEA supplies the real text.
      body: '[Placeholder: ONEA to supply] When and why ONEA was founded, and by whom.\n\n## How we work\nWe advise first and sell second. Every move starts with a consultation, becomes a clear strategy, and is closed through to registration with the Dubai Land Department.\n\n## What we believe\nHonest advice. The client first. Full transparency. Selective by design.\n\n## Our team\n[Placeholder: ONEA to confirm] The number of advisors and the languages they speak.',
      data: { placeholders: ['founding', 'founders', 'figures'] },
    },
  },
} satisfies Record<string, DemoBrand>;
export type DemoBrandName = keyof typeof DEMO_BRANDS;
