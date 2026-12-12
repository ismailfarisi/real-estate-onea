/** Pure commission maths. Money is handled in fils (integer) to avoid floating point drift. */
export interface SplitInput {
  agentId: string;
  /** Share of the brokerage commission credited to this agent, percent. */
  sharePercent: number;
  /** Agent's payout rate on their share, percent (e.g. 50 = agent keeps half). */
  agentRatePercent: number;
}

export interface SplitResult extends SplitInput {
  payoutAmount: number;
}

export function computeSplits(commissionTotal: number, splits: SplitInput[]): SplitResult[] {
  if (!splits.length) throw new Error('A deal needs at least one agent');
  const seen = new Set<string>();
  for (const s of splits) {
    if (seen.has(s.agentId)) throw new Error('Each agent can appear once in a split');
    seen.add(s.agentId);
    if (s.sharePercent <= 0 || s.sharePercent > 100) throw new Error('Each share must be above 0 and at most 100 percent');
    if (s.agentRatePercent < 0 || s.agentRatePercent > 100) throw new Error('Agent rate must be 0 to 100 percent');
  }
  const totalShare = splits.reduce((a, s) => a + s.sharePercent, 0);
  if (Math.abs(totalShare - 100) > 0.001) throw new Error(`Shares must add up to 100 percent (now ${totalShare})`);
  const fils = Math.round(commissionTotal * 100);
  return splits.map((s) => ({ ...s, payoutAmount: Math.round((fils * s.sharePercent * s.agentRatePercent) / 10_000) / 100 }));
}

/** Common Dubai default: 2% of a sale price, 5% of a yearly rent. Editable on every deal. */
export function suggestedCommission(purpose: 'sale' | 'rent' | 'off_plan', value: number): number {
  const rate = purpose === 'rent' ? 0.05 : 0.02;
  return Math.round(value * rate * 100) / 100;
}
