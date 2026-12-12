/**
 * The business rules agreed for the brokerage, end to end: how new leads are routed,
 * duplicates, the no-response timer, the lead pool, stages, leave and termination,
 * the listing approval flow, portal feeds and commission. Each test sets the settings it
 * needs and puts the defaults back afterwards.
 */
import { DEFAULT_SETTINGS } from '@re/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { dbUp, openLeadsOf, useApi } from './helpers.js';

describe.skipIf(!dbUp)('Business rules', () => {
  const h = useApi();

  let n = 0;
  /** A new person's phone number each time, so no test trips the duplicate rule by accident. */
  const freshPhone = () => `+971 58 ${String(1000000 + ++n).slice(1, 4)} ${String(1000000 + n).slice(4)}`;
  const enquire = async (body: Record<string, unknown>) => {
    const r = await h.api('', 'POST', '/public/demo/enquiries', { phone: freshPhone(), ...body });
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    const [lead] = await h.q(
      `select l.id, l.assigned_agent_id, l.assignment_reason, l.in_pool, l.duplicate_of_id, l.escalation_count, u.team_id, t.name as team
         from leads l left join users u on u.id = l.assigned_agent_id left join teams t on t.id = u.team_id
        where l.name = $1 order by l.created_at desc limit 1`,
      [body.name],
    );
    return lead;
  };
  const settings = async (patch: Record<string, unknown>) => expect((await h.api('owner', 'PATCH', '/settings', patch)).status).toBe(200);
  const runJob = async (name: 'escalateOverdue' | 'returnStaleLeads') => {
    if (name === 'escalateOverdue') {
      const { JobsService } = await import('../src/modules/jobs/jobs.module.js');
      return h.get(JobsService).escalateOverdue(h.tenantId);
    }
    const { PoolService } = await import('../src/modules/pool/pool.service.js');
    return h.get(PoolService).returnStaleLeads(h.tenantId);
  };
  const stage = async (category: 'open' | 'won' | 'lost', name?: string) =>
    (await h.q(`select id, name from lead_stages where tenant_id = $1 and category = $2 ${name ? 'and name = $3' : ''} order by position limit 1`, name ? [h.tenantId, category, name] : [h.tenantId, category]))[0];

  afterEach(async () => {
    await settings(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)));
    await h.q(`update users set status = 'active', leave_starts_at = null, leave_ends_at = null where tenant_id = $1 and status = 'on_leave'`, [h.tenantId]);
  });

  describe('routing new leads', () => {
    it('a lead for an area goes to the team that covers it', async () => {
      const lead = await enquire({ name: 'Area Downtown', area: 'downtown-dubai' });
      expect(lead.assignment_reason).toBe('area_team');
      expect(lead.team).toBe('Downtown & Business Bay');
      const marina = await enquire({ name: 'Area Marina', area: 'dubai-marina' });
      expect(marina.team).toBe('Marina & Palm');
    });

    it('a lead with no listing or covered area goes round-robin, to a different agent each time', async () => {
      const a = await enquire({ name: 'Round Robin One', area: 'dubai-hills-estate' });
      const b = await enquire({ name: 'Round Robin Two' });
      expect(a.assignment_reason).toBe('round_robin');
      expect(b.assignment_reason).toBe('round_robin');
      expect(a.assigned_agent_id).not.toBe(b.assigned_agent_id);
    });

    it('when set to, leads that match no rule wait in the pool instead', async () => {
      await settings({ assignment: { fallback: 'pool' } });
      const lead = await enquire({ name: 'Pool Fallback' });
      expect(lead).toMatchObject({ assigned_agent_id: null, in_pool: true, assignment_reason: 'pool' });
    });

    it("with the listing rule switched off, a listing's enquiry is routed like any other", async () => {
      await settings({ assignment: { useListingAgent: false } });
      const [listing] = await h.q(`select id from listings where status = 'published' limit 1`);
      const lead = await enquire({ name: 'No Listing Rule', listingId: listing.id });
      expect(lead.assignment_reason).not.toBe('listing_agent');
    });

    it('agents on leave get no new leads', async () => {
      const away = [await h.idOf('fatima@demo.test'), await h.idOf('ivan@demo.test')];
      await h.q(`update users set status = 'on_leave' where id = any($1)`, [away]);
      for (let i = 0; i < 4; i++) {
        const lead = await enquire({ name: `While Away ${i}`, area: 'business-bay' });
        expect(away).not.toContain(lead.assigned_agent_id);
        expect(lead.team).toBe('Downtown & Business Bay');
      }
    });

    it('bots that fill the hidden field are quietly dropped', async () => {
      const r = await h.api('', 'POST', '/public/demo/enquiries', { name: 'Spam Bot', phone: freshPhone(), website: 'http://spam.example' });
      expect(r.status).toBe(202);
      expect(await h.q(`select id from leads where name = 'Spam Bot'`)).toHaveLength(0);
    });
  });

  describe('duplicates', () => {
    it("a repeat person goes to whoever already has them, even if they claimed them from the pool and haven't called yet", async () => {
      const pool = await h.api('rahul', 'GET', '/pool');
      const pick = pool.body.items[0];
      expect((await h.api('rahul', 'POST', `/pool/${pick.id}/claim`)).status).toBe(200);
      const [claimed] = await h.q(`select phone, email, first_contacted_at from leads where id = $1`, [pick.id]);
      expect(claimed.first_contacted_at).toBeNull();
      const contact = claimed.phone ? { phone: claimed.phone } : { email: claimed.email };
      await h.api('', 'POST', '/public/demo/enquiries', { name: 'Came Back', area: 'dubai-marina', ...contact });
      const [repeat] = await h.q(`select assigned_agent_id, assignment_reason, duplicate_of_id from leads where name = 'Came Back'`);
      expect(repeat).toEqual({ assigned_agent_id: await h.idOf('rahul@demo.test'), assignment_reason: 'duplicate_owner', duplicate_of_id: pick.id });
    });

    it('when set to treat repeats as new, the repeat is routed fresh but still linked to the earlier lead', async () => {
      await settings({ duplicates: { strategy: 'new_assignment' } });
      const phone = freshPhone();
      await h.api('', 'POST', '/public/demo/enquiries', { name: 'Repeat First', phone, area: 'downtown-dubai' });
      await h.api('', 'POST', '/public/demo/enquiries', { name: 'Repeat Second', phone, area: 'dubai-marina' });
      const [second] = await h.q(`select l.assignment_reason, l.duplicate_of_id, t.name as team from leads l join users u on u.id = l.assigned_agent_id join teams t on t.id = u.team_id where l.name = 'Repeat Second'`);
      expect(second.assignment_reason).toBe('area_team');
      expect(second.team).toBe('Marina & Palm');
      expect(second.duplicate_of_id).not.toBeNull();
    });

    it('the same number written differently still counts as the same person', async () => {
      const first = await enquire({ name: 'Format One', phone: '+971 52 444 5566', area: 'downtown-dubai' });
      await h.api('', 'POST', '/public/demo/enquiries', { name: 'Format Two', phone: '00971524445566', area: 'dubai-marina' });
      const [second] = await h.q(`select assigned_agent_id, assignment_reason from leads where name = 'Format Two'`);
      expect(second.assigned_agent_id).toBe(first.assigned_agent_id);
      expect(second.assignment_reason).toBe('duplicate_owner');
    });
  });

  describe('no response in time', () => {
    const overdue = (id: string) => h.q(`update leads set response_due_at = now() - interval '1 minute', first_contacted_at = null where id = $1`, [id]);

    it('when set to, an unanswered lead goes to the agent’s team leader', async () => {
      await settings({ noResponse: { action: 'team_leader' } });
      const lead = await enquire({ name: 'Escalate To Leader', area: 'dubai-marina' });
      await overdue(lead.id);
      expect(await runJob('escalateOverdue')).toBeGreaterThanOrEqual(1);
      const [after] = await h.q(`select assigned_agent_id, escalation_count from leads where id = $1`, [lead.id]);
      expect(after.assigned_agent_id).toBe(await h.idOf('tl.marina@demo.test'));
      expect(after.escalation_count).toBe(1);
    });

    it('after the set number of moves the lead stops bouncing and goes to the team leader', async () => {
      await settings({ noResponse: { maxEscalations: 1 } });
      const lead = await enquire({ name: 'Bounced Enough', area: 'dubai-marina' });
      await overdue(lead.id);
      await runJob('escalateOverdue'); // first move: next agent
      const [once] = await h.q(`select assigned_agent_id from leads where id = $1`, [lead.id]);
      expect(once.assigned_agent_id).not.toBe(await h.idOf('tl.marina@demo.test'));
      await overdue(lead.id);
      await runJob('escalateOverdue'); // limit reached: team leader
      const [twice] = await h.q(`select assigned_agent_id from leads where id = $1`, [lead.id]);
      expect(twice.assigned_agent_id).toBe(await h.idOf('tl.marina@demo.test'));
    });

    it('nothing moves when the timer is switched off, or before the time is up', async () => {
      const lead = await enquire({ name: 'Not Yet Due', area: 'dubai-marina' });
      expect(await runJob('escalateOverdue')).toBe(0);
      await settings({ noResponse: { enabled: false } });
      await overdue(lead.id);
      expect(await runJob('escalateOverdue')).toBe(0);
      expect((await h.q(`select assigned_agent_id from leads where id = $1`, [lead.id]))[0].assigned_agent_id).toBe(lead.assigned_agent_id);
    });
  });

  describe('the lead pool', () => {
    it('contact details show only once a lead is claimed, and only to the agent who claimed it', async () => {
      const pool = await h.api('sara', 'GET', '/pool');
      const pick = pool.body.items[0];
      expect(pick.phone).toBeUndefined();
      expect(pick.email).toBeUndefined();
      expect((await h.api('sara', 'POST', `/pool/${pick.id}/claim`)).status).toBe(200);
      const mine = await h.api('sara', 'GET', `/leads/${pick.id}`);
      expect(mine.status).toBe(200);
      expect(mine.body.phone ?? mine.body.email).toBeTruthy();
      expect((await h.api('rahul', 'GET', `/leads/${pick.id}`)).status).toBe(403);
      // Someone else can't claim it now.
      expect((await h.api('rahul', 'POST', `/pool/${pick.id}/claim`)).status).toBeGreaterThanOrEqual(400);
    });

    it('a claimed lead nobody worked on goes back to the pool after the set time, and a worked one stays', async () => {
      const pool = await h.api('rahul', 'GET', '/pool');
      const [idle, worked] = pool.body.items.slice(0, 2);
      await h.api('rahul', 'POST', `/pool/${idle.id}/claim`);
      await h.api('rahul', 'POST', `/pool/${worked.id}/claim`);
      await h.q(`update leads set claimed_from_pool_at = now() - interval '100 hours', last_activity_at = null where id = $1`, [idle.id]);
      await h.q(`update leads set claimed_from_pool_at = now() - interval '100 hours', last_activity_at = now() where id = $1`, [worked.id]);
      expect(await runJob('returnStaleLeads')).toBeGreaterThanOrEqual(1);
      const rows = await h.q(`select id, in_pool, assigned_agent_id from leads where id = any($1)`, [[idle.id, worked.id]]);
      const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
      expect(byId[idle.id]).toMatchObject({ in_pool: true, assigned_agent_id: null });
      expect(byId[worked.id]).toMatchObject({ in_pool: false, assigned_agent_id: await h.idOf('rahul@demo.test') });
    });

    it('an agent can hand a claimed lead back to the pool', async () => {
      const pool = await h.api('sara', 'GET', '/pool');
      const pick = pool.body.items[0];
      await h.api('sara', 'POST', `/pool/${pick.id}/claim`);
      expect((await h.api('sara', 'POST', `/pool/${pick.id}/release`)).status).toBeLessThan(300);
      expect((await h.q(`select in_pool, assigned_agent_id from leads where id = $1`, [pick.id]))[0]).toEqual({ in_pool: true, assigned_agent_id: null });
    });
  });

  describe('lead stages', () => {
    it('a brokerage can add its own stage, and agents move leads through it to won', async () => {
      const add = await h.api('admin', 'POST', '/lead-stages', { name: 'Negotiation', category: 'open', position: 4 });
      expect(add.status).toBeLessThan(300);
      const [lead] = await h.q(`select l.id from leads l join lead_stages s on s.id = l.stage_id where l.assigned_agent_id = $1 and s.category = 'open' limit 1`, [await h.idOf('sara@demo.test')]);
      const neg = await h.api('sara', 'POST', `/leads/${lead.id}/stage`, { stageId: add.body.id, note: 'Talking price' });
      expect(neg.status).toBe(200);
      const won = await stage('won');
      expect((await h.api('sara', 'POST', `/leads/${lead.id}/stage`, { stageId: won.id })).status).toBe(200);
      const [after] = await h.q(`select s.category from leads l join lead_stages s on s.id = l.stage_id where l.id = $1`, [lead.id]);
      expect(after.category).toBe('won');
      const history = await h.q(`select type from lead_activities where lead_id = $1 and type = 'stage_change'`, [lead.id]);
      expect(history.length).toBeGreaterThanOrEqual(2);
    });

    it("an agent can't move a lead to another brokerage's stage", async () => {
      const [lead] = await h.q(`select id from leads where assigned_agent_id = $1 limit 1`, [await h.idOf('sara@demo.test')]);
      expect((await h.api('sara', 'POST', `/leads/${lead.id}/stage`, { stageId: '00000000-0000-4000-8000-000000000000' })).status).toBe(400);
    });

    it('moving a lead forward stops the no-response timer', async () => {
      const lead = await enquire({ name: 'Moved Forward', area: 'dubai-marina' });
      const [agent] = await h.q(`select email from users where id = $1`, [lead.assigned_agent_id]);
      const token = agent.email === 'sara@demo.test' ? 'sara' : agent.email === 'tl.marina@demo.test' ? 'tl' : 'admin';
      const contacted = await stage('open', 'Contacted');
      await h.api(token, 'POST', `/leads/${lead.id}/stage`, { stageId: contacted.id });
      expect((await h.q(`select response_due_at from leads where id = $1`, [lead.id]))[0].response_due_at).toBeNull();
    });
  });

  describe('leave and termination', () => {
    it("with leave set to hand over to the team leader, the agent's open leads move to them", async () => {
      const mei = await h.idOf('mei@demo.test');
      const tl = await h.idOf('tl.marina@demo.test');
      const before = await openLeadsOf(h, mei);
      const r = await h.api('admin', 'POST', `/users/${mei}/leave`, { startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 86_400_000).toISOString(), strategy: 'team_leader' });
      expect(r.status).toBe(200);
      expect(await openLeadsOf(h, mei)).toHaveLength(0);
      for (const l of before) expect((await h.q(`select assigned_agent_id from leads where id = $1`, [l.id]))[0].assigned_agent_id).toBe(tl);
      // Coming back is a click, and asking for it twice says they aren't on leave.
      expect((await h.api('admin', 'POST', `/users/${mei}/return`)).status).toBe(200);
      expect((await h.q(`select status from users where id = $1`, [mei]))[0].status).toBe('active');
      expect((await h.api('admin', 'POST', `/users/${mei}/return`)).status).toBe(400);
    });

    it('terminating with a chosen agent hands every open lead and listing to that agent', async () => {
      const fatima = await h.idOf('fatima@demo.test');
      const ivan = await h.idOf('ivan@demo.test');
      const leads = await openLeadsOf(h, fatima);
      const listings = await h.q(`select id from listings where agent_id = $1`, [fatima]);
      const r = await h.api('admin', 'POST', `/users/${fatima}/terminate`, { reassignToAgentId: ivan });
      expect(r.status).toBe(200);
      for (const l of leads) expect((await h.q(`select assigned_agent_id from leads where id = $1`, [l.id]))[0].assigned_agent_id).toBe(ivan);
      for (const l of listings) expect((await h.q(`select agent_id from listings where id = $1`, [l.id]))[0].agent_id).toBe(ivan);
      // They can't be given new leads any more.
      const [some] = await h.q(`select id from leads where assigned_agent_id = $1 limit 1`, [ivan]);
      expect((await h.api('admin', 'POST', `/leads/${some.id}/assign`, { agentId: fatima })).status).toBe(400);
    });

    it('with termination set to the pool, open leads go back to the pool', async () => {
      await settings({ agentExit: { onTerminate: 'pool' } });
      const mei = await h.idOf('mei@demo.test');
      const leads = await openLeadsOf(h, mei);
      expect((await h.api('admin', 'POST', `/users/${mei}/terminate`, {})).status).toBe(200);
      for (const l of leads) expect((await h.q(`select in_pool from leads where id = $1`, [l.id]))[0].in_pool).toBe(true);
    });
  });

  describe('listings: from draft to the website and the portals', () => {
    it('follows draft → approval → live, and an agent price change takes it offline until approved again', async () => {
      const created = await h.api('sara', 'POST', '/listings', { title: 'Flow test apartment', purpose: 'sale', propertyType: 'apartment', price: 1_500_000, bedrooms: 2, images: ['/placeholder/1.svg'], portals: { bayut: true, propertyFinder: false } });
      expect(created.status).toBe(201);
      const id = created.body.id;
      expect(created.body.status).toBe('draft');
      const onSite = async () => (await h.api('', 'GET', `/public/demo/listings/${created.body.slug}`)).status;
      expect(await onSite()).toBe(404);

      expect((await h.api('sara', 'POST', `/listings/${id}/submit`)).body.status).toBe('pending_approval');
      const missing = await h.api('admin', 'POST', `/listings/${id}/approve`);
      expect(missing.status).toBe(400);
      expect(missing.body.missing).toEqual(expect.arrayContaining(['permitNumber', 'contract.type', 'contract.expiresAt']));

      await h.api('coord', 'PATCH', `/listings/${id}`, { permitNumber: '71110001', contract: { type: 'Form A', expiresAt: '2027-12-31', ownerName: 'Private Owner' } });
      expect((await h.api('admin', 'POST', `/listings/${id}/approve`)).body.status).toBe('published');
      expect(await onSite()).toBe(200);
      const detail = await h.api('', 'GET', `/public/demo/listings/${created.body.slug}`);
      expect(detail.body.contract).toBeUndefined();
      expect(JSON.stringify(detail.body)).not.toContain('Private Owner');

      // Portals: only the ones switched on.
      const [{ reference }] = await h.q(`select reference from listings where id = $1`, [id]);
      const feed = async (portal: string) => (await fetch(`${h.base}/feeds/demo/${portal}.xml`)).text();
      expect(await feed('bayut')).toContain(reference);
      expect(await feed('propertyfinder').catch(() => '')).not.toContain(reference);

      // A wording-only edit that isn't advertised stays live.
      expect((await h.api('sara', 'PATCH', `/listings/${id}`, { furnished: 'furnished' })).body.status).toBe('published');
      // A price change by the agent goes back for approval, off the website and out of the feeds.
      expect((await h.api('sara', 'PATCH', `/listings/${id}`, { price: 1_400_000 })).body.status).toBe('pending_approval');
      expect(await onSite()).toBe(404);
      expect(await feed('bayut')).not.toContain(reference);
      // An approver's own edit doesn't.
      await h.api('admin', 'POST', `/listings/${id}/approve`);
      expect((await h.api('admin', 'PATCH', `/listings/${id}`, { price: 1_350_000 })).body.status).toBe('published');
    });

    it('a rejected listing carries the reason and can be fixed and sent again', async () => {
      const created = await h.api('sara', 'POST', '/listings', { title: 'Rejection test villa', purpose: 'rent', propertyType: 'villa' });
      const id = created.body.id;
      await h.api('sara', 'POST', `/listings/${id}/submit`);
      const rejected = await h.api('admin', 'POST', `/listings/${id}/reject`, { reason: 'Photos are blurry' });
      expect(rejected.body).toMatchObject({ status: 'rejected', rejectionReason: 'Photos are blurry' });
      const again = await h.api('sara', 'POST', `/listings/${id}/submit`);
      expect(again.body.status).toBe('pending_approval');
      expect(again.body.rejectionReason).toBeNull();
    });

    it("a listing can't jump straight from draft to live", async () => {
      const created = await h.api('sara', 'POST', '/listings', { title: 'No shortcut flat', purpose: 'sale', propertyType: 'apartment' });
      const r = await h.api('admin', 'POST', `/listings/${created.body.id}/approve`);
      expect(r.status).toBe(400);
    });
  });

  describe('deals and commission', () => {
    it('works out each agent’s payout from the split, and only managers move it to paid', async () => {
      const sara = await h.idOf('sara@demo.test');
      const mei = await h.idOf('mei@demo.test');
      const deal = await h.api('tl', 'POST', '/deals', {
        purpose: 'sale',
        value: 2_000_000,
        commissionTotal: 40_000,
        splits: [
          { agentId: sara, sharePercent: 60, agentRatePercent: 50 },
          { agentId: mei, sharePercent: 40, agentRatePercent: 50 },
        ],
      });
      expect(deal.status, JSON.stringify(deal.body)).toBe(201);
      const splits = await h.q(`select agent_id, payout_amount::float as amount, payout_status from deal_splits where deal_id = $1 order by payout_amount desc`, [deal.body.id]);
      expect(splits.map((s) => [s.agent_id, s.amount])).toEqual([[sara, 12_000], [mei, 8_000]]);

      const splitId = (await h.q(`select id from deal_splits where deal_id = $1 and agent_id = $2`, [deal.body.id, sara]))[0].id;
      expect((await h.api('tl', 'PATCH', `/deals/splits/${splitId}/payout`, { status: 'paid' })).status).toBe(403);
      expect((await h.api('admin', 'PATCH', `/deals/splits/${splitId}/payout`, { status: 'approved' })).status).toBe(200);
      expect((await h.api('admin', 'PATCH', `/deals/splits/${splitId}/payout`, { status: 'paid' })).status).toBe(200);
      expect((await h.q(`select payout_status from deal_splits where id = $1`, [splitId]))[0].payout_status).toBe('paid');

      // Sara sees this deal, Rahul doesn't.
      expect((await h.api('sara', 'GET', `/deals/${deal.body.id}`)).status).toBe(200);
      expect((await h.api('rahul', 'GET', `/deals/${deal.body.id}`)).status).toBe(403);
    });

    it("a team leader can't record a deal for another team's agents", async () => {
      const rahul = await h.idOf('rahul@demo.test');
      const r = await h.api('tl', 'POST', '/deals', { purpose: 'rent', value: 120_000, commissionTotal: 6_000, splits: [{ agentId: rahul, sharePercent: 100 }] });
      expect(r.status).toBe(403);
    });
  });
});
