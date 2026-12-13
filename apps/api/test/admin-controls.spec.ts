/**
 * Admin controls: restoring, copying and deleting listings, bulk listing changes, deleting
 * leads, and deleting teams and areas. Deletes only go through when nothing depends on the
 * record, so history (deals, routing, search pages) is never left pointing at nothing.
 */
import { describe, expect, it } from 'vitest';
import { dbUp, useApi } from './helpers.js';

describe.skipIf(!dbUp)('admin controls', () => {
  const h = useApi();
  let n = 0;
  const draft = async (who = 'sara', extra: Record<string, unknown> = {}) => {
    n++;
    const r = await h.api(who, 'POST', '/listings', { title: `Controls test flat ${n}`, purpose: 'sale', propertyType: 'apartment', price: 1_500_000, ...extra });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { id: string; reference: string; status: string; agentId: string };
  };
  const live = async () => {
    const [row] = await h.q(`select id, agent_id from listings where tenant_id = $1 and status = 'published' order by reference limit 1`, [h.tenantId]);
    return row as { id: string; agent_id: string };
  };

  describe('listings', () => {
    it('archives a listing and brings it back as a draft', async () => {
      const l = await draft();
      expect((await h.api('sara', 'POST', `/listings/${l.id}/archive`)).body.status).toBe('archived');
      const back = await h.api('sara', 'POST', `/listings/${l.id}/restore`);
      expect(back.status).toBe(200);
      expect(back.body.status).toBe('draft');
      // Only an archived listing can be restored.
      expect((await h.api('sara', 'POST', `/listings/${l.id}/restore`)).status).toBe(400);
    });

    it('copies a listing as a new draft with its own reference, not its permit or portals', async () => {
      const src = await live();
      const copy = await h.api('admin', 'POST', `/listings/${src.id}/duplicate`);
      expect(copy.status, JSON.stringify(copy.body)).toBe(201);
      const [orig] = await h.q('select * from listings where id = $1', [src.id]);
      expect(copy.body.status).toBe('draft');
      expect(copy.body.reference).not.toBe(orig.reference);
      expect(copy.body.title).toBe(`${orig.title} (copy)`);
      expect(copy.body.price).toBe(orig.price);
      expect(copy.body.agentId).toBe(orig.agent_id);
      expect(copy.body.permitNumber).toBeNull();
      expect(copy.body.portals).toEqual({});
      expect(copy.body.approvedAt).toBeNull();
      // An agent can't copy someone else's listing.
      const other = await draft('rahul');
      expect((await h.api('sara', 'POST', `/listings/${other.id}/duplicate`)).status).toBe(403);
    });

    it('deletes a draft that never went live, but not a listing that was live or has leads', async () => {
      const l = await draft();
      expect((await h.api('rahul', 'DELETE', `/listings/${l.id}`)).status).toBe(403);
      expect((await h.api('sara', 'DELETE', `/listings/${l.id}`)).status).toBe(200);
      expect(await h.q('select id from listings where id = $1', [l.id])).toHaveLength(0);

      const wasLive = await live();
      const refused = await h.api('admin', 'DELETE', `/listings/${wasLive.id}`);
      expect(refused.status).toBe(400);
      expect(refused.body.message).toMatch(/archive it instead/);

      const withLead = await draft();
      await h.q('update leads set listing_id = $1 where id = (select id from leads where tenant_id = $2 limit 1)', [withLead.id, h.tenantId]);
      expect((await h.api('sara', 'DELETE', `/listings/${withLead.id}`)).status).toBe(400);
    });

    it('changes many listings at once and reports the ones it could not change', async () => {
      const a = await draft();
      const b = await draft();
      const other = await draft('rahul');
      // Sara can feature her own listings; Rahul's is outside her access.
      const r = await h.api('sara', 'POST', '/listings/bulk', { ids: [a.id, b.id, other.id], action: 'feature' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.done).toBe(2);
      expect(r.body.failed).toEqual([expect.objectContaining({ id: other.id, reference: other.reference })]);
      const rows = await h.q('select id, featured from listings where id = any($1) order by id', [[a.id, b.id, other.id]]);
      expect(Object.fromEntries(rows.map((x: { id: string; featured: boolean }) => [x.id, x.featured]))).toEqual({ [a.id]: true, [b.id]: true, [other.id]: false });

      // Agents can't approve, even in bulk.
      expect((await h.api('sara', 'POST', '/listings/bulk', { ids: [a.id], action: 'approve' })).status).toBe(403);

      // An admin moves them to another agent and sets their portals.
      const rahul = await h.idOf('rahul@demo.test');
      const moved = await h.api('admin', 'POST', '/listings/bulk', { ids: [a.id, b.id], action: 'reassign', agentId: rahul });
      expect(moved.body).toEqual({ done: 2, failed: [] });
      const portals = await h.api('admin', 'POST', '/listings/bulk', { ids: [a.id, b.id], action: 'portals', portals: { bayut: true, propertyFinder: false } });
      expect(portals.body.done).toBe(2);
      const after = await h.q('select agent_id, portals from listings where id = any($1)', [[a.id, b.id]]);
      for (const x of after) {
        expect(x.agent_id).toBe(rahul);
        expect(x.portals).toEqual({ bayut: true, propertyFinder: false });
      }

      // Archive then restore in bulk.
      expect((await h.api('admin', 'POST', '/listings/bulk', { ids: [a.id, b.id], action: 'archive' })).body.done).toBe(2);
      expect((await h.api('admin', 'POST', '/listings/bulk', { ids: [a.id, b.id], action: 'restore' })).body.done).toBe(2);
    });

    it('checks bulk requests strictly', async () => {
      const a = await draft();
      expect((await h.api('admin', 'POST', '/listings/bulk', { ids: [], action: 'archive' })).status).toBe(400);
      expect((await h.api('admin', 'POST', '/listings/bulk', { ids: ['nope'], action: 'archive' })).status).toBe(400);
      expect((await h.api('admin', 'POST', '/listings/bulk', { ids: [a.id], action: 'explode' })).status).toBe(400);
      expect((await h.api('admin', 'POST', '/listings/bulk', { ids: [a.id], action: 'reassign' })).status).toBe(400);
      expect((await h.api('admin', 'POST', '/listings/bulk', { ids: [a.id], action: 'portals' })).status).toBe(400);
      expect((await h.api('admin', 'POST', '/listings/bulk', { ids: Array.from({ length: 201 }, () => a.id), action: 'archive' })).status).toBe(400);
    });
  });

  describe('leads', () => {
    const newLead = async (name: string, phone: string) => {
      const r = await h.api('admin', 'POST', '/leads', { name, phone, source: 'walk_in', assignToAgentId: await h.idOf('sara@demo.test') });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.id as string;
    };

    it('lets an admin edit a lead’s details and delete a lead with its activity', async () => {
      const id = await newLead('Delete Me', '+971505550101');
      const edited = await h.api('admin', 'PATCH', `/leads/${id}`, { name: 'Edited Name', email: 'edited@example.com', tags: ['vip'] });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({ name: 'Edited Name', email: 'edited@example.com', tags: ['vip'] });
      expect((await h.api('sara', 'DELETE', `/leads/${id}`)).status).toBe(403);
      expect((await h.api('tl', 'DELETE', `/leads/${id}`)).status).toBe(403);
      expect((await h.api('admin', 'DELETE', `/leads/${id}`)).status).toBe(200);
      expect(await h.q('select id from leads where id = $1', [id])).toHaveLength(0);
      expect(await h.q('select id from lead_activities where lead_id = $1', [id])).toHaveLength(0);
      const [audit] = await h.q(`select action from audit_logs where entity_id = $1 and action = 'lead.deleted'`, [id]);
      expect(audit).toBeTruthy();
    });

    it('keeps a lead that has a deal', async () => {
      const id = await newLead('Has Deal', '+971505550102');
      expect((await h.api('admin', 'POST', '/deals', { leadId: id, purpose: 'sale', value: 1_000_000 })).status).toBe(201);
      const r = await h.api('admin', 'DELETE', `/leads/${id}`);
      expect(r.status).toBe(400);
      expect(r.body.message).toMatch(/deal/);
    });
  });

  describe('deals', () => {
    it('edits a deal’s value, commission, close date and agreement, and keeps the commission once payouts start', async () => {
      const lead = await h.api('admin', 'POST', '/leads', { name: 'Deal Edit', phone: '+971505550103', source: 'walk_in', assignToAgentId: await h.idOf('sara@demo.test') });
      const deal = await h.api('admin', 'POST', '/deals', { leadId: lead.body.id, purpose: 'sale', value: 2_000_000 });
      expect(deal.status).toBe(201);
      const id = deal.body.id;
      const edit = await h.api('admin', 'PATCH', `/deals/${id}`, {
        value: 2_100_000, commissionTotal: 42_000, expectedCloseAt: '2027-01-15T08:00:00.000Z',
        agreement: { type: 'Form F', signedAt: '2026-12-13T08:00:00.000Z', documentUrl: 'https://files.example.com/form-f.pdf', notes: 'Signed at the office' },
      });
      expect(edit.status, JSON.stringify(edit.body)).toBe(200);
      expect(edit.body.agreement).toMatchObject({ type: 'Form F', documentUrl: 'https://files.example.com/form-f.pdf' });
      const [split] = await h.q('select payout_amount from deal_splits where deal_id = $1', [id]);
      expect(Number(split.payout_amount)).toBeGreaterThan(0);
      // Commission above the deal value is refused.
      expect((await h.api('admin', 'PATCH', `/deals/${id}`, { commissionTotal: 3_000_000 })).status).toBe(400);
      // A link that isn't a web address is refused.
      expect((await h.api('admin', 'PATCH', `/deals/${id}`, { agreement: { documentUrl: 'javascript:alert(1)' } })).status).toBe(400);
      // Once a payout is approved the total is fixed, but other details still change.
      await h.api('admin', 'PATCH', `/deals/${id}`, { status: 'completed' });
      const [s] = await h.q('select id from deal_splits where deal_id = $1', [id]);
      expect((await h.api('admin', 'PATCH', `/deals/splits/${s.id}/payout`, { status: 'approved' })).status).toBe(200);
      expect((await h.api('admin', 'PATCH', `/deals/${id}`, { commissionTotal: 40_000 })).status).toBe(400);
      expect((await h.api('admin', 'PATCH', `/deals/${id}`, { commissionTotal: 42_000, expectedCloseAt: '2027-01-20T08:00:00.000Z' })).status).toBe(200);
      const [after] = await h.q('select payout_status from deal_splits where id = $1', [s.id]);
      expect(after.payout_status).toBe('approved');
    });
  });

  describe('teams and areas', () => {
    it('deletes an empty team and an unused area, and refuses ones still in use', async () => {
      const team = await h.api('admin', 'POST', '/teams', { name: 'Short-lived team' });
      const area = await h.api('admin', 'POST', '/areas', { name: 'Short-lived area', teamId: team.body.id });
      expect(area.status).toBe(201);
      // The team still has an area routed to it.
      const busy = await h.api('admin', 'DELETE', `/teams/${team.body.id}`);
      expect(busy.status).toBe(400);
      expect(busy.body.message).toMatch(/area/);
      // Rename the area, then delete it, then the team.
      const renamed = await h.api('admin', 'PATCH', `/areas/${area.body.id}`, { name: 'Renamed area', teamId: team.body.id });
      expect(renamed.body).toMatchObject({ name: 'Renamed area', slug: 'renamed-area' });
      expect((await h.api('admin', 'DELETE', `/areas/${area.body.id}`)).status).toBe(200);
      expect((await h.api('admin', 'DELETE', `/teams/${team.body.id}`)).status).toBe(200);

      // A seeded team has people, and a seeded area has listings.
      const [teamInUse] = await h.q(`select team_id from users where tenant_id = $1 and team_id is not null and status <> 'terminated' limit 1`, [h.tenantId]);
      expect((await h.api('admin', 'DELETE', `/teams/${teamInUse.team_id}`)).status).toBe(400);
      const [areaInUse] = await h.q('select area_id from listings where tenant_id = $1 and area_id is not null limit 1', [h.tenantId]);
      const r = await h.api('admin', 'DELETE', `/areas/${areaInUse.area_id}`);
      expect(r.status).toBe(400);
      expect(r.body.message).toMatch(/listing/);
    });
  });
});
