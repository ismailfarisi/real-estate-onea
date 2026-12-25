'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, bool, num, str, type FormState } from '@/lib/actions';
import { tableFrom } from '@/lib/price-list';

const id = (fd: FormData, key = 'id') => encodeURIComponent(str(fd, key) ?? '');

export async function saveSource(_: FormState, fd: FormData): Promise<FormState> {
  const existing = str(fd, 'id');
  const provider = str(fd, 'provider');
  const body = {
    name: str(fd, 'name'), developer: str(fd, 'developer') ?? '', projectId: str(fd, 'projectId') ?? null, areaId: str(fd, 'areaId') ?? null, provider,
    ...(provider !== 'upload' ? { feedUrl: str(fd, 'feedUrl'), feedToken: str(fd, 'feedToken'), everyHours: num(fd, 'everyHours') } : {}),
    fullList: bool(fd, 'fullList'), staleAfterDays: num(fd, 'staleAfterDays'), showOnSite: bool(fd, 'showOnSite'), active: bool(fd, 'active'),
  };
  const res = await attempt(() => api(existing ? `/inventory/sources/${encodeURIComponent(existing)}` : '/inventory/sources', { method: existing ? 'PATCH' : 'POST', body }), 'Saved.');
  revalidatePath('/inventory');
  if (!res.error && !existing) redirect('/inventory');
  return res;
}

export async function uploadList(_: FormState, fd: FormData): Promise<FormState> {
  const file = fd.get('file');
  if (!(file instanceof File) || !file.size) return { error: 'Choose the price list first.' };
  let table: string[][];
  try {
    table = await tableFrom(file, str(fd, 'sheet'));
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (table.length > 6000) return { error: `That list has ${table.length.toLocaleString('en-AE')} rows. The most is 5,000 units.` };
  let out: { id: string; state: string } | undefined;
  const res = await attempt(async () => {
    out = await api(`/inventory/sources/${id(fd, 'sourceId')}/lists`, { method: 'POST', body: { table, fileName: file.name.slice(0, 200) }, timeoutMs: 60_000 });
  });
  revalidatePath('/inventory');
  if (res.error) return res;
  redirect(`/inventory/lists/${out!.id}`);
}

export async function checkFeed(_: FormState, fd: FormData): Promise<FormState> {
  let out: { id: string; state: string; units: number } | undefined;
  const res = await attempt(async () => {
    out = await api(`/inventory/sources/${id(fd)}/check`, { method: 'POST', timeoutMs: 60_000 });
  });
  revalidatePath('/inventory');
  if (res.error) return res;
  if (out!.state === 'waiting') redirect(`/inventory/lists/${out!.id}`);
  return { ok: `Read ${out!.units} units. Nothing has changed.` };
}

export async function decideList(_: FormState, fd: FormData): Promise<FormState> {
  const approve = str(fd, 'decision') !== 'no';
  const changes = fd.getAll('change').filter((x): x is string => typeof x === 'string');
  if (approve && !changes.length) return { error: 'Tick at least one change, or turn the list down.' };
  let out = { applied: 0, skipped: 0, conflicts: 0 };
  const res = await attempt(async () => {
    out = await api(`/inventory/lists/${id(fd)}/decision`, { method: 'POST', body: { approve, ...(approve ? { changes } : {}) }, timeoutMs: 60_000 });
  });
  revalidatePath('/inventory');
  revalidatePath(`/inventory/lists/${str(fd, 'id')}`);
  if (res.error) return res;
  if (!approve) return { ok: 'Turned down. Nothing was changed.' };
  return { ok: `${out.applied} ${out.applied === 1 ? 'change' : 'changes'} made.${out.skipped ? ` ${out.skipped} left out.` : ''}${out.conflicts ? ` ${out.conflicts} not made, because the unit had changed since.` : ''}` };
}

export async function setUnit(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/inventory/units/${id(fd)}`, { method: 'PATCH', body: { price: num(fd, 'price'), state: str(fd, 'state') } }), 'Saved, with today as the date it was checked.');
  revalidatePath('/inventory');
  revalidatePath(`/inventory/units/${str(fd, 'id')}`);
  return res;
}

export async function listUnit(_: FormState, fd: FormData): Promise<FormState> {
  let out: { id: string } | undefined;
  const res = await attempt(async () => {
    out = await api(`/inventory/units/${id(fd)}/listing`, { method: 'POST', body: { agentId: str(fd, 'agentId') } });
  });
  if (res.error) return res;
  redirect(`/listings/${out!.id}`);
}

export async function confirmListing(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/listings/${id(fd)}/confirm`, { method: 'POST' }), 'Marked as still available.');
  revalidatePath('/inventory/checks');
  revalidatePath(`/listings/${str(fd, 'id')}`);
  return res;
}
