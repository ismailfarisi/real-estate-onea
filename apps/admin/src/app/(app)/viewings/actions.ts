'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt, str, type FormState } from '@/lib/actions';

const DONE: Record<string, string> = { confirm: 'Confirmed. The visitor has been told.', move: 'Moved. The visitor has been told.', cancel: 'Cancelled. The visitor has been told.', completed: 'Marked as done.', no_show: 'Marked as missed.' };
/** A datetime-local value is Dubai time, whatever the browser's own zone. */
const dubai = (v?: string) => (v ? `${v.length === 16 ? `${v}:00` : v}+04:00` : undefined);

export async function changeViewing(_: FormState, fd: FormData): Promise<FormState> {
  const action = str(fd, 'action') ?? '';
  const startsAt = dubai(str(fd, 'startsAt'));
  if (action === 'move' && !startsAt) return { error: 'Pick the new day and time first.' };
  const res = await attempt(() => api(`/viewings/${encodeURIComponent(str(fd, 'id') ?? '')}`, { method: 'PATCH', body: { action, ...(action === 'move' ? { startsAt } : {}), ...(action === 'cancel' ? { reason: str(fd, 'reason') } : {}) } }), DONE[action]);
  revalidatePath('/viewings');
  return res;
}

export async function addViewing(_: FormState, fd: FormData): Promise<FormState> {
  const startsAt = dubai(str(fd, 'startsAt'));
  if (!startsAt) return { error: 'Pick a day and time.' };
  const leadId = str(fd, 'leadId');
  const res = await attempt(() => api('/viewings', { method: 'POST', body: { leadId, listingId: str(fd, 'listingId'), startsAt, note: str(fd, 'note') } }), 'Booked. It’s in the viewing diary with its reminders.');
  revalidatePath('/viewings');
  revalidatePath(`/leads/${leadId}`);
  return res;
}
