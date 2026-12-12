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
