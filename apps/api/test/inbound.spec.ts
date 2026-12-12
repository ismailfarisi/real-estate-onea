/**
 * Leads arriving from outside: portals (Property Finder, Bayut, Dubizzle), ad lead forms and tools
 * like Zapier, on the brokerage's keyed address; Meta lead ads on their signed webhook. Plus the
 * brokerage's stored keys, which are encrypted and never shown again.
 */
import { createHmac } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { normalizeInbound } from '../src/modules/inbound/normalize.js';
import { dbUp, useApi } from './helpers.js';

describe('Reading leads in different shapes', () => {
  it('reads flat fields, nested fields and question lists', () => {
    expect(normalizeInbound({ name: 'Ann Lee', email: 'ANN@x.com', phone: '+971501234567', message: 'Hi', reference: 'ON-1', lead_id: 77 })).toEqual({
      name: 'Ann Lee', email: 'ann@x.com', phone: '+971501234567', message: 'Hi', listingRef: 'ON-1', externalId: '77',
    });
    expect(normalizeInbound({ lead: { first_name: 'Bo', last_name: 'Ray', mobile: '0501234567' }, property: { name: 'Marina Tower', reference: 'ON-2' } })).toEqual({ name: 'Bo Ray', phone: '0501234567', listingRef: 'ON-2' });
    expect(normalizeInbound({ field_data: [{ name: 'full_name', values: ['Cy Dee'] }, { name: 'phone_number', values: ['+971509876543'] }, { name: 'email', values: ['c@d.com'] }] })).toEqual({ name: 'Cy Dee', phone: '+971509876543', email: 'c@d.com' });
    expect(normalizeInbound({ answers: [{ field_name: 'Your name', field_value: 'Di' }, { field_name: 'WhatsApp number', field_value: '+971501112223' }] })).toEqual({ name: 'Di', phone: '+971501112223' });
    expect(normalizeInbound(null)).toEqual({});
    expect(normalizeInbound('text')).toEqual({});
  });
});

