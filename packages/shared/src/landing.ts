/**
 * Landing pages: one-page sites, each on its own domain or subdomain, built from a fixed library of
 * section types and edited in the admin panel. Shared by the API (validation), the admin panel (the
 * editor) and the website (rendering), so the three always agree on what a section holds.
 */

/** The section library. Adding a type means adding its fields here, its check in the API and its look on the website. */
export const LANDING_SECTION_TYPES = [
  'hero', 'highlights', 'about', 'gallery', 'video', 'payment_plan', 'amenities', 'map', 'faq', 'enquiry',
  'testimonials', 'cta', 'floor_plans', 'listings', 'brochure', 'countdown', 'text', 'logos', 'team', 'units', 'features', 'developer',
] as const;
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
  testimonials: { label: 'Testimonials', help: 'What buyers and owners say, with their name and an optional photo.' },
  cta: { label: 'Call to action', help: 'A bold band with a headline and one button, to push people to act.' },
  floor_plans: { label: 'Floor plans', help: 'Each unit type with its size, price and plan drawing.' },
  listings: { label: 'Listings', help: 'Live listings from your CRM, picked by sale, rent or off-plan and area. Always up to date.' },
  brochure: { label: 'Brochure download', help: 'A PDF people get after leaving their details. Each download becomes a lead.' },
  countdown: { label: 'Countdown', help: 'A timer to a launch or the end of an offer.' },
  text: { label: 'Text', help: 'A heading and paragraphs. Lines starting with "- " become a list.' },
  logos: { label: 'Logos', help: 'Developer, partner or award logos in a row.' },
  team: { label: 'Team', help: 'Advisors from your team, with their photo and languages.' },
  units: { label: 'Unit types and prices', help: 'A table of what is for sale: each type with its size and starting price, and a button to ask about it.' },
  features: { label: 'Reasons to buy', help: 'Cards with an icon or photo, a title and a line: why invest, the lifestyle, the views.' },
  developer: { label: 'Developer', help: 'Who is building it: their logo, story and track record in figures.' },
};

/** How a section's background looks. "default" is the type's usual one, "plain" the page's own colour. "image" puts a photo behind it with a dark overlay. */
export const LANDING_BACKGROUNDS = ['default', 'plain', 'alt', 'primary', 'dark', 'image'] as const;
export type LandingBackground = (typeof LANDING_BACKGROUNDS)[number];
export const LANDING_SPACINGS = ['compact', 'normal', 'roomy'] as const;
export type LandingSpacing = (typeof LANDING_SPACINGS)[number];
export const LANDING_ALIGNS = ['left', 'center'] as const;
export type LandingAlign = (typeof LANDING_ALIGNS)[number];
export const BUTTON_SHAPES = ['square', 'rounded', 'pill'] as const;
export type ButtonShape = (typeof BUTTON_SHAPES)[number];

/** A section's look, the same choices for every type. Left out, the section uses its usual look. */
export interface SectionStyle { background?: LandingBackground; image?: string; spacing?: LandingSpacing; align?: LandingAlign }

/** Fonts a landing page can use. The website loads each one only when a page asks for it. */
export const LANDING_FONTS = ['jakarta', 'inter', 'montserrat', 'playfair', 'cormorant', 'lora', 'tajawal', 'cairo'] as const;
export type LandingFont = (typeof LANDING_FONTS)[number];
export const LANDING_FONT_LABELS: Record<LandingFont, string> = {
  jakarta: 'Plus Jakarta Sans (clean, modern)',
  inter: 'Inter (neutral)',
  montserrat: 'Montserrat (geometric, bold)',
  playfair: 'Playfair Display (elegant serif)',
  cormorant: 'Cormorant Garamond (luxury serif)',
  lora: 'Lora (warm serif)',
  tajawal: 'Tajawal (Arabic and English, clean)',
  cairo: 'Cairo (Arabic and English, bold)',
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
  navLabel: 30,
  testimonials: 12,
  quote: 600,
  floorPlans: 20,
  logos: 24,
  team: 12,
  listingsMin: 3,
  listingsMax: 12,
  pages: 10,
  heroFacts: 4,
  units: 20,
  features: 12,
  featureText: 240,
  stats: 4,
  questions: 3,
  questionOptions: 12,
  option: 60,
  whatsappText: 200,
  legalId: 60,
  disclaimer: 1500,
} as const;

