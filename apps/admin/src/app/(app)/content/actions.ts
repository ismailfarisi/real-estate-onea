'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, num, str, type FormState } from '@/lib/actions';

export async function saveSite(_: FormState, fd: FormData): Promise<FormState> {
  const profile = Object.fromEntries(['tagline', 'phone', 'whatsapp', 'email', 'address', 'reraOrn'].map((k) => [k, str(fd, k) ?? '']));
  const res = await attempt(() => api('/cms/site', { method: 'PATCH', body: { name: str(fd, 'name'), profile } }), 'Website details saved.');
  revalidatePath('/content');
  return res;
}

export async function saveEntry(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id');
  let newId = '';
  let data: Record<string, unknown> | undefined;
  try {
    data = str(fd, 'data') ? JSON.parse(str(fd, 'data')!) : undefined;
  } catch {
    return { error: 'Extra fields must be valid JSON, for example {"ctaLabel": "Browse homes"}.' };
  }
  const body = {
    type: str(fd, 'type'), title: str(fd, 'title'), slug: str(fd, 'slug'), excerpt: str(fd, 'excerpt'), body: str(fd, 'body') ?? '', coverImage: str(fd, 'coverImage'),
    status: str(fd, 'status'), position: num(fd, 'position'), data, seo: { title: str(fd, 'seoTitle'), description: str(fd, 'seoDescription') },
  };
  const res = await attempt(async () => {
    const r = await api<{ id: string }>(id ? `/cms/entries/${id}` : '/cms/entries', { method: id ? 'PATCH' : 'POST', body });
    newId = r.id;
  }, 'Saved.');
  revalidatePath('/content');
  if (res.error || id) return res;
  redirect(`/content/${newId}`);
}

export async function deleteEntry(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/cms/entries/${str(fd, 'id')}`, { method: 'DELETE' }));
  if (res.error) return res;
  redirect('/content');
}
