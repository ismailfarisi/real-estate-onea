'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isExtraLang, TRANSLATABLE, type TranslatableEntity } from '@re/shared';
import { api } from '@/lib/api';
import { attempt, bool, str, type FormState } from '@/lib/actions';

function target(fd: FormData) {
  const [lang, entity, id] = ['lang', 'entity', 'id'].map((k) => str(fd, k) ?? '');
  if (!isExtraLang(lang) || !Object.hasOwn(TRANSLATABLE, entity) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  return { lang, entity: entity as TranslatableEntity, path: `/translations/${lang}/${entity}/${id}` };
}

export async function saveTranslation(_: FormState, fd: FormData): Promise<FormState> {
  const t = target(fd);
  if (!t) return { error: 'This page is out of date. Reload it and try again.' };
  const fields = Object.fromEntries(Object.keys(TRANSLATABLE[t.entity].fields).flatMap((k) => { const v = str(fd, k); return v ? [[k, v]] : []; }));
  const checked = bool(fd, 'checked');
  const res = await attempt(() => api(t.path, { method: 'PUT', body: { fields, checked } }), checked ? 'Saved and marked as checked.' : 'Saved. It still needs a speaker’s check.');
  revalidatePath('/content/translations', 'layout');
  return res;
}

export async function removeTranslation(_: FormState, fd: FormData): Promise<FormState> {
  const t = target(fd);
  if (!t) return { error: 'This page is out of date. Reload it and try again.' };
  const res = await attempt(() => api(t.path, { method: 'DELETE' }));
  if (res.error) return res;
  redirect(t.entity === 'tenant' ? '/content' : `/content/translations?lang=${t.lang}&entity=${t.entity}`);
}
