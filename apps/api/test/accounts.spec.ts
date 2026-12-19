/**
 * Account basics a live system needs: forgot and reset password, change password, real sign-out,
 * seeing and ending sign-ins, lock-out after repeated wrong passwords, invitations, admin controls
 * (reset link, sign out everywhere, block, unlock, forced change) and the activity log.
 */
import { describe, expect, it } from 'vitest';
import { dbUp, useApi, type Harness } from './helpers.js';
import { weakPasswordReason } from '../src/modules/auth/password-policy.js';

/** The newest account email queued for someone, with any link in it. */
async function lastMail(h: Harness, to: string) {
  const [row] = await h.q(`select payload, status from outbox where channel = 'email' and payload->>'to' = $1 order by created_at desc limit 1`, [to]);
  const text: string = row?.payload?.text ?? '';
  const token = /token=([A-Za-z0-9_-]+)/.exec(text)?.[1];
  return { row, text, subject: row?.payload?.subject as string | undefined, token };
}

describe('password rules beyond length', () => {
  it('refuses common passwords and ones built from the name or email', () => {
    expect(weakPasswordReason('Password123', { email: 'a@b.ae', name: 'A' })).toMatch(/too common/);
    expect(weakPasswordReason('sara2026!!x', { email: 'sara@demo.test', name: 'Sara Khan' })).toMatch(/email/);
    expect(weakPasswordReason('Khan-2026-home', { email: 'sk@demo.test', name: 'Sara Khan' })).toMatch(/name/);
    expect(weakPasswordReason('Blue-Lagoon-48', { email: 'sara@demo.test', name: 'Sara Khan' })).toBeNull();
  });
});

