/**
 * Ready-made landing pages to start from. Each is ordinary page content (the same shape the editor
 * saves), so a template is only a head start: everything in it can be edited, moved or removed.
 * Photos are left out on purpose: a template can't know the project's own pictures.
 */
import { DEFAULT_BRANDING, LANDING_SECTION_INFO, LANDING_SECTION_TYPES, starterSection, type LandingContent, type LandingSection, type LandingSectionType } from './landing.js';

export const LANDING_TEMPLATE_IDS = ['blank', 'off_plan_launch', 'off_plan_luxury', 'property', 'lead_capture', 'event'] as const;
export type LandingTemplateId = (typeof LANDING_TEMPLATE_IDS)[number];

export interface LandingTemplate { id: LandingTemplateId; name: string; description: string; build: (makeId: () => string) => LandingContent }

type Part = { type: LandingSectionType; navLabel?: string; hidden?: boolean; style?: LandingSection['style']; data?: Record<string, unknown> };

/** Builds the sections from starter sections, overriding the parts a template words differently. */
function sections(makeId: () => string, parts: Part[]): LandingSection[] {
  return parts.map(({ type, navLabel, hidden, style, data }) => {
    const s = starterSection(type, makeId());
    return { ...s, ...(hidden ? { hidden } : {}), ...(navLabel ? { navLabel } : {}), ...(style ? { style } : s.style ? { style: s.style } : {}), data: { ...s.data, ...data } } as LandingSection;
  });
}

const DISCLAIMER = 'Images are for illustration. Prices, sizes, availability and dates come from the developer and can change without notice.';
const QUESTIONS = [
  { label: 'Unit type', options: ['1 bedroom', '2 bedrooms', '3 bedrooms', 'Not sure yet'] },
  { label: 'Buying to', options: ['Live in', 'Invest'] },
];

/** The sections of a new project's page, in the order buyers ask for them. */
const launchParts = (hero: Record<string, unknown>): Part[] => [
  { type: 'hero', data: { eyebrow: 'New launch', heading: 'Project name, Dubai', subheading: 'Waterfront residences with launch prices for a limited time.', facts: [{ value: 'AED 1.2M', label: 'Starting price' }, { value: 'Q4 2028', label: 'Handover' }, { value: '60/40', label: 'Payment plan' }], buttonLabel: 'Register your interest', button2Label: 'Download brochure', button2Action: 'brochure', height: 'tall', formHeading: 'Get prices and floor plans', ...hero } },
  // Hidden until there is a real deadline to count down to.
  { type: 'countdown', hidden: true, data: { heading: 'Launch prices end in' } },
  { type: 'about', navLabel: 'Project', data: { heading: 'About the project', body: 'Say what makes the project special: the developer, the views, the design.\n\nThen what it means for the buyer: the lifestyle, the community, the return on investment.' } },
  { type: 'units', navLabel: 'Prices', style: { background: 'alt' } },
  { type: 'payment_plan', navLabel: 'Payment plan', style: { background: 'primary' }, data: { heading: 'Easy payment plan', steps: [{ label: 'Down payment', percent: 20, milestone: 'On booking' }, { label: 'During construction', percent: 40, milestone: 'Over 30 months' }, { label: 'On handover', percent: 40, milestone: 'Q4 2028' }] } },
  { type: 'gallery', navLabel: 'Gallery' },
  { type: 'floor_plans', navLabel: 'Floor plans' },
  { type: 'amenities', style: { background: 'alt' }, data: { layout: 'icons', items: ['Infinity pool', 'Fully equipped gym', 'Kids’ play area', 'Landscaped gardens', 'Covered parking', '24/7 security'] } },
  { type: 'map', navLabel: 'Location', style: { background: 'plain' }, data: { heading: 'Location', nearby: [{ place: 'Metro station', time: '5 min walk' }, { place: 'Downtown Dubai', time: '15 min drive' }, { place: 'DXB airport', time: '20 min drive' }] } },
  { type: 'features', style: { background: 'alt' } },
  { type: 'developer', style: { background: 'plain' } },
  { type: 'brochure', navLabel: 'Brochure', style: { background: 'plain' } },
  { type: 'faq', data: { heading: 'Questions buyers ask', items: [{ question: 'When is handover?', answer: 'Handover is planned for Q4 2028.' }, { question: 'Can foreigners buy here?', answer: 'Yes. The project is in a freehold area, so buyers of any nationality can own it outright.' }, { question: 'Is there a Golden Visa option?', answer: 'Properties worth AED 2M or more can qualify their owner for a 10-year Golden Visa.' }] } },
  { type: 'enquiry', style: { background: 'primary' }, data: { heading: 'Register your interest', text: 'Get launch prices, the full floor plans and a call from an advisor.', questions: QUESTIONS, hideMessage: true } },
];

