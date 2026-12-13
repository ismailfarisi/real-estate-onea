import type { Metadata } from 'next';
import { ActionForm, Submit } from '@/components/forms';
import { PasswordInput } from '@/components/password-input';
import { Field } from '@/components/ui';
import { signIn } from './actions';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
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
          <Field label="Brokerage" hint="The short name your admin gave you, for example demo.">
            <input name="tenant" defaultValue={process.env.TENANT_SLUG ?? ''} autoComplete="organization" required />
          </Field>
          <Field label="Email">
            <input name="email" type="email" autoComplete="username" required />
          </Field>
          <Field label="Password">
            <PasswordInput label="Password" name="password" autoComplete="current-password" required />
          </Field>
          <Submit>Sign in</Submit>
        </ActionForm>
      </section>
    </main>
  );
}
