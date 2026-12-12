import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { scopeFor, type Permission } from '@re/shared';
import { and, eq } from 'drizzle-orm';
import { InjectDb, type Db } from '../database/database.module.js';
import { users } from '../database/schema.js';
import type { Actor, JwtPayload } from './actor.js';
import { IS_PUBLIC, PERMISSION } from './decorators.js';

/**
 * Checks the bearer token on every route not marked @Public(), re-reads the user so a
 * terminated user or a revoked token (token_version bump) is locked out at once.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @InjectDb() private readonly db: Db,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException();

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException();
    }

    const [user] = await this.db
      .select({ id: users.id, tenantId: users.tenantId, role: users.role, teamId: users.teamId, name: users.name, status: users.status, tv: users.tokenVersion })
      .from(users)
      .where(and(eq(users.id, payload.sub), eq(users.tenantId, payload.tid)))
      .limit(1);
    if (!user || user.status === 'terminated' || user.tv !== payload.tv) throw new UnauthorizedException();

    const actor: Actor = { id: user.id, tenantId: user.tenantId, role: user.role, teamId: user.teamId, name: user.name };
    req.actor = actor;
    return true;
  }
}

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(PERMISSION, [ctx.getHandler(), ctx.getClass()]);
    if (!permission) return true;
    const actor: Actor | undefined = ctx.switchToHttp().getRequest().actor;
    if (!actor) throw new UnauthorizedException();
    const scope = scopeFor(actor.role, permission);
    if (!scope) throw new ForbiddenException(`Your role doesn't have the ${permission} permission`);
    actor.scope = scope;
    actor.permission = permission;
    return true;
  }
}
