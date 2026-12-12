import { describe, expect, it } from 'vitest';
import { computeSplits, suggestedCommission } from './commission.js';

describe('commission', () => {
  it('splits commission by share and agent rate', () => {
    const r = computeSplits(49_000, [
      { agentId: 'a', sharePercent: 70, agentRatePercent: 50 },
      { agentId: 'b', sharePercent: 30, agentRatePercent: 50 },
    ]);
    expect(r.map((x) => x.payoutAmount)).toEqual([17_150, 7_350]);
  });
  it('rounds to fils without drift', () => {
    const r = computeSplits(1000, [
      { agentId: 'a', sharePercent: 33.33, agentRatePercent: 60 },
      { agentId: 'b', sharePercent: 33.33, agentRatePercent: 60 },
      { agentId: 'c', sharePercent: 33.34, agentRatePercent: 60 },
    ]);
    expect(r.map((x) => x.payoutAmount)).toEqual([199.98, 199.98, 200.04]);
  });
  it('rejects shares that do not add up to 100 or repeat an agent', () => {
    expect(() => computeSplits(100, [{ agentId: 'a', sharePercent: 90, agentRatePercent: 50 }])).toThrow(/100 percent/);
    expect(() => computeSplits(100, [{ agentId: 'a', sharePercent: 50, agentRatePercent: 50 }, { agentId: 'a', sharePercent: 50, agentRatePercent: 50 }])).toThrow(/once/);
    expect(() => computeSplits(100, [])).toThrow();
  });
  it('suggests 2% on sales and 5% on rentals', () => {
    expect(suggestedCommission('sale', 2_000_000)).toBe(40_000);
    expect(suggestedCommission('rent', 100_000)).toBe(5_000);
  });
});