/** An extra page's address on the landing domain: one lower-case name, like thank-you or privacy. */
export const LANDING_PAGE_PATH_PATTERN = '[a-z0-9]+(?:-[a-z0-9]+)*';
/** Names the website uses itself on a landing domain, so no extra page can take them. */
export const LANDING_RESERVED_PATHS = ['index', 'lp-robots', 'lp-sitemap', 'missing', 'api', 'md', 'landing-preview'];

export const HEX_COLOR_PATTERN = '#[0-9a-fA-F]{6}';
/** A section's own id inside its page, so the editor can move it around: 6 to 24 letters and digits. */
export const SECTION_ID_PATTERN = '[a-z0-9]{6,24}';

/** "brochure" goes to the page's brochure form (or the enquiry form when there isn't one). */
export type HeroAction = 'enquiry' | 'brochure' | 'whatsapp' | 'call' | 'link';
export const HERO_ACTIONS: HeroAction[] = ['enquiry', 'brochure', 'whatsapp', 'call', 'link'];

/** Languages a page can be in. Arabic pages read right to left, and the forms and buttons speak Arabic. */
export const LANDING_LANGUAGES = ['en', 'ar'] as const;
export type LandingLanguage = (typeof LANDING_LANGUAGES)[number];

/** Icons a "Reasons to buy" card can carry. */
export const LANDING_ICONS = ['home', 'key', 'chart', 'shield', 'visa', 'tax', 'sea', 'view', 'park', 'school', 'metro', 'plane', 'shop', 'pool', 'gym', 'kids', 'parking', 'dining', 'spa', 'star'] as const;
export type LandingIcon = (typeof LANDING_ICONS)[number];

export interface HeroData {
  heading: string; subheading?: string; image?: string; video?: string; buttonLabel?: string; buttonAction?: HeroAction; buttonLink?: string;
  /** "split": text beside the photo instead of over it. "form": the photo behind, with a short enquiry form on it. */
  layout?: 'full' | 'split' | 'form';
  height?: 'medium' | 'tall';
  /** A small line above the headline, like "New launch · Dubai Marina". */
  eyebrow?: string;
  /** Key figures under the headline: starting price, handover, payment plan. */
  facts?: { value: string; label: string }[];
  /** A second, quieter button, like "Download brochure". */
  button2Label?: string; button2Action?: HeroAction; button2Link?: string;
  /** The heading of the form in the "form" layout. */
  formHeading?: string;
}
export interface HighlightsData { heading?: string; items: { value: string; label: string }[] }
export interface AboutData { heading?: string; body: string; image?: string; imageSide?: 'left' | 'right' }
export interface GalleryData { heading?: string; images: { url: string; caption?: string }[]; layout?: 'carousel' | 'grid' }
export interface VideoData { heading?: string; url: string; text?: string }
export interface PaymentPlanData { heading?: string; text?: string; steps: { label: string; percent: number; milestone?: string }[] }
export interface AmenitiesData { heading?: string; items: string[]; layout?: 'list' | 'icons' }
export interface MapData { heading?: string; latitude: number; longitude: number; zoom?: number; address?: string; nearby?: { place: string; time: string }[] }
export interface FaqData { heading?: string; items: { question: string; answer: string }[] }
export interface EnquiryData { heading?: string; text?: string; buttonLabel?: string; showCall?: boolean; showWhatsapp?: boolean;
  /** Up to three quick choices (unit type, budget…). The answers arrive in the lead's message. */
  questions?: { label: string; options: string[] }[];
  /** Leaves out the message box, for a shorter form. */
  hideMessage?: boolean;
}
export interface TestimonialsData { heading?: string; items: { quote: string; name: string; detail?: string; photo?: string }[] }
export interface CtaData { heading: string; text?: string; buttonLabel?: string; buttonAction?: HeroAction; buttonLink?: string }
export interface FloorPlansData { heading?: string; text?: string; items: { name: string; size?: string; price?: string; image?: string; details?: string }[] }
/** Live listings from the CRM. limit is how many show (3 to 12). */
export interface ListingsData { heading?: string; purpose?: 'sale' | 'rent' | 'off_plan'; areaSlug?: string; limit?: number }
/** file is the PDF; visitors only get it after sending their details. May be empty in a draft. */
export interface BrochureData { heading?: string; text?: string; file: string; image?: string; buttonLabel?: string }
/** endsAt is a date and time with its offset (2027-03-01T18:00:00+04:00). May be empty in a draft. */
export interface CountdownData { heading?: string; text?: string; endsAt: string; endedText?: string }
export interface TextData { heading?: string; body: string }
export interface LogosData { heading?: string; items: { image: string; name: string; link?: string }[] }
/** agents are the advisors' slugs, as on the main website's agent pages. */
export interface TeamData { heading?: string; text?: string; agents: string[] }

