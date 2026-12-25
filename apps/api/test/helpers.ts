/**
 * Shared harness for the integration tests. Each spec file gets a freshly seeded demo
 * brokerage and its own API instance on a random port, then drives it over HTTP like the
 * admin panel and the website do. The files share one database, so vitest runs them one
 * after another (see vitest.config.ts).
 */
import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import pg from 'pg';
import { afterAll, beforeAll, expect } from 'vitest';

export const dbUrl = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/realestate_test';
process.env.DATABASE_URL = dbUrl;
process.env.JOBS_ENABLED = 'false';
process.env.AI_PROVIDER ??= 'guided';

async function reachable() {
  const c = new pg.Client({ connectionString: dbUrl, connectionTimeoutMillis: 2000 });
  try {
    await c.connect();
    await c.end();
    return true;
  } catch {
    return false;
  }
}

/** False when no Postgres is reachable: the suites skip themselves (CI always has one). */
export const dbUp = await reachable();
if (!dbUp && process.env.REQUIRE_DB) throw new Error(`REQUIRE_DB is set but Postgres can't be reached at ${dbUrl}`);

/** The demo sign-ins every suite gets, by short name. */
export const PEOPLE = {
  owner: 'owner@demo.test',
  admin: 'admin@demo.test',
  tl: 'tl.marina@demo.test', // leads Marina & Palm (Sara, James, Mei)
  tl2: 'tl.downtown@demo.test', // leads Downtown & Business Bay (Rahul, Fatima, Ivan)
  sara: 'sara@demo.test',
  rahul: 'rahul@demo.test',
  mkt: 'marketing@demo.test',
  coord: 'listings@demo.test',
} as const;

export type Res = { status: number; body: any; headers: Headers };

export interface Harness {
  app: INestApplication;
  base: string;
  tokens: Record<string, string>;
  tenantId: string;
  /** Calls the API as one of the signed-in people ('' for nobody). */
  api: (who: string, method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<Res>;
  /** Runs SQL straight against the test database. */
  q: (sql: string, params?: unknown[]) => Promise<any[]>;
  /** Fetches a service out of the running app, for background jobs. */
  get: <T>(token: abstract new (...args: any[]) => T) => T;
  /** Signs someone in from a fresh address, so the sign-in limit never gets in the way. */
  login: (tenant: string, email: string, password: string) => Promise<Res>;
  idOf: (email: string) => Promise<string>;
}

let ipCounter = 0;
/** Requests come from rotating test addresses, so the per-address rate limits only bite where a test means them to. */
const nextIp = () => {
  ipCounter++;
  return `198.18.${Math.floor(ipCounter / 250) % 250}.${(ipCounter % 250) + 1}`;
};

export function useApi(): Harness {
  const h = { tokens: {} as Record<string, string> } as Harness;
  let db: pg.Client;

  h.api = async (who, method, path, body, headers = {}) => {
    const token = who ? h.tokens[who] : undefined;
    if (who && !token) throw new Error(`No sign-in for "${who}"`);
    const res = await fetch(h.base + path, {
      method,
      headers: { 'content-type': 'application/json', 'x-forwarded-for': nextIp(), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    return { status: res.status, body: parsed, headers: res.headers };
  };
  h.q = async (sql, params = []) => (await db.query(sql, params)).rows;
  h.login = (tenant, email, password) => h.api('', 'POST', '/auth/login', { tenant, email, password });
  h.idOf = async (email) => (await h.q(`select id from users where email = $1`, [email]))[0]?.id;

  beforeAll(async () => {
    const { seed, DEMO_PASSWORD } = await import('../src/database/seed.js');
    await seed({ reset: true, quiet: true });
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/main.js');
    const app = configureApp(await NestFactory.create(AppModule, { logger: process.env.TEST_LOG ? ['error', 'warn'] : false })) as INestApplication;
    await app.listen(0);
    h.app = app;
    h.base = (await app.getUrl()).replace('[::1]', 'localhost');
    h.get = (token) => app.get(token as never);
    db = new pg.Client({ connectionString: dbUrl });
    await db.connect();
    h.tenantId = (await h.q(`select id from tenants where slug = 'demo'`))[0].id;
    for (const [who, email] of Object.entries(PEOPLE)) {
      const r = await h.login('demo', email, DEMO_PASSWORD);
      expect(r.status, `sign-in for ${who}`).toBe(200);
      h.tokens[who] = r.body.token;
    }
  }, 60_000);

  afterAll(async () => {
    await db?.end();
    await h.app?.close();
  });

  return h;
}

/** A well-formed id that belongs to nothing. */
export const NO_SUCH_ID = '00000000-0000-4000-8000-000000000000';

/** The open leads someone holds right now. */
export const openLeadsOf = (h: Harness, agentId: string) =>
  h.q(`select l.id from leads l join lead_stages s on s.id = l.stage_id where l.assigned_agent_id = $1 and s.category = 'open' and l.in_pool = false`, [agentId]);
