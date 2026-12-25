'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, bool, num, str, type FormState } from '@/lib/actions';

const id = (fd: FormData, key = 'id') => encodeURIComponent(str(fd, key) ?? '');
const many = (fd: FormData, key: string) => fd.getAll(key).filter((x): x is string => typeof x === 'string' && !!x);

export async function switchInvestors(_: FormState, fd: FormData): Promise<FormState> {
  const on = str(fd, 'enabled') === 'yes';
  const res = await attempt(() => api('/settings', { method: 'PATCH', body: { investors: { enabled: on } } }), on ? 'On. New launches, price changes and resales now make drafts for investors they fit.' : 'Off. No new drafts are made.');
  revalidatePath('/investors');
  return res;
}

export async function saveInvestor(_: FormState, fd: FormData): Promise<FormState> {
  const existing = str(fd, 'id');
  const leadId = str(fd, 'leadId');
  const body = {
    budgetMin: num(fd, 'budgetMin') ?? null, budgetMax: num(fd, 'budgetMax') ?? null, targetYield: num(fd, 'targetYield') ?? null, areas: many(fd, 'areas'), types: many(fd, 'types'),
    minBeds: num(fd, 'minBeds') ?? null, maxBeds: num(fd, 'maxBeds') ?? null, stage: str(fd, 'stage') ?? 'any', holdYears: num(fd, 'holdYears') ?? null, language: str(fd, 'language') ?? 'en', note: str(fd, 'note') ?? null,
    active: bool(fd, 'active'), alertsOk: bool(fd, 'alertsOk'),
  };
  let made: { id: string } | undefined;
  const res = await attempt(async () => {
    made = await api(existing ? `/investors/${encodeURIComponent(existing)}` : '/investors', { method: existing ? 'PATCH' : 'POST', body: existing ? body : { ...body, leadId } });
  }, 'Saved.');
  if (res.error) return res;
  revalidatePath('/investors');
  if (!existing) redirect(`/investors/${made!.id}`);
  revalidatePath(`/investors/${existing}`);
  return res;
}

export async function draftReport(_: FormState, fd: FormData): Promise<FormState> {
  const picks = many(fd, 'home');
  const of = (kind: string) => picks.filter((p) => p.startsWith(`${kind}:`)).map((p) => p.slice(kind.length + 1));
  if (!picks.length) return { error: 'Tick the homes to compare first.' };
  if (picks.length > 6) return { error: 'Tick up to 6 homes.' };
  let made: { id: string } | undefined;
  const res = await attempt(async () => {
    made = await api(`/investors/${id(fd)}/reports`, { method: 'POST', body: { listings: of('listing'), units: of('unit') }, timeoutMs: 60_000 });
  });
  if (res.error) return res;
  redirect(`/investors/reports/${made!.id}`);
}

export async function editReport(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/investors/reports/${id(fd)}`, { method: 'PATCH', body: { text: str(fd, 'text') } }), 'Saved. It hasn’t gone out yet.');
  revalidatePath(`/investors/reports/${str(fd, 'id')}`);
  return res;
}

export async function decideReport(_: FormState, fd: FormData): Promise<FormState> {
  const what = str(fd, 'what');
  const done = { email: 'Sent by email.', self: 'Marked as sent by you.', no: 'Closed. Nothing was sent.' }[what ?? ''];
  if (!done) return { error: 'Pick what to do.' };
  const res = await attempt(() => api(`/investors/reports/${id(fd)}/decision`, { method: 'POST', body: what === 'no' ? { approve: false } : { approve: true, via: what }, timeoutMs: 60_000 }), done);
  revalidatePath(`/investors/reports/${str(fd, 'id')}`);
  revalidatePath('/investors');
  return res;
}

export async function addFigure(_: FormState, fd: FormData): Promise<FormState> {
  const place = str(fd, 'place') ?? '';
  const res = await attempt(() => api('/market-figures', {
    method: 'POST',
    body: {
      kind: str(fd, 'kind'), ...(place.startsWith('project:') ? { projectId: place.slice(8) } : { areaId: place.slice(5) || undefined }), building: str(fd, 'building'), propertyType: str(fd, 'propertyType'), bedrooms: num(fd, 'bedrooms'),
      value: num(fd, 'value'), source: str(fd, 'source'), asOf: str(fd, 'asOf'),
    },
  }), 'Added.');
  revalidatePath('/investors/figures');
  return res;
}

export async function removeFigure(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/market-figures/${id(fd)}`, { method: 'DELETE' }), 'Removed.');
  revalidatePath('/investors/figures');
  return res;
}
