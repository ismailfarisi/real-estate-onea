/**
 * Where a lead came from, kept on the lead so a sale can be credited to the ad that started it and
 * sent back to that ad platform. Filled from the website's enquiry forms (campaign tags and ad click
 * IDs in the landing address) and from portal and ad lead-form webhooks.
 */
export interface LeadAttribution {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  utmTerm?: string;
  /** Ad click IDs: Meta, TikTok, Google, Snapchat. */
  fbclid?: string;
  ttclid?: string;
  gclid?: string;
  sccid?: string;
  /** Browser IDs the pixels set (Meta _fbp/_fbc, TikTok _ttp), used to match the visitor. */
  fbp?: string;
  fbc?: string;
  ttp?: string;
  /** The page the visitor first landed on and the site they came from. */
  landingPage?: string;
  referrer?: string;
  /** The page the enquiry was sent from. */
  pageUrl?: string;
  /** Visitor accepted marketing cookies; only then is anything about them sent to an ad platform. */
  consent?: boolean;
  /** When the enquiry was sent from the browser: the id the browser pixel used, so the server's copy is counted once. */
  eventId?: string;
  ip?: string;
  userAgent?: string;
  /** The portal's or ad platform's own lead and ad ids. */
  platformLeadId?: string;
  adId?: string;
  formId?: string;
  campaignId?: string;
}

/** Query values the website keeps from the landing address. */
export const ATTRIBUTION_PARAMS = {
  utm_source: 'utmSource',
  utm_medium: 'utmMedium',
  utm_campaign: 'utmCampaign',
  utm_content: 'utmContent',
  utm_term: 'utmTerm',
  fbclid: 'fbclid',
  ttclid: 'ttclid',
  gclid: 'gclid',
  ScCid: 'sccid',
} as const satisfies Record<string, keyof LeadAttribution>;

/** A lead's source guessed from its campaign tags and click IDs, when the form itself says "website". */
export function sourceFromAttribution(a: LeadAttribution): string | null {
  const s = (a.utmSource ?? '').toLowerCase();
  if (a.fbclid || /^(facebook|fb|instagram|ig|meta)$/.test(s)) return 'meta_ads';
  if (a.ttclid || /^tiktok$/.test(s)) return 'tiktok_ads';
  if (a.gclid || /^(google|adwords)$/.test(s)) return 'google_ads';
  if (a.sccid || /^snap(chat)?$/.test(s)) return 'snapchat_ads';
  return null;
}

/**
 * Server-side keys a brokerage can store. They are kept encrypted and never sent back: the admin
 * panel only learns whether each is set. inboundKey is made by the server, not typed in.
 */
export const SECRET_KEYS = [
  'metaAccessToken', 'metaAppSecret', 'metaVerifyToken', 'metaPageToken', 'tiktokAccessToken',
  'pfApiKey', 'pfApiSecret', 'pfWebhookSecret', 'aiKey', 'whatsappToken', 'whatsappAppSecret', 'whatsappVerifyToken', 'inboundKey',
] as const;
export type SecretKey = (typeof SECRET_KEYS)[number];
/** Keys whose last characters are never shown, even to admins (signing secrets). */
export const SECRET_KEYS_NO_ENDING: readonly SecretKey[] = ['metaAppSecret', 'pfApiSecret', 'pfWebhookSecret', 'whatsappAppSecret'];
/** The keys an admin may type in (the inbound key is generated). */
export const TYPED_SECRET_KEYS = SECRET_KEYS.filter((k) => k !== 'inboundKey');
export type SecretStatus = Record<SecretKey, { set: boolean; last4: string | null }>;

/** Name the CRM goes by in offline conversions sent to Meta and TikTok. */
export const CRM_EVENT_SOURCE = 'RealEstateCRM';

const TRACKING_RULES: Record<string, RegExp> = {
  utmSource: /^[^\u0000-\u001f<>]{1,200}$/, utmMedium: /^[^\u0000-\u001f<>]{1,200}$/, utmCampaign: /^[^\u0000-\u001f<>]{1,200}$/, utmContent: /^[^\u0000-\u001f<>]{1,200}$/, utmTerm: /^[^\u0000-\u001f<>]{1,200}$/,
  fbclid: /^[A-Za-z0-9._~-]{1,500}$/, ttclid: /^[A-Za-z0-9._~-]{1,500}$/, gclid: /^[A-Za-z0-9._~-]{1,500}$/, sccid: /^[A-Za-z0-9._~-]{1,500}$/,
  fbp: /^[A-Za-z0-9._~-]{1,500}$/, fbc: /^[A-Za-z0-9._~-]{1,500}$/, ttp: /^[A-Za-z0-9._~-]{1,500}$/,
  landingPage: /^https?:\/\/[^\s<>]{1,990}$/, referrer: /^https?:\/\/[^\s<>]{1,990}$/, pageUrl: /^https?:\/\/[^\s<>]{1,990}$/,
  eventId: /^[A-Za-z0-9-]{8,64}$/,
  userAgent: /^[^\u0000-\u001f]{1,500}$/,
  ip: /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-fA-F:]{2,45})$/,
};

/**
 * Keeps only tracking fields the API will accept, so a strange value from a browser never costs the
 * enquiry itself. Used by the website before it sends a form.
 */
export function cleanTracking(raw: unknown): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (k === 'consent' && typeof v === 'boolean') out.consent = v;
    else if (typeof v === 'string' && TRACKING_RULES[k]?.test(v)) out[k] = v;
  }
  return out;
}
