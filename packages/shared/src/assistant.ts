import type { Purpose, PropertyType } from './enums.js';

/**
 * The property assistant: what a visitor is looking for, the states of a chat and a viewing, and the
 * words shared by the API, the website and the admin panel.
 */

export const NEED_TIMINGS = ['now', '3_months', '6_months', 'exploring'] as const;
export type NeedTiming = (typeof NEED_TIMINGS)[number];
export const NEED_FINANCE = ['cash', 'mortgage', 'mortgage_approved', 'undecided'] as const;
export type NeedFinance = (typeof NEED_FINANCE)[number];
export const NEED_USES = ['live', 'invest'] as const;
export type NeedUse = (typeof NEED_USES)[number];

/** What a buyer or tenant is looking for, as they told the assistant. Budgets for rent are for a year. */
export interface Needs {
  purpose?: Purpose;
  types?: PropertyType[];
  /** Area addresses, like dubai-marina. */
  areas?: string[];
  minBeds?: number;
  maxBeds?: number;
  budgetMin?: number;
  budgetMax?: number;
  timing?: NeedTiming;
  finance?: NeedFinance;
  use?: NeedUse;
  /** The latest year it may be handed over. A finished home always fits. */
  readyBy?: number;
  /** Amenities they must have, as the listings name them. */
  mustHave?: string[];
}

export const CHAT_CHANNELS = ['website', 'whatsapp', 'voice'] as const;
export type ChatChannel = (typeof CHAT_CHANNELS)[number];
/** assistant: the assistant answers. staff: a person has it. closed: finished. */
export const CHAT_STATES = ['assistant', 'staff', 'closed'] as const;
export type ChatState = (typeof CHAT_STATES)[number];
export const CHAT_AUTHORS = ['visitor', 'assistant', 'staff', 'system'] as const;
export type ChatAuthor = (typeof CHAT_AUTHORS)[number];
/** waiting: written by the assistant, held until a person approves it. */
export const CHAT_MESSAGE_STATES = ['sent', 'waiting', 'rejected'] as const;
export type ChatMessageState = (typeof CHAT_MESSAGE_STATES)[number];

export const VIEWING_STATES = ['requested', 'confirmed', 'cancelled', 'completed', 'no_show'] as const;
export type ViewingState = (typeof VIEWING_STATES)[number];
/** States in which the time is taken. */
export const VIEWING_OPEN: readonly ViewingState[] = ['requested', 'confirmed'];

export const ASSISTANT_MODES = ['approve', 'auto'] as const;
export type AssistantMode = (typeof ASSISTANT_MODES)[number];

/** The year in a handover date, however it was typed: "2028-Q2", "Q4 2027", "June 2027". */
export const handoverYear = (v: string | null | undefined) => Number(/(?<!\d)20\d\d(?!\d)/.exec(v ?? '')?.[0]) || null;

/** One thing about a home that matches, or doesn't, what someone asked for. */
export type FitReason =
  | { code: 'area'; area: string }
  | { code: 'beds'; beds: number }
  | { code: 'type'; type: string }
  | { code: 'in_budget'; under: number }
  | { code: 'amenities'; amenities: string[] }
  | { code: 'ready' }
  | { code: 'handover'; handover: string }
  | { code: 'later_handover'; handover: string }
  | { code: 'no_handover' }
  | { code: 'over_budget'; over: number; percent: number }
  | { code: 'other_area'; area: string | null }
  | { code: 'other_beds'; beds: number | null }
  | { code: 'missing_amenities'; amenities: string[] };

/** Longest message a visitor can send, and the longest a person can write back. */
export const CHAT_MAX_TEXT = 1500;