export const LANDING_TEMPLATES: LandingTemplate[] = [
  {
    id: 'blank',
    name: 'Blank page',
    description: 'No sections. Build it up yourself from the section library.',
    build: () => ({ branding: { ...DEFAULT_BRANDING }, seo: {}, sections: [] }),
  },
  {
    id: 'off_plan_launch',
    name: 'Off-plan launch',
    description: 'A new project: a form on the opening photo, prices, payment plan, floor plans, location, developer, brochure and permit details.',
    build: (makeId) => ({
      branding: { ...DEFAULT_BRANDING, primaryColor: '#0b2545', font: 'playfair', bodyFont: 'jakarta', buttonShape: 'square', headerButton: { label: 'Register interest', action: 'enquiry' }, mobileBar: true, whatsappText: 'Hello, I’d like more details about this project.' },
      seo: {},
      leads: { purpose: 'off_plan' },
      legal: { disclaimer: DISCLAIMER },
      sections: sections(makeId, launchParts({ layout: 'form' })),
    }),
  },
  {
    id: 'off_plan_luxury',
    name: 'Luxury launch (dark)',
    description: 'The same sections for a high-end project: dark background, gold accents, a full-screen photo and centred text.',
    build: (makeId) => ({
      branding: { ...DEFAULT_BRANDING, primaryColor: '#c5a15a', backgroundColor: '#12110f', textColor: '#f3efe6', font: 'cormorant', bodyFont: 'jakarta', buttonShape: 'square', headerButton: { label: 'Register interest', action: 'enquiry' }, mobileBar: true, whatsappText: 'Hello, I’d like more details about this project.' },
      seo: {},
      leads: { purpose: 'off_plan' },
      legal: { disclaimer: DISCLAIMER },
      sections: sections(makeId, launchParts({ layout: 'full' }).map((p) => (p.type === 'hero' ? { ...p, style: { align: 'center' } } : p.type === 'payment_plan' || p.type === 'enquiry' ? { ...p, style: { background: 'alt' } } : p))),
    }),
  },
  {
    id: 'property',
    name: 'Single property',
    description: 'One home for sale or rent: photos, key facts, the story, amenities, location and similar homes.',
    build: (makeId) => ({
      branding: { ...DEFAULT_BRANDING, primaryColor: '#1f3a2e', font: 'cormorant', buttonShape: 'rounded', headerButton: { label: 'Book a viewing', action: 'enquiry' } },
      seo: {},
      leads: { purpose: 'sale' },
      sections: sections(makeId, [
        { type: 'hero', data: { heading: '4-bedroom villa with private pool', subheading: 'Palm Jumeirah · AED 18,500,000', buttonLabel: 'Book a viewing', layout: 'split' } },
        { type: 'gallery', navLabel: 'Photos', data: { heading: 'Photos', layout: 'grid' } },
        { type: 'highlights', data: { items: [{ value: '4', label: 'Bedrooms' }, { value: '5', label: 'Bathrooms' }, { value: '6,200', label: 'Sq ft' }, { value: 'Vacant', label: 'Status' }] } },
        { type: 'about', navLabel: 'Details', data: { heading: 'About the home', body: 'Describe the home room by room: the light, the views, the finishes.\n\nFinish with the practical points: parking, service charges, when it is free to move in.' } },
        { type: 'amenities', data: { heading: 'Features', items: ['Private pool', 'Beach access', 'Maid’s room', 'Upgraded kitchen', 'Smart home', 'Two covered parking spaces'] } },
        { type: 'map', navLabel: 'Location' },
        { type: 'listings', data: { heading: 'Similar homes', limit: 3 } },
        { type: 'enquiry', data: { heading: 'Book a private viewing', text: 'Tell us when suits you and an advisor will confirm the time.', buttonLabel: 'Request a viewing' } },
      ]),
    }),
  },
  {
    id: 'lead_capture',
    name: 'Lead capture',
    description: 'For ad campaigns: one clear offer, the reasons to act, proof from clients and a short form.',
    build: (makeId) => ({
      branding: { ...DEFAULT_BRANDING, primaryColor: '#b4232a', font: 'montserrat', buttonShape: 'pill' },
      seo: {},
      sections: sections(makeId, [
        { type: 'hero', style: { align: 'center' }, data: { heading: 'Find out what your home is worth today', subheading: 'A free valuation from a Dubai market expert, within 24 hours.', buttonLabel: 'Get my free valuation' } },
        { type: 'highlights', data: { heading: 'Why owners ask us', items: [{ value: '24 h', label: 'Valuation turnaround' }, { value: '1,200+', label: 'Homes sold' }, { value: '4.9★', label: 'Google rating' }] } },
        { type: 'testimonials', data: { heading: 'What owners say', items: [{ quote: 'They valued our apartment within a day and sold it in three weeks.', name: 'Owner’s name', detail: 'Sold in Dubai Marina' }] } },
        { type: 'enquiry', data: { heading: 'Get your free valuation', text: 'Leave your details and the address. An advisor calls you back the same day.', buttonLabel: 'Send', showCall: true, showWhatsapp: true } },
        { type: 'faq', data: { items: [{ question: 'Is the valuation really free?', answer: 'Yes, and there is no obligation to sell with us.' }, { question: 'How do you value a home?', answer: 'We compare recent sales in the building and area, then visit the home if you’d like a precise figure.' }] } },
      ]),
    }),
  },
  {
    id: 'event',
    name: 'Event',
    description: 'An open house, launch event or roadshow: the date, a countdown, the agenda, the place and registration.',
    build: (makeId) => ({
      branding: { ...DEFAULT_BRANDING, primaryColor: '#5b2a86', font: 'inter', buttonShape: 'rounded', headerButton: { label: 'Register', action: 'enquiry' } },
      seo: {},
      sections: sections(makeId, [
        { type: 'hero', style: { align: 'center' }, data: { heading: 'Exclusive launch event', subheading: 'Saturday 14 March, 11am to 6pm · Business Bay', buttonLabel: 'Reserve your place', height: 'tall' } },
        { type: 'countdown', data: { heading: 'The event starts in', endedText: 'The event has started. Walk-ins are welcome.' } },
        { type: 'text', navLabel: 'Agenda', data: { heading: 'What to expect', body: '- Private presentation of the project\n- Launch prices available only on the day\n- One-to-one meetings with our advisors\n- Refreshments throughout the day' } },
        { type: 'map', navLabel: 'Venue', data: { heading: 'Venue' } },
        { type: 'team', navLabel: 'Advisors', data: { heading: 'Meet the advisors' } },
        { type: 'enquiry', data: { heading: 'Reserve your place', text: 'Places are limited. Register and we’ll send you the details.', buttonLabel: 'Reserve' } },
      ]),
    }),
  },
];

