/**
 * The two portal routes that don't need a lead tool in between: Property Finder's Enterprise API
 * webhooks (signed, with a lead fetch when the event carries only an ID), and the portals' lead
 * notification emails passed on by an inbound email service.
 */
import { createHmac } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanPhone, parsePortalEmail } from '../src/modules/inbound/email.js';
import { dbUp, useApi } from './helpers.js';

describe('Reading portal lead emails', () => {
  it('reads a Property Finder email laid out as label and value lines', () => {
    const r = parsePortalEmail({
      from: 'Property Finder <leads@propertyfinder.ae>',
      subject: 'New lead for ON-55',
      text: 'You have a new enquiry\n\nName: Sam Carter\nPhone: 00971 50 123 4567\nEmail: sam@example.com\nProperty reference: ON-55\nMessage: Is it still available?\nLead ID: 98765',
      messageId: '<a1@pf>',
    });
    expect(r).toEqual({
      source: 'property_finder',
      lead: { name: 'Sam Carter', phone: '+971501234567', email: 'sam@example.com', listingRef: 'ON-55', message: 'Is it still available?', externalId: '98765' },
    });
  });

  it('reads a Bayut email laid out as an HTML table, and makes an ID from the message when there is none', () => {
    const r = parsePortalEmail({
      from: 'noreply@bayut.com',
      subject: 'You received a new lead',
      html: '<table><tr><td>Name</td><td>Lina Haddad</td></tr><tr><td>Mobile</td><td>+971 55 765 4321</td></tr><tr><td>Reference No</td><td>ON-56</td></tr></table>',
      messageId: '<b1@bayut>',
    });
    expect(r?.source).toBe('bayut');
    expect(r?.lead).toMatchObject({ name: 'Lina Haddad', phone: '+971557654321', listingRef: 'ON-56' });
    expect(r?.lead.externalId).toMatch(/^mail-[0-9a-f]{32}$/);
  });

  it('tells Dubizzle apart, falls back to the first outside email and number, and skips other mail', () => {
    const r = parsePortalEmail({ from: 'alerts@dubizzle.com', subject: 'Reply to your ad', text: 'A buyer wrote: call me on 055 111 2233 or write to buyer@example.org. Thanks, team@dubizzle.com' });
    expect(r?.source).toBe('dubizzle');
    expect(r?.lead).toMatchObject({ phone: '+971551112233', email: 'buyer@example.org' });
    expect(parsePortalEmail({ from: 'friend@gmail.com', subject: 'Lunch?', text: 'Call me 0501234567' })).toBeNull();
  });

  it('writes UAE numbers one way', () => {
    expect(cleanPhone('050 123 4567')).toBe('+971501234567');
    expect(cleanPhone('00971501234567')).toBe('+971501234567');
    expect(cleanPhone('971501234567')).toBe('+971501234567');
    expect(cleanPhone('+44 7700 900123')).toBe('+447700900123');
  });
});

