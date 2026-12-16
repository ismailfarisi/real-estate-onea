/**
 * Ready-made landing pages to start from. Each is ordinary page content (the same shape the editor
 * saves), so a template is only a head start: everything in it can be edited, moved or removed.
 * Photos are left out on purpose: a template can't know the project's own pictures.
 */
import { DEFAULT_BRANDING, starterSection, type LandingContent, type LandingSection, type LandingSectionType } from './landing.js';

export const LANDING_TEMPLATE_IDS = ['blank', 'off_plan_launch', 'property', 'lead_capture', 'event'] as const;
export type LandingTemplateId = (typeof LANDING_TEMPLATE_IDS)[number];

export interface LandingTemplate { id: LandingTemplateId; name: string; description: string; build: (makeId: () => string) => LandingContent }

type Part = { type: LandingSectionType; navLabel?: string; style?: LandingSection['style']; data?: Record<string, unknown> };

/** Builds the sections from starter sections, overriding the parts a template words differently. */
function sections(makeId: () => string, parts: Part[]): LandingSection[] {
  return parts.map(({ type, navLabel, style, data }) => {
    const s = starterSection(type, makeId());
    return { ...s, ...(navLabel ? { navLabel } : {}), ...(style ? { style } : s.style ? { style: s.style } : {}), data: { ...s.data, ...data } } as LandingSection;
  });
}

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
    description: 'A new project: launch price, countdown, payment plan, floor plans, location, brochure and a registration form.',
    build: (makeId) => ({
      branding: { ...DEFAULT_BRANDING, primaryColor: '#0b2545', font: 'playfair', buttonShape: 'square', headerButton: { label: 'Register interest', action: 'enquiry' } },
      seo: {},
      leads: { purpose: 'off_plan' },
      sections: sections(makeId, [
        { type: 'hero', data: { heading: 'Project name, Dubai', subheading: 'Waterfront residences from AED 1.2M. Launch prices for a limited time.', buttonLabel: 'Register your interest', height: 'tall' } },
        { type: 'highlights', data: { items: [{ value: 'AED 1.2M', label: 'Starting price' }, { value: 'Q4 2028', label: 'Handover' }, { value: '60/40', label: 'Payment plan' }, { value: '1–3 BR', label: 'Apartments' }] } },
        { type: 'countdown', data: { heading: 'Launch prices end in' } },
        { type: 'about', navLabel: 'Project', data: { heading: 'About the project', body: 'Say what makes the project special: the developer, the views, the design.\n\nThen what it means for the buyer: the lifestyle, the community, the return on investment.' } },
        { type: 'payment_plan', navLabel: 'Payment plan', data: { heading: 'Easy payment plan', steps: [{ label: 'Down payment', percent: 20, milestone: 'On booking' }, { label: 'During construction', percent: 40, milestone: 'Over 30 months' }, { label: 'On handover', percent: 40, milestone: 'Q4 2028' }] } },
        { type: 'floor_plans', navLabel: 'Floor plans' },
        { type: 'amenities', data: { items: ['Infinity pool', 'Fully equipped gym', 'Kids’ play area', 'Landscaped gardens', 'Covered parking', '24/7 security'] } },
        { type: 'map', navLabel: 'Location', data: { heading: 'Location', nearby: [{ place: 'Metro station', time: '5 min walk' }, { place: 'Downtown Dubai', time: '15 min drive' }, { place: 'DXB airport', time: '20 min drive' }] } },
        { type: 'brochure', navLabel: 'Brochure', style: { background: 'alt' } },
        { type: 'faq', data: { heading: 'Questions buyers ask', items: [{ question: 'When is handover?', answer: 'Handover is planned for Q4 2028.' }, { question: 'Can foreigners buy here?', answer: 'Yes. The project is in a freehold area, so buyers of any nationality can own it outright.' }, { question: 'Is there a Golden Visa option?', answer: 'Properties worth AED 2M or more can qualify their owner for a 10-year Golden Visa.' }] } },
        { type: 'enquiry', data: { heading: 'Register your interest', text: 'Get launch prices, the full floor plans and a call from an advisor.' } },
      ]),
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
