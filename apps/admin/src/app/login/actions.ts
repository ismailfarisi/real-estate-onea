'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, TOKEN_COOKIE, api, login, publicApi, tokenCookie } from '@/lib/api';
import type { FormState } from '@/lib/actions';

/** The visitor's own address and browser, passed on so limits and the sign-ins list are per person. */
async function client() {
  const h = await headers();
  return { forwardedFor: h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? undefined, userAgent: h.get('user-agent') ?? undefined };
}

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const tenant = String(fd.get('tenant') ?? '').trim();
  const email = String(fd.get('email') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  if (!tenant || !email || !password) return { error: 'Enter your brokerage, email and password.' };
  let mustChange = false;
  try {
    const { token, user } = await login(tenant, email, password, await client());
    mustChange = user.mustChangePassword;
    const jar = await cookies();
    jar.set('re_org', user.tenantName, { sameSite: 'lax', path: '/', maxAge: 60 * 60 * 12 });
    jar.set(TOKEN_COOKIE, token, tokenCookie);
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.status === 401) return { error: 'That email and password don’t match an active account.' };
      // Locked after too many wrong passwords, or too many tries from this address.
      if (e.status === 429) return { error: e.message.startsWith('Too many wrong') ? e.message : 'Too many sign-in attempts. Wait a minute and try again.' };
      return { error: e.message };
    }
    return { error: 'The server could not be reached. Is the API running?' };
  }
  redirect(mustChange ? '/account?required=1' : '/');
}

/** Ends this sign-in on the server too, so the token can't be used again even if it was copied. */
export async function signOut() {
  await api('/auth/logout', { method: 'POST', timeoutMs: 5000 }).catch(() => undefined);
  (await cookies()).delete(TOKEN_COOKIE);
  redirect('/login');
}

export async function forgotPassword(_: FormState, fd: FormData): Promise<FormState> {
  const tenant = String(fd.get('tenant') ?? '').trim();
  const email = String(fd.get('email') ?? '').trim();
  if (!tenant || !email) return { error: 'Enter your brokerage and email.' };
  try {
    await publicApi('/auth/forgot-password', { method: 'POST', body: { tenant, email }, ...(await client()) });
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) return { error: 'Too many requests. Wait a minute and try again.' };
    if (e instanceof ApiError && e.status === 400) return { error: 'Check the brokerage and email, then try again.', fields: e.fields };
    return { error: 'The server could not be reached. Try again in a minute.' };
  }
  return { ok: 'If that account exists, a link to reset its password is on its way. It works once and only for a short time. Check your spam folder if you don’t see it.' };
}

export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get('token') ?? '');
  const password = String(fd.get('password') ?? '');
  const confirm = String(fd.get('confirm') ?? '');
  const invite = fd.get('invite') === '1';
  if (password !== confirm) return { error: 'The two passwords don’t match.', fields: { confirm: 'Doesn’t match the password above' } };
  let done: { tenant: string; email: string };
  try {
    done = await publicApi<{ tenant: string; email: string }>('/auth/reset-password', { method: 'POST', body: { token, password }, ...(await client()) });
  } catch (e) {
    if (e instanceof ApiError) return { error: e.message, fields: e.fields };
    return { error: 'The server could not be reached. Try again in a minute.' };
  }
  const q = new URLSearchParams({ tenant: done.tenant, email: done.email, [invite ? 'welcome' : 'reset']: '1' });
  redirect(`/login?${q}`);
}
