const aed = new Intl.NumberFormat('en-AE', { maximumFractionDigits: 0 });
const d = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' });

export function price(p: string | null, purpose: string, freq: string | null) {
  if (!p) return 'Price on request';
  const v = `AED ${aed.format(Number(p))}`;
  return purpose === 'rent' ? `${v} / ${freq === 'monthly' ? 'month' : freq === 'weekly' ? 'week' : freq === 'daily' ? 'day' : 'year'}` : v;
}
export const date = (v: string) => d.format(new Date(v));
export const beds = (n: number | null) => (n === null ? null : n === 0 ? 'Studio' : `${n} bed${n === 1 ? '' : 's'}`);
export const PURPOSE_TEXT: Record<string, string> = { sale: 'For sale', rent: 'For rent', off_plan: 'Off-plan' };
export const typeText = (t: string) => t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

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
export function perSqft(p: string | null, size: number | null, purpose: string) {
  if (!p || !size || purpose === 'rent') return null;
  return `AED ${aedShort.format(Math.round(Number(p) / size))} / sq ft`;
}

/**
 * Monthly repayment for a typical Dubai mortgage: 80% loan (first home under AED 5m), 25 years, 4.5% a year.
 * Shown as an estimate with its assumptions, never as an offer.
 */
export const MORTGAGE = { ltv: 0.8, years: 25, rate: 0.045 };
export function monthlyMortgage(price: number) {
  const loan = price * MORTGAGE.ltv;
  const r = MORTGAGE.rate / 12;
  const n = MORTGAGE.years * 12;
  return (loan * r) / (1 - (1 + r) ** -n);
}

/** Days since a date, as "Listed today / yesterday / 5 days ago / on 3 March 2026". */
export function listedOn(v: string | null) {
  if (!v) return null;
  const days = Math.floor((Date.now() - new Date(v).getTime()) / 86_400_000);
  if (days <= 0) return 'Listed today';
  if (days === 1) return 'Listed yesterday';
  if (days < 30) return `Listed ${days} days ago`;
  return `Listed on ${date(v)}`;
}

/** A CMS paragraph that starts with "[Placeholder" is text ONEA still has to supply. */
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
