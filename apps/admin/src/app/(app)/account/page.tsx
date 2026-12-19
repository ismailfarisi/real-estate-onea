import { LIMITS, PHONE_PATTERN, ROLE_LABELS, type Role } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { PasswordInput } from '@/components/password-input';
import { Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { day, when } from '@/lib/format';
import { changeMyPassword, endOtherSessions, endSession, saveMyProfile } from './actions';

export const metadata = { title: 'Your account' };

interface Me {
  user: { id: string; name: string; email: string; phone: string | null; role: Role; tenantName: string; passwordChangedAt: string | null; lastLoginAt: string | null; mustChangePassword: boolean };
}
interface Session { id: string; createdAt: string; lastSeenAt: string; ip: string | null; userAgent: string | null; current: boolean }

/** "Chrome on Windows" from a browser's user agent, enough to tell sign-ins apart. */
function device(ua: string | null) {
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /node|undici/i.test(ua) ? 'An app' : 'A browser';
  const os = /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ required?: string }> }) {
  const { required } = await searchParams;
  const me = await api<Me>('/auth/me');
  const mustChange = me.user.mustChangePassword;
  // Nothing but the password form until they have chosen their own.
  const sessions = mustChange ? [] : await api<Session[]>('/auth/sessions');
  const others = sessions.filter((s) => !s.current).length;

  return (
    <>
      <PageHead title="Your account" intro={`${me.user.email} · ${ROLE_LABELS[me.user.role]} at ${me.user.tenantName}`} />

      {mustChange || required ? (
        <p className="notice info" role="status">Your password was set by an admin. Choose your own to carry on; nobody else will know it.</p>
      ) : null}

      <div className="split section">
        <section className="panel">
          <h2>Password</h2>
          <p className="sub">{me.user.passwordChangedAt ? `Last changed ${day(me.user.passwordChangedAt)}.` : 'Choose one only you know.'} Changing it signs you out on your other devices.</p>
          <ActionForm action={changeMyPassword} className="form">
            <input type="hidden" name="required" value={mustChange ? '1' : '0'} />
            <input type="email" name="username" value={me.user.email} autoComplete="username" readOnly hidden />
            <Field label="Current password" name="currentPassword">
              <PasswordInput label="Current password" name="currentPassword" autoComplete="current-password" required />
            </Field>
            <Field label="New password" hint={`At least ${LIMITS.password.min} characters with a letter and a digit. Not your name or email.`} name="newPassword">
              <PasswordInput label="New password" name="newPassword" autoComplete="new-password" minLength={LIMITS.password.min} maxLength={LIMITS.password.max} required />
            </Field>
            <Field label="Type the new password again" name="confirm">
              <PasswordInput label="Type the new password again" name="confirm" autoComplete="new-password" required />
            </Field>
            <div><Submit>Change password</Submit></div>
          </ActionForm>
        </section>

        {mustChange ? null : (
          <section className="panel">
            <h2>Your details</h2>
            <ActionForm action={saveMyProfile} className="form">
              <Field label="Name"><input name="name" defaultValue={me.user.name} required maxLength={LIMITS.personName} /></Field>
              <Field label="Phone"><input name="phone" inputMode="tel" defaultValue={me.user.phone ?? ''} pattern={PHONE_PATTERN} title="A phone number with country code, like +971 50 123 4567" maxLength={LIMITS.phone} /></Field>
              <p className="sub">To change your email or role, ask your admin.</p>
              <div><Submit variant="plain">Save</Submit></div>
            </ActionForm>
          </section>
        )}
      </div>

      {mustChange ? null : (
        <section className="section">
          <h2>Where you’re signed in <small>end any sign-in you don’t recognise, then change your password</small></h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Device</th><th>Signed in</th><th>Last active</th><th /></tr></thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td>{device(s.userAgent)}{s.current ? <span className="sub">This device</span> : null}{s.ip ? <span className="sub">{s.ip}</span> : null}</td>
                    <td>{when(s.createdAt)}</td>
                    <td>{when(s.lastSeenAt)}</td>
                    <td>
                      <ActionForm action={endSession} className="actions">
                        <input type="hidden" name="id" value={s.id} />
                        <Submit small variant="plain">{s.current ? 'Sign out' : 'Sign out there'}</Submit>
                      </ActionForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {others ? (
            <ActionForm action={endOtherSessions} className="actions" confirm="Sign out on every other device?">
              <Submit variant="plain">Sign out everywhere else ({others})</Submit>
            </ActionForm>
          ) : null}
        </section>
      )}
    </>
  );
}
