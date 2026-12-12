import { DEFAULT_SETTINGS, mergeSettings, type TenantSettings } from '@re/shared';
import { describe, expect, it } from 'vitest';
import { canClaimFromPool, decideAssignment, decideEscalation, decideHandover, pickRoundRobin, responseDeadline, shouldReturnToPool, type Candidate } from './engine.js';

const t = (min: number) => new Date(Date.UTC(2026, 11, 1, 8, min));
const agent = (id: string, teamId: string | null, lastMin: number | null, extra: Partial<Candidate> = {}): Candidate => ({
  id, role: 'agent', teamId, status: 'active', lastAssignedAt: lastMin === null ? null : t(lastMin), ...extra,
});
const settings = (patch: Parameters<typeof mergeSettings>[0] = {}): TenantSettings => mergeSettings(patch);

const a1 = agent('a1', 'marina', 10);
const a2 = agent('a2', 'marina', 5);
const a3 = agent('a3', 'downtown', 1);
const a4 = agent('a4', 'downtown', null);
const leader = agent('tl', 'marina', 0, { role: 'team_leader' });
const all = [a1, a2, a3, a4, leader];

describe('pickRoundRobin', () => {
  it('picks the agent who waited longest, never-assigned first', () => {
    expect(pickRoundRobin(all)?.id).toBe('a4');
    expect(pickRoundRobin([a1, a2, a3])?.id).toBe('a3');
  });
  it('is stable on ties and respects exclusions', () => {
    expect(pickRoundRobin([agent('b', null, 1), agent('a', null, 1)])?.id).toBe('a');
    expect(pickRoundRobin([a1, a2], ['a2'])?.id).toBe('a1');
    expect(pickRoundRobin([])).toBeNull();
  });
});

describe('decideAssignment', () => {
  it('sends a lead on a listing to the listing agent', () => {
    expect(decideAssignment({ settings: DEFAULT_SETTINGS, candidates: all, listingAgent: a1 })).toEqual({ agentId: 'a1', reason: 'listing_agent' });
  });

  it('sends a repeat person to the agent who already has them, before listing rules', () => {
    expect(decideAssignment({ settings: DEFAULT_SETTINGS, candidates: all, listingAgent: a1, duplicateOwner: a3 })).toEqual({ agentId: 'a3', reason: 'duplicate_owner' });
  });

  it('ignores the repeat owner when the brokerage treats repeats as new leads', () => {
    const s = settings({ duplicates: { strategy: 'new_assignment' } });
    expect(decideAssignment({ settings: s, candidates: all, listingAgent: a1, duplicateOwner: a3 }).agentId).toBe('a1');
  });

  it('routes an area lead round-robin inside the area team, agents before the leader', () => {
    expect(decideAssignment({ settings: DEFAULT_SETTINGS, candidates: all, areaTeamId: 'marina' })).toEqual({ agentId: 'a2', reason: 'area_team' });
  });

  it('gives an area lead to the team leader when no agent in that team is free', () => {
    const away = [agent('a1', 'marina', 1, { status: 'on_leave' }), leader, a3];
    expect(decideAssignment({ settings: DEFAULT_SETTINGS, candidates: away, areaTeamId: 'marina' })).toEqual({ agentId: 'tl', reason: 'area_team' });
  });

  it('falls back to brokerage-wide round-robin among agents only', () => {
    expect(decideAssignment({ settings: DEFAULT_SETTINGS, candidates: all })).toEqual({ agentId: 'a4', reason: 'round_robin' });
  });

  it('can fall back to the pool instead', () => {
    expect(decideAssignment({ settings: settings({ assignment: { fallback: 'pool' } }), candidates: all })).toEqual({ agentId: null, reason: 'pool' });
  });

  it('skips the listing agent while they are on leave (default) and uses them when leave does not pause', () => {
    const onLeave = agent('a1', 'marina', 10, { status: 'on_leave' });
    expect(decideAssignment({ settings: DEFAULT_SETTINGS, candidates: [onLeave, a2], listingAgent: onLeave }).agentId).toBe('a2');
    const s = settings({ agentExit: { pauseAssignmentsOnLeave: false } });
    expect(decideAssignment({ settings: s, candidates: [onLeave, a2], listingAgent: onLeave }).agentId).toBe('a1');
  });

  it('never assigns to a terminated agent or a non-sales role', () => {
    const gone = agent('a1', 'marina', 0, { status: 'terminated' });
    const admin = agent('ad', null, null, { role: 'admin' });
    expect(decideAssignment({ settings: DEFAULT_SETTINGS, candidates: [gone, admin], listingAgent: gone })).toEqual({ agentId: null, reason: 'no_eligible_agent' });
  });

  it('can turn the listing and area rules off', () => {
    const s = settings({ assignment: { useListingAgent: false, useAreaTeam: false } });
    expect(decideAssignment({ settings: s, candidates: all, listingAgent: a1, areaTeamId: 'marina' })).toEqual({ agentId: 'a4', reason: 'round_robin' });
  });

  it('puts bulk imports in the pool', () => {
    expect(decideAssignment({ settings: DEFAULT_SETTINGS, candidates: all, forcePool: true })).toEqual({ agentId: null, reason: 'pool' });
  });
});

