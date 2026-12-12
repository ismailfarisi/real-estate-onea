import { createHash } from 'node:crypto';
import type { InboundSource } from '@re/shared';
import type { InboundLead } from './normalize.js';

/**
 * Reads the lead notification emails that Property Finder, Bayut and Dubizzle send to a listing's
 * agent. Each portal words its emails a little differently and changes them now and then, so this
 * looks for labelled fields ("Name: …", or a label with its value on the next line, as tables come
 * out) and falls back to the first phone number and outside email address in the message.
 */
export interface InboundEmail {
  from?: string;
  subject?: string;
  text?: string;
  html?: string;
  messageId?: string;
}

const PORTALS: [RegExp, InboundSource][] = [
  [/propertyfinder\.(ae|com|net)\b/i, 'property_finder'],
  [/\bbayut\.(com|ae)\b/i, 'bayut'],
  [/\bdubizzle\.(com|ae)\b/i, 'dubizzle'],
];
const PORTAL_WORDS: [RegExp, InboundSource][] = [
  [/property\s*finder/i, 'property_finder'],
  [/\bbayut\b/i, 'bayut'],
  [/\bdubizzle\b/i, 'dubizzle'],
];

/** Which portal sent it: the sender's domain first, then the portal named in the subject or text. */
export function portalOf(e: InboundEmail): InboundSource | null {
  const from = e.from ?? '';
  for (const [re, src] of PORTALS) if (re.test(from)) return src;
  const words = `${e.subject ?? ''}\n${(e.text ?? '').slice(0, 2000)}`;
  for (const [re, src] of PORTAL_WORDS) if (re.test(words)) return src;
  return null;
}

/** Plain text from an email's HTML: table cells and line breaks become new lines. */
export function htmlToText(html: string) {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|td|th)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const LABELS: Record<'name' | 'phone' | 'email' | 'message' | 'listingRef' | 'externalId', string[]> = {
  name: ['name', 'full name', 'client name', 'customer name', 'lead name', 'contact name', 'from'],
  phone: ['phone', 'phone number', 'mobile', 'mobile number', 'contact number', 'telephone', 'tel', 'whatsapp', 'caller', 'caller number'],
  email: ['email', 'email address', 'e-mail'],
  message: ['message', 'comments', 'comment', 'enquiry', 'inquiry', 'details'],
  listingRef: ['reference', 'reference number', 'reference no', 'ref', 'ref no', 'ref number', 'property reference', 'property ref', 'listing reference', 'listing ref', 'property reference number'],
  externalId: ['lead id', 'lead number', 'enquiry id', 'inquiry id', 'lead reference'],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const LABEL_OF = new Map<string, keyof typeof LABELS>();
for (const [field, names] of Object.entries(LABELS) as [keyof typeof LABELS, string[]][]) for (const n of names) LABEL_OF.set(n, field);

/** "+971 50 123 4567", "00971501234567", "0501234567" → "+971501234567". Other countries are kept with their +. */
export function cleanPhone(raw: string | undefined) {
  if (!raw) return undefined;
  let p = raw.replace(/[^\d+]/g, '');
  if (p.startsWith('00')) p = `+${p.slice(2)}`;
  else if (/^9715\d{8}$/.test(p)) p = `+${p}`;
  else if (/^05\d{8}$/.test(p)) p = `+971${p.slice(1)}`;
  return /^\+\d{8,15}$/.test(p) ? p : undefined;
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?:\+|00)\d[\d\s().-]{7,18}\d|\b05\d[\s-]?\d{3}[\s-]?\d{4}\b/g;
const PORTAL_MAIL = /@([a-z0-9-]+\.)*(propertyfinder|bayut|dubizzle|empg|sendgrid|mailchimp|amazonses)\./i;

export function parsePortalEmail(e: InboundEmail): { source: InboundSource; lead: InboundLead } | null {
  const source = portalOf(e);
  if (!source) return null;
  const text = (e.text?.trim() ? e.text : htmlToText(e.html ?? '')).slice(0, 50_000);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const found: Partial<Record<keyof typeof LABELS, string>> = {};
  for (let i = 0; i < lines.length; i++) {
    // "Name: Sara Ahmed" on one line…
    const m = /^([A-Za-z][A-Za-z .'-]{1,30}?)\s*[:\-–]\s*(.+)$/.exec(lines[i]);
    const label = m ? LABEL_OF.get(norm(m[1])) : undefined;
    if (m && label && !found[label]) {
      found[label] = m[2].trim();
      continue;
    }
    // …or "Name" with the value on the next line (how HTML tables come out).
    const bare = LABEL_OF.get(norm(lines[i].replace(/:$/, '')));
    if (bare && !found[bare] && lines[i + 1] && !LABEL_OF.has(norm(lines[i + 1].replace(/:$/, '')))) {
      found[bare] = lines[i + 1];
      i++;
    }
  }
  const outsideEmails = (text.match(EMAIL_RE) ?? []).filter((a) => !PORTAL_MAIL.test(a));
  const email = (found.email?.match(EMAIL_RE)?.[0] ?? outsideEmails[0])?.toLowerCase();
  const phone = cleanPhone(found.phone) ?? (text.match(PHONE_RE) ?? []).map(cleanPhone).find(Boolean);
  const ref = found.listingRef?.split(/\s/)[0]?.replace(/[^A-Za-z0-9_-]/g, '');
  const leadId = found.externalId?.match(/[A-Za-z0-9_-]{3,80}/)?.[0];
  const messageKey = e.messageId?.trim() ? `mail-${createHash('sha256').update(e.messageId.trim()).digest('hex').slice(0, 32)}` : undefined;
  const name = found.name && !found.name.includes('@') && !/^\+?\d[\d\s-]+$/.test(found.name) ? found.name.slice(0, 120) : undefined;
  const lead: InboundLead = {
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(found.message ? { message: found.message.slice(0, 3000) } : {}),
    ...(ref ? { listingRef: ref } : {}),
    ...(leadId || messageKey ? { externalId: leadId ?? messageKey } : {}),
  };
  return { source, lead };
}
