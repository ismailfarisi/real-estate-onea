/**
 * Bad input is refused everywhere, with the same clear answer: 400, a message, and the
 * field that is wrong. Nothing half-valid gets saved.
 */
import { describe, expect, it } from 'vitest';
import { dbUp, useApi } from './helpers.js';

describe.skipIf(!dbUp)('Input validation', () => {
  const h = useApi();

  /** Expects a 400 that names these fields (dotted paths for nested ones). */
  const rejects = async (res: { status: number; body: any }, ...fields: string[]) => {
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.statusCode).toBe(400);
    expect(typeof res.body.message).toBe('string');
    const named = (res.body.errors ?? []).map((e: { field: string }) => e.field);
    for (const f of fields) expect(named, `errors should name ${f}: ${JSON.stringify(res.body.errors)}`).toContain(f);
  };
  const lead = (extra: Record<string, unknown> = {}) => ({ name: 'Valid Person', phone: '+971 50 111 2233', ...extra });
  const listing = (extra: Record<string, unknown> = {}) => ({ title: 'Two bed in the Marina', purpose: 'sale', propertyType: 'apartment', ...extra });

  describe('the answer is the same shape everywhere', () => {
    it('names every wrong field, nested ones with dotted paths', async () => {
      const r = await h.api('owner', 'POST', '/listings', listing({ price: -5, contract: { expiresAt: 'soon' } }));
      await rejects(r, 'price', 'contract.expiresAt');
      for (const e of r.body.errors) expect(e.messages.length).toBeGreaterThan(0);
    });

    it('refuses fields the API does not know, even nested ones', async () => {
      await rejects(await h.api('owner', 'POST', '/leads', lead({ isAdmin: true })), 'isAdmin');
      await rejects(await h.api('owner', 'POST', '/listings', listing({ contract: { type: 'Form A', sneaky: 1 } })), 'contract.sneaky');
      await rejects(await h.api('owner', 'PATCH', '/settings', { pool: { dailyClaimCap: 5, extra: true } }), 'pool.extra');
    });

    it('never echoes the submitted values back', async () => {
      const r = await h.api('owner', 'POST', '/users', { email: 'x@demo.test', name: 'X', role: 'agent', password: 'short' });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body)).not.toContain('short');
    });

    it('rejects a body that is not JSON', async () => {
      const res = await fetch(h.base + '/leads', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${h.tokens.owner}` }, body: '{not json' });
      expect(res.status).toBe(400);
    });

    it('rejects ids that are not ids', async () => {
      expect((await h.api('owner', 'GET', '/leads/not-an-id')).status).toBe(400);
      expect((await h.api('owner', 'GET', '/listings/1 or 1=1')).status).toBe(400);
    });
  });

  describe('leads', () => {
    it('needs a name and a way to reach the person', async () => {
      await rejects(await h.api('sara', 'POST', '/leads', { phone: '+971 50 111 2233' }), 'name');
      await rejects(await h.api('sara', 'POST', '/leads', { name: 'No Contact' }), 'contact');
    });

    it('checks phone numbers, emails and budgets', async () => {
      await rejects(await h.api('sara', 'POST', '/leads', lead({ phone: '12' })), 'phone');
      await rejects(await h.api('sara', 'POST', '/leads', lead({ phone: '+971 50 abc 2233' })), 'phone');
      await rejects(await h.api('sara', 'POST', '/leads', lead({ email: 'not-an-email' })), 'email');
      await rejects(await h.api('sara', 'POST', '/leads', lead({ budgetMin: 2_000_000, budgetMax: 1_000_000 })), 'budgetMax');
      await rejects(await h.api('sara', 'POST', '/leads', lead({ budgetMin: -1 })), 'budgetMin');
      await rejects(await h.api('sara', 'POST', '/leads', lead({ purpose: 'steal' })), 'purpose');
      await rejects(await h.api('sara', 'POST', '/leads', lead({ name: 'x'.repeat(161) })), 'name');
    });

    it('trims spaces and lowercases emails before saving', async () => {
      const r = await h.api('sara', 'POST', '/leads', { name: '   Trim Me   ', email: '  Trim.Me@Example.COM ' });
      expect(r.status).toBe(201);
      const [row] = await h.q(`select name, email from leads where id = $1`, [r.body.id]);
      expect(row).toEqual({ name: 'Trim Me', email: 'trim.me@example.com' });
    });

    it('refuses a stage change to a stage that is not an id, and an unknown activity type', async () => {
      const [mine] = await h.q(`select l.id from leads l join users u on u.id = l.assigned_agent_id where u.email = 'sara@demo.test' limit 1`);
      await rejects(await h.api('sara', 'POST', `/leads/${mine.id}/stage`, { stageId: 'won' }), 'stageId');
      await rejects(await h.api('sara', 'POST', `/leads/${mine.id}/activities`, { type: 'hack', body: 'x' }), 'type');
    });

    it('bulk import skips bad rows instead of failing the whole file', async () => {
      const r = await h.api('admin', 'POST', '/leads/import', {
        rows: [
          { name: 'Import Good', phone: '+971 56 700 0001' },
          { name: 'Import Bad Phone', phone: 'call me' },
          { name: 'Import Bad Email', email: 'nope' },
          { name: 'Import Good Email', email: 'GOOD.IMPORT@example.com' },
        ],
      });
      expect(r.status).toBeLessThan(300);
      expect(r.body.received).toBe(4);
      expect(r.body.imported).toBe(2);
      expect(r.body.skippedInvalidOrRepeated).toBe(2);
      const saved = await h.q(`select name, email from leads where name like 'Import %' order by name`);
      expect(saved.map((x) => x.name)).toEqual(['Import Good', 'Import Good Email']);
      expect(saved[1].email).toBe('good.import@example.com');
      // A row without a name is a broken file, though: that one is refused.
      await rejects(await h.api('admin', 'POST', '/leads/import', { rows: [{ phone: '+971 56 700 0002' }] }), 'rows.0.name');
    });
  });

  describe('listings', () => {
    it('a new listing needs a title, purpose and property type', async () => {
      await rejects(await h.api('sara', 'POST', '/listings', {}), 'title', 'purpose', 'propertyType');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ title: 'ab' })), 'title');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ propertyType: 'castle' })), 'propertyType');
    });

    it('checks prices, sizes, rooms and coordinates', async () => {
      await rejects(await h.api('sara', 'POST', '/listings', listing({ price: 0 })), 'price');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ price: 1e13 })), 'price');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ bedrooms: -1 })), 'bedrooms');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ bedrooms: 2.5 })), 'bedrooms');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ sizeSqft: 0 })), 'sizeSqft');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ latitude: 91 })), 'latitude');
    });

    it('only takes real image addresses, permits and contract dates', async () => {
      await rejects(await h.api('sara', 'POST', '/listings', listing({ images: ['javascript:alert(1)'] })), 'images');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ images: Array(51).fill('https://example.com/a.jpg') })), 'images');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ permitNumber: '<script>' })), 'permitNumber');
      await rejects(await h.api('sara', 'POST', '/listings', listing({ contract: { expiresAt: '2027-02-31' } })), 'contract.expiresAt');
      const ok = await h.api('sara', 'POST', '/listings', listing({ images: ['https://example.com/a.jpg', '/placeholder/1.svg'], permitNumber: '71234567' }));
      expect(ok.status).toBe(201);
    });

    it('a rejection needs a reason', async () => {
      const [pending] = await h.q(`select id from listings where status = 'pending_approval' limit 1`);
      await rejects(await h.api('admin', 'POST', `/listings/${pending.id}/reject`, { reason: '' }), 'reason');
    });
  });

  describe('deals', () => {
    it('the commission cannot be more than the deal, and money has at most 2 decimals', async () => {
      await rejects(await h.api('owner', 'POST', '/deals', { purpose: 'sale', value: 1_000_000, commissionTotal: 2_000_000 }), 'value');
      await rejects(await h.api('owner', 'POST', '/deals', { purpose: 'sale', value: 100.123 }), 'value');
      await rejects(await h.api('owner', 'POST', '/deals', { purpose: 'sale', value: 0 }), 'value');
    });

    it('splits are checked one by one', async () => {
      const [deal] = await h.q(`select id from deals limit 1`);
      await rejects(await h.api('owner', 'PUT', `/deals/${deal.id}/splits`, { splits: [{ agentId: 'nobody', sharePercent: 100 }] }), 'splits.0.agentId');
      await rejects(await h.api('owner', 'PUT', `/deals/${deal.id}/splits`, { splits: [{ agentId: await h.idOf('sara@demo.test'), sharePercent: 150 }] }), 'splits.0.sharePercent');
      await rejects(await h.api('owner', 'PUT', `/deals/${deal.id}/splits`, { splits: [] }), 'splits');
    });

    it('agreement links must be web addresses', async () => {
      await rejects(await h.api('owner', 'POST', '/deals', { purpose: 'rent', value: 100_000, agreement: { documentUrl: 'file:///etc/passwd' } }), 'agreement.documentUrl');
    });
  });

  describe('people', () => {
    it('new accounts need a real email, a known role and a strong password', async () => {
      await rejects(await h.api('admin', 'POST', '/users', { email: 'bad', name: 'New', role: 'agent', password: 'Password123' }), 'email');
      await rejects(await h.api('admin', 'POST', '/users', { email: 'new@demo.test', name: 'New', role: 'superuser', password: 'Password123' }), 'role');
      await rejects(await h.api('admin', 'POST', '/users', { email: 'new@demo.test', name: 'New', role: 'agent', password: 'short1' }), 'password');
      await rejects(await h.api('admin', 'POST', '/users', { email: 'new@demo.test', name: 'New', role: 'agent', password: 'onlyletterslong' }), 'password');
    });

    it('leave must end after it starts', async () => {
      const sara = await h.idOf('sara@demo.test');
      await rejects(await h.api('admin', 'POST', `/users/${sara}/leave`, { startsAt: '2027-01-10', endsAt: '2027-01-01' }), 'endsAt');
      await rejects(await h.api('admin', 'POST', `/users/${sara}/leave`, { startsAt: 'tomorrow', endsAt: '2027-01-01' }), 'startsAt');
    });

    it('a profile photo must be a web address', async () => {
      const sara = await h.idOf('sara@demo.test');
      await rejects(await h.api('mkt', 'PATCH', `/users/${sara}/profile`, { photoUrl: 'javascript:alert(1)' }), 'photoUrl');
    });
  });

  describe('settings', () => {
    it('every setting is checked against its allowed range or choices', async () => {
      await rejects(await h.api('owner', 'PATCH', '/settings', { pool: { dailyClaimCap: -1 } }), 'pool.dailyClaimCap');
      await rejects(await h.api('owner', 'PATCH', '/settings', { noResponse: { action: 'delete_lead' } }), 'noResponse.action');
      await rejects(await h.api('owner', 'PATCH', '/settings', { noResponse: { minutes: 0 } }), 'noResponse.minutes');
      await rejects(await h.api('owner', 'PATCH', '/settings', { commission: { defaultAgentSharePercent: 120 } }), 'commission.defaultAgentSharePercent');
      await rejects(await h.api('owner', 'PATCH', '/settings', { listings: { requiredForApproval: ['ownerPassword'] } }), 'listings.requiredForApproval');
      await rejects(await h.api('owner', 'PATCH', '/settings', { madeUp: { x: 1 } }), 'madeUp');
      // Nothing was saved by any of those.
      const s = await h.api('owner', 'GET', '/settings');
      expect(s.body.pool.dailyClaimCap).toBe(20);
      expect(s.body.noResponse.action).toBe('next_agent');
    });
  });

  describe('website content', () => {
    it('needs a type and title, a clean web address and a reasonable size', async () => {
      await rejects(await h.api('mkt', 'POST', '/cms/entries', {}), 'type', 'title');
      await rejects(await h.api('mkt', 'POST', '/cms/entries', { type: 'blog', title: 'Hello', slug: 'Has Spaces/And Slashes' }), 'slug');
      await rejects(await h.api('mkt', 'POST', '/cms/entries', { type: 'blog', title: 'Hello', coverImage: 'javascript:alert(1)' }), 'coverImage');
      await rejects(await h.api('mkt', 'POST', '/cms/entries', { type: 'blog', title: 'Hello', data: { blob: 'x'.repeat(30_000) } }), 'data');
      await rejects(await h.api('mkt', 'POST', '/cms/entries', { type: 'blog', title: 'Hello', seo: { title: 'x'.repeat(71) } }), 'seo.title');
    });
  });

  describe('the public website', () => {
    it('an enquiry needs a name and a phone or an email', async () => {
      await rejects(await h.api('', 'POST', '/public/demo/enquiries', { name: 'A', phone: '+971 50 111 2233' }), 'name');
      await rejects(await h.api('', 'POST', '/public/demo/enquiries', { name: 'No Contact' }), 'contact');
      await rejects(await h.api('', 'POST', '/public/demo/enquiries', { name: 'Bad Phone', phone: 'hello' }), 'phone');
      await rejects(await h.api('', 'POST', '/public/demo/enquiries', { name: 'Big', phone: '+971 50 111 2233', message: 'x'.repeat(5001) }), 'message');
    });

    it('limits how fast one visitor can send enquiries', async () => {
      const statuses: number[] = [];
      for (let i = 0; i < 7; i++) {
        const r = await h.api('', 'POST', '/public/demo/enquiries', { name: `Flood ${i}`, phone: `+971 50 222 33${String(i).padStart(2, '0')}` }, { 'x-forwarded-for': '203.0.113.99' });
        statuses.push(r.status);
      }
      expect(statuses.slice(0, 5).every((s) => s === 202)).toBe(true);
      expect(statuses.at(-1)).toBe(429);
    });

    it('search ignores unknown address parameters but refuses nonsense values', async () => {
      expect((await h.api('', 'GET', '/public/demo/listings?utm_source=ad&gclid=abc')).status).toBe(200);
      expect((await h.api('', 'GET', '/public/demo/listings?minPrice=abc')).status).toBe(400);
      expect((await h.api('', 'GET', '/public/demo/listings?beds=-3')).status).toBe(400);
    });

    it('sign-in refuses missing or oversized fields without saying which part was wrong', async () => {
      await rejects(await h.api('', 'POST', '/auth/login', { tenant: 'demo', email: 'owner@demo.test' }), 'password');
      const wrong = await h.login('demo', 'nobody@demo.test', 'whatever-123');
      expect(wrong.status).toBe(401);
      const wrongPw = await h.login('demo', 'owner@demo.test', 'whatever-123');
      expect(wrongPw.body.message).toBe(wrong.body.message);
    });
  });
});
