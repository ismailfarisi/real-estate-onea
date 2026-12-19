import type { Permission, Role, Scope } from '@re/shared';

/** The signed-in user, as the guards attach it to every request. */
export interface Actor {
  id: string;
  tenantId: string;
  role: Role;
  teamId: string | null;
  name: string;
  /** The sign-in this request belongs to (absent on tokens issued before sessions were recorded). */
  sessionId?: string;
  /** An admin chose their password, so they must pick their own before anything else. */
  mustChangePassword?: boolean;
  /** The scope granted for the permission the route requires (set by PermissionGuard). */
  scope?: Scope;
  permission?: Permission;
}

export interface JwtPayload {
  sub: string;
  tid: string;
  role: Role;
  tv: number;
  /** Session id (user_sessions row). */
  sid?: string;
}
