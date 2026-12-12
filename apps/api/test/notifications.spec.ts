/**
 * Alerts to agents: who hears about what (new lead, escalation, back to the pool, follow-ups),
 * that nobody is told about their own actions, personal and brokerage email switches, the
 * person's own inbox, and the outbox that sends the emails with retries.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { dbUp, useApi } from './helpers.js';

process.env.EMAIL_PROVIDER = 'log';

describe.skipIf(!dbUp)('Agent alerts', () => {
  const h = useApi();
  let sara: string;
  let rahul: string;
  let saraListing: string;
  let n = 0;
  const phone = () => `+971 55 ${String(2000000 + ++n).slice(1, 4)} ${String(2000000 + n).slice(4)}`;

  const alertsOf = (userId: string, kind?: string) =>
    h.q(`select * from notifications where user_id = $1 ${kind ? 'and kind = $2' : ''} order by created_at desc`, kind ? [userId, kind] : [userId]);
  const emailsTo = (email: string) => h.q(`select * from outbox where channel = 'email' and payload->>'to' = $1 order by created_at desc`, [email]);
  const leadNamed = async (name: string) => (await h.q(`select * from leads where name = $1 order by created_at desc limit 1`, [name]))[0];
  const outbox = async () => {
    const { OutboxService } = await import('../src/modules/outbox/outbox.service.js');
    return h.get(OutboxService);
  };

  beforeAll(async () => {
    sara = await h.idOf('sara@demo.test');
    rahul = await h.idOf('rahul@demo.test');
    saraListing = (await h.q(`select id from listings where agent_id = $1 and status = 'published' limit 1`, [sara]))[0].id;
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(() => {
    delete process.env.EMAIL_PROVIDER;
  });

  it('tells the agent about a new lead, in the app and by email', async () => {
    const r = await h.api('', 'POST', '/public/demo/enquiries', { name: 'Alert New', phone: phone(), listingId: saraListing, message: 'Is it free?' });
    expect(r.status).toBe(202);
    const lead = await leadNamed('Alert New');
    expect(lead.assigned_agent_id).toBe(sara);
    const [a] = await alertsOf(sara, 'lead_assigned');
    expect(a.lead_id).toBe(lead.id);
    expect(a.title).toBe('New lead: Alert New');
    expect(a.body).toContain('the website');
    const [mail] = await emailsTo('sara@demo.test');
    expect(mail.status).toBe('pending');
    expect(mail.payload.subject).toBe('New lead: Alert New');
    expect(mail.payload.text).toContain(`/leads/${lead.id}`);
  });

  it("doesn't tell people about what they did themselves", async () => {
    const before = (await alertsOf(sara)).length;
    const r = await h.api('sara', 'POST', '/leads', { name: 'Own Contact', phone: phone() });
    expect(r.status).toBe(201);
    expect((await alertsOf(sara)).length).toBe(before);
  });

  it('tells the new owner when a lead is handed over, and not the person who did it', async () => {
    const r = await h.api('admin', 'POST', '/leads', { name: 'Handed Over', phone: phone(), assignToAgentId: rahul });
    expect(r.status).toBe(201);
    expect((await alertsOf(rahul, 'lead_assigned'))[0].lead_id).toBe(r.body.id);
    const moved = await h.api('admin', 'POST', `/leads/${r.body.id}/assign`, { agentId: sara });
    expect(moved.status).toBe(200);
    expect((await alertsOf(sara, 'lead_assigned'))[0].lead_id).toBe(r.body.id);
    expect(await alertsOf(await h.idOf('admin@demo.test'))).toHaveLength(0);
  });

  it('tells both agents when an unanswered lead moves on', async () => {
    await h.api('', 'POST', '/public/demo/enquiries', { name: 'Slow Reply', phone: phone(), listingId: saraListing });
    const lead = await leadNamed('Slow Reply');
    await h.q(`update leads set response_due_at = now() - interval '1 minute' where id = $1`, [lead.id]);
    const { JobsService } = await import('../src/modules/jobs/jobs.module.js');
    await h.get(JobsService).escalateOverdue(h.tenantId);
    const after = (await h.q(`select assigned_agent_id from leads where id = $1`, [lead.id]))[0].assigned_agent_id;
    expect(after).not.toBe(sara);
    const [away] = await alertsOf(sara, 'lead_escalated_away');
    expect(away.lead_id).toBe(lead.id);
    expect(away.body).toContain('30 minutes');
    if (after) expect((await alertsOf(after, 'lead_escalated_to_you'))[0].lead_id).toBe(lead.id);
  });

  it('tells the agent when someone else returns their lead to the pool', async () => {
    await h.api('', 'POST', '/public/demo/enquiries', { name: 'Back To Pool', phone: phone(), listingId: saraListing });
    const lead = await leadNamed('Back To Pool');
    const r = await h.api('tl', 'POST', '/leads/bulk', { ids: [lead.id], action: 'release' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const [a] = await alertsOf(sara, 'lead_returned_to_pool');
    expect(a.lead_id).toBe(lead.id);
  });

  it('sends a follow-up reminder once, shortly before it is due', async () => {
    await h.api('', 'POST', '/public/demo/enquiries', { name: 'Call Back Later', phone: phone(), listingId: saraListing });
    const lead = await leadNamed('Call Back Later');
    const at = new Date(Date.now() + 5 * 60_000).toISOString();
    expect((await h.api('sara', 'PUT', `/leads/${lead.id}/follow-up`, { at, note: 'Send floor plans' })).status).toBe(200);
    const { NotificationsService } = await import('../src/modules/notifications/notifications.service.js');
    const svc = h.get(NotificationsService);
    expect(await svc.remindFollowUps(h.tenantId)).toBeGreaterThanOrEqual(1);
    expect(await svc.remindFollowUps(h.tenantId)).toBe(0);
    const reminders = (await alertsOf(sara, 'follow_up_due')).filter((x) => x.lead_id === lead.id);
    expect(reminders).toHaveLength(1);
    expect(reminders[0].title).toMatch(/^Follow up with Call Back Later at \d\d:\d\d$/);
    expect(reminders[0].body).toBe('Send floor plans');
    // Moved to a new time: a new reminder.
    await h.api('sara', 'PUT', `/leads/${lead.id}/follow-up`, { at: new Date(Date.now() + 10 * 60_000).toISOString() });
    expect(await svc.remindFollowUps(h.tenantId)).toBe(1);
  });

  it('lets each person switch off alert emails by kind, and keeps the in-app alert', async () => {
    const p = await h.api('sara', 'PUT', '/notifications/preferences', { email: { lead_assigned: false } });
    expect(p.status).toBe(200);
    expect(p.body.prefs.email.lead_assigned).toBe(false);
    expect(p.body.emailAvailable).toBe(true);
    expect(p.body.whatsappAvailable).toBe(false);
    // A second change keeps the first.
    const p2 = await h.api('sara', 'PUT', '/notifications/preferences', { email: { follow_up_due: false } });
    expect(p2.body.prefs.email).toEqual({ lead_assigned: false, follow_up_due: false });
    const mailsBefore = (await emailsTo('sara@demo.test')).length;
    await h.api('', 'POST', '/public/demo/enquiries', { name: 'Quiet Please', phone: phone(), listingId: saraListing });
    expect((await alertsOf(sara, 'lead_assigned'))[0].title).toBe('New lead: Quiet Please');
    expect((await emailsTo('sara@demo.test')).length).toBe(mailsBefore);
    await h.api('sara', 'PUT', '/notifications/preferences', { email: { lead_assigned: true, follow_up_due: true } });
  });

  it('checks preference changes strictly', async () => {
    expect((await h.api('sara', 'PUT', '/notifications/preferences', { email: { lead_assigned: 'yes' } })).status).toBe(400);
    expect((await h.api('sara', 'PUT', '/notifications/preferences', { email: { made_up: true } })).status).toBe(400);
    expect((await h.api('sara', 'PUT', '/notifications/preferences', { sms: {} })).status).toBe(400);
  });

  it('sends no emails when the brokerage switches them off', async () => {
    expect((await h.api('admin', 'PATCH', '/settings', { notifications: { email: false } })).status).toBe(200);
    const mailsBefore = (await emailsTo('sara@demo.test')).length;
    await h.api('', 'POST', '/public/demo/enquiries', { name: 'No Mail', phone: phone(), listingId: saraListing });
    expect((await alertsOf(sara, 'lead_assigned'))[0].title).toBe('New lead: No Mail');
    expect((await emailsTo('sara@demo.test')).length).toBe(mailsBefore);
    expect((await h.api('sara', 'GET', '/notifications/preferences')).body.emailAvailable).toBe(false);
    await h.api('admin', 'PATCH', '/settings', { notifications: { email: true } });
  });

  it("shows people their own alerts only, and marks them read", async () => {
    const list = await h.api('sara', 'GET', '/notifications?pageSize=5');
    expect(list.status).toBe(200);
    expect(list.body.data.length).toBeGreaterThan(0);
    expect(list.body.data.every((x: { userId: string }) => x.userId === sara)).toBe(true);
    const unread = (await h.api('sara', 'GET', '/notifications/unread-count')).body.count;
    expect(unread).toBe(list.body.unread);
    const one = list.body.data[0];
    // Someone else can't mark it.
    expect((await h.api('rahul', 'POST', `/notifications/${one.id}/read`)).body.marked).toBe(0);
    expect((await h.api('sara', 'POST', `/notifications/${one.id}/read`)).body.marked).toBe(1);
    expect((await h.api('sara', 'GET', '/notifications/unread-count')).body.count).toBe(unread - 1);
    expect((await h.api('sara', 'POST', '/notifications/read-all')).status).toBe(200);
    expect((await h.api('sara', 'GET', '/notifications/unread-count')).body.count).toBe(0);
    expect((await h.api('sara', 'GET', '/notifications?unread=true')).body.data).toHaveLength(0);
    expect((await h.api('sara', 'POST', '/notifications/read', { ids: ['nope'] })).status).toBe(400);
    expect((await h.api('', 'GET', '/notifications')).status).toBe(401);
  });

  it('sends queued emails, retries failures later, and gives up on refused ones', async () => {
    const svc = await outbox();
    // "log" provider: sent straight away.
    const r1 = await svc.processDue(new Date(Date.now() + 1000), 500);
    expect(r1.sent).toBeGreaterThan(0);
    expect((await h.q(`select count(*)::int as n from outbox where channel = 'email' and status = 'pending'`))[0].n).toBe(0);

    process.env.EMAIL_PROVIDER = 'resend';
    process.env.EMAIL_API_KEY = 're_test_key';
    process.env.EMAIL_FROM = 'alerts@example.com';
    try {
      const real = globalThis.fetch;
      let status = 503;
      const calls: { body: string; auth: string }[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        if (String(url).startsWith('https://api.resend.com/')) {
          calls.push({ body: String(init?.body), auth: String((init?.headers as Record<string, string>).authorization) });
          return new Response('{"message":"busy"}', { status });
        }
        return real(url as string, init);
      });
      await h.api('', 'POST', '/public/demo/enquiries', { name: 'Retry Mail', phone: phone(), listingId: saraListing });
      const [row] = await h.q(`select * from outbox where channel = 'email' and payload->>'subject' = 'New lead: Retry Mail'`);
      const first = await svc.processDue(new Date(Date.now() + 1000));
      expect(first.sent).toBe(0);
      expect(calls[0].auth).toBe('Bearer re_test_key');
      expect(JSON.parse(calls[0].body)).toMatchObject({ from: 'alerts@example.com', to: ['sara@demo.test'], subject: 'New lead: Retry Mail' });
      const [afterFail] = await h.q(`select * from outbox where id = $1`, [row.id]);
      expect(afterFail.status).toBe('pending');
      expect(afterFail.attempts).toBe(1);
      expect(afterFail.last_error).toContain('503');
      expect(new Date(afterFail.next_attempt_at).getTime()).toBeGreaterThan(Date.now());
      // Not due yet: not tried again.
      expect((await svc.processDue(new Date(Date.now() + 1000))).claimed).toBe(0);
      // A refused key is not retried.
      status = 401;
      await svc.processDue(new Date(Date.now() + 2 * 60_000));
      const [failed] = await h.q(`select * from outbox where id = $1`, [row.id]);
      expect(failed.status).toBe('failed');
      expect(failed.attempts).toBe(2);
      // And it worked once fixed: a new one goes out.
      status = 200;
      await h.api('', 'POST', '/public/demo/enquiries', { name: 'Mail Works', phone: phone(), listingId: saraListing });
      expect((await svc.processDue(new Date(Date.now() + 1000))).sent).toBe(1);
    } finally {
      process.env.EMAIL_PROVIDER = 'log';
      delete process.env.EMAIL_API_KEY;
      delete process.env.EMAIL_FROM;
    }
  });

  it('never stores keys in delivery errors', async () => {
    const { scrub } = await import('../src/modules/outbox/outbox.service.js');
    expect(scrub('GET /x?access_token=abc123&y=1 failed')).toBe('GET /x?access_token=…&y=1 failed');
  });
});