describe.skipIf(!dbUp)('Leads from Property Finder and portal emails', () => {
  const h = useApi();
  let key = '';
  let listing: { reference: string; agent_id: string };
  const whSecret = 'pf-webhook-secret-123456';
  afterEach(() => vi.restoreAllMocks());

  beforeAll(async () => {
    [listing] = await h.q(`select reference, agent_id from listings where status = 'published' and reference is not null order by created_at limit 1`);
    key = (await h.api('admin', 'POST', '/settings/secrets/inbound-key')).body.inboundKey;
  });

  const pf = async (body: unknown, { secret = whSecret, base64 = false, sign = true } = {}) => {
    const raw = JSON.stringify(body);
    const mac = createHmac('sha256', secret).update(raw);
    const res = await fetch(`${h.base}/inbound/demo/property-finder`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(sign ? { 'x-signature': base64 ? mac.digest('base64') : mac.digest('hex') } : {}) },
      body: raw,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  describe('Property Finder Enterprise API webhooks', () => {
    it('refuses until the webhook secret is saved', async () => {
      expect((await pf({ type: 'lead.created', data: { id: 'pf-1' } })).status).toBe(403);
      const r = await h.api('admin', 'PUT', '/settings/secrets', { pfWebhookSecret: whSecret });
      expect(r.status).toBe(200);
      expect(r.body.pfWebhookSecret).toEqual({ set: true, last4: null });
    });

    it('refuses a missing or wrong signature', async () => {
      expect((await pf({ type: 'lead.created', data: { id: 'pf-2' } }, { sign: false })).status).toBe(403);
      expect((await pf({ type: 'lead.created', data: { id: 'pf-2' } }, { secret: 'someone-else' })).status).toBe(403);
    });

    it('creates a lead from a full event, for the agent of the listing it names, once', async () => {
      const ev = { type: 'lead.created', data: { id: 'pf-3001', name: 'Pf Hook', phone: '+971501110001', email: 'hook@example.com', listing: { reference: listing.reference } } };
      const r = await pf(ev);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toEqual({ ok: true, created: 1 });
      const [lead] = await h.q(`select * from leads where name = 'Pf Hook'`);
      expect(lead.source).toBe('property_finder');
      expect(lead.external_ref).toBe('property_finder:pf-3001');
      expect(lead.assigned_agent_id).toBe(listing.agent_id);
      expect((await pf({ ...ev, type: 'lead.updated' }, { base64: true })).body).toEqual({ ok: true, created: 0 });
    });

    it('ignores events that are not about leads', async () => {
      expect((await pf({ type: 'listing.published', data: { id: 'x' } })).body).toEqual({ ok: true, ignored: 'listing.published' });
    });

    it('fetches the lead when the event carries only its ID, once the API key is saved', async () => {
      expect((await pf({ type: 'lead.created', data: { id: 'pf-3002' } })).status).toBe(503);
      expect((await h.api('admin', 'PUT', '/settings/secrets', { pfApiKey: 'pfkey1234567890', pfApiSecret: 'pfsecret1234567890' })).status).toBe(200);
      const real = globalThis.fetch;
      const calls: { url: string; init?: RequestInit }[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        const u = String(url);
        if (!u.startsWith('https://atlas.propertyfinder.com/')) return real(url as string, init);
        calls.push({ url: u, init });
        if (u.endsWith('/auth/token')) return Response.json({ accessToken: 'pf-access-token', expiresIn: 1800 });
        return Response.json({ data: { id: 'pf-3002', sender: { name: 'Pf Fetched', phone: '+971501110002' } } });
      });
      const r = await pf({ type: 'lead.created', data: { id: 'pf-3002' } });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toEqual({ ok: true, created: 1 });
      expect(JSON.parse(String(calls[0].init?.body))).toEqual({ apiKey: 'pfkey1234567890', apiSecret: 'pfsecret1234567890' });
      expect(calls[1].url).toBe('https://atlas.propertyfinder.com/v1/leads/pf-3002');
      expect((calls[1].init?.headers as Record<string, string>).authorization).toBe('Bearer pf-access-token');
      const [lead] = await h.q(`select * from leads where external_ref = 'property_finder:pf-3002'`);
      expect(lead.name).toBe('Pf Fetched');
      // The access token is reused for the next lead.
      await pf({ type: 'lead.created', data: { id: 'pf-3003' } });
      expect(calls.filter((c) => c.url.endsWith('/auth/token'))).toHaveLength(1);
    });

    it('keeps the keys secret and checks them strictly', async () => {
      const s = await h.api('admin', 'GET', '/settings/secrets');
      expect(s.body.pfApiKey).toEqual({ set: true, last4: '7890' });
      expect(s.body.pfApiSecret).toEqual({ set: true, last4: null });
      expect(JSON.stringify(s.body)).not.toContain('pfsecret');
      expect((await h.api('admin', 'PUT', '/settings/secrets', { pfApiKey: 'has spaces in it' })).status).toBe(400);
      expect((await h.api('tl', 'PUT', '/settings/secrets', { pfApiKey: 'abcdefghij12' })).status).toBe(403);
    });
  });

  describe('Portal lead emails', () => {
    const mail = (body: unknown, q = `?key=${key}`) => h.api('', 'POST', `/inbound/demo/email${q}`, body);
    const pfMail = (id: string) => ({
      from: 'leads@propertyfinder.ae',
      subject: `New lead for ${listing.reference}`,
      text: `Name: Mail Buyer\nPhone: 050 222 3344\nEmail: mailbuyer@example.com\nReference: ${listing.reference}\nMessage: Viewing this week?`,
      messageId: id,
    });

    it('needs the inbound key', async () => {
      expect((await mail(pfMail('<m0@pf>'), '?key=wrong')).status).toBe(403);
      expect((await mail(pfMail('<m0@pf>'), '')).status).toBe(403);
    });

    it('turns a portal email into a lead for the listing’s agent, once', async () => {
      const r = await mail(pfMail('<m1@pf>'));
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toEqual({ ok: true, source: 'property_finder', created: 1, matchedListing: true });
      const [lead] = await h.q(`select * from leads where name = 'Mail Buyer'`);
      expect(lead.phone).toBe('+971502223344');
      expect(lead.assigned_agent_id).toBe(listing.agent_id);
      expect(lead.source_detail).toBe(`Property Finder email: ${listing.reference}`);
      expect((await mail(pfMail('<m1@pf>'))).body.created).toBe(0);
      expect((await h.q(`select count(*)::int as n from leads where name = 'Mail Buyer'`))[0].n).toBe(1);
    });

    it('takes Postmark and Mailgun shapes', async () => {
      const pm = await mail({ FromFull: { Email: 'noreply@bayut.com' }, Subject: 'New lead', TextBody: 'Name: Post Mark\nMobile: 0552223355', MessageID: 'pm-1' });
      expect(pm.body).toMatchObject({ source: 'bayut', created: 1 });
      const mg = await mail({ sender: 'alerts@dubizzle.com', subject: 'New reply', 'body-plain': 'Name: Mail Gun\nPhone: 0552223366', 'Message-Id': '<mg-1>' });
      expect(mg.body).toMatchObject({ source: 'dubizzle', created: 1 });
    });

    it('acknowledges and drops mail that is not a portal lead, or has no way to reach the person', async () => {
      expect((await mail({ from: 'news@shop.com', subject: 'Sale', text: 'Big sale' })).body).toMatchObject({ ok: true, created: 0 });
      expect((await mail({ from: 'leads@propertyfinder.ae', subject: 'Your weekly report', text: 'Views went up' })).body).toMatchObject({ ok: true, created: 0, skipped: 'no phone or email found' });
      expect((await mail(['not', 'an', 'object'])).status).toBe(400);
    });
  });
});
