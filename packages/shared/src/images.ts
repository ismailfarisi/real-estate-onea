/**
 * Responsive photos for the public website. Photos go through Next's image optimiser
 * (`/_next/image?url=…&w=…&q=…`), which resizes them and serves AVIF or WebP; a srcset lets each
 * screen download only the width it needs. Pure functions, so they are tested with the API suite.
 */
// The shared package builds without DOM or Node types; URL exists in both browsers and Node.
declare const URL: new (url: string) => { protocol: string; hostname: string; port: string };

export interface Pic { src: string; srcSet?: string }
export interface ImageHost { protocol: 'http' | 'https'; hostname: string; port: string }

/** Widths the optimiser accepts; the website's next.config.ts uses the same lists. */
export const DEVICE_SIZES = [480, 768, 1080, 1440, 1920];
export const IMAGE_SIZES = [160, 320];
export const IMAGE_QUALITY = 75;
const ALLOWED_WIDTHS = new Set([...DEVICE_SIZES, ...IMAGE_SIZES]);

export function hostOf(url: string | undefined | null): ImageHost | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return { protocol: u.protocol.replace(':', '') as 'http' | 'https', hostname: u.hostname, port: u.port };
  } catch {
    return null;
  }
}

/** The hosts whose photos may be resized: the media address, the S3/CDN address and IMAGE_HOSTS (comma-separated). */
export function imageHostsFrom(env: Record<string, string | undefined>): ImageHost[] {
  const listed = (env.IMAGE_HOSTS ?? '').split(',').map((h) => h.trim()).filter(Boolean).map((h) => hostOf(h.includes('://') ? h : `https://${h}`));
  return [hostOf(env.MEDIA_PUBLIC_URL), hostOf(env.S3_PUBLIC_URL), ...listed].filter((h): h is ImageHost => !!h);
}

const LOCAL = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?$)/;

/**
 * Whether a photo can go through the optimiser: files the site serves itself (a path starting with /),
 * or photos on an allowed host. SVGs, data URLs and any other address are shown as they are, so an
 * outside link can never break a page. Local addresses need allowLocal (the optimiser refuses them otherwise).
 */
export function optimisable(src: string, hosts: ImageHost[], allowLocal = false) {
  if (!src || /\.svg($|[?#])/i.test(src) || src.startsWith('data:')) return false;
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  const h = hostOf(src);
  if (!h) return false;
  if (LOCAL.test(h.hostname) && !allowLocal) return false;
  return hosts.some((a) => a.hostname === h.hostname && a.protocol === h.protocol && (a.port || '') === (h.port || ''));
}

/** A photo with a srcset of the given widths. Widths the optimiser would refuse are dropped. */
export function responsivePic(src: string, widths: number[], opts: { hosts: ImageHost[]; allowLocal?: boolean; quality?: number }): Pic {
  const ws = [...new Set(widths.filter((w) => ALLOWED_WIDTHS.has(w)))].sort((a, b) => a - b);
  if (!ws.length || !optimisable(src, opts.hosts, opts.allowLocal)) return { src };
  const q = opts.quality ?? IMAGE_QUALITY;
  const url = (w: number) => `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=${q}`;
  return { src: url(ws[ws.length - 1]), srcSet: ws.map((w) => `${url(w)} ${w}w`).join(', ') };
}

/** Saved homes: the list a visitor keeps in their browser. */
// Matches the API's largest page, so a saved list is always one lookup.
export const SAVED_MAX = 48;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Cleans a saved list read from the browser: only listing addresses, no repeats, newest first, at most SAVED_MAX (48). */
export function cleanSaved(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const s of v) if (typeof s === 'string' && s.length <= 200 && SLUG.test(s) && !out.includes(s)) out.push(s);
  return out.slice(0, SAVED_MAX);
}

/** Adds a home to the front of the list, or takes it out if it is there. */
export function toggleSlug(list: string[], slug: string): { list: string[]; saved: boolean } {
  if (list.includes(slug)) return { list: list.filter((s) => s !== slug), saved: false };
  return { list: cleanSaved([slug, ...list]), saved: true };
}
