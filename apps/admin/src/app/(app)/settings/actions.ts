'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt, bool, num, str, type FormState } from '@/lib/actions';

export async function saveSettings(_: FormState, fd: FormData): Promise<FormState> {
  const patch = {
    assignment: { useListingAgent: bool(fd, 'useListingAgent'), useAreaTeam: bool(fd, 'useAreaTeam'), fallback: str(fd, 'fallback') },
    noResponse: { enabled: bool(fd, 'nrEnabled'), minutes: num(fd, 'nrMinutes'), action: str(fd, 'nrAction'), maxEscalations: num(fd, 'nrMax') },
    pool: { dailyClaimCap: num(fd, 'dailyClaimCap'), returnAfterHours: num(fd, 'returnAfterHours') },
    duplicates: { strategy: str(fd, 'dupStrategy'), matchWindowDays: num(fd, 'matchWindowDays') },
    agentExit: { onTerminate: str(fd, 'onTerminate'), onLeave: str(fd, 'onLeave'), pauseAssignmentsOnLeave: bool(fd, 'pauseOnLeave') },
    listings: { requireApproval: bool(fd, 'requireApproval') },
    commission: { defaultAgentSharePercent: num(fd, 'agentShare') },
    integrations: { whatsappTracking: bool(fd, 'whatsappTracking'), callTracking: bool(fd, 'callTracking') },
  };
  const res = await attempt(() => api('/settings', { method: 'PATCH', body: patch }), 'Settings saved. They apply to the next lead that comes in.');
  revalidatePath('/settings');
  return res;
}

export async function saveStage(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id');
  const body = { name: str(fd, 'name'), category: str(fd, 'category'), position: num(fd, 'position') };
  const res = await attempt(() => api(id ? `/lead-stages/${id}` : '/lead-stages', { method: id ? 'PATCH' : 'POST', body }), 'Stage saved.');
  revalidatePath('/settings');
  return res;
}

export async function removeStage(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/lead-stages/${str(fd, 'id')}`, { method: 'DELETE' }), 'Stage removed. If leads were using it, it was archived instead.');
  revalidatePath('/settings');
  return res;
}
