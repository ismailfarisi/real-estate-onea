import type { Permission, Role, Scope } from '@re/shared';

/** The signed-in user, as the guards attach it to every request. */
export interface Actor {
  id: string;
  tenantId: string;
  role: Role;
  teamId: string | null;
  name: string;
  /** The scope granted for the permission the route requires (set by PermissionGuard). */
  scope?: Scope;
  permission?: Permission;
}

export interface JwtPayload {
  sub: string;
  tid: string;
  role: Role;
  tv: number;
}
