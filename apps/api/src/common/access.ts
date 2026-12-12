import { can, scopeFor, type Permission, type Role, type Scope } from '@re/shared';

/**
 * Which agents' records a user may touch for a given permission.
 * - all:    no agent filter (whole tenant)
 * - agents: only records owned by these user ids
 * - none:   nothing
 */
export type AgentFilter = { kind: 'all' } | { kind: 'agents'; ids: string[] } | { kind: 'none' };

export interface AccessContext {
  actorId: string;
  role: Role;
  /** Members of every team the actor leads (resolved from the database). */
  ledTeamMemberIds: string[];
}

export function agentFilter(ctx: AccessContext, permission: Permission): AgentFilter {
  const scope = scopeFor(ctx.role, permission);
  return filterForScope(scope, ctx);
}

export function filterForScope(scope: Scope | null, ctx: Pick<AccessContext, 'actorId' | 'ledTeamMemberIds'>): AgentFilter {
  switch (scope) {
    case 'all':
      return { kind: 'all' };
    case 'team':
      return { kind: 'agents', ids: unique([ctx.actorId, ...ctx.ledTeamMemberIds]) };
    case 'own':
      return { kind: 'agents', ids: [ctx.actorId] };
    default:
      return { kind: 'none' };
  }
}

/** True when a record owned by ownerId falls inside the filter. */
export function allows(filter: AgentFilter, ownerId: string | null | undefined): boolean {
  if (filter.kind === 'all') return true;
  if (filter.kind === 'none' || !ownerId) return false;
  return filter.ids.includes(ownerId);
}

export { can };

function unique(ids: string[]) {
  return [...new Set(ids)];
}
