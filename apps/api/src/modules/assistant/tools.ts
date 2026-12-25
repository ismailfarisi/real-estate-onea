import { NEED_FINANCE, NEED_TIMINGS, NEED_USES, PROPERTY_TYPES, PURPOSES } from '@re/shared';
import type { AiTool } from '../ai/ai.types.js';

const tool = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []): AiTool => ({ name, description, parameters: { type: 'object', properties, required, additionalProperties: false } });
const text = (description: string) => ({ type: 'string', description });
const count = (description: string) => ({ type: 'integer', minimum: 0, description });

export const NOTE_NEEDS = tool('note_needs', 'Write down what the visitor is looking for, as soon as they say any of it. Send only what they said themselves. Budgets are in AED; for rent, give the amount for a year.', {
  purpose: { type: 'string', enum: PURPOSES }, types: { type: 'array', items: { type: 'string', enum: PROPERTY_TYPES } },
  areas: { type: 'array', items: { type: 'string' }, description: 'Area addresses from the list you were given' },
  minBeds: count('Fewest bedrooms; 0 is a studio'), maxBeds: count('Most bedrooms'), budgetMin: count('AED'), budgetMax: count('AED'),
  timing: { type: 'string', enum: NEED_TIMINGS }, finance: { type: 'string', enum: NEED_FINANCE }, use: { type: 'string', enum: NEED_USES, description: 'To live in or to invest' },
  readyBy: { type: 'integer', minimum: 2020, maximum: 2049, description: 'The latest handover year they want, like 2027' },
  mustHave: { type: 'array', items: { type: 'string' }, description: 'Amenities from the list you were given' },
});

/** Only offered while the investor side is switched on. */
export const INVESTMENT_FIGURES = tool('investment_figures', 'Estimated rent, yield, service charge and price per sq ft of one home for sale, each with its source and date.', { reference: text('The home\'s reference') }, ['reference']);

export const TOOLS: AiTool[] = [
  NOTE_NEEDS,
  tool('search_homes', 'Search the homes on the website now, using what has been written down. The visitor sees the results as cards with the price, so don\'t list every detail.'),
  tool('home_details', 'Everything the listing says about one home.', { reference: text('The home\'s reference, like LH-1001') }, ['reference']),
  tool('search_projects', 'Off-plan projects on the website, with developer, handover, starting price, payment plan and, where we have the developer\'s price list, the homes for sale that fit.', { area: text('An area address; leave out for all') }),
  tool('note_contact', 'Write down the visitor\'s own name, phone or email, exactly as they typed it.', { name: text('Name'), phone: text('Phone'), email: text('Email') }),
  tool('viewing_times', 'Free times to see a home, or to move a viewing they have. The visitor gets them as buttons.', { reference: text('The home\'s reference'), viewing: text('The viewing\'s id, when moving one'), day: text('Start from this day, YYYY-MM-DD') }),
  tool('book_viewing', 'Ask for a viewing at one of the free times. Needs their name and a phone or email first.', { reference: text('The home\'s reference'), time: text('One of the times from viewing_times, copied exactly') }, ['reference', 'time']),
  tool('move_viewing', 'Move a viewing they have to another free time.', { viewing: text('The viewing\'s id'), time: text('One of the times from viewing_times, copied exactly') }, ['viewing', 'time']),
  tool('cancel_viewing', 'Cancel a viewing they have, when they ask.', { viewing: text('The viewing\'s id') }, ['viewing']),
  tool('hand_over', 'Pass the chat to a named person: when they ask for one, want to negotiate or make an offer, complain, ask about law, tax, visas or a contract, or ask something the listings don\'t answer.', { reason: text('Why, in a few words') }, ['reason']),
  tool('stop_messages', 'They asked not to be messaged again.'),
];
