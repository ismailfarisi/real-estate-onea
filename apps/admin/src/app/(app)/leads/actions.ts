'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, list, num, str, type FormState } from '@/lib/actions';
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

// ─── Board, follow-ups and bulk changes ─────────────────────────────────

export interface MoveResult { error?: string; recordDeal?: boolean }

/** A card dragged (or moved with its menu) to another stage on the board. */
export async function moveLeadStage(leadId: string, stageId: string, note?: string): Promise<MoveResult> {
  if (typeof leadId !== 'string' || typeof stageId !== 'string') return { error: 'Pick a lead and a stage.' };
  let recordDeal = false;
  const res = await attempt(async () => {
    const r = await api<{ recordDeal: boolean }>(`/leads/${encodeURIComponent(leadId)}/stage`, { method: 'POST', body: { stageId, note: typeof note === 'string' && note.trim() ? note.trim() : undefined } });
    recordDeal = r.recordDeal;
  });
  revalidatePath('/leads');
  return res.error ? { error: res.error } : { recordDeal };
}

export interface BulkInput { ids: string[]; action: 'reassign' | 'stage' | 'release'; agentId?: string; stageId?: string; note?: string }

export async function bulkLeads(input: BulkInput): Promise<FormState> {
  if (!input || !Array.isArray(input.ids) || input.ids.length === 0) return { error: 'Pick at least one lead.' };
  let summary = '';
  const res = await attempt(async () => {
    const r = await api<{ changed: number; unchanged: number }>('/leads/bulk', {
      method: 'POST',
      body: { ids: input.ids, action: input.action, agentId: input.agentId || undefined, stageId: input.stageId || undefined, note: input.note?.trim() || undefined },
    });
    const what = input.action === 'reassign' ? 'reassigned' : input.action === 'stage' ? 'moved' : 'returned to the pool';
    summary = `${r.changed} ${r.changed === 1 ? 'lead' : 'leads'} ${what}.${r.unchanged ? ` ${r.unchanged} already ${input.action === 'reassign' ? 'had that agent' : 'were there'}.` : ''}`;
  });
  revalidatePath('/leads');
  return res.error ? res : { ok: summary };
}

/** Dubai is UTC+4 all year, so a time typed in the form is read as Dubai time. */
const DUBAI = '+04:00';
const dubaiAt = (daysAhead: number, hour: number) => {
  const now = new Date(Date.now() + 4 * 3_600_000);
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysAhead, hour - 4));
  return d.toISOString();
};

export async function setFollowUp(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const preset = str(fd, 'preset');
  const typed = str(fd, 'at');
  let at: string | undefined;
  if (preset === 'later_today') at = new Date(Date.now() + 3 * 3_600_000).toISOString();
  else if (preset === 'tomorrow') at = dubaiAt(1, 10);
  else if (preset === 'next_week') at = dubaiAt(7, 10);
  else if (typed && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(typed)) at = new Date(`${typed}:00${DUBAI}`).toISOString();
  if (!at) return { error: 'Pick when to follow up.', fields: { at: 'Pick a date and time' } };
  const res = await attempt(() => api(`/leads/${id}/follow-up`, { method: 'PUT', body: { at, note: str(fd, 'note') } }), 'Follow-up saved.');
  revalidatePath(`/leads/${id}`);
  revalidatePath('/leads');
  return res;
}

export async function clearFollowUp(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/leads/${id}/follow-up`, { method: 'DELETE' }), 'Marked as done.');
  revalidatePath(`/leads/${id}`);
  revalidatePath('/leads');
  return res;
}

// ─── Editing and removing ───────────────────────────────────────────────

export async function updateLead(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(
    () =>
      api(`/leads/${id}`, {
        method: 'PATCH',
        body: {
          name: str(fd, 'name'), phone: str(fd, 'phone'), email: str(fd, 'email'), purpose: str(fd, 'purpose'), areaId: str(fd, 'areaId'),
          budgetMin: num(fd, 'budgetMin'), budgetMax: num(fd, 'budgetMax'), tags: list(fd, 'tags'),
        },
      }),
    'Details saved.',
  );
  revalidatePath(`/leads/${id}`);
  return res;
}

/** An admin puts any lead back in the pool (agents can only release one they claimed by mistake). */
export async function returnLeadToPool(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api('/leads/bulk', { method: 'POST', body: { ids: [id], action: 'release' } }));
  if (res.error) return res;
  revalidatePath('/leads');
  redirect('/leads');
}

export async function deleteLead(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/leads/${id}`, { method: 'DELETE' }));
  if (res.error) return res;
  revalidatePath('/leads');
  redirect('/leads');
}

/** The form's time is Dubai's, which has no daylight saving. */
export async function recordConsent(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const at = str(fd, 'givenAt');
  const res = await attempt(() => api(`/calls/leads/${id}/consent`, { method: 'POST', body: { way: str(fd, 'way'), words: str(fd, 'words'), givenAt: at ? `${at.slice(0, 16)}:00+04:00` : undefined } }), 'Written down.');
  revalidatePath(`/leads/${id}`);
  return res;
}

export async function changeConsent(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/calls/leads/${id}/consent`, { method: 'PATCH', body: str(fd, 'what') === 'revoke' ? { revoke: true } : { dncrClear: true } }), 'Saved.');
  revalidatePath(`/leads/${id}`);
  return res;
}

export async function phoneLead(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'leadId')!;
  const res = await attempt(() => api(`/calls/leads/${id}/dial`, { method: 'POST', body: { about: str(fd, 'about'), language: str(fd, 'language') } }), 'Calling them now.');
  revalidatePath(`/leads/${id}`);
  return res;
}