export interface UnitsData { heading?: string; text?: string; items: { name: string; size?: string; price?: string; note?: string }[]; buttonLabel?: string }
export interface FeaturesData { heading?: string; text?: string; items: { title: string; text?: string; icon?: LandingIcon; image?: string }[] }
export interface DeveloperData { heading?: string; name: string; logo?: string; body?: string; image?: string; stats?: { value: string; label: string }[] }

export interface LandingSectionDataMap {
  hero: HeroData; highlights: HighlightsData; about: AboutData; gallery: GalleryData; video: VideoData;
  payment_plan: PaymentPlanData; amenities: AmenitiesData; map: MapData; faq: FaqData; enquiry: EnquiryData;
  testimonials: TestimonialsData; cta: CtaData; floor_plans: FloorPlansData; listings: ListingsData; brochure: BrochureData;
  countdown: CountdownData; text: TextData; logos: LogosData; team: TeamData; units: UnitsData; features: FeaturesData; developer: DeveloperData;
}

export type LandingSection = {
  [T in LandingSectionType]: {
    id: string; type: T; hidden?: boolean;
    /** Puts the section in the header menu under this label, linked to #s-<id>. */
    navLabel?: string;
    style?: SectionStyle;
    data: LandingSectionDataMap[T];
  };
}[LandingSectionType];

export interface LandingBranding {
  /** Shown in the page's header and as the browser tab's site name. */
  siteName?: string;
  logo?: string;
  /** Buttons, links and accents. */
  primaryColor?: string;
  /** The page's background and text. */
  backgroundColor?: string;
  textColor?: string;
  /** Headings, and the text too unless bodyFont says otherwise. */
  font?: LandingFont;
  bodyFont?: LandingFont;
  /** Shown in the header and used by call and WhatsApp buttons; the brokerage's own are used when left out. */
  phone?: string;
  whatsapp?: string;
  buttonShape?: ButtonShape;
  /** A button at the right of the header. */
  headerButton?: { label: string; action: HeroAction; link?: string };
  /** A bar fixed to the bottom of phones: Call, WhatsApp and Register. */
  mobileBar?: boolean;
  /** What WhatsApp opens with, already typed. */
  whatsappText?: string;
}

/**
 * What a property advert has to show. In Dubai that is the advertising permit (Trakheesi) number and its
 * QR code, and for off-plan the developer, the project's registration and its escrow account. Shown in
 * the footer of every page.
 */
export interface LandingLegal {
  permitNumber?: string; permitQr?: string;
  developer?: string; projectNumber?: string; escrowAccount?: string;
  /** The brokerage's office registration number; the one in Website content is used when left out. */
  orn?: string;
  disclaimer?: string;
}

export interface LandingSeo { title?: string; description?: string; image?: string; noindex?: boolean }

export interface LandingContent {
  branding: LandingBranding;
  seo: LandingSeo;
  /** English when left out. */
  language?: LandingLanguage;
  legal?: LandingLegal;
  /** Where this page's enquiries are emailed, besides becoming leads. */
  enquiryEmail?: string;
  /** How this page's enquiries are routed: what people are after, and the area whose team gets them. */
  leads?: { purpose?: 'sale' | 'rent' | 'off_plan'; areaSlug?: string };
  /** The brokerage's ad pixels and cookie banner load on the page unless off. */
  tracking?: { off?: boolean };
  /** The home page's sections. */
  sections: LandingSection[];
  /** Extra pages on the same domain, each at /<path>. */
  pages?: LandingSubPage[];
  /** Where visitors go after sending an enquiry: an extra page's path (a thank-you page for ad conversions). */
  afterEnquiry?: { redirectPath?: string };
}

