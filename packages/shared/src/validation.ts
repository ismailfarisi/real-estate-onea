/**
 * Input rules shared by the API (which enforces them) and the admin panel and
 * website (which use them for form hints, so people see a problem before sending).
 * Change a limit here and both sides follow.
 */

/** Digits with optional +, spaces, dashes and brackets; 7 to 15 digits in all. */
export const PHONE_PATTERN = '\\+?[0-9 \\(\\)\\-]{7,24}';
export function isPhone(value: string): boolean {
  if (!new RegExp(`^${PHONE_PATTERN}$`).test(value)) return false;
  const digits = value.replace(/\D/g, '').length;
  return digits >= 7 && digits <= 15;
}

/** Lower-case words joined by single dashes, e.g. "dubai-marina-guide". */
export const SLUG_PATTERN = '[a-z0-9]+(?:-[a-z0-9]+)*';

/** Dubai Land Department permit (Trakheesi) numbers are letters and digits. */
export const PERMIT_PATTERN = '[A-Za-z0-9\\-/]{3,60}';

export const LIMITS = {
  personName: 160,
  email: 200,
  phone: 24,
  shortText: 200,
  note: 2000,
  message: 5000,
  title: 220,
  description: 20000,
  cmsBody: 100000,
  password: { min: 10, max: 200 },
  /** AED. Generous, but stops a stray extra zero turning into nonsense. */
  price: 10_000_000_000,
  sizeSqft: 1_000_000,
  rooms: 50,
  images: 50,
  amenities: 60,
  tags: 20,
  tagLength: 40,
  splits: 10,
  /** Bytes of free-form JSON (CMS extra data, site profile). */
  jsonBytes: 20_000,
  floorPlans: 20,
  url: 1000,
  paymentPlanSteps: 12,
  unitTypes: 20,
} as const;

/** A web address starting with https:// (or http://), or a path on this site starting with /. */
export const MEDIA_URL_PATTERN = '(https?://[^\\s<>"\']+|/[^\\s<>"\']+)';
export function isMediaUrl(value: string): boolean {
  return new RegExp(`^${MEDIA_URL_PATTERN}$`).test(value) && value.length <= LIMITS.url;
}

/** Hosts a listing or project video can be played from, besides files uploaded to this site. */
export const VIDEO_HOSTS = ['youtube.com', 'www.youtube.com', 'youtu.be', 'vimeo.com', 'player.vimeo.com'];

/** Files the media upload accepts, by kind, with their size limits in bytes. */
export const UPLOAD_RULES = {
  image: { types: ['image/jpeg', 'image/png', 'image/webp'], maxBytes: 10 * 1024 * 1024 },
  document: { types: ['application/pdf'], maxBytes: 25 * 1024 * 1024 },
  video: { types: ['video/mp4'], maxBytes: 200 * 1024 * 1024 },
} as const;
export type UploadKind = keyof typeof UPLOAD_RULES;
