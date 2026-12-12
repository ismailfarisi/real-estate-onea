import 'server-only';
import { cache } from 'react';
import type { Permission, Role, Scope } from '@re/shared';
import { redirect } from 'next/navigation';
import { api } from './api';

export interface Session {
  user: { id: string; tenantId: string; role: Role; teamId: string | null; name: string };
  grants: Partial<Record<Permission, Scope>>;
}

/** One call per request, shared by the layout and the page. */
export const getSession = cache(() => api<Session>('/auth/me'));

export function can(session: Session, permission: Permission) {
  return Boolean(session.grants[permission]);
}

/** For pages: people without the permission see a plain explanation instead of an error. */
export async function requirePermission(permission: Permission) {
  const session = await getSession();
  if (!can(session, permission)) redirect('/no-access');
  return session;
}
