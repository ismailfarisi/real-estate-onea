import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from '@re/shared';
import type { Actor } from './actor.js';

export const IS_PUBLIC = 'isPublic';
export const PERMISSION = 'permission';

/** Route needs no sign-in (website API, login, health). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Route needs this permission at any scope; the granted scope is put on the actor. */
export const RequirePermission = (permission: Permission) => SetMetadata(PERMISSION, permission);

export const CurrentActor = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  return ctx.switchToHttp().getRequest().actor;
});
