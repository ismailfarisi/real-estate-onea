'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt, str, type FormState } from '@/lib/actions';

const done = (r: FormState) => {
  revalidatePath('/people');
  return r;
};

export async function createUser(_: FormState, fd: FormData) {
  return done(
    await attempt(
      () => api('/users', { method: 'POST', body: { name: str(fd, 'name'), email: str(fd, 'email'), role: str(fd, 'role'), password: str(fd, 'password'), phone: str(fd, 'phone'), teamId: str(fd, 'teamId'), brn: str(fd, 'brn') } }),
      'Account created. Share the password with them privately.',
    ),
  );
}

export async function updateUser(_: FormState, fd: FormData) {
  const teamId = str(fd, 'teamId');
  return done(await attempt(() => api(`/users/${str(fd, 'id')}`, { method: 'PATCH', body: { role: str(fd, 'role'), teamId: teamId === 'none' ? null : teamId } }), 'Saved.'));
}

export async function terminateUser(_: FormState, fd: FormData) {
  let summary = '';
  const r = await attempt(async () => {
    const res = await api<{ summary: { leadsMoved: number; listingsMoved: number }; dealsToReview: unknown[] }>(`/users/${str(fd, 'id')}/terminate`, {
      method: 'POST',
      body: { reassignToAgentId: str(fd, 'reassignToAgentId'), strategy: str(fd, 'strategy'), note: str(fd, 'note') },
    });
    summary = `Done. ${res.summary.leadsMoved} open leads and ${res.summary.listingsMoved} listings were handed over.${res.dealsToReview.length ? ` ${res.dealsToReview.length} deals in progress need their commission split reviewed on the Deals page.` : ''}`;
  });
  return done(r.error ? r : { ok: summary });
}

export async function startLeave(_: FormState, fd: FormData) {
  return done(
    await attempt(
      () => api(`/users/${str(fd, 'id')}/leave`, { method: 'POST', body: { startsAt: str(fd, 'startsAt'), endsAt: str(fd, 'endsAt'), strategy: str(fd, 'strategy'), coverAgentId: str(fd, 'coverAgentId') } }),
      'Leave saved.',
    ),
  );
}

export async function moveAllLeads(_: FormState, fd: FormData) {
  let message = '';
  const r = await attempt(async () => {
    const res = await api<{ moved: number }>('/leads/reassign-all', { method: 'POST', body: { fromAgentId: str(fd, 'fromAgentId'), toAgentId: str(fd, 'toAgentId') } });
    message = res.moved === 1 ? '1 open lead moved.' : `${res.moved} open leads moved.`;
  });
  revalidatePath('/leads');
  return done(r.error ? r : { ok: message });
}

export async function endLeave(_: FormState, fd: FormData) {
  return done(await attempt(() => api(`/users/${str(fd, 'id')}/return`, { method: 'POST' }), 'Welcome back recorded. New leads will reach them again.'));
}

export async function saveTeam(_: FormState, fd: FormData) {
  const id = str(fd, 'id');
  const body = { name: str(fd, 'name'), leaderId: str(fd, 'leaderId') ?? null };
  return done(await attempt(() => api(id ? `/teams/${id}` : '/teams', { method: id ? 'PATCH' : 'POST', body }), 'Team saved.'));
}

export async function saveArea(_: FormState, fd: FormData) {
  const id = str(fd, 'id');
  const body = { name: str(fd, 'name'), teamId: str(fd, 'teamId') ?? null };
  return done(await attempt(() => api(id ? `/areas/${id}` : '/areas', { method: id ? 'PATCH' : 'POST', body }), 'Area saved.'));
}
