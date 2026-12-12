/**
 * Lead routing rules as pure functions: no database, no clock, no randomness.
 * The services load the facts, call these, then write the result. That keeps the
 * business rules easy to read, test and change per brokerage.
 */
import type { Role, TenantSettings, UserStatus } from '@re/shared';

export interface Candidate {
  id: string;
  role: Role;
  teamId: string | null;
  status: UserStatus;
  lastAssignedAt: Date | null;
}

export type AssignmentReason =
  | 'duplicate_owner'
  | 'listing_agent'
  | 'area_team'
  | 'round_robin'
  | 'team_leader'
  | 'manual'
  | 'pool_claim';

export type Decision =
  | { agentId: string; reason: AssignmentReason }
  | { agentId: null; reason: 'pool' | 'no_eligible_agent' };

const HOLDERS: Role[] = ['agent', 'team_leader'];

/** Can this person receive new leads right now? */
export function isAvailable(c: Candidate | null | undefined, settings: TenantSettings): c is Candidate {
  if (!c || !HOLDERS.includes(c.role)) return false;
  if (c.status === 'active') return true;
  if (c.status === 'on_leave') return !settings.agentExit.pauseAssignmentsOnLeave;
  return false;
}

/** Fair rotation: whoever has waited longest since their last lead (never-assigned first). */
export function pickRoundRobin(candidates: Candidate[], exclude: string[] = []): Candidate | null {
  const pool = candidates.filter((c) => !exclude.includes(c.id));
  if (!pool.length) return null;
  return [...pool].sort((a, b) => {
    const at = a.lastAssignedAt?.getTime() ?? -Infinity;
    const bt = b.lastAssignedAt?.getTime() ?? -Infinity;
    return at === bt ? a.id.localeCompare(b.id) : at - bt;
  })[0];
}

export interface AssignmentInput {
  settings: TenantSettings;
  /** Agent already holding an earlier lead for the same phone/email (incl. a pool claim not yet contacted). */
  duplicateOwner?: Candidate | null;
  /** Agent of the listing the lead enquired about. */
  listingAgent?: Candidate | null;
  /** Team covering the area the lead asked about. */
  areaTeamId?: string | null;
  /** Every lead holder in the brokerage. */
  candidates: Candidate[];
  /** Agents not to pick (e.g. already tried during escalation). */
  exclude?: string[];
  /** Bulk imports always go to the pool. */
  forcePool?: boolean;
}

/** Decides who gets a new lead. Order: repeat person → listing agent → area team → fallback. */
export function decideAssignment(input: AssignmentInput): Decision {
  const { settings, exclude = [] } = input;
  if (input.forcePool) return { agentId: null, reason: 'pool' };
  const available = input.candidates.filter((c) => isAvailable(c, settings) && !exclude.includes(c.id));

  if (settings.duplicates.strategy === 'existing_agent' && isAvailable(input.duplicateOwner, settings) && !exclude.includes(input.duplicateOwner.id)) {
    return { agentId: input.duplicateOwner.id, reason: 'duplicate_owner' };
  }

  if (settings.assignment.useListingAgent && isAvailable(input.listingAgent, settings) && !exclude.includes(input.listingAgent.id)) {
    return { agentId: input.listingAgent.id, reason: 'listing_agent' };
  }

  if (settings.assignment.useAreaTeam && input.areaTeamId) {
    const team = available.filter((c) => c.teamId === input.areaTeamId);
    // Agents first; the team leader only takes area leads when no agent in the team is available.
    const pick = pickRoundRobin(team.filter((c) => c.role === 'agent')) ?? pickRoundRobin(team);
    if (pick) return { agentId: pick.id, reason: 'area_team' };
  }

  if (settings.assignment.fallback === 'pool') return { agentId: null, reason: 'pool' };

  const pick = pickRoundRobin(available.filter((c) => c.role === 'agent'));
  return pick ? { agentId: pick.id, reason: 'round_robin' } : { agentId: null, reason: 'no_eligible_agent' };
}

export interface EscalationInput {
  settings: TenantSettings;
  current: Candidate;
  /** Leader of the current agent's team, if any. */
  teamLeader: Candidate | null;
  candidates: Candidate[];
  escalationCount: number;
  /** Agents who already held this lead without responding. */
  alreadyTried: string[];
}

/**
 * The assigned agent did not log a first contact in time. Move the lead on:
 * to the next agent in rotation or to the team leader (per brokerage), and after
 * maxEscalations stop bouncing it and give it to the team leader, else the pool.
 */
