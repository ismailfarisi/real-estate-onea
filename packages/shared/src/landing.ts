/**
 * Landing pages: one-page sites, each on its own domain or subdomain, built from a fixed library of
 * section types and edited in the admin panel. Shared by the API (validation), the admin panel (the
 * editor) and the website (rendering), so the three always agree on what a section holds.
 */

/** The section library. Adding a type means adding its fields here, its check in the API and its look on the website. */
export const LANDING_SECTION_TYPES = ['hero', 'highlights', 'about', 'gallery', 'video', 'payment_plan', 'amenities', 'map', 'faq', 'enquiry'] as const;
export type LandingSectionType = (typeof LANDING_SECTION_TYPES)[number];

export const LANDING_SECTION_INFO: Record<LandingSectionType, { label: string; help: string }> = {
  hero: { label: 'Hero banner', help: 'The big opening: headline, a line under it, a photo or video behind it, and a button.' },
  highlights: { label: 'Highlights', help: 'Key facts in large type, like the starting price, handover date or payment plan.' },
  about: { label: 'About', help: 'A heading, a few paragraphs and a photo beside them.' },
  gallery: { label: 'Image gallery', help: 'Photos people can swipe through or open full size.' },
  video: { label: 'Video', help: 'A YouTube or Vimeo link, or an uploaded MP4.' },
  payment_plan: { label: 'Payment plan', help: 'Each instalment with its share and when it is due. The shares must add up to 100%.' },
  amenities: { label: 'Amenities', help: 'A list of features, like pool, gym or kids’ play area.' },
  map: { label: 'Location map', help: 'A map with a pin, the address, and nearby places with travel times.' },
  faq: { label: 'FAQ', help: 'Questions and answers that open one at a time.' },
  enquiry: { label: 'Enquiry form', help: 'A form for name, phone and email, with call and WhatsApp buttons. Enquiries become leads.' },
};

/** Fonts a landing page can use. The website loads each one only when a page asks for it. */
export const LANDING_FONTS = ['jakarta', 'inter', 'montserrat', 'playfair', 'cormorant', 'lora'] as const;
export type LandingFont = (typeof LANDING_FONTS)[number];
export const LANDING_FONT_LABELS: Record<LandingFont, string> = {
  jakarta: 'Plus Jakarta Sans (clean, modern)',
  inter: 'Inter (neutral)',
  montserrat: 'Montserrat (geometric, bold)',
  playfair: 'Playfair Display (elegant serif)',
  cormorant: 'Cormorant Garamond (luxury serif)',
  lora: 'Lora (warm serif)',
};

export const LANDING_LIMITS = {
  sections: 30,
  heading: 120,
  subheading: 300,
  body: 5000,
  buttonLabel: 40,
  galleryImages: 30,
  caption: 160,
  highlights: 8,
  highlightText: 60,
  amenities: 40,
  amenity: 80,
  faq: 30,
  question: 200,
  answer: 2000,
  nearby: 10,
  domainsPerPage: 10,
  name: 160,
} as const;

export const HEX_COLOR_PATTERN = '#[0-9a-fA-F]{6}';
/** A section's own id inside its page, so the editor can move it around: 6 to 24 letters and digits. */
export const SECTION_ID_PATTERN = '[a-z0-9]{6,24}';

export type HeroAction = 'enquiry' | 'whatsapp' | 'call' | 'link';
export const HERO_ACTIONS: HeroAction[] = ['enquiry', 'whatsapp', 'call', 'link'];

export interface HeroData { heading: string; subheading?: string; image?: string; video?: string; buttonLabel?: string; buttonAction?: HeroAction; buttonLink?: string }
export interface HighlightsData { heading?: string; items: { value: string; label: string }[] }
export interface AboutData { heading?: string; body: string; image?: string; imageSide?: 'left' | 'right' }
export interface GalleryData { heading?: string; images: { url: string; caption?: string }[] }
export interface VideoData { heading?: string; url: string; text?: string }
export interface PaymentPlanData { heading?: string; text?: string; steps: { label: string; percent: number; milestone?: string }[] }
export interface AmenitiesData { heading?: string; items: string[] }
export interface MapData { heading?: string; latitude: number; longitude: number; zoom?: number; address?: string; nearby?: { place: string; time: string }[] }
export interface FaqData { heading?: string; items: { question: string; answer: string }[] }
export interface EnquiryData { heading?: string; text?: string; buttonLabel?: string; showCall?: boolean; showWhatsapp?: boolean }

export interface LandingSectionDataMap {
  hero: HeroData; highlights: HighlightsData; about: AboutData; gallery: GalleryData; video: VideoData;
  payment_plan: PaymentPlanData; amenities: AmenitiesData; map: MapData; faq: FaqData; enquiry: EnquiryData;
}

export type LandingSection = { [T in LandingSectionType]: { id: string; type: T; hidden?: boolean; data: LandingSectionDataMap[T] } }[LandingSectionType];

export interface LandingBranding {
  /** Shown in the page's header and as the browser tab's site name. */
  siteName?: string;
  logo?: string;
  /** Buttons, links and accents. */
  primaryColor?: string;
  /** The page's background and text. */
  backgroundColor?: string;
  textColor?: string;
  font?: LandingFont;
  /** Shown in the header and used by call and WhatsApp buttons; the brokerage's own are used when left out. */
  phone?: string;
  whatsapp?: string;
}

export interface LandingSeo { title?: string; description?: string; image?: string; noindex?: boolean }

