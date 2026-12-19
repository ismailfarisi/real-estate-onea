import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Cron, CronExpression } from '@nestjs/schedule';
import bcrypt from 'bcryptjs';
import { and, eq, gt, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AuditService } from '../../common/audit.service.js';
import type { JwtPayload } from '../../common/actor.js';
import { config } from '../../config.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { passwordTokens, tenants, userSessions, users } from '../../database/schema.js';
import type { Email } from '../notifications/email.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { inviteEmail, passwordChangedEmail, resetEmail } from './emails.js';

export type TokenPurpose = 'reset' | 'invite';
type UserRow = typeof users.$inferSelect;
export interface ClientInfo {
  ip?: string | null;
  userAgent?: string | null;
}

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
/** bcrypt cost for stored passwords. */
export const PASSWORD_COST = 12;

/**
 * The parts of account security that sign-in, "forgot password" and the admin's People page share:
 * sessions, single-use password links, setting a password and the emails that go with them.
 */
@Injectable()
export class AccountsService {
  private readonly log = new Logger('Accounts');

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly jwt: JwtService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
  ) {}

  // ─── Sessions ────────────────────────────────────────────────────────────

  /** Records a new sign-in and returns its token. */
  async startSession(u: Pick<UserRow, 'id' | 'tenantId' | 'role' | 'tokenVersion'>, client: ClientInfo = {}) {
    const sid = randomUUID();
    const payload: JwtPayload = { sub: u.id, tid: u.tenantId, role: u.role, tv: u.tokenVersion, sid };
    const token = await this.jwt.signAsync(payload);
    const exp = (this.jwt.decode(token) as { exp?: number } | null)?.exp;
    const expiresAt = new Date(exp ? exp * 1000 : Date.now() + 12 * 3600_000);
    await this.db.insert(userSessions).values({
      id: sid,
      tenantId: u.tenantId,
      userId: u.id,
      expiresAt,
      ip: client.ip?.slice(0, 64) ?? null,
      userAgent: client.userAgent?.slice(0, 300) ?? null,
    });
    return { token, sessionId: sid, expiresAt };
  }

  /** Active sign-ins of one person, newest first. */
  listSessions(userId: string) {
    return this.db
      .select({ id: userSessions.id, createdAt: userSessions.createdAt, lastSeenAt: userSessions.lastSeenAt, expiresAt: userSessions.expiresAt, ip: userSessions.ip, userAgent: userSessions.userAgent })
      .from(userSessions)
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt), gt(userSessions.expiresAt, new Date())))
      .orderBy(sql`${userSessions.lastSeenAt} desc`)
      .limit(50);
  }

  /** Ends one sign-in, or every sign-in of the person except `keep`. Returns how many ended. */
  async revokeSessions(userId: string, opts: { only?: string; keep?: string } = {}, tx: DbOrTx = this.db) {
    const where = [eq(userSessions.userId, userId), isNull(userSessions.revokedAt)];
    if (opts.only) where.push(eq(userSessions.id, opts.only));
    if (opts.keep) where.push(ne(userSessions.id, opts.keep));
    const rows = await tx.update(userSessions).set({ revokedAt: new Date() }).where(and(...where)).returning({ id: userSessions.id });
    return rows.length;
  }

  /**
   * Signs the person out everywhere: ends every recorded sign-in and bumps token_version, which also
   * refuses tokens issued before sign-ins were recorded.
   */
  async signOutEverywhere(userId: string, tx: DbOrTx = this.db) {
    await tx.update(users).set({ tokenVersion: sql`${users.tokenVersion} + 1`, updatedAt: new Date() }).where(eq(users.id, userId));
    return this.revokeSessions(userId, {}, tx);
  }

  // ─── Passwords ───────────────────────────────────────────────────────────

  /**
   * Stores a new password, ends every sign-in, clears any lock-out and uses up outstanding links.
   * `mustChange` is true when an admin chose it, so the person picks their own at next sign-in.
   */
  async setPassword(user: Pick<UserRow, 'id' | 'tenantId'>, password: string, opts: { mustChange?: boolean } = {}, tx: DbOrTx = this.db) {
    await tx
      .update(users)
      .set({
        passwordHash: await bcrypt.hash(password, PASSWORD_COST),
        passwordChangedAt: new Date(),
        mustChangePassword: opts.mustChange ?? false,
        failedLogins: 0,
        lockedUntil: null,
        tokenVersion: sql`${users.tokenVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
    await this.revokeSessions(user.id, {}, tx);
    await tx.update(passwordTokens).set({ usedAt: new Date() }).where(and(eq(passwordTokens.userId, user.id), isNull(passwordTokens.usedAt)));
  }

  /** A password nobody knows, for invited people until they choose theirs. */
  async unusablePasswordHash() {
    return bcrypt.hash(randomBytes(32).toString('base64url'), PASSWORD_COST);
  }

  // ─── Single-use links ────────────────────────────────────────────────────

  /**
   * Makes a reset or invitation link for the person, cancels their older unused links of the same kind
   * and queues the email. Returns the link only so tests and the recovery command can use it; the API
   * never sends it back to a browser.
   */
  async sendLink(user: UserRow, purpose: TokenPurpose, opts: { byAdmin?: string | null; ip?: string | null } = {}) {
    const token = randomBytes(32).toString('base64url');
    const lifeMs = purpose === 'invite' ? config.accounts.inviteHours * 3600_000 : config.accounts.resetMinutes * 60_000;
    const [tenant] = await this.db.select({ name: tenants.name, slug: tenants.slug }).from(tenants).where(eq(tenants.id, user.tenantId));
    const link = `${config.adminUrl}/reset-password?token=${token}${purpose === 'invite' ? '&invite=1' : ''}`;
    let mail: Email;
    if (purpose === 'invite') {
      mail = inviteEmail({ to: user.email, name: user.name, org: tenant.name, link, hours: config.accounts.inviteHours, invitedBy: opts.byAdmin ?? `Someone at ${tenant.name}`, tenantSlug: tenant.slug, adminUrl: config.adminUrl });
    } else {
      mail = resetEmail({ to: user.email, name: user.name, org: tenant.name, link, minutes: config.accounts.resetMinutes, byAdmin: !!opts.byAdmin });
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(passwordTokens)
        .set({ usedAt: new Date() })
        .where(and(eq(passwordTokens.userId, user.id), eq(passwordTokens.purpose, purpose), isNull(passwordTokens.usedAt)));
      const [row] = await tx
        .insert(passwordTokens)
        .values({ tenantId: user.tenantId, userId: user.id, tokenHash: hashToken(token), purpose, expiresAt: new Date(Date.now() + lifeMs), requestedIp: opts.ip?.slice(0, 64) ?? null })
        .returning({ id: passwordTokens.id });
      // `sensitive`: the outbox blanks the message once sent, so the link isn't kept in the database.
      await this.outbox.enqueue(tx, { tenantId: user.tenantId, channel: 'email', dedupeKey: `account:${purpose}:${row.id}`, payload: { ...mail, sensitive: true } });
    });
    if (config.email.provider === 'off') this.log.warn(`A ${purpose} email for user ${user.id} is queued but email is switched off (EMAIL_PROVIDER), so it won't be sent`);
    return { link, token };
  }

  /** Links asked for in the last hour (to stop someone flooding an inbox). */
  async recentLinks(userId: string, purpose: TokenPurpose) {
    const [{ n }] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(passwordTokens)
      .where(and(eq(passwordTokens.userId, userId), eq(passwordTokens.purpose, purpose), gt(passwordTokens.createdAt, new Date(Date.now() - 3600_000))));
    return n;
  }

  /** The person a link belongs to, when the link is real, unused, in date and its person can still sign in. */
  async findLink(token: string) {
    if (!token || token.length < 20 || token.length > 200) return null;
    const [row] = await this.db
      .select({ link: passwordTokens, user: users, tenantSlug: tenants.slug, tenantName: tenants.name })
      .from(passwordTokens)
      .innerJoin(users, eq(users.id, passwordTokens.userId))
      .innerJoin(tenants, eq(tenants.id, passwordTokens.tenantId))
      .where(and(eq(passwordTokens.tokenHash, hashToken(token)), isNull(passwordTokens.usedAt), gt(passwordTokens.expiresAt, new Date())))
      .limit(1);
    if (!row || row.user.status === 'terminated' || row.user.signInBlocked) return null;
    return row;
  }

  /** Tells the person their password changed (best effort, never blocks the change). */
  async notifyPasswordChanged(user: Pick<UserRow, 'id' | 'tenantId' | 'email' | 'name'>, how: 'changed' | 'reset' | 'set_by_admin') {
    try {
      const [tenant] = await this.db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, user.tenantId));
      await this.outbox.enqueue(this.db, {
        tenantId: user.tenantId,
        channel: 'email',
        dedupeKey: `account:changed:${user.id}:${Date.now()}`,
        payload: { ...passwordChangedEmail({ to: user.email, name: user.name, org: tenant.name, adminUrl: config.adminUrl, how }) },
      });
    } catch (err) {
      this.log.warn(`password-changed email not queued: ${(err as Error).message}`);
    }
  }

  record(entry: Parameters<AuditService['record']>[0]) {
    return this.audit.record(entry);
  }

  /** Daily: forgets used or expired links after a week and finished sessions after 30 days. */
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async cleanUp(now = new Date(), force = false) {
    if (!config.jobsEnabled && !force) return;
    const week = new Date(now.getTime() - 7 * 86400_000);
    const month = new Date(now.getTime() - 30 * 86400_000);
    try {
      await this.db.delete(passwordTokens).where(or(lt(passwordTokens.expiresAt, week), lt(passwordTokens.usedAt, week)));
      await this.db.delete(userSessions).where(or(lt(userSessions.expiresAt, month), lt(userSessions.revokedAt, month)));
    } catch (err) {
      this.log.error(`clean-up failed: ${(err as Error).message}`);
    }
  }
}

@Global()
@Module({ providers: [AccountsService], exports: [AccountsService] })
export class AccountsModule {}
