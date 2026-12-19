import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@re/shared';
import type { Actor } from './actor.js';

export const IS_PUBLIC = 'isPublic';
export const PERMISSION = 'permission';
export const ALLOW_PENDING_PASSWORD = 'allowPendingPassword';

/** Route needs no sign-in (website API, login, health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route needs this permission at any scope; the granted scope is put on the actor. */
export const RequirePermission = (permission: Permission) => SetMetadata(PERMISSION, permission);

export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  return ctx.switchToHttp().getRequest().actor;
});

/**
 * Route stays open to someone who must change their password first (reading who they are, changing
 * the password, signing out). Every other route answers 403 until they have.
 */
export const AllowPendingPassword = () => SetMetadata(ALLOW_PENDING_PASSWORD, true);
