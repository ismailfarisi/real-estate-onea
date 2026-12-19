import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, Submit } from '@/components/forms';
import { PasswordInput } from '@/components/password-input';
import { Field } from '@/components/ui';
import { publicApi } from '@/lib/api';
import { LIMITS } from '@re/shared';
import { resetPassword } from '../login/actions';

export const metadata: Metadata = { title: 'Choose a password', robots: { index: false, follow: false }, referrer: 'no-referrer' };

type Check = { valid: false } | { valid: true; purpose: 'reset' | 'invite'; name: string; email: string; tenant: string; tenantName: string };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; invite?: string }> }) {
  const { token = '', invite } = await searchParams;
  const check = await publicApi<Check>('/auth/reset-password', { query: { token: String(token).slice(0, 200) } }).catch(() => null);
  const welcome = check?.valid ? check.purpose === 'invite' : invite === '1';
  return (
    <main className="login">
      <section className="login-art" aria-hidden="true">
        <h2>{welcome ? 'Welcome aboard.' : 'Choose a new password.'}</h2>
        <p>Use at least {LIMITS.password.min} characters with a letter and a digit. A short sentence is easy to remember and hard to guess.</p>
      </section>
      <section className="login-form">
        {check === null ? (
          <div className="form">
            <h1 style={{ fontSize: 'var(--text-xl)' }}>Something went wrong</h1>
            <p className="notice error">The server could not be reached. Refresh this page in a minute.</p>
          </div>
        ) : !check.valid ? (
          <div className="form">
            <h1 style={{ fontSize: 'var(--text-xl)' }}>This link has run out</h1>
            <p>Links work once and only for a short time. {welcome ? 'Ask your admin to send a new invitation.' : 'Ask for a new one and use the newest email.'}</p>
            {welcome ? null : <Link className="btn primary" href="/forgot-password">Email me a new link</Link>}
            <p style={{ fontSize: 'var(--text-sm)' }}><Link href="/login">Back to sign in</Link></p>
          </div>
        ) : (
          <ActionForm action={resetPassword}>
            <h1 style={{ fontSize: 'var(--text-xl)' }}>{welcome ? `Set your password, ${check.name.split(' ')[0]}` : 'Choose a new password'}</h1>
            <p style={{ color: 'var(--ink-2)' }}>
              For {check.email} at {check.tenantName}.{welcome ? '' : ' Saving it signs you out on every other device.'}
            </p>
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="invite" value={welcome ? '1' : '0'} />
            {/* Lets password managers save the new password under the right account. */}
            <input type="email" name="username" value={check.email} autoComplete="username" readOnly hidden />
            <Field label="New password" name="password">
              <PasswordInput label="New password" name="password" autoComplete="new-password" minLength={LIMITS.password.min} required />
            </Field>
            <Field label="Type it again" name="confirm">
              <PasswordInput label="Type it again" name="confirm" autoComplete="new-password" required />
            </Field>
            <Submit>{welcome ? 'Set my password' : 'Save new password'}</Submit>
          </ActionForm>
        )}
      </section>
    </main>
  );
}
