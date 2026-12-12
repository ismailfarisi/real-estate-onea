import { Logger } from '@nestjs/common';
import { config } from '../../config.js';
import { PermanentError } from '../outbox/outbox.service.js';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

const log = new Logger('Email');

/**
 * Sends one email through the provider in EMAIL_PROVIDER, over HTTPS with the provider's API key.
 * No mail server or extra library is needed. 4xx answers (bad key, bad address) are not retried.
 */
export async function sendEmail(mail: Email) {
  const { provider, apiKey, from } = config.email;
  if (provider === 'off') throw new PermanentError('Email is switched off (EMAIL_PROVIDER)');
  if (provider === 'log') {
    log.log(`to=${mail.to} subject="${mail.subject}"`);
    return;
  }
  const request: Record<typeof provider, { url: string; headers: Record<string, string>; body: unknown }> = {
    resend: { url: 'https://api.resend.com/emails', headers: { authorization: `Bearer ${apiKey}` }, body: { from, to: [mail.to], subject: mail.subject, text: mail.text } },
    postmark: { url: 'https://api.postmarkapp.com/email', headers: { 'x-postmark-server-token': apiKey, accept: 'application/json' }, body: { From: from, To: mail.to, Subject: mail.subject, TextBody: mail.text, MessageStream: 'outbound' } },
    sendgrid: {
      url: 'https://api.sendgrid.com/v3/mail/send',
      headers: { authorization: `Bearer ${apiKey}` },
      body: { personalizations: [{ to: [{ email: mail.to }] }], from: { email: from }, subject: mail.subject, content: [{ type: 'text/plain', value: mail.text }] },
    },
  } as never;
  const r = request[provider];
  const res = await fetch(r.url, { method: 'POST', headers: { 'content-type': 'application/json', ...r.headers }, body: JSON.stringify(r.body), signal: AbortSignal.timeout(10_000) });
  if (res.ok) return;
  const detail = (await res.text().catch(() => '')).slice(0, 200);
  if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new PermanentError(`${provider} refused the email (${res.status}): ${detail}`);
  throw new Error(`${provider} answered ${res.status}: ${detail}`);
}
