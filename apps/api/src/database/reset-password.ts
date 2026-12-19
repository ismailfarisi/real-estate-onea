/**
 * Account recovery from the server, for when nobody can sign in (the owner forgot their password and
 * email isn't set up yet). Prints a single-use link that lets the person choose a new password, and
 * lifts any lock-out. Nothing is emailed.
 *
 *   docker compose ... run --rm api node dist/database/reset-password.js <brokerage> <email>
 */
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { createPool } from './database.module.js';

export async function recoveryLink(tenant: string, email: string, url?: string) {
  const pool = createPool(url);
  try {
    const { rows } = await pool.query<{ id: string; tenant_id: string; status: string }>(
      `select u.id, u.tenant_id, u.status from users u join tenants t on t.id = u.tenant_id where t.slug = $1 and u.email = $2`,
      [tenant.trim().toLowerCase(), email.trim().toLowerCase()],
    );
    const u = rows[0];
    if (!u) throw new Error(`No account for ${email} at brokerage "${tenant}"`);
    if (u.status === 'terminated') throw new Error(`${email} was terminated; create a new account instead`);
    const token = randomBytes(32).toString('base64url');
    const minutes = config.accounts.resetMinutes;
    await pool.query('update password_tokens set used_at = now() where user_id = $1 and used_at is null', [u.id]);
    await pool.query(
      `insert into password_tokens (tenant_id, user_id, token_hash, purpose, expires_at, requested_ip) values ($1, $2, $3, 'reset', now() + ($4 || ' minutes')::interval, 'server')`,
      [u.tenant_id, u.id, createHash('sha256').update(token).digest('hex'), String(minutes)],
    );
    await pool.query('update users set failed_logins = 0, locked_until = null, sign_in_blocked = false where id = $1', [u.id]);
    await pool.query(`insert into audit_logs (tenant_id, actor_id, action, entity, entity_id, data) values ($1, null, 'account.recovery_link_made', 'user', $2, '{"by":"server command"}')`, [u.tenant_id, u.id]);
    return { link: `${config.adminUrl}/reset-password?token=${token}`, minutes };
  } finally {
    await pool.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [tenant, email] = process.argv.slice(2);
  if (!tenant || !email) {
    console.error('Usage: node dist/database/reset-password.js <brokerage> <email>');
    process.exit(2);
  }
  recoveryLink(tenant, email)
    .then(({ link, minutes }) => {
      console.log(`Open this link within ${minutes} minutes to choose a new password (it works once):\n${link}`);
    })
    .catch((err: Error) => {
      console.error(err.message);
      process.exit(1);
    });
}
