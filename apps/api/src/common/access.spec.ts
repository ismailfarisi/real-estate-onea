import { can, PERMISSIONS, ROLE_GRANTS, ROLES, scopeFor } from '@re/shared';
import { describe, expect, it } from 'vitest';
import { agentFilter, allows } from './access.js';

describe('role permission matrix', () => {
  it('only grants known permissions and scopes', () => {
    for (const role of ROLES) {
      for (const [perm, scope] of Object.entries(ROLE_GRANTS[role])) {
        expect(PERMISSIONS).toContain(perm);
        expect(['own', 'team', 'all']).toContain(scope);
      }
    }
  });

  it('owner and admin can do everything across the brokerage', () => {
    for (const p of PERMISSIONS) {
      expect(scopeFor('owner', p)).toBe('all');
      expect(scopeFor('admin', p)).toBe('all');
    }
  });

  it('an agent sees only their own leads but every listing', () => {
    expect(scopeFor('agent', 'leads.read')).toBe('own');
    expect(scopeFor('agent', 'listings.read')).toBe('all');
    expect(can('agent', 'listings.approve')).toBe(false);
    expect(can('agent', 'leads.assign')).toBe(false);
  });

  it("a team leader sees their team's leads, deals and metrics", () => {
    expect(scopeFor('team_leader', 'leads.read')).toBe('team');
    expect(scopeFor('team_leader', 'deals.read')).toBe('team');
    expect(scopeFor('team_leader', 'reports.read')).toBe('team');
    expect(can('team_leader', 'leads.assign', 'team')).toBe(true);
    expect(can('team_leader', 'leads.read', 'all')).toBe(false);
  });

  it('only owner and admin approve listings, manage settings or pay commission', () => {
    for (const role of ROLES) {
      const allowed = role === 'owner' || role === 'admin';
      expect(can(role, 'listings.approve')).toBe(allowed);
      expect(can(role, 'settings.manage')).toBe(allowed);
      expect(can(role, 'deals.payout')).toBe(allowed);
    }
  });

  it('marketing manages the website but cannot see leads or deals', () => {
    expect(can('marketing', 'cms.manage')).toBe(true);
    expect(can('marketing', 'leads.read')).toBe(false);
    expect(can('marketing', 'deals.read')).toBe(false);
  });

  it('a listing coordinator edits all listings but cannot approve them or see leads', () => {
    expect(scopeFor('listing_coordinator', 'listings.update')).toBe('all');
    expect(can('listing_coordinator', 'listings.approve')).toBe(false);
    expect(can('listing_coordinator', 'leads.read')).toBe(false);
  });
});

describe('agentFilter', () => {
  const members = ['a1', 'a2'];
  it('own → only the user', () => {
    expect(agentFilter({ actorId: 'me', role: 'agent', ledTeamMemberIds: [] }, 'leads.read')).toEqual({ kind: 'agents', ids: ['me'] });
  });
  it('team → the leader plus everyone in the teams they lead', () => {
    const f = agentFilter({ actorId: 'tl', role: 'team_leader', ledTeamMemberIds: members }, 'leads.read');
    expect(f).toEqual({ kind: 'agents', ids: ['tl', 'a1', 'a2'] });
    expect(allows(f, 'a2')).toBe(true);
    expect(allows(f, 'other')).toBe(false);
  });
  it('all → no filter', () => {
    expect(agentFilter({ actorId: 'x', role: 'admin', ledTeamMemberIds: [] }, 'leads.read')).toEqual({ kind: 'all' });
  });
  it('no grant → nothing, and unowned records are never allowed under a filter', () => {
    const f = agentFilter({ actorId: 'x', role: 'marketing', ledTeamMemberIds: [] }, 'leads.read');
    expect(f).toEqual({ kind: 'none' });
    expect(allows(f, 'x')).toBe(false);
    expect(allows({ kind: 'agents', ids: ['x'] }, null)).toBe(false);
  });
});