export function decideEscalation(input: EscalationInput): Decision {
  const { settings, current, teamLeader } = input;
  const tried = [...new Set([...input.alreadyTried, current.id])];
  const leaderOk = isAvailable(teamLeader, settings) && teamLeader.id !== current.id;

  if (input.escalationCount >= settings.noResponse.maxEscalations) {
    return leaderOk && !tried.includes(teamLeader.id) ? { agentId: teamLeader.id, reason: 'team_leader' } : { agentId: null, reason: 'pool' };
  }

  if (settings.noResponse.action === 'team_leader' && leaderOk && !tried.includes(teamLeader.id)) {
    return { agentId: teamLeader.id, reason: 'team_leader' };
  }

  const available = input.candidates.filter((c) => isAvailable(c, settings) && c.role === 'agent' && !tried.includes(c.id));
  // Stay inside the same team when someone there is free, so area leads keep their area expertise.
  const sameTeam = current.teamId ? available.filter((c) => c.teamId === current.teamId) : [];
  const next = pickRoundRobin(sameTeam) ?? pickRoundRobin(available);
  if (next) return { agentId: next.id, reason: 'round_robin' };
  return leaderOk && !tried.includes(teamLeader.id) ? { agentId: teamLeader.id, reason: 'team_leader' } : { agentId: null, reason: 'pool' };
}

export type ExitStrategy = 'team_leader' | 'round_robin' | 'pool' | 'keep';

/**
 * Where one open lead of a leaving or terminated agent goes.
 * An explicit target chosen by the person doing the hand-over always wins.
 */
export function decideHandover(input: {
  settings: TenantSettings;
  strategy: ExitStrategy;
  leaving: Candidate;
  teamLeader: Candidate | null;
  candidates: Candidate[];
  explicitTargetId?: string | null;
}): Decision | { agentId: string; reason: 'keep' } {
  const { settings, leaving, teamLeader } = input;
  if (input.explicitTargetId) {
    const target = input.candidates.find((c) => c.id === input.explicitTargetId);
    if (target && target.id !== leaving.id && target.status !== 'terminated') return { agentId: target.id, reason: 'manual' };
  }
  switch (input.strategy) {
    case 'keep':
      return { agentId: leaving.id, reason: 'keep' };
    case 'pool':
      return { agentId: null, reason: 'pool' };
    case 'team_leader':
      if (isAvailable(teamLeader, settings) && teamLeader.id !== leaving.id) return { agentId: teamLeader.id, reason: 'team_leader' };
      return rotateAway(input);
    case 'round_robin':
      return rotateAway(input);
  }
}

/** Next agent in rotation, preferring the leaving agent's own team. */
function rotateAway(input: { settings: TenantSettings; leaving: Candidate; candidates: Candidate[] }): Decision {
  const others = input.candidates.filter((c) => isAvailable(c, input.settings) && c.role === 'agent' && c.id !== input.leaving.id);
  const sameTeam = input.leaving.teamId ? others.filter((c) => c.teamId === input.leaving.teamId) : [];
  const pick = pickRoundRobin(sameTeam) ?? pickRoundRobin(others);
  return pick ? { agentId: pick.id, reason: 'round_robin' } : { agentId: null, reason: 'pool' };
}

/** Daily pool claim cap; 0 means agents cannot claim. */
export function canClaimFromPool(claimedToday: number, settings: TenantSettings): { ok: true } | { ok: false; reason: string } {
  const cap = settings.pool.dailyClaimCap;
  if (claimedToday >= cap) return { ok: false, reason: `You've reached today's limit of ${cap} leads from the pool` };
  return { ok: true };
}

/** When a newly assigned lead must have its first contact logged. */
export function responseDeadline(assignedAt: Date, settings: TenantSettings): Date | null {
  if (!settings.noResponse.enabled) return null;
  return new Date(assignedAt.getTime() + settings.noResponse.minutes * 60_000);
}

/** Has a claimed pool lead gone unworked long enough to go back? */
export function shouldReturnToPool(lead: { claimedFromPoolAt: Date | null; lastActivityAt: Date | null }, now: Date, settings: TenantSettings): boolean {
  const hours = settings.pool.returnAfterHours;
  if (!hours || !lead.claimedFromPoolAt) return false;
  const since = lead.lastActivityAt && lead.lastActivityAt > lead.claimedFromPoolAt ? lead.lastActivityAt : lead.claimedFromPoolAt;
  return now.getTime() - since.getTime() >= hours * 3_600_000;
}
