'use server';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ApiError, TOKEN_COOKIE, login } from '@/lib/api';
import type { FormState } from '@/lib/actions';

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const tenant = String(fd.get('tenant') ?? '').trim();
  const email = String(fd.get('email') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  if (!tenant || !email || !password) return { error: 'Enter your brokerage, email and password.' };
  try {
    const h = await headers();
    const forwarded = h.get('x-forwarded-for') ?? h.get('x-real-ip') ?? undefined;
    const { token, user } = await login(tenant, email, password, forwarded);
    const jar = await cookies();
    jar.set('re_org', user.tenantName, { sameSite: 'lax', path: '/', maxAge: 60 * 60 * 12 });
    jar.set(TOKEN_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 12,
    });
  } catch (e) {
    if (e instanceof ApiError) return { error: e.status === 401 ? 'That email and password don’t match an active account.' : e.message };
    return { error: 'The server could not be reached. Is the API running?' };
  }
  redirect('/');
}

export async function signOut() {
  (await cookies()).delete(TOKEN_COOKIE);
  redirect('/login');
}
