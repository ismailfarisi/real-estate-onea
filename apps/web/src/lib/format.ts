import { DEFAULT_LANG, LANGS } from '@re/shared';
import { EN, type I18n } from './i18n/core';

// These take the page's language last; without it they write English (landing pages, markdown copies).
const aed = new Intl.NumberFormat('en-AE', { maximumFractionDigits: 0 });
const dates = new Map<string, Intl.DateTimeFormat>();

const RENT_PER: Record<string, string> = { monthly: '{price} / month', weekly: '{price} / week', daily: '{price} / day' };
export function price(p: string | null, purpose: string, freq: string | null, i: I18n = EN) {
  if (!p) return i.t('Price on request');
  const v = money(Number(p), i);
  return purpose === 'rent' ? i.t(RENT_PER[freq ?? ''] ?? '{price} / year', { price: v }) : v;
}
/** An amount in dirhams. */
export const money = (n: number, i: I18n = EN) => i.t('AED {n}', { n: aed.format(Math.round(n)) });
export const sqft = (n: number, i: I18n = EN) => i.t('{n} sq ft', { n: n.toLocaleString('en-AE') });
export function date(v: string, i: I18n = EN) {
  let f = dates.get(i.lang);
  if (!f) {
    f = new Intl.DateTimeFormat(i.lang === DEFAULT_LANG ? 'en-GB' : `${LANGS[i.lang].locale}-u-nu-latn`, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' });
    dates.set(i.lang, f);
  }
  return f.format(new Date(v));
}
export const beds = (n: number | null, i: I18n = EN) => (n === null ? null : n === 0 ? i.t('Studio') : i.tn(n, '{n} bed', '{n} beds'));
export const PURPOSE_TEXT: Record<string, string> = { sale: 'For sale', rent: 'For rent', off_plan: 'Off-plan' };
/** A stored value as words: "off_plan" is "Off plan". */
export const typeText = (t: string, i: I18n = EN) => i.t(t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()));

/** Very small text formatter for CMS bodies: blank line = paragraph, "## " = heading. */
export function paragraphs(body: string | null | undefined) {
  return (body ?? '')
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean)
    .flatMap((b): ({ h: string } | { p: string })[] => {
      if (!b.startsWith('## ')) return [{ p: b }];
      // "## Heading" may be followed by its first paragraph on the next line.
      const [first, ...rest] = b.split('\n');
      const body = rest.join('\n').trim();
      return body ? [{ h: first.slice(3).trim() }, { p: body }] : [{ h: first.slice(3).trim() }];
    });
}

const aedShort = new Intl.NumberFormat('en-AE', { maximumFractionDigits: 0 });
export const aedNumber = (n: number) => aedShort.format(Math.round(n));

/** Asking price per square foot, for sales only. */
export function perSqft(p: string | null, size: number | null, purpose: string, i: I18n = EN) {
  if (!p || !size || purpose === 'rent') return null;
  return i.t('{price} / sq ft', { price: money(Number(p) / size, i) });
}

/** Days since a date, as "Listed today / yesterday / 5 days ago / on 3 March 2026". */
export function listedOn(v: string | null, i: I18n = EN) {
  if (!v) return null;
  const days = Math.floor((Date.now() - new Date(v).getTime()) / 86_400_000);
  if (days <= 0) return i.t('Listed today');
  if (days === 1) return i.t('Listed yesterday');
  if (days < 30) return i.tn(days, 'Listed {n} day ago', 'Listed {n} days ago');
  return i.t('Listed on {date}', { date: date(v, i) });
}

/** A CMS paragraph that starts with "[Placeholder" is text the brokerage still has to supply. */
export const isPlaceholder = (p: string) => /^\[placeholder/i.test(p.trim());
export const stripPlaceholder = (p: string) => p.replace(/^\[placeholder[^\]]*\]\s*/i, '');

/** Turns a YouTube or Vimeo link into its embed address; mp4 files are played directly. */
export function videoEmbed(url: string | null | undefined): { kind: 'iframe' | 'file'; src: string } | null {
  if (!url) return null;
  try {
    const u = new URL(url, 'https://x.invalid');
    if (/\.mp4$/i.test(u.pathname)) return { kind: 'file', src: url };
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'youtube.com' && u.searchParams.get('v')) return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(u.searchParams.get('v')!)}` };
    if (host === 'youtube.com' && u.pathname.startsWith('/embed/')) return { kind: 'iframe', src: `https://www.youtube-nocookie.com${u.pathname}` };
    if (host === 'youtu.be') return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(u.pathname.slice(1))}` };
    if (host === 'vimeo.com' && /^\/\d+$/.test(u.pathname)) return { kind: 'iframe', src: `https://player.vimeo.com/video${u.pathname}` };
    if (host === 'player.vimeo.com') return { kind: 'iframe', src: url };
  } catch {
    return null;
  }
  return null;
}