describe.skipIf(!dbUp)('Leads from portals and ad forms', () => {
  const h = useApi();
  let key = '';
  let listing: { id: string; reference: string; agent_id: string };
  let n = 0;
  const phone = () => `+971 56 ${String(3000000 + ++n).slice(1, 4)} ${String(3000000 + n).slice(4)}`;
  const send = (source: string, body: unknown, q = `?key=${key}`, headers: Record<string, string> = {}) => h.api('', 'POST', `/inbound/demo/leads/${source}${q}`, body, headers);

  beforeAll(async () => {
    [listing] = await h.q(`select id, reference, agent_id from listings where status = 'published' and reference is not null limit 1`);
  });
  afterEach(() => vi.restoreAllMocks());

  it('accepts nothing until a key is made', async () => {
    const r = await send('bayut', { name: 'Early', phone: phone() }, '?key=anything');
    expect(r.status).toBe(403);
    expect(r.body.message).toContain('Settings');
  });

  it('makes a key that only owners and admins can make, shown once and stored encrypted', async () => {
    expect((await h.api('tl', 'POST', '/settings/secrets/inbound-key')).status).toBe(403);
    expect((await h.api('mkt', 'GET', '/settings/secrets')).status).toBe(403);
    const r = await h.api('admin', 'POST', '/settings/secrets/inbound-key');
    expect(r.status).toBe(200);
    key = r.body.inboundKey;
    expect(key).toMatch(/^[A-Za-z0-9_-]{32}$/);
    const status = await h.api('admin', 'GET', '/settings/secrets');
    expect(status.body.inboundKey).toEqual({ set: true, last4: key.slice(-4) });
    expect(status.body.metaAccessToken).toEqual({ set: false, last4: null });
    expect(JSON.stringify(status.body)).not.toContain(key);
    const [row] = await h.q(`select secrets from tenants where id = $1`, [h.tenantId]);
    expect(row.secrets.inboundKey).toMatch(/^v1:/);
    expect(JSON.stringify(row.secrets)).not.toContain(key);
  });

  it('takes a portal lead, matches our listing by reference and gives it to that listing’s agent', async () => {
    const r = await send('property_finder', { name: 'Pf Buyer', phone: phone(), email: 'pf@example.com', message: 'Still available?', reference: listing.reference, lead_id: 'pf-1001' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toEqual({ ok: true, repeat: false, matchedListing: true });
    const [lead] = await h.q(`select * from leads where name = 'Pf Buyer'`);
    expect(lead.source).toBe('property_finder');
    expect(lead.listing_id).toBe(listing.id);
    expect(lead.assigned_agent_id).toBe(listing.agent_id);
    expect(lead.source_detail).toBe(`Property Finder: ${listing.reference}`);
    expect(lead.external_ref).toBe('property_finder:pf-1001');
    // The agent hears about it like any other lead.
    expect((await h.q(`select count(*)::int as n from notifications where lead_id = $1 and kind = 'lead_assigned'`, [lead.id]))[0].n).toBe(1);
  });

  it('creates a lead once when the portal sends it again', async () => {
    const body = { name: 'Sent Twice', phone: phone(), lead_id: 'pf-2002' };
    expect((await send('property_finder', body)).body.repeat).toBe(false);
    expect((await send('property_finder', body)).body.repeat).toBe(true);
    expect((await h.q(`select count(*)::int as n from leads where name = 'Sent Twice'`))[0].n).toBe(1);
    // The same id from another portal is another lead.
    expect((await send('bayut', body)).body.repeat).toBe(false);
  });

  it('takes the key as a header or a bearer token, and refuses a wrong one', async () => {
    expect((await send('dubizzle', { name: 'Header Key', phone: phone() }, '', { 'x-api-key': key })).status).toBe(200);
    expect((await send('dubizzle', { name: 'Bearer Key', phone: phone() }, '', { authorization: `Bearer ${key}` })).status).toBe(200);
    expect((await send('dubizzle', { name: 'Wrong Key', phone: phone() }, '?key=wrong')).status).toBe(403);
    expect((await send('dubizzle', { name: 'No Key', phone: phone() }, '')).status).toBe(403);
    expect((await h.q(`select count(*)::int as n from leads where name in ('Wrong Key', 'No Key')`))[0].n).toBe(0);
  });

  it('reads nested portal shapes and lead-form answer lists', async () => {
    const b = await send('bayut', { lead: { first_name: 'Nested', last_name: 'Person', mobile: phone() }, property: { name: 'Some Tower', reference: 'NOT-OURS' } });
    expect(b.body).toMatchObject({ ok: true, matchedListing: false });
    expect((await h.q(`select source from leads where name = 'Nested Person'`))[0].source).toBe('bayut');
    const t = await send('tiktok_ads', { field_data: [{ name: 'full_name', values: ['Tik Lead'] }, { name: 'phone_number', values: [phone()] }], lead_id: '7000001' });
    expect(t.status).toBe(200);
    const [lead] = await h.q(`select * from leads where name = 'Tik Lead'`);
    expect(lead.source).toBe('tiktok_ads');
    expect(lead.attribution.platformLeadId).toBe('7000001');
  });

  it('names a lead that came without a name, and refuses one with no way to reach them', async () => {
    expect((await send('dubizzle', { phone: phone() })).status).toBe(200);
    expect((await h.q(`select count(*)::int as n from leads where name = 'Dubizzle enquiry'`))[0].n).toBe(1);
    const r = await send('dubizzle', { name: 'No Contact', phone: 'call me' });
    expect(r.status).toBe(422);
    expect(r.body.message).toContain('no phone number or email');
  });

  it('takes a batch, and refuses unknown sources and oversized batches', async () => {
    const r = await send('bayut', [{ name: 'Batch One', phone: phone() }, { name: 'Batch Two', email: 'b2@example.com' }]);
    expect(r.status).toBe(200);
    expect(r.body.results).toHaveLength(2);
    expect((await send('craigslist', { name: 'X', phone: phone() })).status).toBe(404);
    expect((await send('bayut', Array.from({ length: 51 }, () => ({ name: 'Too Many', phone: phone() })))).status).toBe(400);
    expect((await send('bayut', [])).status).toBe(400);
  });

  describe('Meta lead ads', () => {
    const appSecret = 'meta-app-secret-123456';
    const post = async (body: unknown, sign = true) => {
      const raw = JSON.stringify(body);
      const sig = `sha256=${createHmac('sha256', appSecret).update(raw).digest('hex')}`;
      const res = await fetch(`${h.base}/inbound/demo/meta`, { method: 'POST', headers: { 'content-type': 'application/json', ...(sign ? { 'x-hub-signature-256': sig } : {}) }, body: raw });
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    const leadgen = (id: string) => ({ object: 'page', entry: [{ id: '1', time: 1, changes: [{ field: 'leadgen', value: { leadgen_id: id, page_id: '1', form_id: '55', ad_id: '66' } }] }] });

    it('refuses until set up, then answers Meta’s address check with the verify token', async () => {
      expect((await post(leadgen('900000001'))).status).toBe(403);
      const keys = { metaAppSecret: appSecret, metaPageToken: 'EAAPageToken12345', metaVerifyToken: 'my-verify-token-1' };
      const r = await h.api('admin', 'PUT', '/settings/secrets', keys);
      expect(r.status).toBe(200);
      expect(r.body.metaAppSecret).toEqual({ set: true, last4: null });
      expect(JSON.stringify(r.body)).not.toContain(appSecret);
      const ok = await fetch(`${h.base}/inbound/demo/meta?hub.mode=subscribe&hub.verify_token=my-verify-token-1&hub.challenge=1158201444`);
      expect(ok.status).toBe(200);
      expect(await ok.text()).toBe('1158201444');
      expect((await fetch(`${h.base}/inbound/demo/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1`)).status).toBe(403);
      expect((await fetch(`${h.base}/inbound/demo/meta?hub.mode=subscribe&hub.verify_token=my-verify-token-1&hub.challenge=%3Cscript%3E`)).status).toBe(400);
    });

    it('checks keys strictly when they are saved', async () => {
      expect((await h.api('admin', 'PUT', '/settings/secrets', { metaAccessToken: 'has spaces in it' })).status).toBe(400);
      expect((await h.api('admin', 'PUT', '/settings/secrets', { inboundKey: 'chosen-by-hand-123' })).status).toBe(400);
      expect((await h.api('admin', 'PUT', '/settings/secrets', { madeUp: 'x' })).status).toBe(400);
      expect((await h.api('tl', 'PUT', '/settings/secrets', { metaAccessToken: 'abcdefghij' })).status).toBe(403);
    });

    it('refuses deliveries without Meta’s signature', async () => {
      expect((await post(leadgen('900000002'), false)).status).toBe(403);
    });

    it('fetches the answers from Meta and creates the lead once', async () => {
      const real = globalThis.fetch;
      const graph: { url: string; auth: string }[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        if (String(url).startsWith('https://graph.facebook.com/')) {
          graph.push({ url: String(url), auth: String((init?.headers as Record<string, string>).authorization) });
          return Response.json({
            id: '900000003', ad_id: '66', form_id: '55', campaign_id: '77',
            field_data: [{ name: 'full_name', values: ['Meta Person'] }, { name: 'phone_number', values: ['+971501239876'] }, { name: 'email', values: ['meta@example.com'] }],
          });
        }
        return real(url as string, init);
      });
      const r = await post(leadgen('900000003'));
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body).toEqual({ ok: true, received: 1, created: 1 });
      // The page token goes in a header, not the address.
      expect(graph[0].url).not.toContain('EAAPageToken12345');
      expect(graph[0].auth).toBe('Bearer EAAPageToken12345');
      const [lead] = await h.q(`select * from leads where name = 'Meta Person'`);
      expect(lead.source).toBe('meta_ads');
      expect(lead.external_ref).toBe('meta_ads:900000003');
      expect(lead.attribution).toMatchObject({ platformLeadId: '900000003', adId: '66', formId: '55', campaignId: '77' });
      expect(((await post(leadgen('900000003'))).body as { created: number }).created).toBe(0);
      expect((await h.q(`select count(*)::int as n from leads where name = 'Meta Person'`))[0].n).toBe(1);
    });

    it('asks Meta to send again when the lead can’t be fetched', async () => {
      const real = globalThis.fetch;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) =>
        String(url).startsWith('https://graph.facebook.com/') ? new Response('{"error":{"message":"expired"}}', { status: 400 }) : real(url as string, init),
      );
      expect((await post(leadgen('900000004'))).status).toBe(503);
    });
  });
});
