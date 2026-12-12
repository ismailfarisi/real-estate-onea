'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, num, str, type FormState } from '@/lib/actions';
import { csvToLeadRows } from '@re/shared';

export async function createLead(_: FormState, fd: FormData): Promise<FormState> {
  let id: string | undefined;
  const res = await attempt(async () => {
    const lead = await api<{ id: string }>('/leads', {
      method: 'POST',
      body: {
        name: str(fd, 'name'), phone: str(fd, 'phone'), email: str(fd, 'email'), source: str(fd, 'source'), purpose: str(fd, 'purpose'),
        areaId: str(fd, 'areaId'), budgetMax: num(fd, 'budgetMax'), message: str(fd, 'message'), assignToAgentId: str(fd, 'assignToAgentId'),
      },
    });
    id = lead.id;
  });
  if (res.error) return res;
  redirect(`/leads/${id}`);
}

export async function changeStage(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/leads/${id}/stage`, { method: 'POST', body: { stageId: str(fd, 'stageId'), note: str(fd, 'note') } }), 'Stage updated.');
  revalidatePath(`/leads/${id}`);
  return res;
}

export async function logActivity(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/leads/${id}/activities`, { method: 'POST', body: { type: str(fd, 'type'), body: str(fd, 'body') } }), 'Saved to the timeline.');
  revalidatePath(`/leads/${id}`);
  return res;
}

export async function assignLead(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/leads/${id}/assign`, { method: 'POST', body: { agentId: str(fd, 'agentId'), reason: str(fd, 'reason') } }), 'Lead reassigned.');
  revalidatePath(`/leads/${id}`);
  return res;
}

export async function releaseLead(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/pool/${id}/release`, { method: 'POST' }));
  if (res.error) return res;
  redirect('/leads');
}

export async function importLeads(_: FormState, fd: FormData): Promise<FormState> {
  // An uploaded .csv file wins over pasted rows.
  const file = fd.get('file');
  const text = file instanceof File && file.size > 0 ? await file.text() : (str(fd, 'csv') ?? '');
  if (file instanceof File && file.size > 8 * 1024 * 1024) return { error: 'That file is over 8 MB. Split it into smaller files.' };
  const rows = csvToLeadRows(text);
  if (!rows.length) return { error: 'Paste at least one row or choose a CSV file.' };
  if (rows.length > 20000) return { error: `That list has ${rows.length.toLocaleString('en-AE')} rows. Import up to 20,000 at a time.` };
  let summary = '';
  const res = await attempt(async () => {
    const r = await api<{ imported: number; skippedInvalidOrRepeated: number; skippedAlreadyInSystem: number }>('/leads/import', { method: 'POST', body: { rows, sourceDetail: str(fd, 'sourceDetail') }, timeoutMs: 120_000 });
    summary = `${r.imported} added to the pool. ${r.skippedAlreadyInSystem} were already in the system and ${r.skippedInvalidOrRepeated} had no usable phone or email or repeated a row.`;
  });
  revalidatePath('/pool');
  return res.error ? res : { ok: summary };
}
