/**
 * The lead board, follow-up reminders and bulk changes.
 *
 * The board is the same leads as the list, laid out by stage, so it must show exactly what the
 * person may see. Dragging a card is a stage change and is logged like one. Bulk changes are
 * all or nothing.
 */
import { describe, expect, it } from 'vitest';
import { dubaiDay, followUpState } from '@re/shared';
import { dbUp, NO_SUCH_ID, useApi } from './helpers.js';

describe('follow-up times on Dubai’s calendar', () => {
  it('works out the Dubai day, which runs from 20:00 UTC to 20:00 UTC', () => {
    const { start, end } = dubaiDay(new Date('2026-12-12T21:30:00Z')); // 01:30 on the 13th in Dubai
    expect(start.toISOString()).toBe('2026-12-12T20:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-13T20:00:00.000Z');
    const early = dubaiDay(new Date('2026-12-12T19:59:00Z')); // 23:59 on the 12th in Dubai
    expect(early.start.toISOString()).toBe('2026-12-11T20:00:00.000Z');
  });

  it('says whether a follow-up was missed, is due today or later', () => {
    const now = new Date('2026-12-12T08:00:00Z'); // noon in Dubai
    expect(followUpState('2026-12-12T07:00:00Z', now)).toBe('overdue');
    expect(followUpState('2026-12-12T19:00:00Z', now)).toBe('today');
    expect(followUpState('2026-12-12T20:30:00Z', now)).toBe('later');
    expect(followUpState(null, now)).toBeNull();
    expect(followUpState('not a date', now)).toBeNull();
  });
});

