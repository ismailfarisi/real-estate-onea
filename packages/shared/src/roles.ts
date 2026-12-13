/**
 * Fixed roles (no custom roles for now) and the permission matrix.
 *
 * Every permission is granted with a scope:
 *  - own:  records assigned to / created by the user
 *  - team: records of every agent in the teams the user leads (plus their own)
 *  - all:  every record in the brokerage (tenant)
 */
export const ROLES = ['owner', 'admin', 'team_leader', 'agent', 'listing_coordinator', 'marketing'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Owner',
  admin: 'Admin',
  team_leader: 'Team leader',
  agent: 'Agent',
  listing_coordinator: 'Listing coordinator',
  marketing: 'Marketing',
};

export const SCOPES = ['own', 'team', 'all'] as const;
export type Scope = (typeof SCOPES)[number];

export const PERMISSIONS = [
  'users.read',
  'users.manage',
  'teams.manage',
  'leads.read',
  'leads.create',
  'leads.update',
  'leads.assign',
  'leads.import',
  /** Delete a lead for good (spam, test or duplicate entries). Owner and admin only. */
  'leads.delete',
  'pool.claim',
  'pool.manage',
  'listings.read',
  'listings.create',
  'listings.update',
  'listings.approve',
  'deals.read',
  'deals.manage',
  'deals.payout',
  'cms.manage',
  /** Upload photos, floor plans, brochures and videos (for listings and website content). */
  'media.upload',
  'settings.manage',
  'reports.read',
  'audit.read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export type Grants = Partial<Record<Permission, Scope>>;

const ALL: Grants = Object.fromEntries(PERMISSIONS.map((p) => [p, 'all'])) as Grants;

export const ROLE_GRANTS: Record<Role, Grants> = {
  owner: ALL,
  admin: ALL,
  team_leader: {
    'users.read': 'team',
    'leads.read': 'team',
    'leads.create': 'team',
    'leads.update': 'team',
    'leads.assign': 'team',
    'pool.claim': 'own',
    'listings.read': 'all',
    'listings.create': 'team',
    'listings.update': 'team',
    'deals.read': 'team',
    'deals.manage': 'team',
    'reports.read': 'team',
    'media.upload': 'own',
  },
  agent: {
    'users.read': 'own',
    'leads.read': 'own',
    'leads.create': 'own',
    'leads.update': 'own',
    'pool.claim': 'own',
    'listings.read': 'all',
    'listings.create': 'own',
    'listings.update': 'own',
    'deals.read': 'own',
    'reports.read': 'own',
    'media.upload': 'own',
  },
  listing_coordinator: {
    'users.read': 'all',
    'listings.read': 'all',
    'listings.create': 'all',
    'listings.update': 'all',
    'media.upload': 'all',
  },
  marketing: {
    'listings.read': 'all',
    'cms.manage': 'all',
    'users.read': 'all',
    'media.upload': 'all',
  },
};

const RANK: Record<Scope, number> = { own: 1, team: 2, all: 3 };

/** Returns the scope a role holds for a permission, or null when it has none. */
export function scopeFor(role: Role, permission: Permission): Scope | null {
  return ROLE_GRANTS[role]?.[permission] ?? null;
}

export function can(role: Role, permission: Permission, atLeast: Scope = 'own'): boolean {
  const s = scopeFor(role, permission);
  return s !== null && RANK[s] >= RANK[atLeast];
}

/** Roles that can receive leads (auto-assignment, pool claims). */
export const LEAD_HOLDER_ROLES: Role[] = ['agent', 'team_leader'];
