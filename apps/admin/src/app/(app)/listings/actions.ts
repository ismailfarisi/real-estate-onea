'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, bool, lines, list, num, str, type FormState } from '@/lib/actions';

function body(fd: FormData) {
  const contract = { type: str(fd, 'contract.type'), expiresAt: str(fd, 'contract.expiresAt'), ownerName: str(fd, 'contract.ownerName'), exclusive: bool(fd, 'contract.exclusive') };
  return {
    title: str(fd, 'title'), description: str(fd, 'description'), purpose: str(fd, 'purpose'), propertyType: str(fd, 'propertyType'),
    price: num(fd, 'price'), rentFrequency: str(fd, 'rentFrequency'), bedrooms: num(fd, 'bedrooms'), bathrooms: num(fd, 'bathrooms'), sizeSqft: num(fd, 'sizeSqft'),
    areaId: str(fd, 'areaId'), community: str(fd, 'community'), building: str(fd, 'building'), furnished: str(fd, 'furnished'), completionStatus: str(fd, 'completionStatus'),
    developer: str(fd, 'developer'), handoverDate: str(fd, 'handoverDate'), amenities: list(fd, 'amenities'), images: lines(fd, 'images'), floorPlans: lines(fd, 'floorPlans'), videoUrl: str(fd, 'videoUrl') ?? null, tourUrl: str(fd, 'tourUrl') ?? null,
    latitude: num(fd, 'latitude'), longitude: num(fd, 'longitude'), permitNumber: str(fd, 'permitNumber'),
    agentId: str(fd, 'agentId'), featured: bool(fd, 'featured'),
    portals: { propertyFinder: bool(fd, 'portals.propertyFinder'), bayut: bool(fd, 'portals.bayut'), dubizzle: bool(fd, 'portals.dubizzle') },
    // Only send contract details when someone filled them in (agents may not see this section).
    ...(fd.has('contract.type') ? { contract } : {}),
  };
}

export async function createListing(_: FormState, fd: FormData): Promise<FormState> {
  let id = '';
  const res = await attempt(async () => {
    id = (await api<{ id: string }>('/listings', { method: 'POST', body: body(fd) })).id;
  });
  if (res.error) return res;
  redirect(`/listings/${id}`);
}

export async function saveListing(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id')!;
  const res = await attempt(() => api(`/listings/${id}`, { method: 'PATCH', body: body(fd) }), 'Saved.');
  revalidatePath(`/listings/${id}`);
  return res;
}

async function transition(fd: FormData, step: 'submit' | 'approve' | 'reject' | 'archive', ok: string, extra?: object): Promise<FormState> {
  const id = str(fd, 'id')!;
  const res = await attempt(() => api(`/listings/${id}/${step}`, { method: 'POST', body: extra }), ok);
  revalidatePath(`/listings/${id}`);
  revalidatePath('/listings');
  return res;
}

export async function submitListing(_: FormState, fd: FormData) {
  return transition(fd, 'submit', 'Sent for approval.');
}
export async function approveListing(_: FormState, fd: FormData) {
  return transition(fd, 'approve', 'Approved. It’s live on the website and in the portal feeds you ticked.');
}
export async function rejectListing(_: FormState, fd: FormData) {
  return transition(fd, 'reject', 'Sent back to the agent.', { reason: str(fd, 'reason') });
}
export async function archiveListing(_: FormState, fd: FormData) {
  return transition(fd, 'archive', 'Archived. It’s off the website and the feeds.');
}

export async function restoreListing(_: FormState, fd: FormData) {
  const id = str(fd, 'id')!;
  const res = await attempt(() => api(`/listings/${id}/restore`, { method: 'POST' }), 'Restored as a draft. Edit it and send it for approval when it’s ready.');
  revalidatePath(`/listings/${id}`);
  revalidatePath('/listings');
  return res;
}

export async function duplicateListing(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id')!;
  let copy = '';
  const res = await attempt(async () => {
    copy = (await api<{ id: string }>(`/listings/${id}/duplicate`, { method: 'POST' })).id;
  });
  if (res.error) return res;
  revalidatePath('/listings');
  redirect(`/listings/${copy}`);
}

export async function deleteListing(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id')!;
  const res = await attempt(() => api(`/listings/${id}`, { method: 'DELETE' }));
  if (res.error) return res;
  revalidatePath('/listings');
  redirect('/listings');
}

export type BulkListingAction = 'approve' | 'submit' | 'archive' | 'restore' | 'reassign' | 'feature' | 'unfeature' | 'portals';
export interface BulkListingInput { ids: string[]; action: BulkListingAction; agentId?: string; portals?: { propertyFinder: boolean; bayut: boolean; dubizzle: boolean } }

const DONE: Record<BulkListingAction, string> = {
  approve: 'approved', submit: 'sent for approval', archive: 'archived', restore: 'restored as drafts', reassign: 'moved to the new agent',
  feature: 'featured', unfeature: 'no longer featured', portals: 'updated for the portals',
};

export async function bulkListings(input: BulkListingInput): Promise<FormState & { failed?: { reference?: string; reason: string }[] }> {
  if (!input || !Array.isArray(input.ids) || input.ids.length === 0) return { error: 'Pick at least one listing.' };
  if (!(input.action in DONE)) return { error: 'Pick what to do.' };
  let out: { done: number; failed: { reference?: string; reason: string }[] } = { done: 0, failed: [] };
  const res = await attempt(async () => {
    out = await api('/listings/bulk', { method: 'POST', body: { ids: input.ids, action: input.action, agentId: input.agentId || undefined, portals: input.action === 'portals' ? input.portals : undefined } });
  });
  revalidatePath('/listings');
  if (res.error) return res;
  const ok = `${out.done} ${out.done === 1 ? 'listing' : 'listings'} ${DONE[input.action]}.`;
  return out.failed.length ? { ok, failed: out.failed } : { ok };
}
