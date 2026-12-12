/**
 * Error alerts: a server error posts one message to the team's chat webhook, repeats of the same
 * problem are held back for 10 minutes, and lead details never end up in the chat.
 */
import { cleanMessage, createAlerter, routeKey } from '@re/shared';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseUnreachable, resetAlerts } from '../src/common/alerts.js';
import { PublicService } from '../src/modules/public/public.module.js';
import { dbUp, useApi } from './helpers.js';

describe('alert messages', () => {
  const sent: string[] = [];
  let clock = 0;
  const make = (url = 'https://hooks.example.com/x') =>
    createAlerter({ url, env: 'staging', source: 'api', now: () => clock, send: async (_u, body) => void sent.push(JSON.parse(body).text) });

  it('does nothing when no webhook is set', async () => {
    const a = make('');
    expect(a.enabled).toBe(false);
    expect(await a.notify('k', 'boom')).toBe(false);
  });

  it('sends one alert per problem every 10 minutes and counts the ones held back', async () => {
    sent.length = 0;
    clock = 0;
    const a = make();
    expect(await a.notify('GET /x', 'first')).toBe(true);
    expect(await a.notify('GET /x', 'again')).toBe(false);
    expect(await a.notify('GET /x', 'again')).toBe(false);
    expect(await a.notify('GET /y', 'other page')).toBe(true);
    clock = 10 * 60_000;
    expect(await a.notify('GET /x', 'later')).toBe(true);
    expect(sent).toEqual(['[staging · api] first', '[staging · api] other page', '[staging · api] later\n(2 more like this since the last alert)']);
  });

  it('never throws when the webhook is down', async () => {
    const a = createAlerter({ url: 'https://hooks.example.com/x', source: 'api', send: async () => Promise.reject(new Error('down')) });
    expect(await a.notify('k', 'boom')).toBe(false);
  });

  it('groups a route by its shape and drops query parameters and lead details', () => {
    expect(routeKey('get', '/listings/3f2a9c1e-1b2c-4d5e-8f90-0a1b2c3d4e5f/media/7?x=1')).toBe('GET /listings/:id/media/:id');
    expect(cleanMessage('Failed query: insert into leads values ($1, $2)\nparams: Sara,+971501234567')).toBe('Failed query: insert into leads values ($1, $2)');
    expect(cleanMessage('x'.repeat(5000))).toHaveLength(1500);
  });
});

describe('telling a database outage from a bad query', () => {
  it('spots connection failures, also when wrapped in a failed-query error', () => {
    const refused = Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), { code: 'ECONNREFUSED' });
    expect(databaseUnreachable(new Error('Failed query: select 1', { cause: refused }))).toBe(true);
    expect(databaseUnreachable(Object.assign(new Error('terminating connection'), { code: '57P01' }))).toBe(true);
    expect(databaseUnreachable(new Error('timeout exceeded when trying to connect'))).toBe(true);
    expect(databaseUnreachable(Object.assign(new Error('duplicate key'), { code: '23505' }))).toBe(false);
    expect(databaseUnreachable('nope')).toBe(false);
  });
});

describe.skipIf(!dbUp)('server errors reach the webhook', () => {
  const h = useApi();
  const received: any[] = [];
  let server: http.Server;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      let data = '';
      req.on('data', (c) => (data += c));
      req.on('end', () => {
        received.push(JSON.parse(data));
        res.end('ok');
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    process.env.ALERT_WEBHOOK_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
    process.env.ALERT_ENV = 'test';
    resetAlerts();
  });

  afterAll(async () => {
    delete process.env.ALERT_WEBHOOK_URL;
    resetAlerts();
    await new Promise((r) => server.close(r));
  });

  const waitFor = async (n: number) => {
    for (let i = 0; i < 50 && received.length < n; i++) await new Promise((r) => setTimeout(r, 20));
  };

  it('posts one alert for a 500, with the route and request id, and still answers 500', async () => {
    const svc = h.get(PublicService);
    const original = svc.facets.bind(svc);
    svc.facets = async () => {
      throw new Error('database went away');
    };
    try {
      const a = await h.api('', 'GET', '/public/demo/facets');
      const b = await h.api('', 'GET', '/public/demo/facets');
      expect(a.status).toBe(500);
      expect(b.status).toBe(500);
      expect(a.body.message).toBe('Internal server error');
      await waitFor(1);
      await new Promise((r) => setTimeout(r, 100));
      expect(received).toHaveLength(1);
      expect(received[0].text).toContain('[test · api] GET /public/demo/facets answered 500. Error: database went away');
      expect(received[0].text).toContain(a.headers.get('x-request-id')!);
      expect(received[0].content).toBe(received[0].text);
    } finally {
      svc.facets = original;
    }
  });

  it('does not alert for bad input or missing pages', async () => {
    const before = received.length;
    expect((await h.api('', 'GET', '/public/nope/facets')).status).toBe(404);
    expect((await h.api('', 'GET', '/public/demo/listings?beds=lots')).status).toBe(400);
    await new Promise((r) => setTimeout(r, 100));
    expect(received.length).toBe(before);
  });
});

describe.skipIf(!dbUp)('losing the database', () => {
  it('keeps the API process running when the server drops a connection, and reconnects', async () => {
    const { createPool } = await import('../src/database/database.module.js');
    const pool = createPool();
    const client = await pool.connect();
    const [{ pid }] = (await client.query('select pg_backend_pid() as pid')).rows;
    client.release();
    // The same thing a database restart does to an idle connection.
    const { default: pg } = await import('pg');
    const admin = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    await admin.query('select pg_terminate_backend($1)', [pid]);
    await admin.end();
    await new Promise((r) => setTimeout(r, 200));
    const { rows } = await pool.query('select 1 as ok');
    expect(rows[0].ok).toBe(1);
    await pool.end();
  });
});
