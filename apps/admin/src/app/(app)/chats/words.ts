import type { NeedFinance, NeedTiming, Needs } from '@re/shared';

export const TIMING_WORDS: Record<NeedTiming, string> = { now: 'Right away', '3_months': 'Within 3 months', '6_months': 'Within 6 months', exploring: 'Just looking' };
export const FINANCE_WORDS: Record<NeedFinance, string> = { cash: 'Cash', mortgage: 'Mortgage', mortgage_approved: 'Mortgage, pre-approved', undecided: 'Not decided' };
export const CHANNEL_WORDS: Record<string, string> = { website: 'Website', whatsapp: 'WhatsApp', voice: 'Call' };
export const STATE_WORDS: Record<string, { text: string; tone: string }> = { assistant: { text: 'Assistant', tone: 'brand' }, staff: { text: 'With a person', tone: 'warn' }, closed: { text: 'Closed', tone: '' } };

export function bedsWanted(n: Needs) {
  const { minBeds: a, maxBeds: b } = n;
  if (a !== undefined && b !== undefined) return a === b ? (a === 0 ? 'Studio' : String(a)) : `${a === 0 ? 'Studio' : a} to ${b}`;
  return a !== undefined ? `${a} or more` : `Up to ${b}`;
}
