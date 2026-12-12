'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, str, type FormState } from '@/lib/actions';

export async function claimLead(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/pool/${id}/claim`, { method: 'POST' }));
  revalidatePath('/pool');
  if (res.error) return res;
  redirect(`/leads/${id}`);
}
