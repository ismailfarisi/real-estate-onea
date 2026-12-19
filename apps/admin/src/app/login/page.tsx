import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, Submit } from '@/components/forms';
import { PasswordInput } from '@/components/password-input';
import { Field } from '@/components/ui';
import { signIn } from './actions';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false, follow: false } };

type Search = { expired?: string; reset?: string; welcome?: string; tenant?: string; email?: string };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { expired, reset, welcome, tenant, email } = await searchParams;
  const clean = (v: string | undefined, max: number) => (typeof v === 'string' ? v.slice(0, max) : undefined);
  return (
    <main className="login">
      <section className="login-art" aria-hidden="true">
        <h2>Every lead answered, every listing accounted for.</h2>
        <p>Leads, listings, deals and the website for your brokerage, in one place.</p>
      </section>
      <section className="login-form">
        <ActionForm action={signIn}>
          <h1 style={{ fontSize: 'var(--text-xl)' }}>Sign in</h1>
          {expired ? <p className="notice info">Your session ended. Sign in again to carry on.</p> : null}
          {reset ? <p className="notice ok">Your new password is saved. Sign in with it.</p> : null}
          {welcome ? <p className="notice ok">Your password is set. Sign in to get started.</p> : null}
          <Field label="Brokerage" hint="The short name your admin gave you, for example demo.">
            <input name="tenant" defaultValue={clean(tenant, 80) ?? process.env.TENANT_SLUG ?? ''} autoComplete="organization" required />
          </Field>
          <Field label="Email">
            <input name="email" type="email" defaultValue={clean(email, 200)} autoComplete="username" required />
          </Field>
          <Field label="Password">
            <PasswordInput label="Password" name="password" autoComplete="current-password" required />
          </Field>
          <Submit>Sign in</Submit>
          <p style={{ fontSize: 'var(--text-sm)' }}>
            <Link href="/forgot-password">Forgot your password?</Link>
          </p>
        </ActionForm>
      </section>
    </main>
  );
}
