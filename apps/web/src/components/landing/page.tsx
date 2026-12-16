import type { CSSProperties } from 'react';
import { DEFAULT_BRANDING, LANDING_FONTS, type LandingSection } from '@re/shared';
import type { VisitorPage } from '@/lib/landing';
import { pic } from '@/lib/images';
import { mapConfig } from '@/lib/map';
import { videoEmbed } from '@/lib/format';
import { Gallery } from '../gallery';
import { SlippyMap } from '../map';
import { Video } from '../media';
import { Photo } from '../photo';
import { Phone, WhatsApp } from '../icons';
import { LandingEnquiryForm } from './enquiry';

const digits = (v?: string) => v?.replace(/[^\d]/g, '') || undefined;
const tel = (v?: string) => (v ? `tel:${v.replace(/[^\d+]/g, '')}` : undefined);

/** Black or white, whichever reads better on a colour (#rrggbb). */
function onColour(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#111111' : '#ffffff';
}

/** Plain text, with blank lines as paragraph breaks. Nothing typed in the editor can become HTML. */
function Text({ text, className }: { text?: string; className?: string }) {
  if (!text) return null;
  return <>{text.split(/\n\s*\n/).map((p, i) => <p key={i} className={className}>{p}</p>)}</>;
}

interface Ctx { page: VisitorPage; host?: string; preview?: boolean }

function Hero({ s, ctx }: { s: Extract<LandingSection, { type: 'hero' }>; ctx: Ctx }) {
  const d = s.data;
  const b = ctx.page.content.branding;
  const href =
    d.buttonAction === 'whatsapp' && digits(b.whatsapp) ? `https://wa.me/${digits(b.whatsapp)}`
    : d.buttonAction === 'call' && b.phone ? tel(b.phone)
    : d.buttonAction === 'link' && d.buttonLink ? d.buttonLink
    : '#enquire';
  const video = videoEmbed(d.video);
  const dark = !!(d.image || video?.kind === 'file');
  return (
    <section className={`lp-hero${dark ? ' has-media' : ''}`}>
      {video?.kind === 'file' ? <video className="bg" src={video.src} autoPlay muted loop playsInline poster={d.image} aria-hidden="true" />
        : d.image ? <Photo className="bg" src={d.image} alt="" fetchPriority="high" /> : null}
      <div className="lp-wrap inner">
        <h1>{d.heading}</h1>
        {d.subheading ? <p className="sub">{d.subheading}</p> : null}
        {d.buttonLabel ? <a className="btn lp-btn arrow" href={href}>{d.buttonLabel}</a> : null}
      </div>
    </section>
  );
}

