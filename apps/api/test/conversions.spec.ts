/**
 * Ad conversion tracking: settings, what the website gets, consent, the events queued for Meta and
 * TikTok at each step (lead, qualified, won), how they are sent, and the Google upload file.
 */
import { createHash } from 'node:crypto';
import { DEFAULT_SETTINGS } from '@re/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { dbUp, useApi } from './helpers.js';

const sha = (v: string) => createHash('sha256').update(v).digest('hex');

describe.skipIf(!dbUp)('Ad conversions', () => {
  const h = useApi();
  let n = 0;
  const phone = () => `+971 54 ${String(4000000 + ++n).slice(1, 4)} ${String(4000000 + n).slice(4)}`;
  const stage = async (name: string) => (await h.q(`select id from lead_stages where tenant_id = $1 and name = $2`, [h.tenantId, name]))[0].id;
  const events = (leadId: string, channel?: string) => h.q(`select * from outbox where lead_id = $1 ${channel ? 'and channel = $2' : ''} order by created_at`, channel ? [leadId, channel] : [leadId]);
  const leadNamed = async (name: string) => (await h.q(`select * from leads where name = $1 order by created_at desc limit 1`, [name]))[0];
  const enquire = async (name: string, tracking: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
    const r = await h.api('', 'POST', '/public/demo/enquiries', { name, phone: phone(), email: `${name.toLowerCase().replace(/\W/g, '')}@example.com`, tracking, ...extra });
    expect(r.status, JSON.stringify(r.body)).toBe(202);
    return leadNamed(name);
  };
  const tracking = {
    consentBanner: true,
    meta: { enabled: true, pixelId: '1234567890123', testEventCode: 'TEST4242' },
    tiktok: { enabled: true, pixelId: 'CABCDEF1234567890', crmEventSetId: '' },
    google: { enabled: true, adsId: 'AW-123456789', leadLabel: 'AbC-dEf_12' },
    snapchat: { enabled: true, pixelId: '1b2c3d4e-1234-4abc-8def-1234567890ab' },
  };

  beforeAll(async () => {
    const r = await h.api('admin', 'PATCH', '/settings', { tracking });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    await h.api('admin', 'PUT', '/settings/secrets', { metaAccessToken: 'EAAMetaToken0001', tiktokAccessToken: 'tiktok-token-0001' });
  });
  afterEach(() => vi.restoreAllMocks());
  afterAll(async () => {
    await h.api('admin', 'PATCH', '/settings', { tracking: DEFAULT_SETTINGS.tracking });
  });

  describe('Settings', () => {
    it('checks IDs strictly and needs an ID before a platform is switched on', async () => {
      const bad = async (tracking: unknown) => (await h.api('admin', 'PATCH', '/settings', { tracking })).status;
      expect(await bad({ meta: { enabled: true, pixelId: 'abc', testEventCode: '' } })).toBe(400);
      expect(await bad({ meta: { enabled: true, pixelId: '', testEventCode: '' } })).toBe(400);
      expect(await bad({ meta: { enabled: true } })).toBe(400);
      expect(await bad({ google: { enabled: true, adsId: '123', leadLabel: 'x' } })).toBe(400);
      expect(await bad({ snapchat: { enabled: false, pixelId: 'not-a-uuid' } })).toBe(400);
      expect(await bad({ events: { lead: '<b>', qualified: 'Q', won: 'W' } })).toBe(400);
      expect(await bad({ qualifiedStages: [''] })).toBe(400);
      expect(await bad({ meta: { enabled: false, pixelId: '', testEventCode: '', extra: 1 } })).toBe(400);
      expect((await h.api('mkt', 'PATCH', '/settings', { tracking: { consentBanner: false } })).status).toBe(403);
    });

    it('gives the website the pixel IDs of switched-on platforms, never a key', async () => {
      const site = await h.api('', 'GET', '/public/demo/site');
      expect(site.body.tracking).toEqual({
        consentBanner: true,
        meta: { pixelId: '1234567890123' },
        tiktok: { pixelId: 'CABCDEF1234567890' },
        google: { adsId: 'AW-123456789', leadLabel: 'AbC-dEf_12' },
        snapchat: { pixelId: '1b2c3d4e-1234-4abc-8def-1234567890ab' },
        events: { lead: 'Lead' },
      });
      expect(JSON.stringify(site.body)).not.toMatch(/EAAMetaToken|tiktok-token|testEventCode|TEST4242/);
    });
  });

  describe('Website enquiries', () => {
    it('keeps only the campaign tags when the visitor said no to cookies, and sends nothing', async () => {
      const lead = await enquire('No Consent', { consent: false, utmSource: 'facebook', utmCampaign: 'marina-launch', fbclid: 'IwAR123', ip: '203.0.113.9', userAgent: 'Mozilla/5.0' });
      expect(lead.attribution).toEqual({ utmSource: 'facebook', utmCampaign: 'marina-launch', consent: false });
      expect(lead.source).toBe('meta_ads');
      expect(await events(lead.id)).toHaveLength(0);
    });

    it('queues a Lead event for Meta and TikTok, with the browser pixel’s event ID and hashed contact details', async () => {
      const lead = await enquire('Said Yes', {
        consent: true, utmSource: 'tiktok', ttclid: 'E.C.P.abc', fbclid: 'IwAR999', fbp: 'fb.1.1700000000000.123', eventId: 'evt-12345678',
        pageUrl: 'https://onea.example/buy/marina', ip: '203.0.113.10', userAgent: 'Mozilla/5.0 Test',
      });
      expect(lead.source).toBe('meta_ads'); // an fbclid wins
      const [meta] = await events(lead.id, 'meta');
      expect(meta.dedupe_key).toBe(`meta:lead:${lead.id}`);
      expect(meta.payload.pixelId).toBe('1234567890123');
      expect(meta.payload.testEventCode).toBe('TEST4242');
      const e = meta.payload.event;
      expect(e).toMatchObject({ event_name: 'Lead', event_id: 'evt-12345678', action_source: 'website', event_source_url: 'https://onea.example/buy/marina' });
      expect(e.user_data.em).toEqual([sha('saidyes@example.com')]);
      expect(e.user_data.ph[0]).toMatch(/^[0-9a-f]{64}$/);
      expect(e.user_data).toMatchObject({ client_ip_address: '203.0.113.10', client_user_agent: 'Mozilla/5.0 Test', fbp: 'fb.1.1700000000000.123' });
      expect(e.user_data.fbc).toMatch(/^fb\.1\.\d+\.IwAR999$/);
      const [tt] = await events(lead.id, 'tiktok');
      expect(tt.payload).toMatchObject({ eventSource: 'web', eventSourceId: 'CABCDEF1234567890' });
      expect(tt.payload.event).toMatchObject({ event: 'Lead', event_id: 'evt-12345678', user: { ttclid: 'E.C.P.abc', ip: '203.0.113.10' }, page: { url: 'https://onea.example/buy/marina' } });
      // Nothing to see in plain text on the way out.
      expect(JSON.stringify(meta.payload)).not.toContain('saidyes@example.com');
    });

    it('doesn’t show staff the visitor’s address, browser or cookies', async () => {
      const lead = await leadNamed('Said Yes');
      const r = await h.api('admin', 'GET', `/leads/${lead.id}`);
      expect(r.body.attribution).toMatchObject({ utmSource: 'tiktok', ttclid: 'E.C.P.abc', fbclid: 'IwAR999', consent: true });
      expect(r.body.attribution.ip).toBeUndefined();
      expect(r.body.attribution.userAgent).toBeUndefined();
      expect(r.body.attribution.fbp).toBeUndefined();
    });

    it('checks the tracking fields strictly', async () => {
      const bad = async (t: unknown) => (await h.api('', 'POST', '/public/demo/enquiries', { name: 'Bad Tracking', phone: phone(), tracking: t })).status;
      expect(await bad({ gclid: 'has spaces' })).toBe(400);
      expect(await bad({ pageUrl: 'javascript:alert(1)' })).toBe(400);
      expect(await bad({ consent: 'yes' })).toBe(400);
      expect(await bad({ ip: 'not-an-ip' })).toBe(400);
      expect(await bad({ somethingElse: 'x' })).toBe(400);
      expect(await bad({ eventId: '<x>' })).toBe(400);
    });

    it('sends nothing to a platform without its access token', async () => {
      await h.api('admin', 'PUT', '/settings/secrets', { tiktokAccessToken: '' });
      const lead = await enquire('No TikTok Key', { consent: true, ttclid: 'abc' });
      expect(await events(lead.id, 'tiktok')).toHaveLength(0);
      expect(await events(lead.id, 'meta')).toHaveLength(1);
      await h.api('admin', 'PUT', '/settings/secrets', { tiktokAccessToken: 'tiktok-token-0001' });
    });
  });

  describe('Later steps', () => {
    it('reports a qualified lead once, and a won one, as CRM events', async () => {
      const lead = await enquire('Goes All The Way', { consent: true, fbclid: 'IwARwin', ttclid: 'ttwin' });
      await h.api('admin', 'POST', `/leads/${lead.id}/stage`, { stageId: await stage('Contacted') });
      expect(await events(lead.id, 'meta')).toHaveLength(1);
      await h.api('admin', 'POST', `/leads/${lead.id}/stage`, { stageId: await stage('Viewing') });
      await h.api('admin', 'POST', `/leads/${lead.id}/stage`, { stageId: await stage('Offer') });
      const meta = await events(lead.id, 'meta');
      expect(meta.map((m: { dedupe_key: string }) => m.dedupe_key)).toEqual([`meta:lead:${lead.id}`, `meta:qualified:${lead.id}`]);
      expect(meta[1].payload.event).toMatchObject({ event_name: 'QualifiedLead', event_id: `qualified-${lead.id}`, action_source: 'system_generated', custom_data: { event_source: 'crm' } });
      expect(meta[1].payload.event.user_data.client_ip_address).toBeUndefined();
      // Recording the deal moves the lead to won.
      const deal = await h.api('admin', 'POST', '/deals', { leadId: lead.id, purpose: 'sale', value: 2_000_000 });
      expect(deal.status, JSON.stringify(deal.body)).toBe(201);
      const won = (await events(lead.id, 'meta')).find((m: { dedupe_key: string }) => m.dedupe_key === `meta:won:${lead.id}`);
      expect(won.payload.event.event_name).toBe('Converted');
      expect((await events(lead.id, 'tiktok')).map((m: { dedupe_key: string }) => m.dedupe_key)).toEqual([`tiktok:lead:${lead.id}`, `tiktok:qualified:${lead.id}`, `tiktok:won:${lead.id}`]);
    });

    it('uses TikTok’s CRM event set for later steps when one is set', async () => {
      await h.api('admin', 'PATCH', '/settings', { tracking: { tiktok: { ...tracking.tiktok, crmEventSetId: '7300000000000000001' } } });
      const lead = await enquire('Tik Crm', { consent: true, ttclid: 'ttcrm' });
      await h.api('admin', 'POST', `/leads/${lead.id}/stage`, { stageId: await stage('Viewing') });
      const [first, second] = await events(lead.id, 'tiktok');
      expect(first.payload.eventSource).toBe('web');
      expect(second.payload).toMatchObject({ eventSource: 'crm', eventSourceId: '7300000000000000001' });
      expect(second.payload.event.lead).toEqual({ lead_id: lead.id, lead_event_source: 'RealEstateCRM' });
      await h.api('admin', 'PATCH', '/settings', { tracking: { tiktok: tracking.tiktok } });
    });

    it('reports a Meta lead-form lead back to Meta only, by its lead ID', async () => {
      const r = await h.api('admin', 'POST', '/settings/secrets/inbound-key');
      const key = r.body.inboundKey;
      await h.api('', 'POST', `/inbound/demo/leads/meta_ads?key=${key}`, { full_name: 'Form Lead', phone_number: phone(), leadgen_id: '880000001' });
      const lead = await leadNamed('Form Lead');
      expect(await events(lead.id)).toHaveLength(0); // Meta already has the form lead itself
      await h.api('admin', 'POST', `/leads/${lead.id}/stage`, { stageId: await stage('Viewing') });
      const all = await events(lead.id);
      expect(all.map((m: { channel: string }) => m.channel)).toEqual(['meta']);
      expect(all[0].payload.event.user_data.lead_id).toBe('880000001');
    });

    it('sends nothing for a lead staff added by hand', async () => {
      const r = await h.api('admin', 'POST', '/leads', { name: 'Walk In', phone: phone(), source: 'walk_in' });
      await h.api('admin', 'POST', `/leads/${r.body.id}/stage`, { stageId: await stage('Viewing') });
      expect(await events(r.body.id)).toHaveLength(0);
    });
  });

  describe('Sending', () => {
    it('sends to Meta with the token in the body, and to TikTok with it in a header', async () => {
      const lead = await enquire('Send Me', { consent: true, fbclid: 'IwARsend', ttclid: 'ttsend' });
      await h.q(`update outbox set status = 'sent' where status = 'pending' and lead_id <> $1`, [lead.id]);
      const real = globalThis.fetch;
      const calls: { url: string; body: any; headers: Record<string, string> }[] = [];
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
        const u = String(url);
        if (u.startsWith('https://graph.facebook.com/') || u.startsWith('https://business-api.tiktok.com/')) {
          calls.push({ url: u, body: JSON.parse(String(init?.body)), headers: init?.headers as Record<string, string> });
          return u.includes('tiktok') ? Response.json({ code: 0, message: 'OK' }) : Response.json({ events_received: 1 });
        }
        return real(url as string, init);
      });
      const { OutboxService } = await import('../src/modules/outbox/outbox.service.js');
      const res = await h.get(OutboxService).processDue(new Date(Date.now() + 1000));
      expect(res.sent).toBe(2);
      const meta = calls.find((c) => c.url.includes('facebook'))!;
      expect(meta.url).toBe('https://graph.facebook.com/v21.0/1234567890123/events');
      expect(meta.body).toMatchObject({ access_token: 'EAAMetaToken0001', test_event_code: 'TEST4242' });
      expect(meta.body.data[0].event_name).toBe('Lead');
      const tt = calls.find((c) => c.url.includes('tiktok'))!;
      expect(tt.headers['access-token']).toBe('tiktok-token-0001');
      expect(tt.body).toMatchObject({ event_source: 'web', event_source_id: 'CABCDEF1234567890' });
      expect(tt.url).not.toContain('token');
    });

    it('gives up on an event the platform refuses, and shows it under deliveries', async () => {
      const lead = await enquire('Refused', { consent: true, fbclid: 'IwARref' });
      await h.q(`update outbox set status = 'sent' where status = 'pending' and lead_id <> $1`, [lead.id]);
      await h.q(`delete from outbox where lead_id = $1 and channel = 'tiktok'`, [lead.id]);
      const real = globalThis.fetch;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) =>
        String(url).startsWith('https://graph.facebook.com/') ? new Response('{"error":{"message":"Invalid parameter"}}', { status: 400 }) : real(url as string, init),
      );
      const { OutboxService } = await import('../src/modules/outbox/outbox.service.js');
      expect((await h.get(OutboxService).processDue(new Date(Date.now() + 1000))).failed).toBe(1);
      const d = await h.api('admin', 'GET', '/tracking/deliveries');
      expect(d.status).toBe(200);
      expect(d.body.failures[0]).toMatchObject({ channel: 'meta', leadId: lead.id });
      expect(d.body.failures[0].lastError).toContain('Invalid parameter');
      expect((await h.api('sara', 'GET', '/tracking/deliveries')).status).toBe(403);
    });
  });

  describe('Google offline conversions', () => {
    it('lists Google ad leads and the steps they reached, for upload to Google Ads', async () => {
      const lead = await enquire('Google Lead', { consent: true, gclid: 'Cj0KCQgoogle' });
      expect(lead.source).toBe('google_ads');
      await h.api('admin', 'POST', `/leads/${lead.id}/stage`, { stageId: await stage('Viewing') });
      await enquire('Google No Consent', { consent: false, gclid: 'Cj0KCQhidden' });
      const res = await fetch(`${h.base}/tracking/google-conversions.csv?days=7`, { headers: { authorization: `Bearer ${h.tokens.admin}` } });
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/csv');
      const lines = (await res.text()).trim().split('\n');
      expect(lines[0]).toBe('Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency');
      const mine = lines.filter((l) => l.startsWith('Cj0KCQgoogle,'));
      expect(mine.map((l) => l.split(',')[1])).toEqual(['Lead', 'QualifiedLead']);
      expect(mine[0].split(',')[2]).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\+00:00$/);
      expect(lines.some((l) => l.startsWith('Cj0KCQhidden'))).toBe(false);
      expect((await fetch(`${h.base}/tracking/google-conversions.csv?days=500`, { headers: { authorization: `Bearer ${h.tokens.admin}` } })).status).toBe(400);
      expect((await fetch(`${h.base}/tracking/google-conversions.csv`, { headers: { authorization: `Bearer ${h.tokens.tl}` } })).status).toBe(403);
    });
  });
});