export const landingTemplate = (id: string) => LANDING_TEMPLATES.find((t) => t.id === id);

// ─── From a project ─────────────────────────────────────────────────────────

/** An off-plan project as Website content holds it. Every detail may be missing. */
export interface ProjectSource {
  title: string; excerpt?: string | null; body?: string | null; coverImage?: string | null;
  data: {
    developer?: string; handover?: string; startingPrice?: number; areaSlug?: string; location?: string; latitude?: number; longitude?: number;
    paymentPlan?: { label: string; percent: number; milestone?: string }[];
    unitTypes?: { type: string; bedrooms?: number; sizeFrom?: number; sizeTo?: number; priceFrom?: number }[];
    brochureUrl?: string; images?: string[]; floorPlans?: string[]; videoUrl?: string; amenities?: string[];
  };
}

/** 1250000 → "AED 1.25M"; under a million, "AED 850,000". */
export function shortAed(n: number) {
  return n >= 1_000_000 ? `AED ${Number((n / 1_000_000).toFixed(2))}M` : `AED ${Math.round(n).toLocaleString('en-US')}`;
}

const cut = (v: string | null | undefined, max: number) => {
  const t = (v ?? '').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
};
/** Project text is markdown; landing text is plain, so heading marks and bold marks are dropped. */
const plain = (md?: string | null) => (md ?? '').replace(/^#{1,6}[ \t]+(.+)$/gm, '$1\n').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\n{3,}/g, '\n\n');
const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);

