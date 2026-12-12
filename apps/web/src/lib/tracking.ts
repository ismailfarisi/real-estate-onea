/**
 * Ad tracking in the browser: remembers which ad or campaign brought the visitor, asks for cookie
 * consent, and reports a sent enquiry to the ad pixels. Nothing is loaded from an ad platform before
 * the visitor accepts, and the CRM is told about the visit (to report it from the server) only then.
 */
import { ATTRIBUTION_PARAMS } from '@re/shared';

export interface PublicTracking {
  consentBanner: boolean;
  meta: { pixelId: string } | null;
  tiktok: { pixelId: string } | null;
  google: { adsId: string; leadLabel: string } | null;
  snapchat: { pixelId: string } | null;
  events: { lead: string };
}

const VISIT_KEY = 're-visit';
const CONSENT_KEY = 're-consent';
export const CONSENT_EVENT = 're-consent-change';

type Visit = Record<string, string>;

function store(kind: 'session' | 'local'): Storage | null {
  try {
    return kind === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null; // private mode or storage blocked
  }
}

/**
 * Notes the campaign tags and ad click IDs from the address the visitor landed on, for this browser
 * tab only. A new ad click replaces the earlier one.
 */
export function rememberVisit() {
  const s = store('session');
  if (!s) return;
  const params = new URLSearchParams(window.location.search);
  const found: Visit = {};
  for (const [param, field] of Object.entries(ATTRIBUTION_PARAMS)) {
    const v = params.get(param);
    if (v) found[field] = v.slice(0, 500);
  }
  const had = s.getItem(VISIT_KEY);
  if (had && !Object.keys(found).length) return;
  const ref = document.referrer && !document.referrer.startsWith(window.location.origin) ? document.referrer : undefined;
  const visit: Visit = { ...found, landingPage: window.location.origin + window.location.pathname, ...(ref ? { referrer: ref.slice(0, 990) } : {}) };
  s.setItem(VISIT_KEY, JSON.stringify(visit));
}

export type Consent = 'all' | 'necessary' | null;

export function consent(): Consent {
  const v = store('local')?.getItem(CONSENT_KEY);
  return v === 'all' || v === 'necessary' ? v : null;
}

export function setConsent(v: 'all' | 'necessary') {
  store('local')?.setItem(CONSENT_KEY, v);
  window.dispatchEvent(new Event(CONSENT_EVENT));
}

const cookie = (name: string) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

let config: PublicTracking | null = null;
export const setTrackingConfig = (c: PublicTracking | null) => {
  config = c;
};

/** Marketing allowed: the visitor accepted, or the brokerage chose not to show a banner. */
export const marketingAllowed = () => !!config && (!config.consentBanner || consent() === 'all');

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
let eventId = '';

/** What a form sends along with the enquiry. A fresh event ID each time a form is shown. */
export function trackingForForm(): string {
  if (typeof window === 'undefined') return '';
  eventId ||= newId();
  let visit: Visit = {};
  try {
    visit = JSON.parse(store('session')?.getItem(VISIT_KEY) ?? '{}') as Visit;
  } catch {
    visit = {};
  }
  const allowed = marketingAllowed();
  return JSON.stringify({
    ...visit,
    pageUrl: window.location.origin + window.location.pathname,
    consent: allowed,
    ...(allowed ? { eventId, fbp: cookie('_fbp'), fbc: cookie('_fbc'), ttp: cookie('_ttp') } : {}),
  });
}

type Fn = (...args: unknown[]) => void;
declare global {
  interface Window {
    fbq?: Fn;
    ttq?: { track: Fn };
    gtag?: Fn;
    snaptr?: Fn;
  }
}

/** Tells the loaded pixels an enquiry was sent, with the same ID the server uses, so it counts once. */
export function reportLead() {
  const id = eventId;
  eventId = '';
  if (!config || !marketingAllowed() || !id) return;
  const name = config.events.lead;
  try {
    window.fbq?.('track', name, {}, { eventID: id });
    window.ttq?.track(name, {}, { event_id: id });
    if (config.google) window.gtag?.('event', 'conversion', { send_to: `${config.google.adsId}/${config.google.leadLabel}`, transaction_id: id });
    window.snaptr?.('track', 'SIGN_UP', { client_dedup_id: id });
  } catch {
    // A pixel failing must never affect the visitor.
  }
}