export interface LandingContent {
  branding: LandingBranding;
  seo: LandingSeo;
  /** Where this page's enquiries are emailed, besides becoming leads. */
  enquiryEmail?: string;
  /** How this page's enquiries are routed: what people are after, and the area whose team gets them. */
  leads?: { purpose?: 'sale' | 'rent' | 'off_plan'; areaSlug?: string };
  sections: LandingSection[];
}

export const DEFAULT_BRANDING: Required<Pick<LandingBranding, 'primaryColor' | 'backgroundColor' | 'textColor' | 'font'>> = {
  primaryColor: '#111111',
  backgroundColor: '#ffffff',
  textColor: '#141414',
  font: 'jakarta',
};

/** A fresh section's starting text, so a new section shows something to edit straight away. */
export function starterSection(type: LandingSectionType, id: string): LandingSection {
  switch (type) {
    case 'hero': return { id, type, data: { heading: 'Your headline here', subheading: 'One line on why this project is worth a look.', buttonLabel: 'Register your interest', buttonAction: 'enquiry' } };
    case 'highlights': return { id, type, data: { items: [{ value: 'AED 1.2M', label: 'Starting price' }, { value: 'Q4 2028', label: 'Handover' }, { value: '60/40', label: 'Payment plan' }] } };
    case 'about': return { id, type, data: { heading: 'About the project', body: 'Tell people what makes this place special.', imageSide: 'right' } };
    case 'gallery': return { id, type, data: { heading: 'Gallery', images: [] } };
    case 'video': return { id, type, data: { heading: 'Take the tour', url: '' } };
    case 'payment_plan': return { id, type, data: { heading: 'Payment plan', steps: [{ label: 'Down payment', percent: 20, milestone: 'On booking' }, { label: 'During construction', percent: 40 }, { label: 'On handover', percent: 40 }] } };
    case 'amenities': return { id, type, data: { heading: 'Amenities', items: ['Swimming pool', 'Gym', 'Kids’ play area'] } };
    case 'map': return { id, type, data: { heading: 'Location', latitude: 25.2048, longitude: 55.2708, zoom: 14, nearby: [] } };
    case 'faq': return { id, type, data: { heading: 'Questions', items: [{ question: 'When is handover?', answer: 'Write the answer here.' }] } };
    case 'enquiry': return { id, type, data: { heading: 'Register your interest', text: 'Leave your details and an advisor will call you back.', buttonLabel: 'Send', showCall: true, showWhatsapp: true } };
  }
}

/** A new page: the usual opening sections, ready to fill in. */
export function starterContent(makeId: () => string): LandingContent {
  return {
    branding: { ...DEFAULT_BRANDING },
    seo: {},
    sections: (['hero', 'highlights', 'about', 'enquiry'] as const).map((t) => starterSection(t, makeId())),
  };
}

// ─── Domains ────────────────────────────────────────────────────────────────

export const DOMAIN_STATUSES = ['pending', 'active', 'failed'] as const;
export type DomainStatus = (typeof DOMAIN_STATUSES)[number];

/** A DNS record the domain's owner sets, as the admin panel shows it. */
export interface DnsRecord { type: 'A' | 'CNAME' | 'TXT'; name: string; value: string; note?: string }

/** Two-part endings where the registrable name has three parts (example.co.uk). Enough for the Gulf and common cases. */
const TWO_PART_SUFFIXES = new Set(['co.uk', 'org.uk', 'com.ae', 'co.ae', 'net.ae', 'org.ae', 'com.sa', 'com.qa', 'com.kw', 'com.bh', 'com.om', 'co.in', 'com.au', 'co.za', 'com.tr', 'com.eg']);

/**
 * A domain as typed (with or without https://, a path, a port or capitals) reduced to its host name,
 * or null when it isn't a public domain name. "*.example.com" is kept as a wildcard. IP addresses,
 * single-word names (localhost, api) and internal endings are refused.
 */
export function normalizeHostname(input: string): string | null {
  let h = input.trim().toLowerCase();
  h = h.replace(/^[a-z]+:\/\//, '').split(/[/?#]/)[0].replace(/:\d+$/, '').replace(/\.$/, '');
  if (!h || h.length > 253) return null;
  const wildcard = h.startsWith('*.');
  const labels = (wildcard ? h.slice(2) : h).split('.');
  if (labels.length < 2) return null;
  if (!labels.every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return null;
  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(tld)) return null;
  if (['local', 'localhost', 'internal', 'test', 'invalid', 'example', 'lan', 'home', 'corp', 'arpa'].includes(tld)) return null;
  // A wildcard needs a domain of its own under it: *.example.com, never *.co.uk.
  if (wildcard && TWO_PART_SUFFIXES.has(labels.join('.'))) return null;
  return h;
}

export const isWildcardHost = (h: string) => h.startsWith('*.');

/** The wildcard that would cover this host: offplan.example.com → *.example.com. */
export function wildcardFor(host: string): string | null {
  const parts = host.split('.');
  return parts.length > 2 ? `*.${parts.slice(1).join('.')}` : null;
}

/** True for a domain's bare name (example.com, example.co.uk), which can't take an ordinary CNAME record. */
export function isApexHost(host: string): boolean {
  if (isWildcardHost(host)) return false;
  const parts = host.split('.');
  if (parts.length === 2) return true;
  return parts.length === 3 && TWO_PART_SUFFIXES.has(parts.slice(1).join('.'));
}
