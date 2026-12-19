import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, Submit } from '@/components/forms';
import { Field } from '@/components/ui';
import { forgotPassword } from '../login/actions';

export const metadata: Metadata = { title: 'Reset your password', robots: { index: false, follow: false } };

export default function ForgotPasswordPage() {
  return (
    <main className="login">
      <section className="login-art" aria-hidden="true">
        <h2>Locked out? It happens.</h2>
        <p>We’ll email you a link to choose a new password.</p>
      </section>
      <section className="login-form">
        <ActionForm action={forgotPassword}>
          <h1 style={{ fontSize: 'var(--text-xl)' }}>Reset your password</h1>
          <p style={{ color: 'var(--ink-2)' }}>Enter the brokerage and email you sign in with. If the account exists, we’ll email it a link that works once.</p>
          <Field label="Brokerage" hint="The short name your admin gave you, for example demo.">
            <input name="tenant" defaultValue={process.env.TENANT_SLUG ?? ''} autoComplete="organization" required />
          </Field>
          <Field label="Email">
            <input name="email" type="email" autoComplete="username" required />
          </Field>
          <Submit>Email me a link</Submit>
          <p style={{ fontSize: 'var(--text-sm)' }}>
            <Link href="/login">Back to sign in</Link>
          </p>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-3)' }}>No email arriving? Your brokerage’s admin can also send you a link from People &amp; teams.</p>
        </ActionForm>
      </section>
    </main>
  );
}
