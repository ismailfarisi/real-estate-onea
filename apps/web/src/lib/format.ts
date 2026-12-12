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
    .map((b) => (b.startsWith('## ') ? { h: b.slice(3) } : { p: b }));
}
