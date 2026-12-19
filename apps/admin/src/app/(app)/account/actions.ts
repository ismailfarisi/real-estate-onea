'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, TOKEN_COOKIE, api, tokenCookie } from '@/lib/api';
import { attempt, str, type FormState } from '@/lib/actions';

export async function saveMyProfile(_: FormState, fd: FormData) {
  const r = await attempt(() => api('/auth/me', { method: 'PATCH', body: { name: str(fd, 'name'), phone: str(fd, 'phone') ?? '' } }), 'Saved.');
  revalidatePath('/', 'layout');
  return r;
}

export async function changeMyPassword(_: FormState, fd: FormData): Promise<FormState> {
  const currentPassword = String(fd.get('currentPassword') ?? '');
  const newPassword = String(fd.get('newPassword') ?? '');
  if (newPassword !== String(fd.get('confirm') ?? '')) return { error: 'The two new passwords don’t match.', fields: { confirm: 'Doesn’t match the new password' } };
  try {
    const r = await api<{ token: string }>('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
    // Every other sign-in ended; this browser carries on with the fresh token.
    (await cookies()).set(TOKEN_COOKIE, r.token, tokenCookie);
  } catch (e) {
    if (e instanceof ApiError) return { error: e.message, fields: e.fields };
    throw e;
  }
  if (fd.get('required') === '1') redirect('/');
  revalidatePath('/account');
  return { ok: 'Password changed. You’ve been signed out on your other devices.' };
}

export async function endSession(_: FormState, fd: FormData): Promise<FormState> {
  let current = false;
  const r = await attempt(async () => {
    current = (await api<{ current: boolean }>(`/auth/sessions/${str(fd, 'id')}`, { method: 'DELETE' })).current;
  });
  if (current) {
    (await cookies()).delete(TOKEN_COOKIE);
    redirect('/login');
  }
  revalidatePath('/account');
  return r.error ? r : { ok: 'Signed out on that device.' };
}

export async function endOtherSessions(_: FormState): Promise<FormState> {
  let ended = 0;
  const r = await attempt(async () => {
    ended = (await api<{ ended: number }>('/auth/sessions/end-others', { method: 'POST' })).ended;
  });
  revalidatePath('/account');
  return r.error ? r : { ok: ended === 1 ? 'Signed out on 1 other device.' : `Signed out on ${ended} other devices.` };
}
