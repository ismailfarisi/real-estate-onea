'use server';

import { revalidatePath } from 'next/cache';
import { NOTIFICATION_KINDS } from '@re/shared';
import { api } from '@/lib/api';
import { attempt, bool, str, type FormState } from '@/lib/actions';

export async function markRead(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id');
  const res = await attempt(() => api(id ? `/notifications/${id}/read` : '/notifications/read-all', { method: 'POST' }));
  revalidatePath('/', 'layout');
  return res;
}

export async function savePrefs(_: FormState, fd: FormData): Promise<FormState> {
  const email = Object.fromEntries(NOTIFICATION_KINDS.map((k) => [k, bool(fd, `email.${k}`)]));
  const res = await attempt(() => api('/notifications/preferences', { method: 'PUT', body: { email } }), 'Saved. New alerts follow these choices.');
  revalidatePath('/notifications');
  return res;
}
