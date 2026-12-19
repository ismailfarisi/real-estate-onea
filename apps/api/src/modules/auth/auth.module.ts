import {
  BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, HttpException, HttpStatus, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req, UnauthorizedException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { LIMITS, ROLE_GRANTS } from '@re/shared';
import bcrypt from 'bcryptjs';
import { IsEmail, IsOptional, IsString, Length, MaxLength, ValidateIf } from 'class-validator';
import { and, eq, sql } from 'drizzle-orm';
import type { Actor } from '../../common/actor.js';
import { AllowPendingPassword, CurrentActor, Public } from '../../common/decorators.js';
import { IsPhone } from '../../common/validation.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { tenants, users } from '../../database/schema.js';
import { Password } from '../users/users.dto.js';
import { AccountsService, type ClientInfo } from './accounts.service.js';
import { weakPasswordReason } from './password-policy.js';

class LoginDto {
  /** Brokerage slug, e.g. "demo". */
  @IsString() @Length(1, 80) tenant: string;
  @IsEmail() email: string;
  @IsString() @Length(1, 200) password: string;
}

class ForgotDto {
  @IsString() @Length(1, 80) tenant: string;
  @IsEmail() @MaxLength(LIMITS.email) email: string;
}

class ResetDto {
  @IsString() @Length(20, 200) token: string;
  @Password() password: string;
}

class ChangePasswordDto {
  @IsString() @Length(1, 200) currentPassword: string;
  @Password() newPassword: string;
}

class MyProfileDto {
  @IsOptional() @IsString() @Length(1, LIMITS.personName) name?: string;
  /** Empty clears it. */
  @ValidateIf((_, v) => v !== undefined && v !== '') @IsPhone() phone?: string;
}

type HttpReq = { ip?: string; headers: Record<string, string | string[] | undefined> };
const clientOf = (req: HttpReq): ClientInfo => {
  const ua = req.headers['user-agent'];
  return { ip: req.ip ?? null, userAgent: typeof ua === 'string' ? ua : null };
};

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
const FORGOT_ANSWER = { ok: true, message: 'If that account exists, we have emailed a link to reset its password.' };
const LINK_GONE = 'This link has expired or was already used. Ask for a new one.';
const fieldError = (field: string, message: string) => new BadRequestException({ statusCode: 400, message, errors: [{ field, messages: [message] }] });

@Injectable()
export class AuthService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly accounts: AccountsService,
  ) {}

  private async findByLogin(tenant: string, email: string) {
    const [row] = await this.db
      .select({ user: users, tenantName: tenants.name, tenantSlug: tenants.slug })
      .from(users)
      .innerJoin(tenants, eq(users.tenantId, tenants.id))
      .where(and(eq(tenants.slug, tenant.trim().toLowerCase()), eq(users.email, email.trim().toLowerCase())))
      .limit(1);
    return row;
  }

  async login(dto: LoginDto, client: ClientInfo) {
    const row = await this.findByLogin(dto.tenant, dto.email);
    const ok = await bcrypt.compare(dto.password, row?.user.passwordHash ?? DUMMY_HASH);
    const wrong = () => new UnauthorizedException('Wrong brokerage, email or password');
    if (!row) throw wrong();
    const u = row.user;
    const now = new Date();

    if (u.lockedUntil && u.lockedUntil > now) {
      const minutes = Math.max(1, Math.ceil((u.lockedUntil.getTime() - now.getTime()) / 60_000));
      await this.accounts.record({ tenantId: u.tenantId, actorId: u.id, action: 'auth.login_refused_locked', entity: 'user', entityId: u.id, data: { ip: client.ip } });
      throw new HttpException(
        { statusCode: 429, code: 'account_locked', message: `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}, or reset your password.` },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!ok) {
      const failures = u.failedLogins + 1;
      const lock = failures >= config.accounts.maxFailures;
      await this.db
        .update(users)
        .set(lock ? { failedLogins: 0, lockedUntil: new Date(now.getTime() + config.accounts.lockMinutes * 60_000) } : { failedLogins: failures })
        .where(eq(users.id, u.id));
      await this.accounts.record({ tenantId: u.tenantId, actorId: u.id, action: lock ? 'auth.locked' : 'auth.login_failed', entity: 'user', entityId: u.id, data: { ip: client.ip, failures } });
      throw wrong();
    }
    if (u.status === 'terminated' || u.signInBlocked) {
      await this.accounts.record({ tenantId: u.tenantId, actorId: u.id, action: 'auth.login_refused', entity: 'user', entityId: u.id, data: { ip: client.ip, reason: u.signInBlocked ? 'blocked' : 'terminated' } });
      throw wrong();
    }

    await this.db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: now }).where(eq(users.id, u.id));
    const session = await this.accounts.startSession(u, client);
    await this.accounts.record({ tenantId: u.tenantId, actorId: u.id, action: 'auth.login', entity: 'user', entityId: u.id, data: { ip: client.ip, sessionId: session.sessionId } });
    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: { id: u.id, name: u.name, email: u.email, role: u.role, teamId: u.teamId, tenantId: u.tenantId, tenantName: row.tenantName, mustChangePassword: u.mustChangePassword },
      grants: ROLE_GRANTS[u.role],
    };
  }

  async me(actor: Actor) {
    const [u] = await this.db
      .select({ name: users.name, email: users.email, phone: users.phone, passwordChangedAt: users.passwordChangedAt, lastLoginAt: users.lastLoginAt, tenantName: tenants.name, tenantSlug: tenants.slug })
      .from(users)
      .innerJoin(tenants, eq(tenants.id, users.tenantId))
      .where(eq(users.id, actor.id));
    const { scope: _s, permission: _p, ...user } = actor;
    return { user: { ...user, ...u, mustChangePassword: !!actor.mustChangePassword }, grants: ROLE_GRANTS[actor.role] };
  }

  async updateMe(actor: Actor, dto: MyProfileDto) {
    const changes: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.phone !== undefined) changes.phone = dto.phone === '' ? null : dto.phone;
    await this.db.update(users).set(changes).where(eq(users.id, actor.id));
    await this.accounts.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'account.profile_updated', entity: 'user', entityId: actor.id, data: { fields: Object.keys(dto) } });
    return this.me(actor);
  }

  async logout(actor: Actor) {
    if (actor.sessionId) await this.accounts.revokeSessions(actor.id, { only: actor.sessionId });
    await this.accounts.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'auth.logout', entity: 'user', entityId: actor.id, data: {} });
    return { ok: true };
  }

  async changePassword(actor: Actor, dto: ChangePasswordDto, client: ClientInfo) {
    const [u] = await this.db.select().from(users).where(eq(users.id, actor.id));
    if (!u || !(await bcrypt.compare(dto.currentPassword, u.passwordHash))) {
      await this.accounts.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'account.password_change_failed', entity: 'user', entityId: actor.id, data: { ip: client.ip } });
      throw fieldError('currentPassword', 'Your current password is not right');
    }
    if (await bcrypt.compare(dto.newPassword, u.passwordHash)) throw fieldError('newPassword', 'Choose a password different from your current one');
    this.assertStrong(dto.newPassword, u, 'newPassword');
    await this.db.transaction((tx) => this.accounts.setPassword(u, dto.newPassword, {}, tx));
    // Every sign-in has ended; this one carries on with a fresh token.
    const [fresh] = await this.db.select().from(users).where(eq(users.id, u.id));
    const session = await this.accounts.startSession(fresh, client);
    await this.accounts.record({ tenantId: u.tenantId, actorId: u.id, action: 'account.password_changed', entity: 'user', entityId: u.id, data: { ip: client.ip } });
    await this.accounts.notifyPasswordChanged(u, 'changed');
    return { ok: true, token: session.token, expiresAt: session.expiresAt };
  }

  async forgot(dto: ForgotDto, client: ClientInfo) {
    const row = await this.findByLogin(dto.tenant, dto.email);
    if (!row || row.user.status === 'terminated' || row.user.signInBlocked) return FORGOT_ANSWER;
    // At most three links an hour for one person, so nobody can flood their inbox.
    if ((await this.accounts.recentLinks(row.user.id, 'reset')) >= 3) return FORGOT_ANSWER;
    await this.accounts.sendLink(row.user, 'reset', { ip: client.ip });
    await this.accounts.record({ tenantId: row.user.tenantId, actorId: null, action: 'auth.reset_requested', entity: 'user', entityId: row.user.id, data: { ip: client.ip } });
    return FORGOT_ANSWER;
  }

  async checkLink(token: string) {
    const row = await this.accounts.findLink(token);
    if (!row) return { valid: false };
    return { valid: true, purpose: row.link.purpose, name: row.user.name, email: row.user.email, tenant: row.tenantSlug, tenantName: row.tenantName };
  }

  async reset(dto: ResetDto, client: ClientInfo) {
    const row = await this.accounts.findLink(dto.token);
    if (!row) throw new BadRequestException(LINK_GONE);
    this.assertStrong(dto.password, row.user, 'password');
    await this.db.transaction(async (tx) => {
      // Claim the link first: of two tabs sending it at once, only one wins.
      const claimed = await tx.execute(sql`update password_tokens set used_at = now() where id = ${row.link.id} and used_at is null returning id`);
      if (!claimed.rows.length) throw new BadRequestException(LINK_GONE);
      await this.accounts.setPassword(row.user, dto.password, {}, tx);
    });
    const action = row.link.purpose === 'invite' ? 'account.invite_accepted' : 'account.password_reset';
    await this.accounts.record({ tenantId: row.user.tenantId, actorId: row.user.id, action, entity: 'user', entityId: row.user.id, data: { ip: client.ip } });
    if (row.link.purpose === 'reset') await this.accounts.notifyPasswordChanged(row.user, 'reset');
    return { ok: true, tenant: row.tenantSlug, email: row.user.email };
  }

  async sessions(actor: Actor) {
    const rows = await this.accounts.listSessions(actor.id);
    return rows.map((s) => ({ ...s, current: s.id === actor.sessionId }));
  }

  async endSession(actor: Actor, id: string) {
    const n = await this.accounts.revokeSessions(actor.id, { only: id });
    if (!n) throw new NotFoundException('That sign-in has already ended');
    await this.accounts.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'auth.session_ended', entity: 'user', entityId: actor.id, data: { sessionId: id } });
    return { ok: true, current: id === actor.sessionId };
  }

  async endOtherSessions(actor: Actor) {
    if (!actor.sessionId) throw new ForbiddenException('Sign in again first, then try this');
    const ended = await this.accounts.revokeSessions(actor.id, { keep: actor.sessionId });
    await this.accounts.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'auth.other_sessions_ended', entity: 'user', entityId: actor.id, data: { ended } });
    return { ended };
  }

  private assertStrong(password: string, u: { email: string; name: string }, field: string) {
    const reason = weakPasswordReason(password, u);
    if (reason) throw fieldError(field, reason);
  }
}

