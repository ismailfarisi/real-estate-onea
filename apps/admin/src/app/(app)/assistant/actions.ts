'use server';

import { revalidatePath } from 'next/cache';
import { api } from '@/lib/api';
import { attempt, bool, list, num, str, type FormState } from '@/lib/actions';

const hours = (fd: FormData, k: string) => list(fd, k).map((v) => (/^\d+$/.test(v) ? Number(v) : v)) as number[];

export async function saveAssistant(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api('/settings', {
    method: 'PATCH',
    body: {
      assistant: { enabled: bool(fd, 'enabled'), searchBox: bool(fd, 'searchBox'), name: str(fd, 'name'), mode: str(fd, 'mode'), model: str(fd, 'model') ?? '', monthlyBudgetUsd: num(fd, 'monthlyBudgetUsd'), maxMessages: num(fd, 'maxMessages'), followUpHours: hours(fd, 'followUpHours'), handoverUserId: str(fd, 'handoverUserId') ?? '' },
      viewings: { days: fd.getAll('days').map(Number), from: str(fd, 'from'), to: str(fd, 'to'), slotMinutes: num(fd, 'slotMinutes'), noticeHours: num(fd, 'noticeHours'), confirm: str(fd, 'confirm'), reminderHours: hours(fd, 'reminderHours') },
      voice: { enabled: bool(fd, 'voiceOn'), maxMinutes: num(fd, 'maxMinutes'), dailyMinutes: num(fd, 'dailyMinutes'), phone: { enabled: bool(fd, 'phoneOn'), approval: str(fd, 'approval') ?? '', number: str(fd, 'number') ?? '', from: str(fd, 'phoneFrom'), to: str(fd, 'phoneTo') } },
      whatsapp: { enabled: bool(fd, 'whatsappOn'), phoneNumberId: str(fd, 'phoneNumberId') ?? '' },
    },
  }), 'Saved. The website follows within a minute.');
  revalidatePath('/assistant');
  return res;
}
