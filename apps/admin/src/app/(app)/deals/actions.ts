'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt, num, str, type FormState } from '@/lib/actions';

export async function createDeal(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(
    () => api('/deals', { method: 'POST', body: { leadId: str(fd, 'leadId'), purpose: str(fd, 'purpose'), value: num(fd, 'value'), commissionTotal: num(fd, 'commissionTotal') } }),
    'Deal recorded and the lead marked as won.',
  );
  revalidatePath('/deals');
  return res;
}

export async function updateDeal(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/deals/${str(fd, 'id')}`, { method: 'PATCH', body: { status: str(fd, 'status') } }), 'Deal updated.');
  revalidatePath('/deals');
  return res;
}

export async function saveSplits(_: FormState, fd: FormData): Promise<FormState> {
  const splits = [0, 1, 2]
    .map((i) => ({ agentId: str(fd, `agent${i}`), sharePercent: num(fd, `share${i}`), agentRatePercent: num(fd, `rate${i}`) }))
    .filter((s) => s.agentId && s.sharePercent);
  const total = splits.reduce((t, s) => t + (s.sharePercent ?? 0), 0);
  if (Math.abs(total - 100) > 0.001) return { error: `The shares add up to ${total}%. They need to add up to 100%.` };
  const res = await attempt(() => api(`/deals/${str(fd, 'id')}/splits`, { method: 'PUT', body: { splits } }), 'Commission split saved.');
  revalidatePath('/deals');
  return res;
}

export async function setPayout(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/deals/splits/${str(fd, 'splitId')}/payout`, { method: 'PATCH', body: { status: str(fd, 'status') } }));
  revalidatePath('/deals');
  return res;
}

/** Dates typed in the form are Dubai days; keep them at noon Dubai time so they never slip a day. */
const dubaiNoon = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T08:00:00.000Z` : undefined);

export async function editDeal(_: FormState, fd: FormData): Promise<FormState> {
  const agreement = {
    type: str(fd, 'agreement.type'), signedAt: dubaiNoon(str(fd, 'agreement.signedAt')), documentUrl: str(fd, 'agreement.documentUrl'), notes: str(fd, 'agreement.notes'),
  };
  const res = await attempt(
    () =>
      api(`/deals/${str(fd, 'id')}`, {
        method: 'PATCH',
        body: { value: num(fd, 'value'), commissionTotal: num(fd, 'commissionTotal'), expectedCloseAt: dubaiNoon(str(fd, 'expectedCloseAt')), agreement },
      }),
    'Deal details saved.',
  );
  revalidatePath('/deals');
  return res;
}