const unitName = (u: { type: string; bedrooms?: number }) => {
  const type = u.type.charAt(0).toUpperCase() + u.type.slice(1).replace(/_/g, ' ');
  return u.bedrooms === undefined ? type : u.bedrooms === 0 ? 'Studio' : `${u.bedrooms} Bedroom ${type.toLowerCase()}`;
};

/**
 * Fills a launch template with a project's own details. A section the project has nothing for is left
 * out, so no example price, date or place from the template can end up on a real project's page.
 */
export function fillFromProject(c: LandingContent, p: ProjectSource): LandingContent {
  const d = p.data ?? {};
  const units = list(d.unitTypes);
  const plan = list(d.paymentPlan);
  const images = [...new Set([p.coverImage, ...list(d.images)].filter((x): x is string => !!x))];
  const prices = units.map((u) => u.priceFrom).filter((x): x is number => !!x);
  const from = d.startingPrice ?? (prices.length ? Math.min(...prices) : undefined);
  const beds = [...new Set(units.map((u) => u.bedrooms).filter((x): x is number => x !== undefined))].sort((a, b) => a - b);
  const facts = [
    ...(from ? [{ value: shortAed(from), label: 'Starting price' }] : []),
    ...(d.handover ? [{ value: d.handover, label: 'Handover' }] : []),
    ...(plan.length > 1 ? [{ value: [100 - plan[plan.length - 1].percent, plan[plan.length - 1].percent].map((x) => Number(x.toFixed(1))).join('/'), label: 'Payment plan' }] : []),
    ...(beds.length ? [{ value: beds.length > 1 ? `${beds[0] || 'Studio'}–${beds[beds.length - 1]} BR` : beds[0] ? `${beds[0]} BR` : 'Studio', label: 'Homes' }] : []),
  ];
  const size = (u: (typeof units)[number]) => {
    const [a, b] = [u.sizeFrom, u.sizeTo].map((n) => n?.toLocaleString('en-US'));
    return a && b && a !== b ? `${a} – ${b} sq ft` : a || b ? `${a ?? b} sq ft` : undefined;
  };
  const drop = undefined;
  const put = (s: LandingSection, data: object) => ({ ...s, data }) as LandingSection;
  const sections = c.sections.flatMap((s): LandingSection[] => {
    const next = ((): LandingSection | undefined => {
      switch (s.type) {
        case 'hero': return put(s, { ...s.data, heading: cut(p.title, 120), subheading: cut(p.excerpt, 300) || undefined, eyebrow: cut(d.location, 80) || undefined, image: images[0], facts, button2Label: d.brochureUrl ? s.data.button2Label : undefined, button2Action: d.brochureUrl ? s.data.button2Action : undefined });
        case 'highlights': return facts.length ? put(s, { ...s.data, items: facts }) : drop;
        case 'about': {
          const body = cut(plain(p.body) || p.excerpt, 5000);
          return body ? put(s, { ...s.data, heading: cut(`About ${p.title}`, 120), body, image: images[1] }) : drop;
        }
        case 'units': return units.length ? put(s, { ...s.data, items: units.slice(0, 20).map((u) => ({ name: unitName(u), size: size(u), price: u.priceFrom ? shortAed(u.priceFrom) : undefined })) }) : drop;
        case 'payment_plan': return plan.length ? put(s, { ...s.data, steps: plan }) : drop;
        case 'gallery': return images.length ? put(s, { ...s.data, images: images.slice(0, 30).map((url) => ({ url })) }) : drop;
        case 'floor_plans': {
          const plans = list(d.floorPlans);
          // Named after the unit types only when there is one plan for each.
          return plans.length ? put(s, { ...s.data, items: plans.slice(0, 20).map((image, i) => (plans.length === units.length ? { name: unitName(units[i]), size: size(units[i]), image } : { name: plans.length > 1 ? `Floor plan ${i + 1}` : 'Typical floor plan', image })) }) : drop;
        }
        case 'amenities': return list(d.amenities).length ? put(s, { ...s.data, items: list(d.amenities).slice(0, 40) }) : drop;
        case 'map': return d.latitude !== undefined && d.longitude !== undefined && Math.abs(d.latitude) <= 85 ? put(s, { ...s.data, latitude: d.latitude, longitude: d.longitude, address: cut(d.location, 200) || undefined, nearby: [] }) : drop;
        // A name alone makes an empty-looking section: it waits, hidden, for the developer's story.
        case 'developer': return d.developer ? { ...put(s, { heading: s.data.heading, name: d.developer }), hidden: true } : drop;
        case 'brochure': return d.brochureUrl ? put(s, { ...s.data, file: d.brochureUrl, image: images[0] }) : drop;
        case 'faq': {
          const golden = !prices.length || Math.max(...prices, from ?? 0) >= 2_000_000;
          const items = [
            ...(d.handover ? [{ question: 'When is handover?', answer: `The developer plans to hand over in ${d.handover}.` }] : []),
            ...(plan.length ? [{ question: 'What is the payment plan?', answer: plan.map((x) => `- ${x.percent}% ${x.label.toLowerCase()}${x.milestone ? ` (${x.milestone})` : ''}`).join('\n') }] : []),
            ...(golden ? [{ question: 'Is there a Golden Visa option?', answer: 'Properties worth AED 2M or more can qualify their owner for a 10-year Golden Visa.' }] : []),
          ];
          return items.length ? put(s, { ...s.data, items }) : drop;
        }
        case 'enquiry': {
          const types = [...new Set(units.map(unitName))].slice(0, 10);
          const questions = types.length ? [{ label: 'Unit type', options: [...types, 'Not sure yet'] }, ...(s.data.questions ?? []).filter((q) => q.label !== 'Unit type')] : s.data.questions;
          return put(s, { ...s.data, questions });
        }
        default: return s;
      }
    })();
    if (!next) return [];
    // A film of the project goes right after its photos (or its text, without photos).
    return d.videoUrl && s.type === (images.length ? 'gallery' : 'about') ? [next, { id: `${s.id.slice(0, 20)}vid`, type: 'video', data: { heading: 'Watch the film', url: d.videoUrl } }] : [next];
  });
  return JSON.parse(JSON.stringify({
    ...c,
    branding: { ...c.branding, siteName: cut(p.title, 120), whatsappText: cut(`Hello, I’m interested in ${p.title}. Please send me the details.`, 200) },
    seo: { title: cut(d.location ? `${p.title} | ${d.location}` : p.title, 70), description: cut(p.excerpt, 160) || undefined, image: images[0] },
    leads: { purpose: 'off_plan', areaSlug: d.areaSlug },
    legal: { ...c.legal, developer: d.developer },
    sections,
  })) as LandingContent;
}

