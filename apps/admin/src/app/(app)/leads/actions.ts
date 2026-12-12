'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, num, str, type FormState } from '@/lib/actions';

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
  const text = str(fd, 'csv') ?? '';
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return { error: 'Paste at least one row.' };
  const header = lines[0].toLowerCase().split(',').map((h) => h.trim());
  const hasHeader = header.includes('name');
  const cols = hasHeader ? header : ['name', 'phone', 'email', 'purpose'];
  const rows = (hasHeader ? lines.slice(1) : lines).map((line) => {
    const cells = line.split(',').map((c) => c.trim());
    const row: Record<string, string> = {};
    cols.forEach((c, i) => {
      if (cells[i]) row[c] = cells[i];
    });
    return row;
  });
  let summary = '';
  const res = await attempt(async () => {
    const r = await api<{ imported: number; skippedInvalidOrRepeated: number; skippedAlreadyInSystem: number }>('/leads/import', { method: 'POST', body: { rows, sourceDetail: str(fd, 'sourceDetail') } });
    summary = `${r.imported} added to the pool. ${r.skippedAlreadyInSystem} were already in the system and ${r.skippedInvalidOrRepeated} had no usable phone or email or repeated a row.`;
  });
  revalidatePath('/pool');
  return res.error ? res : { ok: summary };
}
