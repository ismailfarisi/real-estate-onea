import { IsBoolean, IsIP, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { LeadAttribution, TenantSettings } from '@re/shared';

const Tag = () => (target: object, key: string) => {
  IsOptional()(target, key);
  IsString()(target, key);
  MaxLength(200)(target, key);
  Matches(/^[^\u0000-\u001f<>]*$/, { message: `${key} has characters that aren't allowed` })(target, key);
};
const ClickId = () => (target: object, key: string) => {
  IsOptional()(target, key);
  IsString()(target, key);
  MaxLength(500)(target, key);
  Matches(/^[A-Za-z0-9._~-]+$/, { message: `${key} doesn't look like a click ID` })(target, key);
};
const PageUrl = () => (target: object, key: string) => {
  IsOptional()(target, key);
  IsString()(target, key);
  MaxLength(1000)(target, key);
  Matches(/^https?:\/\/[^\s<>]+$/, { message: `${key} should be a web address` })(target, key);
};

/**
 * What the website knows about where an enquiry came from: the campaign tags and ad click IDs from
 * the address the visitor first landed on, the pixels' browser IDs, and whether they accepted
 * marketing cookies. The website's server adds the visitor's address and browser.
 */
export class TrackingDto {
  @Tag() utmSource?: string;
  @Tag() utmMedium?: string;
  @Tag() utmCampaign?: string;
  @Tag() utmContent?: string;
  @Tag() utmTerm?: string;
  @ClickId() fbclid?: string;
  @ClickId() ttclid?: string;
  @ClickId() gclid?: string;
  @ClickId() sccid?: string;
  @ClickId() fbp?: string;
  @ClickId() fbc?: string;
  @ClickId() ttp?: string;
  @PageUrl() landingPage?: string;
  @PageUrl() referrer?: string;
  @PageUrl() pageUrl?: string;
  @IsOptional() @IsBoolean() consent?: boolean;
  /** The ID the browser pixel used for this enquiry, so the server's copy is counted once. */
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9-]{8,64}$/) eventId?: string;
  @IsOptional() @IsIP() ip?: string;
  @IsOptional() @IsString() @MaxLength(500) @Matches(/^[^\u0000-\u001f]*$/) userAgent?: string;
}

/**
 * Keeps what may be kept. Without consent only the campaign tags stay (they say which campaign, not
 * who the visitor is); click IDs, browser IDs, address and browser are dropped.
 */
export function toAttribution(t?: TrackingDto): LeadAttribution {
  if (!t) return {};
  const { consent, ip, userAgent, fbclid, ttclid, gclid, sccid, fbp, fbc, ttp, eventId, ...rest } = t;
  const tags = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined && v !== '')) as LeadAttribution;
  if (consent !== true) return { ...tags, consent: false };
  return Object.fromEntries(Object.entries({ ...tags, consent: true, ip, userAgent, fbclid, ttclid, gclid, sccid, fbp, fbc, ttp, eventId }).filter(([, v]) => v !== undefined && v !== '')) as LeadAttribution;
}

/** The public half of the tracking settings: pixel IDs the website loads after consent. Never keys. */
export function publicTracking(s: TenantSettings['tracking']) {
  return {
    consentBanner: s.consentBanner,
    meta: s.meta.enabled && s.meta.pixelId ? { pixelId: s.meta.pixelId } : null,
    tiktok: s.tiktok.enabled && s.tiktok.pixelId ? { pixelId: s.tiktok.pixelId } : null,
    google: s.google.enabled && s.google.adsId ? { adsId: s.google.adsId, leadLabel: s.google.leadLabel } : null,
    snapchat: s.snapchat.enabled && s.snapchat.pixelId ? { pixelId: s.snapchat.pixelId } : null,
    events: { lead: s.events.lead },
  };
}
