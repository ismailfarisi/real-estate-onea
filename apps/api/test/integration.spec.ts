/**
 * End-to-end checks against a real Postgres (TEST_DATABASE_URL, default realestate_test).
 * Seeds the demo brokerage, then drives the HTTP API as different roles.
 * Skipped when the database can't be reached.
 */
import { describe, expect, it } from 'vitest';
import { dbUp, useApi } from './helpers.js';

describe.skipIf(!dbUp)('API against Postgres', () => {
  const h = useApi();
  const { api, q, tokens } = h;

  it('rejects requests without a token and wrong passwords', async () => {
    expect((await api('', 'GET', '/leads')).status).toBe(401);
    expect((await api('', 'POST', '/auth/login', { tenant: 'demo', email: 'sara@demo.test', password: 'nope' })).status).toBe(401);
  });

  it('scopes leads: agent → own, team leader → team, owner → all, marketing → none', async () => {
    const [sara] = await q(`select id from users where email = 'sara@demo.test'`);
    const own = await api('sara', 'GET', '/leads?pageSize=200');
    expect(own.body.items.every((l: { assignedAgentId: string }) => l.assignedAgentId === sara.id)).toBe(true);

    const team = await api('tl', 'GET', '/leads?pageSize=200');
    const teamIds = (await q(`select u.id from users u join teams t on t.id = u.team_id where t.name = 'Marina & Palm'`)).map((r) => r.id);
    expect(team.body.items.every((l: { assignedAgentId: string }) => teamIds.includes(l.assignedAgentId))).toBe(true);

    const all = await api('owner', 'GET', '/leads?pageSize=200');
    expect(all.body.total).toBeGreaterThan(team.body.total);
    expect((await api('mkt', 'GET', '/leads')).status).toBe(403);
  });

  it("blocks a team leader from another team's lead", async () => {
    const [other] = await q(`select l.id from leads l join users u on u.id = l.assigned_agent_id join teams t on t.id = u.team_id where t.name = 'Downtown & Business Bay' limit 1`);
    expect((await api('tl', 'GET', `/leads/${other.id}`)).status).toBe(403);
    expect((await api('tl2', 'GET', `/leads/${other.id}`)).status).toBe(200);
  });

  it('routes a website enquiry on a listing to its agent and a repeat person to the same agent', async () => {
    const [listing] = await q(`select l.id, l.agent_id from listings l join users u on u.id = l.agent_id where l.status = 'published' and u.role = 'agent' limit 1`);
    await api('', 'POST', '/public/demo/enquiries', { name: 'Route Test', phone: '+971 52 999 0001', listingId: listing.id });
    const [lead] = await q(`select assigned_agent_id, assignment_reason from leads where name = 'Route Test'`);
    expect(lead).toEqual({ assigned_agent_id: listing.agent_id, assignment_reason: 'listing_agent' });

    await api('', 'POST', '/public/demo/enquiries', { name: 'Route Test Again', phone: '0529990001', area: 'downtown-dubai' });
    const [repeat] = await q(`select assigned_agent_id, assignment_reason, duplicate_of_id from leads where name = 'Route Test Again'`);
    expect(repeat.assigned_agent_id).toBe(listing.agent_id);
    expect(repeat.assignment_reason).toBe('duplicate_owner');
    expect(repeat.duplicate_of_id).not.toBeNull();
  });

  it('escalates a lead nobody responded to, to the next agent in the same team', async () => {
    const r = await api('', 'POST', '/public/demo/enquiries', { name: 'Slow Response', phone: '+971 52 999 0002', area: 'dubai-marina' });
    expect(r.status).toBe(202);
    const [before] = await q(`select l.id, l.assigned_agent_id, u.team_id from leads l join users u on u.id = l.assigned_agent_id where l.name = 'Slow Response'`);
    await q(`update leads set response_due_at = now() - interval '1 minute' where id = $1`, [before.id]);
    const { JobsService } = await import('../src/modules/jobs/jobs.module.js');
    const moved = await h.get(JobsService).escalateOverdue((await q(`select id from tenants where slug = 'demo'`))[0].id);
    expect(moved).toBeGreaterThanOrEqual(1);
    const [after] = await q(`select l.assigned_agent_id, l.escalation_count, u.team_id from leads l join users u on u.id = l.assigned_agent_id where l.id = $1`, [before.id]);
    expect(after.assigned_agent_id).not.toBe(before.assigned_agent_id);
    expect(after.team_id).toBe(before.team_id);
    expect(after.escalation_count).toBe(1);
  });

  it('a logged call stops the no-response timer', async () => {
    const [lead] = await q(`select l.id from leads l join users u on u.id = l.assigned_agent_id where u.email = 'sara@demo.test' and l.first_contacted_at is null limit 1`);
    if (!lead) return;
    expect((await api('sara', 'POST', `/leads/${lead.id}/activities`, { type: 'call', body: 'Called' })).status).toBe(201);
    const [after] = await q(`select first_contacted_at, response_due_at from leads where id = $1`, [lead.id]);
    expect(after.first_contacted_at).not.toBeNull();
    expect(after.response_due_at).toBeNull();
  });

  it('enforces the daily pool claim cap and hides contact details until claimed', async () => {
    await api('owner', 'PATCH', '/settings', { pool: { dailyClaimCap: 2 } });
    const pool = await api('rahul', 'GET', '/pool');
    expect(pool.body.items[0].phone).toBeUndefined();
    const ids = pool.body.items.slice(0, 3).map((i: { id: string }) => i.id);
    expect((await api('rahul', 'POST', `/pool/${ids[0]}/claim`)).status).toBe(200);
    expect((await api('rahul', 'POST', `/pool/${ids[1]}/claim`)).status).toBe(200);
    const third = await api('rahul', 'POST', `/pool/${ids[2]}/claim`);
    expect(third.status).toBe(403);
    expect(third.body.message).toMatch(/limit of 2/);
    await api('owner', 'PATCH', '/settings', { pool: { dailyClaimCap: 20 } });
  });

  it('only approvers can approve, and only complete listings', async () => {
    const [pending] = await q(`select id from listings where status = 'pending_approval' and permit_number is null limit 1`);
    expect((await api('coord', 'POST', `/listings/${pending.id}/approve`)).status).toBe(403);
    const r = await api('admin', 'POST', `/listings/${pending.id}/approve`);
    expect(r.status).toBe(400);
    expect(r.body.missing).toContain('permitNumber');
    await api('coord', 'PATCH', `/listings/${pending.id}`, { permitNumber: '7999999', contract: { type: 'Form A', expiresAt: '2027-12-31' } });
    expect((await api('admin', 'POST', `/listings/${pending.id}/approve`)).body.status).toBe('published');
  });

  it('an agent cannot create a listing for someone else', async () => {
    const [other] = await q(`select id from users where email = 'rahul@demo.test'`);
    expect((await api('sara', 'POST', '/listings', { title: 'Not mine', purpose: 'sale', propertyType: 'apartment', agentId: other.id })).status).toBe(403);
    expect((await api('sara', 'POST', '/listings', { title: 'Mine', purpose: 'sale', propertyType: 'apartment' })).status).toBe(201);
  });

  it('terminating an agent hands open leads to the team leader, moves listings and locks them out', async () => {
    const [james] = await q(`select id from users where email = 'james@demo.test'`);
    const [tl] = await q(`select id from users where email = 'tl.marina@demo.test'`);
    const jamesLogin = await api('', 'POST', '/auth/login', { tenant: 'demo', email: 'james@demo.test', password: 'ChangeMe-2026!' });
    tokens.james = jamesLogin.body.token;
    const openBefore = await q(`select l.id from leads l join lead_stages s on s.id = l.stage_id where l.assigned_agent_id = $1 and s.category = 'open'`, [james.id]);

    const r = await api('admin', 'POST', `/users/${james.id}/terminate`, {});
    expect(r.status).toBe(200);
    expect(r.body.summary.leadsMoved).toBe(openBefore.length);
    const still = await q(`select id from leads l where assigned_agent_id = $1 and exists (select 1 from lead_stages s where s.id = l.stage_id and s.category = 'open')`, [james.id]);
    expect(still).toHaveLength(0);
    if (openBefore.length) expect((await q(`select assigned_agent_id from leads where id = $1`, [openBefore[0].id]))[0].assigned_agent_id).toBe(tl.id);
    expect(await q(`select id from listings where agent_id = $1`, [james.id])).toHaveLength(0);
    expect((await api('james', 'GET', '/auth/me')).status).toBe(401);
  });

  it('team leader dashboard covers each of their agents and nobody else', async () => {
    const r = await api('tl', 'GET', '/reports/dashboard');
    expect(r.status).toBe(200);
    expect(r.body.scope).toBe('team');
    const names = r.body.leaderboard.map((x: { name: string }) => x.name);
    expect(names).toContain('Sara Khalil');
    expect(names).not.toContain('Rahul Menon');
    const agentView = await api('sara', 'GET', '/reports/dashboard');
    expect(agentView.body.leaderboard.map((x: { name: string }) => x.name)).toEqual(['Sara Khalil']);
  });

  it('commission splits must add up to 100%', async () => {
    const [deal] = await q(`select id from deals where status = 'in_progress' limit 1`);
    const [a, b] = await q(`select id from users where role = 'agent' and status = 'active' limit 2`);
    expect((await api('owner', 'PUT', `/deals/${deal.id}/splits`, { splits: [{ agentId: a.id, sharePercent: 60 }, { agentId: b.id, sharePercent: 30 }] })).status).toBe(400);
    expect((await api('owner', 'PUT', `/deals/${deal.id}/splits`, { splits: [{ agentId: a.id, sharePercent: 60 }, { agentId: b.id, sharePercent: 40 }] })).status).toBe(200);
  });

  it('portal feeds include only approved listings switched on for that portal and never contract details', async () => {
    const res = await fetch(`${h.base}/feeds/demo/bayut.xml`);
    const xml = await res.text();
    expect(res.headers.get('content-type')).toMatch(/xml/);
    expect(xml).toContain('<Property_Ref_No>');
    expect(xml).not.toContain('ownerName');
    const pub = await api('', 'GET', '/public/demo/listings?pageSize=1');
    const detail = await api('', 'GET', `/public/demo/listings/${pub.body.items[0].slug}`);
    expect(detail.body.contract).toBeUndefined();
  });

  it('one brokerage never sees another brokerage\'s data', async () => {
    const bcrypt = (await import('bcryptjs')).default;
    await q(`delete from tenants where slug = 'other'`);
    const [t] = await q(`insert into tenants (name, slug) values ('Other Realty', 'other') returning id`);
    await q(`insert into users (tenant_id, email, password_hash, name, role) values ($1, 'owner@other.test', $2, 'Other Owner', 'owner')`, [t.id, await bcrypt.hash('other-pass-123', 10)]);
    // Sign-in is limited to 10 a minute per address and the setup used them up, so come from another address.
    const signIn = (tenant: string, email: string, password: string) =>
      fetch(h.base + '/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
        body: JSON.stringify({ tenant, email, password }),
      });
    const login = await signIn('other', 'owner@other.test', 'other-pass-123');
    expect(login.status).toBe(200);
    tokens.other = ((await login.json()) as { token: string }).token;

    const [demoLead] = await q(`select l.id from leads l join tenants t on t.id = l.tenant_id where t.slug = 'demo' limit 1`);
    const [demoListing] = await q(`select l.id from listings l join tenants t on t.id = l.tenant_id where t.slug = 'demo' limit 1`);
    expect((await api('other', 'GET', '/leads?pageSize=200')).body.items).toHaveLength(0);
    expect((await api('other', 'GET', `/leads/${demoLead.id}`)).status).toBe(404);
    expect((await api('other', 'GET', `/listings/${demoListing.id}`)).status).toBe(404);
    // A demo user's email with the other brokerage's slug must not sign in.
    const { DEMO_PASSWORD } = await import('../src/database/seed.js');
    expect((await signIn('other', 'owner@demo.test', DEMO_PASSWORD)).status).toBe(401);
    await q(`delete from tenants where slug = 'other'`);
  });

  it('an agent on leave keeps their leads, and their team leader can still move them when something is urgent', async () => {
    const [sara] = await q(`select id, team_id from users where email = 'sara@demo.test'`);
    const [cover] = await q(`select id from users where team_id = $1 and role = 'agent' and status = 'active' and id <> $2 limit 1`, [sara.team_id, sara.id]);
    const openOf = async (id: string) => q(`select l.id from leads l join lead_stages s on s.id = l.stage_id where l.assigned_agent_id = $1 and s.category = 'open'`, [id]);
    const before = await openOf(sara.id);
    expect(before.length).toBeGreaterThan(1);

    const today = new Date();
    const later = new Date(today.getTime() + 7 * 86_400_000);
    const leave = await api('admin', 'POST', `/users/${sara.id}/leave`, { startsAt: today.toISOString(), endsAt: later.toISOString(), strategy: 'keep' });
    expect(leave.status).toBe(200);
    expect((await q(`select status from users where id = $1`, [sara.id]))[0].status).toBe('on_leave');
    expect(await openOf(sara.id)).toHaveLength(before.length);

    // One urgent lead, by hand.
    expect((await api('tl', 'POST', `/leads/${before[0].id}/assign`, { agentId: cover.id, reason: 'urgent while on leave' })).status).toBeLessThan(300);
    expect((await q(`select assigned_agent_id from leads where id = $1`, [before[0].id]))[0].assigned_agent_id).toBe(cover.id);
    // Then the rest at once.
    const all = await api('tl', 'POST', '/leads/reassign-all', { fromAgentId: sara.id, toAgentId: cover.id });
    expect(all.status).toBeLessThan(300);
    expect(all.body.moved).toBe(before.length - 1);
    expect(await openOf(sara.id)).toHaveLength(0);
    // An agent can't move a colleague's leads.
    expect((await api('rahul', 'POST', '/leads/reassign-all', { fromAgentId: cover.id, toAgentId: sara.id })).status).toBe(403);
  });
});
