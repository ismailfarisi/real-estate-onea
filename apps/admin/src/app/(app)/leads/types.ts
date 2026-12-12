import { followUpState } from '@re/shared';
import { due, money, when } from '@/lib/format';

/** One lead as the list and the board show it. */
export interface LeadCard {
  id: string; name: string; email: string | null; phone: string | null; source: string; purpose: string | null;
  budgetMin: string | null; budgetMax: string | null; stageId: string; stageName?: string; stageCategory?: string;
  assignedAgentId: string | null; agentName: string | null; assignedAt: string | null; firstContactedAt: string | null; responseDueAt: string | null;
  lastActivityAt: string | null; followUpAt: string | null; followUpNote: string | null; duplicateOfId: string | null; createdAt: string;
}

export interface BoardColumn { id: string; name: string; category: 'open' | 'won' | 'lost'; position: number; total: number; items: LeadCard[] }
export interface StageOption { id: string; name: string; category: 'open' | 'won' | 'lost' }
export interface AgentOption { id: string; name: string; status: string }

export function budget(l: Pick<LeadCard, 'budgetMin' | 'budgetMax'>) {
  if (!l.budgetMax && !l.budgetMin) return null;
  if (l.budgetMin && l.budgetMax) return `${money(l.budgetMin)} to ${money(l.budgetMax)}`;
  return l.budgetMax ? `Up to ${money(l.budgetMax)}` : `From ${money(l.budgetMin)}`;
}

/** The response timer, while the lead hasn't been contacted and is still open. */
export function responseChip(l: Pick<LeadCard, 'firstContactedAt' | 'responseDueAt'>, open: boolean) {
  if (!open || l.firstContactedAt) return null;
  const d = due(l.responseDueAt);
  return d ? { tone: d.late ? 'danger' : 'warn', text: d.late ? `Reply ${d.text}` : `Reply ${d.text}` } : null;
}

export function followUpChip(at: string | null) {
  const state = followUpState(at);
  if (!state) return null;
  if (state === 'overdue') return { tone: 'danger', text: `Follow-up missed · ${when(at)}` };
  if (state === 'today') return { tone: 'warn', text: `Follow up today · ${when(at).split(', ').pop()}` };
  return { tone: '', text: `Follow up ${when(at)}` };
}
