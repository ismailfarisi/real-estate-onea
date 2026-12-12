/**
 * Setting up a real brokerage for production: one owner sign-in, default lead stages, no demo data,
 * and it never overwrites a brokerage that already exists.
 */
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { checkSetup, generatePassword, setupBrokerage } from '../src/database/setup.js';
import { dbUp, dbUrl, useApi } from './helpers.js';

describe('setup input', () => {
  it('explains what is wrong with the input', () => {
    expect(checkSetup({ slug: 'ONEA!', name: '', ownerName: 'x', ownerEmail: 'nope' })).toHaveLength(3);
    expect(checkSetup({ slug: 'onea', name: 'ONEA Properties', ownerName: 'Owner', ownerEmail: 'owner@example.com' })).toEqual([]);
  });

  it('makes strong first passwords without look-alike characters', () => {
    const p = generatePassword();
    expect(p).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{20}$/);
    expect(generatePassword()).not.toBe(p);
  });
});

describe.skipIf(!dbUp)('setting up a brokerage', () => {
  const h = useApi();
  const slug = `setup-${Date.now().toString(36)}`;

  afterAll(async () => {
    const c = new pg.Client({ connectionString: dbUrl });
    await c.connect();
    await c.query('delete from tenants where slug = $1', [slug]);
    await c.end();
  });

  it('creates the brokerage and an owner who can sign in, with no demo data', async () => {
    const r = await setupBrokerage({ slug, name: 'Test Brokerage', ownerName: 'Test Owner', ownerEmail: 'Owner@Example.com' }, dbUrl);
    const login = await h.login(slug, 'owner@example.com', r.password);
    expect(login.status).toBe(200);
    expect(login.body.user?.role ?? login.body.role).toBe('owner');
    const [counts] = await h.q(
      `select (select count(*) from users where tenant_id = $1)::int as users, (select count(*) from listings where tenant_id = $1)::int as listings,
              (select count(*) from lead_stages where tenant_id = $1)::int as stages`,
      [r.tenantId],
    );
    expect(counts).toEqual({ users: 1, listings: 0, stages: 6 });
  });

  it('refuses to touch a brokerage that already exists', async () => {
    await expect(setupBrokerage({ slug, name: 'Again', ownerName: 'Someone', ownerEmail: 'b@example.com' }, dbUrl)).rejects.toThrow(/already exists/);
    await expect(setupBrokerage({ slug: 'demo', name: 'Demo', ownerName: 'Someone', ownerEmail: 'c@example.com' }, dbUrl)).rejects.toThrow(/already exists/);
  });
});