@Controller('auth')
class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(@Body() dto: LoginDto, @Req() req: HttpReq) {
    return this.auth.login(dto, clientOf(req));
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  forgot(@Body() dto: ForgotDto, @Req() req: HttpReq) {
    return this.auth.forgot(dto, clientOf(req));
  }

  /** Lets the reset page say "this link has expired" before someone types a new password. */
  @Public()
  @Get('reset-password')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  check(@Query('token') token: string) {
    return this.auth.checkLink(String(token ?? ''));
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reset(@Body() dto: ResetDto, @Req() req: HttpReq) {
    return this.auth.reset(dto, clientOf(req));
  }

  @Get('me')
  @AllowPendingPassword()
  me(@CurrentActor() actor: Actor) {
    return this.auth.me(actor);
  }

  @Patch('me')
  updateMe(@CurrentActor() actor: Actor, @Body() dto: MyProfileDto) {
    return this.auth.updateMe(actor, dto);
  }

  @Post('change-password')
  @HttpCode(200)
  @AllowPendingPassword()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  changePassword(@CurrentActor() actor: Actor, @Body() dto: ChangePasswordDto, @Req() req: HttpReq) {
    return this.auth.changePassword(actor, dto, clientOf(req));
  }

  @Post('logout')
  @HttpCode(200)
  @AllowPendingPassword()
  logout(@CurrentActor() actor: Actor) {
    return this.auth.logout(actor);
  }

  @Get('sessions')
  sessions(@CurrentActor() actor: Actor) {
    return this.auth.sessions(actor);
  }

  @Delete('sessions/:id')
  endSession(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.auth.endSession(actor, id);
  }

  @Post('sessions/end-others')
  @HttpCode(200)
  endOthers(@CurrentActor() actor: Actor) {
    return this.auth.endOtherSessions(actor);
  }
}

@Module({ controllers: [AuthController], providers: [AuthService] })
export class AuthModule {}