// ─── Before publishing ──────────────────────────────────────────────────────

export interface LandingCheck { text: string; /** The section to open, or the editor tab. */ section?: string; tab?: 'design' | 'pages' | 'settings' }

/** The same data always gives the same text, whatever order its fields are in. */
const fingerprint = (v: unknown): string =>
  Array.isArray(v) ? `[${v.map(fingerprint).join()}]` : v && typeof v === 'object' ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${k}:${fingerprint(x)}`).join()}}` : JSON.stringify(v);

/** The parts of a section that make claims about a real property. Left as the template wrote them, they'd be untrue. */
function claims(s: LandingSection): unknown[] {
  switch (s.type) {
    case 'hero': return [s.data.heading, ...(s.data.facts?.length ? [s.data.facts] : [])];
    case 'highlights': case 'units': case 'floor_plans': case 'testimonials': return s.data.items;
    case 'about': case 'text': return [s.data.body];
    case 'payment_plan': return [s.data.steps];
    case 'map': return [[s.data.latitude, s.data.longitude], ...(s.data.nearby ?? [])];
    case 'faq': return s.data.items.filter((x) => !/Golden Visa/.test(x.question));
    case 'developer': return [s.data.name];
    default: return [];
  }
}
let examples: Set<string> | undefined;
function exampleClaims() {
  if (!examples) {
    const id = () => 'example00';
    const all = [...LANDING_TEMPLATES.flatMap((t) => t.build(id).sections), ...LANDING_SECTION_TYPES.map((t) => starterSection(t, id()))];
    examples = new Set(all.flatMap((s) => claims(s).map((x) => `${s.type}:${fingerprint(x)}`)));
  }
  return examples;
}

