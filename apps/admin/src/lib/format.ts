const aed = new Intl.NumberFormat('en-AE', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 });
const int = new Intl.NumberFormat('en-AE');
const dt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' });
const d = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' });

export const money = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '—' : aed.format(Number(v)));
export const count = (v: number | string | null | undefined) => int.format(Number(v ?? 0));
export const when = (v: string | null | undefined) => (v ? dt.format(new Date(v)) : '—');
export const day = (v: string | null | undefined) => (v ? d.format(new Date(v)) : '—');
export const label = (v: string | null | undefined) => (v ? v.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '—');

export function minutes(v: number | null | undefined) {
  if (v === null || v === undefined) return '—';
  if (v < 60) return `${Math.round(v)} min`;
  const h = v / 60;
  return h < 24 ? `${h.toFixed(1)} h` : `${(h / 24).toFixed(1)} d`;
}

/** "in 12 min" or "18 min late" for a response deadline. */
export function due(v: string | null | undefined, now = Date.now()) {
  if (!v) return null;
  const diff = Math.round((new Date(v).getTime() - now) / 60000);
  return diff >= 0 ? { late: false, text: `due in ${minutes(diff)}` } : { late: true, text: `${minutes(-diff)} late` };
}

const SOURCES: Record<string, string> = {
  meta_ads: 'Meta ads', tiktok_ads: 'TikTok ads', google_ads: 'Google ads', snapchat_ads: 'Snapchat ads',
  property_finder: 'Property Finder', bayut: 'Bayut', dubizzle: 'Dubizzle',
};
/** Where a lead came from, with platform names spelled the way they spell them. */
export const sourceLabel = (v: string | null | undefined) => (v && SOURCES[v]) || label(v);
