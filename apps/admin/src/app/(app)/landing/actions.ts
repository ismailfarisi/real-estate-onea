'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { api } from '@/lib/api';
import { attempt, str, type FormState } from '@/lib/actions';

const done = (res: FormState, id?: string) => {
  revalidatePath('/landing');
  if (id) revalidatePath(`/landing/${id}`);
  return res;
};

export async function createLandingPage(_: FormState, fd: FormData): Promise<FormState> {
  let id = '';
  const res = await attempt(async () => {
    const r = await api<{ id: string }>('/landing-pages', { method: 'POST', body: { name: str(fd, 'name'), copyFrom: str(fd, 'copyFrom'), template: str(fd, 'template'), projectId: str(fd, 'projectId') } });
    id = r.id;
  });
  if (res.error) return res;
  revalidatePath('/landing');
  redirect(`/landing/${id}`);
}

/** Saves the editor's whole page (sent as one JSON field) to the draft. */
export async function saveLandingPage(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id')!;
  let payload: { name?: string; slug?: string; content?: unknown };
  try {
    payload = JSON.parse(str(fd, 'payload') ?? '{}');
  } catch {
    return { error: 'The page couldn’t be read. Reload and try again.' };
  }
  return done(await attempt(() => api(`/landing-pages/${id}`, { method: 'PATCH', body: { name: payload.name, slug: payload.slug, content: payload.content } }), 'Saved. Visitors see the change once you publish.'), id);
}

/** A fresh 30-minute token for the editor's live preview. */
export async function landingPreviewToken(id: string): Promise<{ token: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return api<{ token: string }>(`/landing-pages/${id}/preview-token`, { method: 'POST' }).catch(() => null);
}

/** Publishes the saved draft, or goes back to the live version, for the editor (which shows the answer itself). */
export async function publishLandingPage(id: string): Promise<FormState> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: 'Unknown page' };
  return done(await attempt(() => api(`/landing-pages/${id}/publish`, { method: 'POST' }), 'Published. The page is live on its domains within a minute.'), id);
}
export async function discardLandingPage(id: string): Promise<FormState> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: 'Unknown page' };
  return done(await attempt(() => api(`/landing-pages/${id}/discard`, { method: 'POST' }), 'Changes thrown away.'), id);
}

export async function landingPageAction(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id')!;
  const act = str(fd, 'act');
  if (act === 'delete') {
    const res = await attempt(() => api(`/landing-pages/${id}`, { method: 'DELETE' }));
    if (res.error) return res;
    revalidatePath('/landing');
    redirect('/landing');
  }
  const messages: Record<string, string> = { unpublish: 'Taken offline.' };
  if (!act || !messages[act]) return { error: 'Unknown action' };
  return done(await attempt(() => api(`/landing-pages/${id}/${act}`, { method: 'POST' }), messages[act]), id);
}

export async function addLandingDomain(_: FormState, fd: FormData): Promise<FormState> {
  const page = str(fd, 'landingPageId');
  return done(await attempt(() => api('/landing-domains', { method: 'POST', body: { hostname: str(fd, 'hostname'), landingPageId: page } }), 'Domain added. Add the DNS record shown, then press Check.'), page);
}

export async function landingDomainAction(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id')!;
  const act = str(fd, 'act');
  const page = str(fd, 'pageId');
  if (act === 'check') {
    let status = '';
    const res = await attempt(async () => {
      status = (await api<{ status: string }>(`/landing-domains/${id}/check`, { method: 'POST' })).status;
    });
    return done(res.error ? res : { ok: status === 'active' ? 'Connected: the domain reaches this system.' : 'Not connected yet. See the note on the domain.' }, page);
  }
  if (act === 'primary') return done(await attempt(() => api(`/landing-domains/${id}`, { method: 'PATCH', body: { primary: true } }), 'This is now the page’s main address.'), page);
  if (act === 'move') {
    const to = str(fd, 'landingPageId') ?? null;
    return done(await attempt(() => api(`/landing-domains/${id}`, { method: 'PATCH', body: { landingPageId: to } }), to ? 'Domain moved.' : 'Domain disconnected from its page.'), page);
  }
  if (act === 'remove') return done(await attempt(() => api(`/landing-domains/${id}`, { method: 'DELETE' }), 'Domain removed.'), page);
  return { error: 'Unknown action' };
}
