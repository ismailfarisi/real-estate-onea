/**
 * The account emails (plain text, so they read well in any mail app and can't be mistaken for a
 * phishing page full of buttons). Each says who sent it, what to do, how long the link lasts and what
 * to do if they didn't expect it.
 */
import type { Email } from '../notifications/email.js';

const sign = (org: string) => `\n\n${org}\nSent by the ${org} admin panel. This mailbox isn't read, so please don't reply.`;

function duration(minutes: number) {
  if (minutes % (60 * 24) === 0) return minutes === 60 * 24 ? '1 day' : `${minutes / (60 * 24)} days`;
  if (minutes % 60 === 0) return minutes === 60 ? '1 hour' : `${minutes / 60} hours`;
  return `${minutes} minutes`;
}

export function resetEmail(m: { to: string; name: string; org: string; link: string; minutes: number; byAdmin: boolean }): Email {
  const why = m.byAdmin
    ? `An admin at ${m.org} asked for a password reset link for your account.`
    : `Someone asked to reset the password for your ${m.org} account. If that was you, choose a new password here:`;
  return {
    to: m.to,
    subject: `Reset your ${m.org} password`,
    text:
      `Hi ${m.name},\n\n${why}\n\n${m.link}\n\n` +
      `The link works once and runs out in ${duration(m.minutes)}. Choosing a new password signs you out on every other device.\n\n` +
      `If you didn't ask for this, you can ignore this email: your password stays the same.` +
      sign(m.org),
  };
}

export function inviteEmail(m: { to: string; name: string; org: string; link: string; hours: number; invitedBy: string; tenantSlug: string; adminUrl: string }): Email {
  return {
    to: m.to,
    subject: `You're invited to the ${m.org} admin panel`,
    text:
      `Hi ${m.name},\n\n${m.invitedBy} has set up an account for you on the ${m.org} admin panel. Choose your password here:\n\n${m.link}\n\n` +
      `The link works once and runs out in ${duration(m.hours * 60)}.\n\n` +
      `After that, sign in at ${m.adminUrl}/login with:\nBrokerage: ${m.tenantSlug}\nEmail: ${m.to}` +
      sign(m.org),
  };
}

export function passwordChangedEmail(m: { to: string; name: string; org: string; adminUrl: string; how: 'changed' | 'reset' | 'set_by_admin' }): Email {
  const what = m.how === 'set_by_admin' ? `An admin at ${m.org} set a new password for your account.` : `The password for your ${m.org} account was just ${m.how === 'reset' ? 'reset' : 'changed'}.`;
  return {
    to: m.to,
    subject: `Your ${m.org} password was changed`,
    text:
      `Hi ${m.name},\n\n${what} You've been signed out on your other devices.\n\n` +
      `If this wasn't you, reset your password straight away at ${m.adminUrl}/forgot-password and tell your admin.` +
      sign(m.org),
  };
}