function Section({ s, ctx }: { s: LandingSection; ctx: Ctx }) {
  const b = ctx.page.content.branding;
  switch (s.type) {
    case 'hero':
      return <Hero s={s} ctx={ctx} />;
    case 'highlights':
      return (
        <section className="lp-sec lp-highlights">
          <div className="lp-wrap">
            {s.data.heading ? <h2>{s.data.heading}</h2> : null}
            <dl>{s.data.items.map((it, i) => <div key={i}><dt>{it.label}</dt><dd>{it.value}</dd></div>)}</dl>
          </div>
        </section>
      );
    case 'about':
      return (
        <section className="lp-sec">
          <div className={`lp-wrap lp-about${s.data.image ? ' with-image' : ''}${s.data.imageSide === 'left' ? ' left' : ''}`}>
            <div>
              {s.data.heading ? <h2>{s.data.heading}</h2> : null}
              <Text text={s.data.body} />
            </div>
            {s.data.image ? <Photo src={s.data.image} sizes="(max-width: 860px) 100vw, 50vw" alt="" loading="lazy" /> : null}
          </div>
        </section>
      );
    case 'gallery':
      return (
        <section className="lp-sec">
          <div className="lp-wrap">
            {s.data.heading ? <h2>{s.data.heading}</h2> : null}
            <Gallery title={s.data.heading || ctx.page.content.branding.siteName || ctx.page.name} images={s.data.images.map((im) => pic(im.url))} />
          </div>
        </section>
      );
    case 'video':
      return (
        <section className="lp-sec">
          <div className="lp-wrap narrow">
            {s.data.heading ? <h2>{s.data.heading}</h2> : null}
            <Video url={s.data.url} title={s.data.heading || ctx.page.name} />
            <Text text={s.data.text} />
          </div>
        </section>
      );
    case 'payment_plan':
      return (
        <section className="lp-sec lp-alt">
          <div className="lp-wrap">
            {s.data.heading ? <h2>{s.data.heading}</h2> : null}
            <Text text={s.data.text} />
            <ol className="lp-plan">
              {s.data.steps.map((st, i) => (
                <li key={i}>
                  <strong>{st.percent}%</strong>
                  <span>{st.label}</span>
                  {st.milestone ? <small>{st.milestone}</small> : null}
                  <i style={{ width: `${Math.min(100, st.percent)}%` }} aria-hidden="true" />
                </li>
              ))}
            </ol>
          </div>
        </section>
      );
    case 'amenities':
      return (
        <section className="lp-sec">
          <div className="lp-wrap">
            {s.data.heading ? <h2>{s.data.heading}</h2> : null}
            <ul className="lp-amenities">{s.data.items.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </div>
        </section>
      );
    case 'map': {
      const m = mapConfig();
      return (
        <section className="lp-sec lp-alt">
          <div className="lp-wrap lp-map">
            <div>
              {s.data.heading ? <h2>{s.data.heading}</h2> : null}
              {s.data.address ? <p>{s.data.address}</p> : null}
              {s.data.nearby?.length ? <ul className="lp-nearby">{s.data.nearby.map((n, i) => <li key={i}><span>{n.place}</span><span>{n.time}</span></li>)}</ul> : null}
              <a className="small-link" href={`https://www.google.com/maps/search/?api=1&query=${s.data.latitude},${s.data.longitude}`} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
            </div>
            <SlippyMap
              pins={[{ id: s.id, lat: s.data.latitude, lng: s.data.longitude, label: '', title: s.data.address ?? ctx.page.name }]}
              tileUrl={m.tileUrl}
              attribution={m.attribution}
              maxZoom={s.data.zoom ?? 15}
              label={s.data.heading || 'Location'}
            />
          </div>
        </section>
      );
    }
    case 'faq':
      return (
        <section className="lp-sec">
          <div className="lp-wrap narrow">
            {s.data.heading ? <h2>{s.data.heading}</h2> : null}
            <div className="lp-faq">
              {s.data.items.map((f, i) => (
                <details key={i}>
                  <summary>{f.question}</summary>
                  <Text text={f.answer} />
                </details>
              ))}
            </div>
          </div>
        </section>
      );
    case 'enquiry':
      return (
        <section className="lp-sec lp-alt" id="enquire">
          <div className="lp-wrap lp-enquire">
            <div>
              <h2>{s.data.heading || 'Get in touch'}</h2>
              <Text text={s.data.text} />
              <p className="lp-direct">
                {s.data.showCall && b.phone ? <a className="btn outline" href={tel(b.phone)}><Phone /> Call</a> : null}
                {s.data.showWhatsapp && digits(b.whatsapp) ? <a className="btn wa" href={`https://wa.me/${digits(b.whatsapp)}`}><WhatsApp /> WhatsApp</a> : null}
              </p>
            </div>
            <LandingEnquiryForm pageId={ctx.page.id} host={ctx.host} button={s.data.buttonLabel} preview={ctx.preview} />
          </div>
        </section>
      );
  }
}

/** A whole landing page, in its own branding. */
export function LandingPage({ page, host, preview }: Ctx) {
  const b = { ...DEFAULT_BRANDING, ...page.content.branding };
  const font = LANDING_FONTS.includes(b.font!) ? b.font : DEFAULT_BRANDING.font;
  const style = {
    '--lp-primary': b.primaryColor,
    '--lp-on-primary': onColour(b.primaryColor!),
    '--paper': b.backgroundColor,
    '--surface': b.backgroundColor,
    '--ink': b.textColor,
    '--lp-font': `var(--lp-font-${font})`,
  } as CSSProperties;
  const name = b.siteName || page.name;
  const wa = digits(b.whatsapp);
  return (
    <div className="lp" style={style}>
      {preview ? <p className="lp-preview-bar" role="status">Preview of the draft. Visitors still see the live version until you publish.</p> : null}
      <header className="lp-top">
        <div className="lp-wrap">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {b.logo ? <img className="logo" src={b.logo} alt={name} /> : <span className="name">{name}</span>}
          {b.phone ? <a className="btn lp-btn small" href={tel(b.phone)}><Phone /> {b.phone}</a> : null}
        </div>
      </header>
      <main id="main">
        {page.content.sections.map((s) => <Section key={s.id} s={s} ctx={{ page, host, preview }} />)}
      </main>
      <footer className="lp-foot">
        <div className="lp-wrap">© {new Date().getFullYear()} {name}</div>
      </footer>
      {wa ? <a className="wa-float" href={`https://wa.me/${wa}`} aria-label="Chat on WhatsApp"><WhatsApp /></a> : null}
    </div>
  );
}