describe.skipIf(!dbUp)('lead board', () => {
  const h = useApi();
  const stages = async () => (await h.api('admin', 'GET', '/lead-stages')).body as { id: string; name: string; category: string }[];
  const stageOf = async (category: string) => (await stages()).find((s) => s.category === category)!;
  let made = 0;
  /** A fresh open lead held by this agent, so tests don't depend on the seed's numbers. */
  const openLeadOf = async (email: string, _label?: number) => {
    made++;
    const r = await h.api('admin', 'POST', '/leads', {
      name: `Board Test ${made}`,
      phone: `+97150${String(4_100_000 + made * 37).padStart(7, '0')}`,
      source: 'walk_in',
      assignToAgentId: await h.idOf(email),
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  };
  const cardIds = (board: { columns: { items: { id: string }[] }[] }) => board.columns.flatMap((c) => c.items.map((i) => i.id));

  describe('the board', () => {
    it('has a column per stage in the brokerage’s order, with totals that add up to the list', async () => {
      const board = await h.api('admin', 'GET', '/leads/board');
      expect(board.status).toBe(200);
      expect(board.body.columns.map((c: { name: string }) => c.name)).toEqual((await stages()).map((s) => s.name));
      const sum = board.body.columns.reduce((n: number, c: { total: number }) => n + c.total, 0);
      const list = await h.api('admin', 'GET', '/leads?pageSize=1');
      expect(sum).toBe(list.body.total);
      for (const c of board.body.columns) {
        expect(c.items.length).toBe(Math.min(c.total, 50));
        for (const card of c.items) expect(card.stageId).toBe(c.id);
      }
    });

    it('cards carry what an agent decides on: name, source, agent, budget, last activity, response and follow-up times', async () => {
      const board = await h.api('admin', 'GET', '/leads/board');
      const card = board.body.columns.flatMap((c: { items: unknown[] }) => c.items)[0];
      for (const key of ['id', 'name', 'source', 'agentName', 'budgetMin', 'budgetMax', 'lastActivityAt', 'responseDueAt', 'firstContactedAt', 'followUpAt']) expect(card).toHaveProperty(key);
      expect(card).not.toHaveProperty('rank');
    });

    it('limits how many cards each column shows, newest worked first', async () => {
      const board = await h.api('admin', 'GET', '/leads/board?perStage=2');
      for (const c of board.body.columns) {
        expect(c.items.length).toBeLessThanOrEqual(2);
        const times = c.items.map((i: { lastActivityAt: string | null }) => (i.lastActivityAt ? Date.parse(i.lastActivityAt) : 0));
        expect([...times].sort((a, b) => b - a)).toEqual(times);
      }
      expect((await h.api('admin', 'GET', '/leads/board?perStage=500')).status).toBe(400);
      expect((await h.api('admin', 'GET', '/leads/board?followUp=someday')).status).toBe(400);
    });

    it('shows an agent only their own leads, a team leader their team’s, and nobody without lead access', async () => {
      const sara = await h.idOf('sara@demo.test');
      const mine = await h.api('sara', 'GET', '/leads/board?perStage=200');
      const agents = new Set(mine.body.columns.flatMap((c: { items: { assignedAgentId: string }[] }) => c.items.map((i) => i.assignedAgentId)));
      expect([...agents]).toEqual([sara]);

      const team = await h.q(`select id from users where team_id = (select team_id from users where email = 'tl.marina@demo.test') or email = 'tl.marina@demo.test'`);
      const tl = await h.api('tl', 'GET', '/leads/board?perStage=200');
      const allowed = new Set(team.map((r) => r.id));
      for (const id of tl.body.columns.flatMap((c: { items: { assignedAgentId: string }[] }) => c.items.map((i) => i.assignedAgentId))) expect(allowed.has(id)).toBe(true);
      const rahulLead = await openLeadOf('rahul@demo.test');
      expect(cardIds(tl.body)).not.toContain(rahulLead);

      expect((await h.api('mkt', 'GET', '/leads/board')).status).toBe(403);
      expect((await h.api('coord', 'GET', '/leads/board')).status).toBe(403);
    });

    it('takes the same filters as the list', async () => {
      const sara = await h.idOf('sara@demo.test');
      const board = await h.api('admin', 'GET', `/leads/board?agentId=${sara}&perStage=200`);
      const list = await h.api('admin', 'GET', `/leads?agentId=${sara}&pageSize=200`);
      expect(cardIds(board.body).sort()).toEqual(list.body.items.map((i: { id: string }) => i.id).sort());
      const web = await h.api('admin', 'GET', '/leads/board?source=website&perStage=200');
      for (const c of web.body.columns) for (const card of c.items) expect(card.source).toBe('website');
    });
  });

  describe('moving a card', () => {
    it('is a stage change on the timeline, and a lead already in that stage is left alone', async () => {
      const id = await openLeadOf('sara@demo.test');
      const viewing = (await stages()).find((s) => s.name === 'Viewing')!;
      const r = await h.api('sara', 'POST', `/leads/${id}/stage`, { stageId: viewing.id });
      expect(r.body).toMatchObject({ ok: true, changed: true, recordDeal: false });
      const again = await h.api('sara', 'POST', `/leads/${id}/stage`, { stageId: viewing.id });
      expect(again.body.changed).toBe(false);
      const log = await h.q(`select data from lead_activities where lead_id = $1 and type = 'stage_change'`, [id]);
      expect(log).toHaveLength(1);
      expect(log[0].data.to).toBe(viewing.id);
    });

    it('to a lost stage needs a reason, which goes on the timeline', async () => {
      const id = await openLeadOf('sara@demo.test', 1);
      const lost = await stageOf('lost');
      const bare = await h.api('sara', 'POST', `/leads/${id}/stage`, { stageId: lost.id });
      expect(bare.status).toBe(400);
      expect(bare.body.message).toMatch(/why the lead was lost/);
      expect((await h.api('sara', 'POST', `/leads/${id}/stage`, { stageId: lost.id, note: '   ' })).status).toBe(400);
      const ok = await h.api('sara', 'POST', `/leads/${id}/stage`, { stageId: lost.id, note: 'Bought through another agency' });
      expect(ok.status).toBe(200);
      const [entry] = await h.q(`select body from lead_activities where lead_id = $1 and type = 'stage_change' order by created_at desc limit 1`, [id]);
      expect(entry.body).toBe('Bought through another agency');
    });

    it('to a won stage offers to record the deal and clears the reminder', async () => {
      const id = await openLeadOf('sara@demo.test', 2);
      await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at: new Date(Date.now() + 3_600_000).toISOString() });
      const won = await stageOf('won');
      const r = await h.api('sara', 'POST', `/leads/${id}/stage`, { stageId: won.id });
      expect(r.body).toMatchObject({ changed: true, recordDeal: true });
      expect((await h.q(`select follow_up_at from leads where id = $1`, [id]))[0].follow_up_at).toBeNull();
      // Recording the deal afterwards keeps the lead where it is, with no second stage change.
      const deal = await h.api('admin', 'POST', '/deals', { leadId: id, purpose: 'sale', value: 2_400_000 });
      expect(deal.status, JSON.stringify(deal.body)).toBe(201);
      const moves = await h.q(`select data from lead_activities where lead_id = $1 and type = 'stage_change'`, [id]);
      expect(moves).toHaveLength(1);
    });

    it('can’t move someone else’s lead', async () => {
      const id = await openLeadOf('rahul@demo.test');
      const viewing = (await stages()).find((s) => s.name === 'Viewing')!;
      expect((await h.api('sara', 'POST', `/leads/${id}/stage`, { stageId: viewing.id })).status).toBe(403);
      expect((await h.api('tl', 'POST', `/leads/${id}/stage`, { stageId: viewing.id })).status).toBe(403);
    });
  });

  describe('follow-up reminders', () => {
    it('an agent sets one, sees it in the due views and on the board, and marks it done', async () => {
      const id = await openLeadOf('sara@demo.test', 3);
      const soon = new Date(Date.now() + 5 * 60_000).toISOString();
      const set = await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at: soon, note: 'Send the floor plans' });
      expect(set.status).toBe(200);
      const [row] = await h.q(`select follow_up_at, follow_up_note from leads where id = $1`, [id]);
      expect(row.follow_up_note).toBe('Send the floor plans');

      const due = await h.api('sara', 'GET', '/leads?followUp=due&pageSize=200');
      expect(due.body.items.map((i: { id: string }) => i.id)).toContain(id);
      const card = due.body.items.find((i: { id: string }) => i.id === id);
      expect(card.followUpNote).toBe('Send the floor plans');
      const board = await h.api('sara', 'GET', '/leads/board?followUp=due&perStage=200');
      expect(cardIds(board.body)).toContain(id);
      // Not missed yet.
      const overdue = await h.api('sara', 'GET', '/leads?followUp=overdue&pageSize=200');
      expect(overdue.body.items.map((i: { id: string }) => i.id)).not.toContain(id);

      const done = await h.api('sara', 'DELETE', `/leads/${id}/follow-up`);
      expect(done.body).toEqual({ ok: true, changed: true });
      expect((await h.q(`select follow_up_at from leads where id = $1`, [id]))[0].follow_up_at).toBeNull();
      const log = await h.q(`select type, body from lead_activities where lead_id = $1 and type like 'follow_up%' order by created_at`, [id]);
      expect(log.map((l) => l.type)).toEqual(['follow_up_set', 'follow_up_done']);
      expect(log[0].body).toBe('Send the floor plans');
      expect((await h.api('sara', 'DELETE', `/leads/${id}/follow-up`)).body.changed).toBe(false);
    });

    it('a missed follow-up shows as overdue, earliest first', async () => {
      const a = await openLeadOf('sara@demo.test', 4);
      const b = await openLeadOf('sara@demo.test', 5);
      await h.q(`update leads set follow_up_at = now() - interval '3 hours' where id = $1`, [a]);
      await h.q(`update leads set follow_up_at = now() - interval '1 hour' where id = $1`, [b]);
      const overdue = await h.api('sara', 'GET', '/leads?followUp=overdue&pageSize=200');
      const ids = overdue.body.items.map((i: { id: string }) => i.id);
      expect(ids.indexOf(a)).toBeGreaterThanOrEqual(0);
      expect(ids.indexOf(a)).toBeLessThan(ids.indexOf(b));
      const today = await h.api('sara', 'GET', '/leads?followUp=today&pageSize=200');
      expect(today.body.items.map((i: { id: string }) => i.id)).not.toContain(a);
    });

    it('refuses times far in the past or future, bad dates and long notes', async () => {
      const id = await openLeadOf('sara@demo.test', 6);
      expect((await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at: '2020-01-01T10:00:00Z' })).status).toBe(400);
      expect((await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at: new Date(Date.now() + 3 * 365 * 86_400_000).toISOString() })).status).toBe(400);
      expect((await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at: 'tomorrow' })).status).toBe(400);
      expect((await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at: new Date(Date.now() + 86_400_000).toISOString(), note: 'x'.repeat(301) })).status).toBe(400);
      expect((await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at: new Date(Date.now() + 86_400_000).toISOString(), extra: 1 })).status).toBe(400);
    });

    it('only the lead’s agent, their team leader or an admin can set one', async () => {
      const id = await openLeadOf('rahul@demo.test');
      const at = new Date(Date.now() + 86_400_000).toISOString();
      expect((await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at })).status).toBe(403);
      expect((await h.api('tl', 'PUT', `/leads/${id}/follow-up`, { at })).status).toBe(403);
      expect((await h.api('tl2', 'PUT', `/leads/${id}/follow-up`, { at })).status).toBe(200);
      expect((await h.api('sara', 'DELETE', `/leads/${id}/follow-up`)).status).toBe(403);
      expect((await h.api('mkt', 'PUT', `/leads/${id}/follow-up`, { at })).status).toBe(403);
    });
  });

  describe('bulk changes', () => {
    it('a team leader reassigns several of their team’s leads in one go, each logged', async () => {
      const ids = [await openLeadOf('sara@demo.test', 7), await openLeadOf('sara@demo.test', 8)];
      const mei = await h.idOf('mei@demo.test');
      const r = await h.api('tl', 'POST', '/leads/bulk', { ids, action: 'reassign', agentId: mei, note: 'Sara is on a site visit' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ selected: 2, changed: 2, unchanged: 0 });
      for (const id of ids) {
        expect((await h.q(`select assigned_agent_id from leads where id = $1`, [id]))[0].assigned_agent_id).toBe(mei);
        const [log] = await h.q(`select data from lead_activities where lead_id = $1 and type = 'reassigned' order by created_at desc limit 1`, [id]);
        expect(log.data).toMatchObject({ reason: 'bulk', note: 'Sara is on a site visit', to: mei });
      }
      const again = await h.api('tl', 'POST', '/leads/bulk', { ids, action: 'reassign', agentId: mei });
      expect(again.body).toMatchObject({ changed: 0, unchanged: 2 });
    });

    it('changes nothing if any lead is outside the person’s access', async () => {
      const mine = await openLeadOf('mei@demo.test');
      const theirs = await openLeadOf('rahul@demo.test');
      const viewing = (await stages()).find((s) => s.name === 'Viewing')!;
      const before = await h.q(`select id, stage_id from leads where id = any($1) order by id`, [[mine, theirs]]);
      const r = await h.api('tl', 'POST', '/leads/bulk', { ids: [mine, theirs], action: 'stage', stageId: viewing.id });
      expect(r.status).toBe(403);
      expect(r.body.message).toMatch(/1 of these leads/);
      expect(await h.q(`select id, stage_id from leads where id = any($1) order by id`, [[mine, theirs]])).toEqual(before);
    });

    it('an agent moves their own leads to a stage, but can’t reassign', async () => {
      const ids = [await openLeadOf('sara@demo.test', 9), await openLeadOf('sara@demo.test', 10)];
      const viewing = (await stages()).find((s) => s.name === 'Viewing')!;
      const r = await h.api('sara', 'POST', '/leads/bulk', { ids, action: 'stage', stageId: viewing.id });
      expect(r.status).toBe(200);
      expect(r.body.changed).toBe(2);
      const mei = await h.idOf('mei@demo.test');
      expect((await h.api('sara', 'POST', '/leads/bulk', { ids, action: 'reassign', agentId: mei })).status).toBe(403);
      // Lost needs a reason in bulk too.
      const lost = await stageOf('lost');
      expect((await h.api('sara', 'POST', '/leads/bulk', { ids, action: 'stage', stageId: lost.id })).status).toBe(400);
    });

    it('returns leads to the pool and drops their reminders', async () => {
      const id = await openLeadOf('sara@demo.test', 11);
      await h.api('sara', 'PUT', `/leads/${id}/follow-up`, { at: new Date(Date.now() + 86_400_000).toISOString() });
      const r = await h.api('sara', 'POST', '/leads/bulk', { ids: [id], action: 'release' });
      expect(r.status).toBe(200);
      expect((await h.q(`select in_pool, assigned_agent_id, follow_up_at from leads where id = $1`, [id]))[0]).toEqual({ in_pool: true, assigned_agent_id: null, follow_up_at: null });
      // Leads in the pool can't be bulk-changed.
      expect((await h.api('admin', 'POST', '/leads/bulk', { ids: [id], action: 'release' })).status).toBe(400);
    });

    it('checks its input strictly', async () => {
      const id = await openLeadOf('sara@demo.test', 12);
      const bad = [
        { ids: [], action: 'release' },
        { ids: ['nope'], action: 'release' },
        { ids: [id, id], action: 'release' },
        { ids: [id], action: 'delete' },
        { ids: [id], action: 'reassign' },
        { ids: [id], action: 'stage' },
        { ids: Array.from({ length: 501 }, () => crypto.randomUUID()), action: 'release' },
        { ids: [id], action: 'release', extra: true },
      ];
      for (const body of bad) expect((await h.api('admin', 'POST', '/leads/bulk', body)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect((await h.api('admin', 'POST', '/leads/bulk', { ids: [NO_SUCH_ID], action: 'release' })).status).toBe(404);
      expect((await h.api('mkt', 'POST', '/leads/bulk', { ids: [id], action: 'release' })).status).toBe(403);
    });
  });
});
