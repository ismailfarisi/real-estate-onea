import type { CallEnd, CallState, Lang, NeedFinance, NeedTiming, Needs } from '@re/shared';

export const TIMING_WORDS: Record<NeedTiming, string> = { now: 'Right away', '3_months': 'Within 3 months', '6_months': 'Within 6 months', exploring: 'Just looking' };
export const FINANCE_WORDS: Record<NeedFinance, string> = { cash: 'Cash', mortgage: 'Mortgage', mortgage_approved: 'Mortgage, pre-approved', undecided: 'Not decided' };
export const CHANNEL_WORDS: Record<string, string> = { website: 'Website', whatsapp: 'WhatsApp', voice: 'Call' };
export const STATE_WORDS: Record<string, { text: string; tone: string }> = { assistant: { text: 'Assistant', tone: 'brand' }, staff: { text: 'With a person', tone: 'warn' }, closed: { text: 'Closed', tone: '' } };

export function bedsWanted(n: Needs) {
  const { minBeds: a, maxBeds: b } = n;
  if (a !== undefined && b !== undefined) return a === b ? (a === 0 ? 'Studio' : String(a)) : `${a === 0 ? 'Studio' : a} to ${b}`;
  return a !== undefined ? `${a} or more` : `Up to ${b}`;
}

export interface CallRow { id: string; direction: 'web' | 'phone'; state: CallState; end: CallEnd | null; about: string | null; language: Lang; at: string; seconds: number; leadId: string | null; conversationId: string | null; by: string | null; recorded: boolean }
export interface CallsReport { ready: boolean; web: boolean; usedMinutes: number; dailyMinutes: number; calls: CallRow[] }
const ENDS: Record<CallEnd, string> = { caller: 'They hung up', assistant: 'The assistant ended it', time: 'Reached the time limit', refused: 'They said no', opted_out: 'They asked not to be contacted', no_answer: 'No answer', error: 'Cut off by a fault', silence: 'Nobody spoke' };
export const callOutcome = (c: { state: CallState; end: CallEnd | null }) => (c.state === 'live' || c.state === 'starting' ? 'Going on now' : c.end ? ENDS[c.end] : c.state === 'missed' ? 'No answer' : 'Didn’t connect');
export const callLength = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
