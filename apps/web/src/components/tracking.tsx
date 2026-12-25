'use client';

import Script from 'next/script';
import { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n/client';
import { consent, CONSENT_EVENT, marketingAllowed, rememberVisit, reportLead, setConsent, setTrackingConfig, trackingForForm, type PublicTracking } from '@/lib/tracking';

/** Ad pixels, loaded only once marketing cookies are allowed. IDs are checked by the API's settings rules. */
function Pixels({ c }: { c: PublicTracking }) {
  const id = (v: string) => JSON.stringify(v);
  return (
    <>
      {c.meta ? (
        <Script id="px-meta" strategy="afterInteractive">{`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',${id(c.meta.pixelId)});fbq('track','PageView');`}</Script>
      ) : null}
      {c.tiktok ? (
        <Script id="px-tiktok" strategy="afterInteractive">{`!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};var o=d.createElement("script");o.type="text/javascript";o.async=!0;o.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};ttq.load(${id(c.tiktok.pixelId)});ttq.page()}(window,document,'ttq');`}</Script>
      ) : null}
      {c.google ? (
        <>
          <Script id="px-google-lib" strategy="afterInteractive" src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(c.google.adsId)}`} />
          <Script id="px-google" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;gtag('js',new Date());gtag('config',${id(c.google.adsId)});`}</Script>
        </>
      ) : null}
      {c.snapchat ? (
        <Script id="px-snap" strategy="afterInteractive">{`(function(e,t,n){if(e.snaptr)return;var a=e.snaptr=function(){a.handleRequest?a.handleRequest.apply(a,arguments):a.queue.push(arguments)};a.queue=[];var s='script';var r=t.createElement(s);r.async=!0;r.src=n;var u=t.getElementsByTagName(s)[0];u.parentNode.insertBefore(r,u)})(window,document,'https://sc-static.net/scevent.min.js');snaptr('init',${id(c.snapchat.pixelId)},{});snaptr('track','PAGE_VIEW');`}</Script>
      ) : null}
    </>
  );
}

const hasPixels = (c: PublicTracking) => !!(c.meta || c.tiktok || c.google || c.snapchat);

/** The cookie banner and the pixels. Sits once in the page layout. */
export function Tracking({ config }: { config: PublicTracking | null }) {
  const { t } = useI18n();
  const [, rerender] = useState(0);
  const [mounted, setMounted] = useState(false);
  setTrackingConfig(config);

  useEffect(() => {
    setMounted(true);
    rememberVisit();
    const on = () => rerender((n) => n + 1);
    window.addEventListener(CONSENT_EVENT, on);
    return () => window.removeEventListener(CONSENT_EVENT, on);
  }, []);

  if (!mounted || !config || !hasPixels(config)) return null;
  const ask = config.consentBanner && consent() === null;
  return (
    <>
      {marketingAllowed() ? <Pixels c={config} /> : null}
      {ask ? (
        <div className="consent" role="dialog" aria-live="polite" aria-label={t('Cookies')}>
          <p>{t('We use cookies to run this site and, if you agree, to measure our adverts on Meta, TikTok, Google and Snapchat.')}</p>
          <div className="consent-actions">
            <button type="button" className="btn" onClick={() => setConsent('all')}>{t('Accept all')}</button>
            <button type="button" className="btn outline" onClick={() => setConsent('necessary')}>{t('Only necessary')}</button>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Lets a visitor change their answer later (in the footer). */
export function CookieChoice() {
  const { t } = useI18n();
  const [, rerender] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || consent() === null) return null;
  return (
    <button
      type="button"
      className="linklike"
      onClick={() => {
        window.localStorage.removeItem('re-consent');
        window.dispatchEvent(new Event(CONSENT_EVENT));
        rerender((n) => n + 1);
      }}
    >
      {t('Cookie settings')}
    </button>
  );
}

/** Hidden field carrying where the visitor came from; filled in the browser just before sending. */
export function TrackingField() {
  const [value, setValue] = useState('');
  useEffect(() => {
    const update = () => setValue(trackingForForm());
    update();
    window.addEventListener(CONSENT_EVENT, update);
    return () => window.removeEventListener(CONSENT_EVENT, update);
  }, []);
  return <input type="hidden" name="tracking" value={value} />;
}

/** Shown with the thank-you message: reports the enquiry to the ad pixels once. */
export function LeadSent() {
  useEffect(() => reportLead(), []);
  return null;
}
