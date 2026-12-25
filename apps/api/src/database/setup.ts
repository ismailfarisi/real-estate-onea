/**
 * Creates a real brokerage with its owner sign-in (no demo data). Run once per brokerage:
 *
 *   node dist/database/setup.js --slug example-homes --name "Example Homes" --owner-name "Owner Name" --owner-email owner@example.com
 *
 * The owner's first password is generated and printed once; they change it after signing in.
 * Refuses to touch a brokerage that already exists.
 */
import { DEFAULT_STAGES } from '@re/shared';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { slugify } from '../common/util.js';
import { createPool } from './database.module.js';
import { runMigrations } from './migrate.js';
import * as schema from './schema.js';

export interface SetupInput {
  slug: string;
  name: string;
  ownerName: string;
  ownerEmail: string;
  /** Defaults to a random 20-character password. */
  ownerPassword?: string;
}

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function checkSetup(i: SetupInput): string[] {
  const problems: string[] = [];
  if (!SLUG.test(i.slug ?? '')) problems.push('--slug: lower-case letters, digits and dashes, e.g. example-homes');
  if (!i.name?.trim() || i.name.length > 200) problems.push('--name: the brokerage name, up to 200 characters');
  if (!i.ownerName?.trim() || i.ownerName.length > 120) problems.push('--owner-name: the owner’s full name');
  if (!EMAIL.test(i.ownerEmail ?? '')) problems.push('--owner-email: a valid email address');
  if (i.ownerPassword !== undefined && i.ownerPassword.length < 12) problems.push('the password must be at least 12 characters');
  return problems;
}

export function generatePassword() {
  // 20 characters from a set without look-alikes (no 0/O, 1/l/I).
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(randomBytes(20), (b) => chars[b % chars.length]).join('');
}

export async function setupBrokerage(input: SetupInput, url?: string) {
  const problems = checkSetup(input);
  if (problems.length) throw new Error(`Can't set up the brokerage:\n- ${problems.join('\n- ')}`);
  await runMigrations(url);
  const pool = createPool(url);
  const db = drizzle(pool, { schema });
  try {
    const [existing] = await db.select({ id: schema.tenants.id }).from(schema.tenants).where(eq(schema.tenants.slug, input.slug));
    if (existing) throw new Error(`A brokerage with the slug "${input.slug}" already exists; nothing was changed.`);
    const password = input.ownerPassword ?? generatePassword();
    return await db.transaction(async (tx) => {
      const [tenant] = await tx.insert(schema.tenants).values({ name: input.name.trim(), slug: input.slug }).returning();
      await tx.insert(schema.leadStages).values(
        DEFAULT_STAGES.map((s, i) => ({ tenantId: tenant.id, name: s.name, category: s.category, position: i, isDefault: i === 0 || s.category !== 'open' })),
      );
      const [owner] = await tx
        .insert(schema.users)
        .values({
          tenantId: tenant.id,
          name: input.ownerName.trim(),
          email: input.ownerEmail.trim().toLowerCase(),
          role: 'owner',
          passwordHash: await bcrypt.hash(password, 12),
          slug: slugify(input.ownerName),
        })
        .returning({ id: schema.users.id });
      return { tenantId: tenant.id, ownerId: owner.id, password };
    });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { slug: { type: 'string' }, name: { type: 'string' }, 'owner-name': { type: 'string' }, 'owner-email': { type: 'string' } },
  });
  setupBrokerage({ slug: values.slug ?? '', name: values.name ?? '', ownerName: values['owner-name'] ?? '', ownerEmail: values['owner-email'] ?? '' })
    .then((r) => {
      console.log(`Brokerage "${values.slug}" is ready.`);
      console.log(`Owner sign-in: ${values['owner-email']}`);
      console.log(`First password (shown once, change it after signing in): ${r.password}`);
    })
    .catch((err: Error) => {
      console.error(err.message);
      process.exit(1);
    });
}