/** language: left out, the page is in the home page's language. */
export interface LandingSubPage { id: string; path: string; title: string; language?: LandingLanguage; seo?: LandingSeo; sections: LandingSection[] }

/** The brokerage's own details, used where a page leaves its site name or numbers empty. */
export interface LandingBrokerage { name: string; phone?: string; whatsapp?: string; orn?: string }

/**
 * A page as visitors see it: the brokerage's name and numbers fill whatever the page leaves out, so
 * call and WhatsApp buttons work and the team's internal page name never reaches visitors.
 */
export function withBrokerage<T extends Pick<LandingContent, 'branding' | 'legal'>>(c: T, b: LandingBrokerage): T {
  const orn = c.legal?.orn || b.orn || undefined;
  return {
    ...c,
    ...(c.legal || orn ? { legal: { ...c.legal, orn } } : {}),
    branding: {
      ...c.branding,
      siteName: c.branding.siteName || b.name,
      phone: c.branding.phone || b.phone || undefined,
      whatsapp: c.branding.whatsapp || b.whatsapp || undefined,
    },
  };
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
    case 'testimonials': return { id, type, data: { heading: 'What owners say', items: [{ quote: 'Write what a happy buyer said here.', name: 'Their name', detail: 'Owner' }] } };
    case 'cta': return { id, type, style: { background: 'primary', align: 'center' }, data: { heading: 'Ready to see it for yourself?', text: 'Book a private viewing with an advisor.', buttonLabel: 'Book a viewing', buttonAction: 'enquiry' } };
    case 'floor_plans': return { id, type, data: { heading: 'Floor plans', items: [{ name: '1 Bedroom', size: '750 sq ft', price: 'From AED 1.2M' }, { name: '2 Bedroom', size: '1,200 sq ft', price: 'From AED 1.9M' }] } };
    case 'listings': return { id, type, data: { heading: 'Available now', limit: 6 } };
    case 'brochure': return { id, type, data: { heading: 'Download the brochure', text: 'Prices, floor plans and the payment plan in one PDF.', file: '', buttonLabel: 'Get the brochure' } };
    case 'countdown': return { id, type, style: { align: 'center' }, data: { heading: 'Launch offer ends in', endsAt: '', endedText: 'The launch offer has ended.' } };
    case 'text': return { id, type, data: { heading: 'A heading', body: 'Write your text here. Leave an empty line between paragraphs.' } };
    case 'logos': return { id, type, data: { heading: 'Our partners', items: [] } };
    case 'team': return { id, type, data: { heading: 'Talk to an advisor', agents: [] } };
    case 'units': return { id, type, data: { heading: 'Unit types and prices', items: [{ name: '1 Bedroom', size: '720 – 860 sq ft', price: 'AED 1.2M' }, { name: '2 Bedroom', size: '1,100 – 1,300 sq ft', price: 'AED 1.9M' }], buttonLabel: 'Check availability' } };
    case 'features': return { id, type, data: { heading: 'Why buy in Dubai', items: [
      { icon: 'key', title: 'Freehold ownership', text: 'Buyers of any nationality can own property outright in Dubai’s freehold areas.' },
      { icon: 'tax', title: 'No yearly property tax', text: 'Dubai charges no annual property tax and no tax on personal rental income.' },
      { icon: 'visa', title: 'Golden Visa', text: 'Property worth AED 2M or more can qualify its owner for a 10-year residence visa.' },
      { icon: 'shield', title: 'Payments held in escrow', text: 'Off-plan payments go to a project escrow account overseen by the Dubai Land Department.' },
    ] } };
    case 'developer': return { id, type, data: { heading: 'The developer', name: 'Developer’s name', body: 'Who they are and what they have built.', stats: [] } };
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