describe.skipIf(!dbUp)('accounts', () => {
  const h = useApi();
  const DEMO = 'ChangeMe-2026!';

  it('forgot password: same answer whether or not the account exists, link works once and signs out everywhere', async () => {
    const unknown = await h.api('', 'POST', '/auth/forgot-password', { tenant: 'demo', email: 'nobody@demo.test' });
    const known = await h.api('', 'POST', '/auth/forgot-password', { tenant: 'demo', email: 'rahul@demo.test' });
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);

    const mail = await lastMail(h, 'rahul@demo.test');
    expect(mail.subject).toMatch(/Reset your .* password/);
    expect(mail.token).toBeTruthy();
    // Only a hash of the link is stored.
    expect(await h.q(`select 1 from password_tokens where token_hash = $1`, [mail.token])).toHaveLength(0);

    const check = await h.api('', 'GET', `/auth/reset-password?token=${mail.token}`);
    expect(check.body).toMatchObject({ valid: true, purpose: 'reset', email: 'rahul@demo.test', tenant: 'demo' });

    expect((await h.api('', 'POST', '/auth/reset-password', { token: mail.token, password: 'short' })).status).toBe(400);
    expect((await h.api('', 'POST', '/auth/reset-password', { token: mail.token, password: 'Password123' })).body.message).toMatch(/too common/);

    expect((await h.api('rahul', 'GET', '/auth/me')).status).toBe(200);
    const done = await h.api('', 'POST', '/auth/reset-password', { token: mail.token, password: 'Harbour-Lights-77' });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ ok: true, tenant: 'demo', email: 'rahul@demo.test' });
    // The old sign-in has ended, the old password no longer works, the new one does.
    expect((await h.api('rahul', 'GET', '/auth/me')).status).toBe(401);
    expect((await h.login('demo', 'rahul@demo.test', DEMO)).status).toBe(401);
    const again = await h.login('demo', 'rahul@demo.test', 'Harbour-Lights-77');
    expect(again.status).toBe(200);
    h.tokens.rahul = again.body.token;
    // Used once: the link is gone.
    expect((await h.api('', 'POST', '/auth/reset-password', { token: mail.token, password: 'Another-Pass-91' })).status).toBe(400);
    expect((await h.api('', 'GET', `/auth/reset-password?token=${mail.token}`)).body).toEqual({ valid: false });
    // They are told the password changed.
    expect((await lastMail(h, 'rahul@demo.test')).subject).toMatch(/password was changed/);
    const actions = (await h.q(`select action from audit_logs where entity_id = $1`, [await h.idOf('rahul@demo.test')])).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['auth.reset_requested', 'account.password_reset']));
  });

  it('an expired link is refused, and only three links an hour go to one inbox', async () => {
    await h.api('', 'POST', '/auth/forgot-password', { tenant: 'demo', email: 'mei@demo.test' });
    const { token } = await lastMail(h, 'mei@demo.test');
    await h.q(`update password_tokens set expires_at = now() - interval '1 minute' where user_id = $1`, [await h.idOf('mei@demo.test')]);
    expect((await h.api('', 'POST', '/auth/reset-password', { token, password: 'Harbour-Lights-77' })).body.message).toMatch(/expired/);

    for (let i = 0; i < 4; i++) await h.api('', 'POST', '/auth/forgot-password', { tenant: 'demo', email: 'mei@demo.test' });
    const [{ n }] = await h.q(`select count(*)::int as n from password_tokens where user_id = $1 and created_at > now() - interval '1 hour'`, [await h.idOf('mei@demo.test')]);
    expect(n).toBe(3);
    // Only the newest is usable.
    const [{ live }] = await h.q(`select count(*)::int as live from password_tokens where user_id = $1 and used_at is null and expires_at > now()`, [await h.idOf('mei@demo.test')]);
    expect(live).toBe(1);
  });

  it('change password needs the current one, keeps this sign-in and ends the others', async () => {
    const other = await h.login('demo', 'sara@demo.test', DEMO);
    expect(other.status).toBe(200);
    const wrong = await h.api('sara', 'POST', '/auth/change-password', { currentPassword: 'nope', newPassword: 'Desert-Rose-2027' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.errors[0].field).toBe('currentPassword');
    expect((await h.api('sara', 'POST', '/auth/change-password', { currentPassword: DEMO, newPassword: DEMO })).status).toBe(400);

    const r = await h.api('sara', 'POST', '/auth/change-password', { currentPassword: DEMO, newPassword: 'Desert-Rose-2027' });
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
    expect((await h.api('sara', 'GET', '/auth/me')).status).toBe(401);
    h.tokens.saraOther = other.body.token;
    expect((await h.api('saraOther', 'GET', '/auth/me')).status).toBe(401);
    h.tokens.sara = r.body.token;
    expect((await h.api('sara', 'GET', '/auth/me')).status).toBe(200);
    expect((await h.login('demo', 'sara@demo.test', 'Desert-Rose-2027')).status).toBe(200);
  });

  it('sign out ends the sign-in on the server; sign-ins can be listed and ended one by one or all but this one', async () => {
    const a = await h.login('demo', 'fatima@demo.test', DEMO);
    const b = await h.login('demo', 'fatima@demo.test', DEMO);
    const c = await h.login('demo', 'fatima@demo.test', DEMO);
    Object.assign(h.tokens, { fa: a.body.token, fb: b.body.token, fc: c.body.token });

    const list = await h.api('fa', 'GET', '/auth/sessions');
    expect(list.body.length).toBeGreaterThanOrEqual(3);
    expect(list.body.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    // End b from a.
    const bId = (await h.api('fb', 'GET', '/auth/sessions')).body.find((s: { current: boolean }) => s.current).id;
    expect((await h.api('fa', 'DELETE', `/auth/sessions/${bId}`)).status).toBe(200);
    expect((await h.api('fb', 'GET', '/auth/me')).status).toBe(401);
    // Someone else's sign-in can't be ended.
    expect((await h.api('sara', 'DELETE', `/auth/sessions/${bId}`)).status).toBe(404);

    expect((await h.api('fa', 'POST', '/auth/sessions/end-others')).body.ended).toBeGreaterThanOrEqual(1);
    expect((await h.api('fc', 'GET', '/auth/me')).status).toBe(401);
    expect((await h.api('fa', 'GET', '/auth/me')).status).toBe(200);

    expect((await h.api('fa', 'POST', '/auth/logout')).status).toBe(200);
    expect((await h.api('fa', 'GET', '/auth/me')).status).toBe(401);
  });

  it('locks an account after repeated wrong passwords; a reset or an admin lifts it', async () => {
    const email = 'ivan@demo.test';
    for (let i = 0; i < 7; i++) expect((await h.login('demo', email, 'Wrong-pass-1')).status).toBe(401);
    expect((await h.login('demo', email, 'Wrong-pass-1')).status).toBe(401); // the 8th locks it
    const locked = await h.login('demo', email, DEMO);
    expect(locked.status).toBe(429);
    expect(locked.body.message).toMatch(/Try again in 15 minutes, or reset your password/);
    const id = await h.idOf(email);
    expect((await h.api('admin', 'GET', `/users/${id}`)).body.lockedUntil).toBeTruthy();
    expect((await h.api('admin', 'POST', `/users/${id}/unlock`)).status).toBe(200);
    expect((await h.login('demo', email, DEMO)).status).toBe(200);
    const actions = (await h.q(`select action from audit_logs where entity_id = $1`, [id])).map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['auth.login_failed', 'auth.locked', 'auth.login_refused_locked', 'user.unlocked', 'auth.login']));
  });

  it('a new person can be invited by email instead of given a password', async () => {
    const r = await h.api('admin', 'POST', '/users', { email: 'newhire@demo.test', name: 'New Hire', role: 'agent' });
    expect(r.status).toBe(201);
    expect(r.body.invited).toBe(true);
    const mail = await lastMail(h, 'newhire@demo.test');
    expect(mail.subject).toMatch(/invited/);
    expect(mail.text).toContain('Brokerage: demo');
    expect((await h.api('', 'GET', `/auth/reset-password?token=${mail.token}`)).body.purpose).toBe('invite');
    expect((await h.api('', 'POST', '/auth/reset-password', { token: mail.token, password: 'Palm-Fronds-482' })).status).toBe(200);
    const login = await h.login('demo', 'newhire@demo.test', 'Palm-Fronds-482');
    expect(login.status).toBe(200);
    expect(login.body.user.mustChangePassword).toBe(false);
    // Once they have signed in, a second invitation makes no sense.
    expect((await h.api('admin', 'POST', `/users/${r.body.id}/invite`)).status).toBe(400);
  });

  it('a password chosen by an admin must be changed at first sign-in; nothing else works until then', async () => {
    const r = await h.api('admin', 'POST', '/users', { email: 'temp@demo.test', name: 'Temp Person', role: 'agent', password: 'Given-By-Admin-9' });
    expect(r.status).toBe(201);
    const login = await h.login('demo', 'temp@demo.test', 'Given-By-Admin-9');
    expect(login.body.user.mustChangePassword).toBe(true);
    h.tokens.temp = login.body.token;
    expect((await h.api('temp', 'GET', '/auth/me')).body.user.mustChangePassword).toBe(true);
    const blocked = await h.api('temp', 'GET', '/leads');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('password_change_required');
    const changed = await h.api('temp', 'POST', '/auth/change-password', { currentPassword: 'Given-By-Admin-9', newPassword: 'Own-Choice-2027' });
    expect(changed.status).toBe(200);
    h.tokens.temp = changed.body.token;
    expect((await h.api('temp', 'GET', '/leads')).status).toBe(200);

    // An admin setting a new password later signs them out and asks again.
    expect((await h.api('admin', 'PATCH', `/users/${r.body.id}`, { password: 'Second-Given-77' })).body.mustChangePassword).toBe(true);
    expect((await h.api('temp', 'GET', '/leads')).status).toBe(401);
  });

  it('admins can send a reset link, sign someone out everywhere and block sign-in; only the owner touches the owner', async () => {
    const jamesId = await h.idOf('james@demo.test');
    const j = await h.login('demo', 'james@demo.test', DEMO);
    h.tokens.james = j.body.token;

    expect((await h.api('admin', 'POST', `/users/${jamesId}/send-reset`)).body).toMatchObject({ ok: true, sentTo: 'james@demo.test' });
    expect((await lastMail(h, 'james@demo.test')).text).toMatch(/An admin at .* asked for a password reset link/);
    // The link doesn't change the password by itself.
    expect((await h.api('james', 'GET', '/auth/me')).status).toBe(200);

    expect((await h.api('admin', 'POST', `/users/${jamesId}/sign-out-everywhere`)).status).toBe(200);
    expect((await h.api('james', 'GET', '/auth/me')).status).toBe(401);

    h.tokens.james = (await h.login('demo', 'james@demo.test', DEMO)).body.token;
    const block = await h.api('admin', 'POST', `/users/${jamesId}/block`, { blocked: true });
    expect(block.body.signInBlocked).toBe(true);
    expect((await h.api('james', 'GET', '/auth/me')).status).toBe(401);
    expect((await h.login('demo', 'james@demo.test', DEMO)).status).toBe(401);
    // A blocked person gets no reset email either.
    await h.api('', 'POST', '/auth/forgot-password', { tenant: 'demo', email: 'james@demo.test' });
    expect((await lastMail(h, 'james@demo.test')).text).toMatch(/An admin at/);
    expect((await h.api('admin', 'POST', `/users/${jamesId}/block`, { blocked: false })).body.signInBlocked).toBe(false);
    expect((await h.login('demo', 'james@demo.test', DEMO)).status).toBe(200);

    const ownerId = await h.idOf('owner@demo.test');
    expect((await h.api('admin', 'POST', `/users/${ownerId}/block`, { blocked: true })).status).toBe(403);
    expect((await h.api('admin', 'POST', `/users/${ownerId}/sign-out-everywhere`)).status).toBe(403);
    expect((await h.api('owner', 'POST', `/users/${ownerId}/block`, { blocked: true })).status).toBe(400);
    // Agents can't use any of it.
    expect((await h.api('rahul', 'POST', `/users/${jamesId}/block`, { blocked: true })).status).toBe(403);
  });

  it('people can edit their own name and phone', async () => {
    const r = await h.api('mkt', 'PATCH', '/auth/me', { name: 'Marketing Lead', phone: '+971 50 111 2233' });
    expect(r.status).toBe(200);
    expect(r.body.user).toMatchObject({ name: 'Marketing Lead', phone: '+971 50 111 2233', email: 'marketing@demo.test' });
    expect((await h.api('mkt', 'PATCH', '/auth/me', { phone: '' })).body.user.phone).toBeNull();
    expect((await h.api('mkt', 'PATCH', '/auth/me', { role: 'owner' })).status).toBe(400);
  });

  it('the activity log shows security events to owners and admins only', async () => {
    const r = await h.api('admin', 'GET', '/audit?group=security&pageSize=100');
    expect(r.status).toBe(200);
    const actions = r.body.items.map((i: { action: string }) => i.action);
    expect(actions).toEqual(expect.arrayContaining(['auth.login', 'auth.locked', 'user.sign_in_blocked']));
    expect(actions.every((a: string) => /^(auth|account|user)\./.test(a))).toBe(true);
    expect(r.body.items[0].createdAt >= r.body.items[r.body.items.length - 1].createdAt).toBe(true);
    expect((await h.api('tl', 'GET', '/audit')).status).toBe(403);
    expect((await h.api('sara', 'GET', '/audit')).status).toBe(403);
  });

  it('sensitive emails are blanked once sent, and old links and sign-ins are cleaned up', async () => {
    const { OutboxService } = await import('../src/modules/outbox/outbox.service.js');
    const { AccountsService } = await import('../src/modules/auth/accounts.service.js');
    await h.api('', 'POST', '/auth/forgot-password', { tenant: 'demo', email: 'tl.downtown@demo.test' });
    // Email is off in tests, so the message is given up on straight away and must still be blanked.
    await h.get(OutboxService).processDue(new Date(Date.now() + 60_000), 500);
    const { row } = await lastMail(h, 'tl.downtown@demo.test');
    expect(row.status).toBe('failed');
    expect(row.payload.redacted).toBe(true);
    expect(JSON.stringify(row.payload)).not.toMatch(/token=/);

    await h.q(`update password_tokens set expires_at = now() - interval '8 days'`);
    await h.q(`update user_sessions set expires_at = now() - interval '31 days' where revoked_at is not null`);
    await h.get(AccountsService).cleanUp(new Date(), true);
    expect(await h.q(`select 1 from password_tokens`)).toHaveLength(0);
    expect(await h.q(`select 1 from user_sessions where revoked_at is not null`)).toHaveLength(0);
  });

  it('health has live and ready checks', async () => {
    expect((await h.api('', 'GET', '/health/live')).body.ok).toBe(true);
    const ready = await h.api('', 'GET', '/health/ready');
    expect(ready.status, JSON.stringify(ready.body)).toBe(200);
    expect(ready.body.ok).toBe(true);
  });

  it('the server recovery command makes a working one-time link and lifts a lock-out', async () => {
    const { recoveryLink } = await import('../src/database/reset-password.js');
    await h.q(`update users set locked_until = now() + interval '1 hour' where email = 'owner@demo.test'`);
    const { link } = await recoveryLink('demo', 'owner@demo.test');
    const token = new URL(link).searchParams.get('token');
    expect((await h.api('', 'POST', '/auth/reset-password', { token, password: 'Back-In-Charge-55' })).status).toBe(200);
    expect((await h.login('demo', 'owner@demo.test', 'Back-In-Charge-55')).status).toBe(200);
    await expect(recoveryLink('demo', 'nobody@demo.test')).rejects.toThrow(/No account/);
  });
});