describe('decideEscalation', () => {
  const base = { settings: DEFAULT_SETTINGS, candidates: all, teamLeader: leader, escalationCount: 0, alreadyTried: [] };

  it('moves to the next agent in the same team first', () => {
    expect(decideEscalation({ ...base, current: a1 })).toEqual({ agentId: 'a2', reason: 'round_robin' });
  });

  it('goes outside the team when nobody else in it is free', () => {
    expect(decideEscalation({ ...base, current: a1, alreadyTried: ['a2'] })).toEqual({ agentId: 'a4', reason: 'round_robin' });
  });

  it('goes to the team leader when the brokerage chose that', () => {
    const s = settings({ noResponse: { action: 'team_leader' } });
    expect(decideEscalation({ ...base, settings: s, current: a1 })).toEqual({ agentId: 'tl', reason: 'team_leader' });
  });

  it('stops bouncing after the maximum and hands it to the team leader, then the pool', () => {
    expect(decideEscalation({ ...base, current: a1, escalationCount: 3 })).toEqual({ agentId: 'tl', reason: 'team_leader' });
    expect(decideEscalation({ ...base, current: a1, escalationCount: 3, alreadyTried: ['tl'] })).toEqual({ agentId: null, reason: 'pool' });
  });
});

describe('decideHandover (termination / leave)', () => {
  const base = { settings: DEFAULT_SETTINGS, candidates: all.filter((c) => c.id !== 'a1'), teamLeader: leader, leaving: a1 };
  it('an agent picked by the manager always wins', () => {
    expect(decideHandover({ ...base, strategy: 'pool', explicitTargetId: 'a3' })).toEqual({ agentId: 'a3', reason: 'manual' });
  });
  it('default: the team leader', () => {
    expect(decideHandover({ ...base, strategy: 'team_leader' })).toEqual({ agentId: 'tl', reason: 'team_leader' });
  });
  it('round-robin prefers the same team', () => {
    expect(decideHandover({ ...base, strategy: 'round_robin' })).toEqual({ agentId: 'a2', reason: 'round_robin' });
  });
  it('falls back to rotation when there is no team leader, and to the pool when nobody is free', () => {
    expect(decideHandover({ ...base, teamLeader: null, strategy: 'team_leader' }).agentId).toBe('a2');
    expect(decideHandover({ ...base, candidates: [], teamLeader: null, strategy: 'round_robin' })).toEqual({ agentId: null, reason: 'pool' });
  });
  it('keep leaves leads with the agent (leave)', () => {
    expect(decideHandover({ ...base, strategy: 'keep' })).toEqual({ agentId: 'a1', reason: 'keep' });
  });
});

describe('pool and timers', () => {
  it('enforces the daily claim cap', () => {
    const s = settings({ pool: { dailyClaimCap: 2 } });
    expect(canClaimFromPool(1, s).ok).toBe(true);
    expect(canClaimFromPool(2, s).ok).toBe(false);
  });
  it('sets the response deadline from settings, or none when switched off', () => {
    expect(responseDeadline(t(0), DEFAULT_SETTINGS)).toEqual(t(30));
    expect(responseDeadline(t(0), settings({ noResponse: { enabled: false } }))).toBeNull();
  });
  it('returns unworked pool leads after the set hours, counting from the latest activity', () => {
    const s = settings({ pool: { returnAfterHours: 24 } });
    const claimed = new Date('2026-12-01T00:00:00Z');
    expect(shouldReturnToPool({ claimedFromPoolAt: claimed, lastActivityAt: null }, new Date('2026-12-02T00:00:00Z'), s)).toBe(true);
    expect(shouldReturnToPool({ claimedFromPoolAt: claimed, lastActivityAt: new Date('2026-12-01T12:00:00Z') }, new Date('2026-12-02T00:00:00Z'), s)).toBe(false);
    expect(shouldReturnToPool({ claimedFromPoolAt: null, lastActivityAt: null }, new Date(), s)).toBe(false);
  });
});
