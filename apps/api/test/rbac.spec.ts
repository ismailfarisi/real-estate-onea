/**
 * Who can do what. Every row says, in plain terms, which roles may call an endpoint.
 * Changing a role's rights on purpose means changing this table too; changing them by
 * accident breaks this test.
 *
 * Rows use ids that belong to nothing, or bodies that fail validation, so nothing is changed:
 * the permission check runs first, so a role without the right gets 403 and a role with it
 * gets past the check (400 for the bad body, 404 for the missing record, or 200).
 */
import { describe, expect, it } from 'vitest';
import { dbUp, NO_SUCH_ID, useApi } from './helpers.js';

const X = NO_SUCH_ID;
type Who = 'owner' | 'admin' | 'tl' | 'sara' | 'coord' | 'mkt';
const EVERYONE: Who[] = ['owner', 'admin', 'tl', 'sara', 'coord', 'mkt'];
const MANAGERS: Who[] = ['owner', 'admin'];
const SALES: Who[] = ['owner', 'admin', 'tl', 'sara'];

const MATRIX: Array<[method: string, path: string, body: unknown, allowed: Who[]]> = [
  // Leads
  ['GET', '/leads', undefined, SALES],
  ['POST', '/leads', {}, SALES],
  ['POST', '/leads/import', {}, MANAGERS],
  ['POST', '/leads/reassign-all', {}, ['owner', 'admin', 'tl']],
  ['GET', '/leads/board', undefined, SALES],
  ['POST', '/leads/bulk', {}, SALES],
  ['PUT', `/leads/${X}/follow-up`, {}, SALES],
  ['DELETE', `/leads/${X}/follow-up`, undefined, SALES],
  ['GET', `/leads/${X}`, undefined, SALES],
  ['PATCH', `/leads/${X}`, {}, SALES],
  ['POST', `/leads/${X}/stage`, {}, SALES],
  ['POST', `/leads/${X}/activities`, {}, SALES],
  ['POST', `/leads/${X}/assign`, {}, ['owner', 'admin', 'tl']],
  ['DELETE', `/leads/${X}`, undefined, MANAGERS],
  ['GET', '/lead-stages', undefined, EVERYONE],
  ['POST', '/lead-stages', {}, MANAGERS],
  ['PATCH', `/lead-stages/${X}`, { position: -1 }, MANAGERS],
  ['DELETE', `/lead-stages/${X}`, undefined, MANAGERS],
  // Chats with the assistant, and the viewing diary
  ['GET', '/chats', undefined, SALES],
  ['GET', `/chats/${X}`, undefined, SALES],
  ['POST', `/chats/${X}/messages/${X}/approve`, {}, SALES],
  ['POST', `/chats/${X}/messages/${X}/reject`, undefined, SALES],
  ['POST', `/chats/${X}/reply`, {}, SALES],
  ['POST', `/chats/${X}/take`, undefined, SALES],
  ['POST', `/chats/${X}/hand-back`, undefined, SALES],
  ['POST', `/chats/${X}/close`, undefined, SALES],
  ['GET', '/viewings', undefined, SALES],
  ['POST', '/viewings', {}, SALES],
  ['PATCH', `/viewings/${X}`, {}, SALES],
  ['GET', '/assistant/report', undefined, MANAGERS],
  // Inventory
  ['GET', '/inventory/sources', undefined, EVERYONE],
  ['GET', '/inventory/providers', undefined, MANAGERS],
  ['GET', '/inventory/projects', undefined, MANAGERS],
  ['POST', '/inventory/sources', {}, MANAGERS],
  ['PATCH', `/inventory/sources/${X}`, {}, MANAGERS],
  ['POST', `/inventory/sources/${X}/lists`, { table: [['Unit', 'Price'], ['101', '1,000,000']] }, ['owner', 'admin', 'coord']],
  ['POST', `/inventory/sources/${X}/check`, undefined, ['owner', 'admin', 'coord']],
  ['GET', '/inventory/lists', undefined, ['owner', 'admin', 'coord']],
  ['GET', `/inventory/lists/${X}`, undefined, ['owner', 'admin', 'coord']],
  ['POST', `/inventory/lists/${X}/decision`, {}, MANAGERS],
  ['GET', '/inventory/units', undefined, EVERYONE],
  ['GET', `/inventory/units/${X}`, undefined, EVERYONE],
  ['PATCH', `/inventory/units/${X}`, {}, MANAGERS],
  ['POST', `/inventory/units/${X}/listing`, {}, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['GET', '/inventory/checks', undefined, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['POST', `/listings/${X}/confirm`, undefined, ['owner', 'admin', 'tl', 'sara', 'coord']],
  // Investors
  ['GET', '/investors', undefined, SALES],
  ['POST', '/investors', {}, SALES],
  ['GET', '/investors/reports', undefined, SALES],
  ['GET', `/investors/reports/${X}`, undefined, SALES],
  ['PATCH', `/investors/reports/${X}`, {}, SALES],
  ['POST', `/investors/reports/${X}/decision`, {}, SALES],
  ['GET', `/investors/${X}`, undefined, SALES],
  ['PATCH', `/investors/${X}`, {}, SALES],
  ['POST', `/investors/${X}/reports`, {}, SALES],
  ['GET', '/market-figures', undefined, EVERYONE],
  ['POST', '/market-figures', {}, MANAGERS],
  ['DELETE', `/market-figures/${X}`, undefined, MANAGERS],
  // Voice calls
  ['GET', '/calls', undefined, SALES],
  ['GET', `/calls/leads/${X}`, undefined, SALES],
  ['POST', `/calls/leads/${X}/consent`, {}, SALES],
  ['PATCH', `/calls/leads/${X}/consent`, {}, SALES],
  ['POST', `/calls/leads/${X}/dial`, {}, SALES],
  // Lead pool
  ['GET', '/pool', undefined, SALES],
  ['POST', `/pool/${X}/claim`, undefined, SALES],
  ['POST', `/pool/${X}/release`, undefined, SALES],
  // Listings
  ['GET', '/listings', undefined, EVERYONE],
  ['GET', `/listings/${X}`, undefined, EVERYONE],
  ['POST', '/listings', {}, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['PATCH', `/listings/${X}`, {}, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['POST', `/listings/${X}/submit`, undefined, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['POST', `/listings/${X}/approve`, undefined, MANAGERS],
  ['POST', `/listings/${X}/reject`, {}, MANAGERS],
  ['POST', `/listings/${X}/archive`, undefined, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['POST', `/listings/${X}/restore`, undefined, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['POST', `/listings/${X}/duplicate`, undefined, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['DELETE', `/listings/${X}`, undefined, ['owner', 'admin', 'tl', 'sara', 'coord']],
  ['POST', '/listings/bulk', {}, ['owner', 'admin', 'tl', 'sara', 'coord']],
  // Deals and commission
  ['GET', '/deals', undefined, SALES],
  ['GET', `/deals/${X}`, undefined, SALES],
  ['POST', '/deals', {}, ['owner', 'admin', 'tl']],
  ['PATCH', `/deals/${X}`, {}, ['owner', 'admin', 'tl']],
  ['PUT', `/deals/${X}/splits`, {}, ['owner', 'admin', 'tl']],
  ['PATCH', `/deals/splits/${X}/payout`, {}, MANAGERS],
  // People, teams and areas
  ['GET', '/users', undefined, EVERYONE],
  // Agents and team leaders only see people in their own scope, so a stranger is 403 for them.
  ['GET', `/users/${X}`, undefined, ['owner', 'admin', 'coord', 'mkt']],
  ['POST', '/users', {}, MANAGERS],
  ['PATCH', `/users/${X}`, { email: 'not-an-email' }, MANAGERS],
  ['PATCH', `/users/${X}/profile`, { photoUrl: 'javascript:alert(1)' }, ['owner', 'admin', 'mkt']],
  ['POST', `/users/${X}/terminate`, {}, MANAGERS],
  ['POST', `/users/${X}/leave`, {}, MANAGERS],
  ['POST', `/users/${X}/return`, undefined, MANAGERS],
  ['GET', '/teams', undefined, EVERYONE],
  ['POST', '/teams', {}, MANAGERS],
  ['PATCH', `/teams/${X}`, { name: '' }, MANAGERS],
  ['DELETE', `/teams/${X}`, undefined, MANAGERS],
  ['GET', '/areas', undefined, EVERYONE],
  ['POST', '/areas', {}, MANAGERS],
  ['PATCH', `/areas/${X}`, { name: '' }, MANAGERS],
  ['DELETE', `/areas/${X}`, undefined, MANAGERS],
  // Website content
  ['GET', '/cms/site', undefined, ['owner', 'admin', 'mkt']],
  ['PATCH', '/cms/site', { name: '' }, ['owner', 'admin', 'mkt']],
  ['PUT', '/cms/branding', { branding: { theme: 'no-such-theme' } }, ['owner', 'admin', 'mkt']],
  ['GET', '/cms/entries', undefined, ['owner', 'admin', 'mkt']],
  ['GET', `/cms/entries/${X}`, undefined, ['owner', 'admin', 'mkt']],
  ['POST', '/cms/entries', {}, ['owner', 'admin', 'mkt']],
  ['GET', '/translations/ar/listing', undefined, ['owner', 'admin', 'mkt']],
  ['GET', `/translations/ar/listing/${X}`, undefined, ['owner', 'admin', 'mkt']],
  ['PUT', `/translations/ar/listing/${X}`, { fields: {} }, ['owner', 'admin', 'mkt']],
  ['DELETE', `/translations/ar/listing/${X}`, undefined, ['owner', 'admin', 'mkt']],
  // Photos, floor plans, brochures and videos: anyone who makes listings or website content
  ['POST', '/media', {}, ['owner', 'admin', 'tl', 'sara', 'coord', 'mkt']],
  ['PATCH', `/cms/entries/${X}`, { slug: 'Not A Slug' }, ['owner', 'admin', 'mkt']],
  ['DELETE', `/cms/entries/${X}`, undefined, ['owner', 'admin', 'mkt']],
  // Settings and reports
  ['GET', '/settings', undefined, EVERYONE],
  ['PATCH', '/settings', { pool: { dailyClaimCap: -5 } }, MANAGERS],
  ['GET', '/reports/dashboard', undefined, SALES],
  // Keys, conversion tracking and alerts
  ['GET', '/settings/secrets', undefined, MANAGERS],
  ['PUT', '/settings/secrets', { metaAccessToken: 'not a token!' }, MANAGERS],
  ['GET', '/tracking/deliveries', undefined, MANAGERS],
  ['GET', '/tracking/google-conversions.csv?days=0', undefined, MANAGERS],
  ['GET', '/notifications', undefined, EVERYONE],
  ['GET', '/notifications/unread-count', undefined, EVERYONE],
  ['PUT', '/notifications/preferences', { email: { made_up: true } }, EVERYONE],
];

describe.skipIf(!dbUp)('Roles and permissions', () => {
  const h = useApi();

  it.each(MATRIX)('%s %s is open to exactly the right roles', async (method, path, body, allowed) => {
    const wrong: string[] = [];
    for (const who of EVERYONE) {
      const { status } = await h.api(who, method, path, body);
      const ok = allowed.includes(who);
      if (ok && (status === 401 || status === 403)) wrong.push(`${who} should be allowed but got ${status}`);
      if (!ok && status !== 403) wrong.push(`${who} should get 403 but got ${status}`);
      if (status >= 500) wrong.push(`${who} got a server error ${status}`);
      // Every write here targets nothing or sends a bad body, so it must never succeed.
      if (method !== 'GET' && status < 300) wrong.push(`${who} changed something with a bad request (${status})`);
    }
    expect(wrong).toEqual([]);
  });

  it('nobody gets in without signing in, and a forged or tampered token is refused', async () => {
    for (const [method, path] of [['GET', '/leads'], ['GET', '/listings'], ['GET', '/settings'], ['GET', '/auth/me']]) {
      expect((await h.api('', method, path)).status).toBe(401);
    }
    const t = h.tokens.sara;
    const tampered = t.slice(0, -4) + (t.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    const res = await fetch(h.base + '/auth/me', { headers: { authorization: `Bearer ${tampered}` } });
    expect(res.status).toBe(401);
  });

  it('an agent sees only their own leads, deals and dashboard', async () => {
    const sara = await h.idOf('sara@demo.test');
    const leads = await h.api('sara', 'GET', '/leads?pageSize=200');
    expect(leads.body.items.length).toBeGreaterThan(0);
    expect(leads.body.items.every((l: any) => l.assignedAgentId === sara)).toBe(true);

    const deals = await h.api('sara', 'GET', '/deals');
    expect(deals.status).toBe(200);
    const dealIds = (Array.isArray(deals.body) ? deals.body : deals.body.items).map((d: any) => d.id);
    const own = (await h.q(`select distinct deal_id as id from deal_splits where agent_id = $1 union select id from deals where agent_id = $1`, [sara]).catch(() => null)) ?? null;
    if (own) for (const id of dealIds) expect(own.map((r) => r.id)).toContain(id);

    const [someoneElses] = await h.q(`select id from leads where assigned_agent_id <> $1 and assigned_agent_id is not null limit 1`, [sara]);
    expect((await h.api('sara', 'GET', `/leads/${someoneElses.id}`)).status).toBe(403);
    expect((await h.api('sara', 'PATCH', `/leads/${someoneElses.id}`, { name: 'Peek' })).status).toBe(403);
    expect((await h.api('sara', 'POST', `/leads/${someoneElses.id}/activities`, { type: 'note', body: 'peek' })).status).toBe(403);

    const dash = await h.api('sara', 'GET', '/reports/dashboard');
    expect(dash.body.scope).toBe('own');
  });

  it('a team leader sees and acts on their own team only', async () => {
    const team = (await h.q(`select u.id from users u join teams t on t.id = u.team_id where t.name = 'Marina & Palm'`)).map((r) => r.id);
    const leads = await h.api('tl', 'GET', '/leads?pageSize=200');
    expect(leads.body.items.length).toBeGreaterThan(0);
    expect(leads.body.items.every((l: any) => team.includes(l.assignedAgentId))).toBe(true);

    const [otherTeamLead] = await h.q(`select l.id from leads l join users u on u.id = l.assigned_agent_id join teams t on t.id = u.team_id where t.name = 'Downtown & Business Bay' limit 1`);
    const mei = await h.idOf('mei@demo.test');
    const rahul = await h.idOf('rahul@demo.test');
    // Can't touch or take the other team's lead.
    expect((await h.api('tl', 'PATCH', `/leads/${otherTeamLead.id}`, { name: 'Peek' })).status).toBe(403);
    expect((await h.api('tl', 'POST', `/leads/${otherTeamLead.id}/assign`, { agentId: mei })).status).toBe(403);
    // Can hand their own team's lead to any agent in the brokerage (agreed rule), and then it leaves their view.
    const [ownTeamLead] = await h.q(`select l.id from leads l where l.assigned_agent_id = $1 limit 1`, [await h.idOf('sara@demo.test')]);
    expect((await h.api('tl', 'POST', `/leads/${ownTeamLead.id}/assign`, { agentId: rahul })).status).toBe(200);
    expect((await h.api('tl', 'GET', `/leads/${ownTeamLead.id}`)).status).toBe(403);
    expect((await h.api('rahul', 'GET', `/leads/${ownTeamLead.id}`)).status).toBe(200);
    // Leads can only go to agents or team leaders, never to marketing or a coordinator.
    const [another] = await h.q(`select l.id from leads l where l.assigned_agent_id = $1 limit 1`, [await h.idOf('mei@demo.test')]);
    expect((await h.api('tl', 'POST', `/leads/${another.id}/assign`, { agentId: await h.idOf('marketing@demo.test') })).status).toBe(400);

    const dash = await h.api('tl', 'GET', '/reports/dashboard');
    expect(dash.body.scope).toBe('team');
    const ownerDash = await h.api('owner', 'GET', '/reports/dashboard');
    expect(ownerDash.body.scope).toBe('all');
  });

  it('the owner and admins see every lead in the brokerage', async () => {
    const [{ n }] = await h.q(`select count(*)::int as n from leads where tenant_id = $1 and in_pool = false`, [h.tenantId]);
    for (const who of ['owner', 'admin']) {
      const r = await h.api(who, 'GET', '/leads?pageSize=1');
      expect(r.body.total).toBeGreaterThanOrEqual(n);
    }
  });

  it('listings are visible to everyone in the brokerage, but only their agent, the team leader or a coordinator can edit them', async () => {
    const [rahulListing] = await h.q(`select l.id from listings l join users u on u.id = l.agent_id where u.email = 'rahul@demo.test' and l.status = 'published' order by l.created_at limit 1`);
    expect((await h.api('sara', 'GET', `/listings/${rahulListing.id}`)).status).toBe(200);
    expect((await h.api('mkt', 'GET', `/listings/${rahulListing.id}`)).status).toBe(200);
    expect((await h.api('sara', 'PATCH', `/listings/${rahulListing.id}`, { title: 'Hijacked title' })).status).toBe(403);
    expect((await h.api('tl', 'PATCH', `/listings/${rahulListing.id}`, { title: 'Hijacked title' })).status).toBe(403);
    expect((await h.api('tl2', 'PATCH', `/listings/${rahulListing.id}`, { description: 'Team leader touch-up.' })).status).toBe(200);
    expect((await h.api('coord', 'PATCH', `/listings/${rahulListing.id}`, { description: 'Coordinator touch-up.' })).status).toBe(200);
  });

  it('an agent only sees themselves in the people list', async () => {
    const r = await h.api('sara', 'GET', '/users');
    const people = Array.isArray(r.body) ? r.body : r.body.items;
    expect(people.map((u: any) => u.email)).toEqual(['sara@demo.test']);
  });

  it('nobody can sign in as a different brokerage by changing the brokerage name', async () => {
    const { DEMO_PASSWORD } = await import('../src/database/seed.js');
    expect((await h.login('no-such-brokerage', 'owner@demo.test', DEMO_PASSWORD)).status).toBe(401);
  });
});