/**
 * What is worth a look before a page goes live: rules for property adverts, example text nobody replaced,
 * and gaps that cost enquiries. These are advice; what stops a page from publishing is checked by the API.
 */
export function landingChecklist(c: LandingContent, now = Date.now()): LandingCheck[] {
  const out: LandingCheck[] = [];
  const shown = c.sections.filter((s) => !s.hidden);
  const everywhere = [...shown, ...(c.pages ?? []).flatMap((p) => p.sections.filter((s) => !s.hidden))];
  if (!c.legal?.permitNumber) out.push({ text: 'Add the advertising permit number. Property adverts in Dubai must show their Trakheesi permit.', tab: 'settings' });
  else if (!c.legal.permitQr) out.push({ text: 'Add the permit’s QR code, so buyers can check the advert with the Dubai Land Department.', tab: 'settings' });
  if (c.leads?.purpose === 'off_plan' && !(c.legal?.projectNumber && c.legal?.escrowAccount)) out.push({ text: 'Add the project’s registration number and escrow account. Buyers of off-plan homes look for both.', tab: 'settings' });
  const known = exampleClaims();
  for (const s of everywhere) {
    if (claims(s).some((x) => known.has(`${s.type}:${fingerprint(x)}`))) out.push({ text: `${LANDING_SECTION_INFO[s.type].label} still has example text or figures. Replace them with the real ones.`, section: s.id });
    if (s.type === 'hero' && !s.data.image && !s.data.video) out.push({ text: 'Add a photo to the hero banner. It is the first thing visitors see.', section: s.id });
    if (s.type === 'countdown' && s.data.endsAt && Date.parse(s.data.endsAt) < now) out.push({ text: 'The countdown has already ended. Set a new date or hide it.', section: s.id });
  }
  if (!shown.some((s) => s.type === 'enquiry' || (s.type === 'hero' && s.data.layout === 'form'))) out.push({ text: 'The home page has no enquiry form, so its buttons have nowhere to go.' });
  for (const p of c.pages ?? []) {
    const lang = p.language ?? c.language ?? 'en';
    if (lang === 'ar' && !/[\u0600-\u06ff]/.test(JSON.stringify(p.sections))) out.push({ text: `The Arabic page “${p.title}” isn’t translated yet.`, section: p.sections[0]?.id });
  }
  if (!c.seo.title || !c.seo.description) out.push({ text: 'Write a title and description for Google and for links shared on WhatsApp.', tab: 'settings' });
  if (!c.seo.image) out.push({ text: 'Add a sharing image, so the link shows a photo on WhatsApp and social media.', tab: 'settings' });
  return out;
}
