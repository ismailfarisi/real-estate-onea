/**
 * Running for real, not just in a demo: request ids and safety headers, a 10,000-row lead import,
 * and rate limits that count each person rather than the website's or admin panel's server.
 * These break if a change would make the system fall over under normal office or website traffic.
 */
import { csvToLeadRows, parseCsv } from '@re/shared';
import { describe, expect, it } from 'vitest';
import { dbUp, useApi } from './helpers.js';

const SITE_KEY = 'test-site-key-0123456789abcdef';
process.env.SITE_API_KEY = SITE_KEY;

describe('lead list files', () => {
  it('reads quoted cells with commas, quotes and line breaks', () => {
    expect(parseCsv('name,notes\n"Hassan, Layla","said ""call after 6""\nor WhatsApp"\r\nOmar,\n\n')).toEqual([
      ['name', 'notes'],
      ['Hassan, Layla', 'said "call after 6"\nor WhatsApp'],
      ['Omar', ''],
    ]);
  });

  it('matches columns by header in any order and ignores unknown ones', () => {
    const rows = csvToLeadRows('﻿Phone,Full Name,Name,Email,Budget\n050 111 2233,x,Layla,l@x.ae,2m');
    expect(rows).toEqual([{ phone: '050 111 2233', name: 'Layla', email: 'l@x.ae' }]);
    expect(csvToLeadRows('Omar,0501112233,,rent')).toEqual([{ name: 'Omar', phone: '0501112233', purpose: 'rent' }]);
    expect(csvToLeadRows('')).toEqual([]);
  });

  it('reads portal and spreadsheet exports, so one odd row never stops the whole file', () => {
    const rows = csvToLeadRows(
      'Full Name,Mobile Number,E-mail Address,Looking To,Remarks\nLayla,+971 50 111 2233,l@x.ae,Buy,2 bed marina\n,0502223344,,Rental,\nOmar,0503334455,,something else,' +
        `\n${'x'.repeat(300)},0504445566,,Off-Plan,`,
    );
    expect(rows[0]).toEqual({ name: 'Layla', phone: '+971 50 111 2233', email: 'l@x.ae', purpose: 'sale', message: '2 bed marina' });
    expect(rows[1]).toEqual({ name: '(no name)', phone: '0502223344', purpose: 'rent' });
    expect(rows[2]).toEqual({ name: 'Omar', phone: '0503334455' });
    expect(rows[3].name).toHaveLength(160);
    expect(rows[3].purpose).toBe('off_plan');
  });
});

describe.skipIf(!dbUp)('running under real traffic', () => {
  const h = useApi();

  it('gives every response a request id and the safety headers', async () => {
    const r = await h.api('', 'GET', '/public/demo/site');
    expect(r.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('x-frame-options')).toBe('DENY');
    expect(r.headers.get('referrer-policy')).toBe('no-referrer');
    expect(r.headers.get('x-powered-by')).toBeNull();
    // A sensible id from the caller is kept, so logs can be matched across the apps; anything else is replaced.
    expect((await h.api('', 'GET', '/health', undefined, { 'x-request-id': 'web-1234abcd' })).headers.get('x-request-id')).toBe('web-1234abcd');
    expect((await h.api('', 'GET', '/health', undefined, { 'x-request-id': 'bad id <script>' })).headers.get('x-request-id')).not.toContain('<');
  });

  it('imports a 10,000-row lead list in one go', async () => {
    const rows = Array.from({ length: 10_000 }, (_, i) => ({
      name: `Bulk Lead ${i}`,
      phone: `+971589${String(i).padStart(6, '0')}`,
      email: `bulk.lead.${i}@example.com`,
      purpose: i % 2 ? 'rent' : 'sale',
      message: 'Met at the Cityscape stand, asked about two bedroom apartments in the Marina',
    }));
    expect(JSON.stringify({ rows }).length).toBeGreaterThan(1_000_000);
    const r = await h.api('admin', 'POST', '/leads/import', { rows, sourceDetail: 'Cityscape list' });
    expect(r.status).toBeLessThan(300);
    expect(r.body.imported).toBe(10_000);
    const [{ n }] = await h.q(`select count(*)::int as n from leads where in_pool and source_detail = 'Cityscape list'`);
    expect(n).toBe(10_000);
  }, 60_000);

  async function burst(n: number, headers: Record<string, string>, path = '/public/demo/facets') {
    const statuses: number[] = [];
    for (let i = 0; i < n; i += 25) {
      const batch = await Promise.all(Array.from({ length: Math.min(25, n - i) }, () => fetch(h.base + path, { headers }).then((r) => r.status)));
      statuses.push(...batch);
    }
    return statuses;
  }

  it("doesn't limit the website's own page reads when it sends the site key", async () => {
    const ip = { 'x-forwarded-for': '203.0.113.50' };
    const withKey = await burst(320, { ...ip, 'x-site-key': SITE_KEY });
    expect(withKey.filter((s) => s === 429)).toHaveLength(0);
    // A wrong key is just another visitor: limited after 300 a minute.
    const wrong = await burst(320, { 'x-forwarded-for': '203.0.113.51', 'x-site-key': 'x'.repeat(SITE_KEY.length) });
    expect(wrong.filter((s) => s === 429).length).toBeGreaterThan(0);
  }, 60_000);

  it('imports a messy spreadsheet export, skipping only the rows with no usable contact', async () => {
    const csv = 'Full Name,Mobile,Email,Type\nRow Buy,+971587770001,,Buy\n,+971587770002,,Rental\nNo Contact,12,bad@,Buy\nRow Odd,+971587770003,,Commercial';
    const r = await h.api('admin', 'POST', '/leads/import', { rows: csvToLeadRows(csv), sourceDetail: 'Portal export' });
    expect(r.status).toBe(201);
    expect(r.body.imported).toBe(3);
    expect(r.body.skippedInvalidOrRepeated).toBe(1);
    const got = await h.q(`select name, purpose from leads where phone like '+97158777000%' order by phone`);
    expect(got).toEqual([
      { name: 'Row Buy', purpose: 'sale' },
      { name: '(no name)', purpose: 'rent' },
      { name: 'Row Odd', purpose: null },
    ]);
  });

  it('still limits the website forms, key or not', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await fetch(`${h.base}/public/demo/enquiries`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.60', 'x-site-key': SITE_KEY },
        body: JSON.stringify({ name: `Form ${i}`, phone: `+97150${String(2_000_000 + i)}` }),
      });
      statuses.push(r.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 202)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });

  it('counts staff by their sign-in, so a busy office behind one address is not cut off', async () => {
    const office = { 'x-forwarded-for': '203.0.113.70' };
    const sara = await burst(200, { ...office, authorization: `Bearer ${h.tokens.sara}` }, '/auth/me');
    const rahul = await burst(200, { ...office, authorization: `Bearer ${h.tokens.rahul}` }, '/auth/me');
    expect([...sara, ...rahul].filter((s) => s !== 200)).toHaveLength(0);
    // One person still has a limit.
    const more = await burst(120, { ...office, authorization: `Bearer ${h.tokens.sara}` }, '/auth/me');
    expect(more.filter((s) => s === 429).length).toBeGreaterThan(0);
  }, 60_000);
});
