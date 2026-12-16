import type { CSSProperties, ReactNode } from 'react';
import type { LandingSection, LandingSectionType } from '@re/shared';
import type { Card } from '@/lib/api';
import { beds, price, PURPOSE_TEXT, typeText, videoEmbed } from '@/lib/format';
import { pic } from '@/lib/images';
import { Gallery } from '../gallery';
import { initials } from '../home-card';
import { Bath, Bed, Phone, Size, WhatsApp } from '../icons';
import { SlippyMap } from '../map';
import { Video } from '../media';
import { Photo } from '../photo';
import { actionHref, anchorOf, digits, tel, Text } from './bits';
import { Countdown } from './countdown';
import { LandingBrochureForm, LandingEnquiryForm } from './enquiry';
import type { LandingExtras, LandingMapSettings, VisitorPage } from './types';

/** What every section can see: the page, the sections of the page being shown, and the CRM data. */
export interface Ctx {
  page: VisitorPage;
  sections: LandingSection[];
  extras: LandingExtras;
  map: LandingMapSettings;
  host?: string;
  preview?: boolean;
}

type Of<T extends LandingSectionType> = Extract<LandingSection, { type: T }>;

/** Sections that sit on the tinted background unless their style says otherwise. */
const TINTED: LandingSectionType[] = ['payment_plan', 'map', 'enquiry', 'brochure'];

/**
 * The frame of a section: its address (#enquire or #s-<id>), its style (background, spacing,
 * alignment) and the data-lp-section mark the editor's live preview uses to find it.
 */
function Shell({ s, ctx, children, narrow, className = '' }: { s: LandingSection; ctx: Ctx; children: ReactNode; narrow?: boolean; className?: string }) {
  const st = s.style ?? {};
  const bg = !st.background || st.background === 'default' ? (TINTED.includes(s.type) ? 'alt' : 'plain') : st.background === 'image' && !st.image ? 'dark' : st.background;
  const style = bg === 'image' && st.image ? ({ '--lp-bg-image': `url(${JSON.stringify(st.image)})` } as CSSProperties) : undefined;
  return (
    <section
      id={anchorOf(s, ctx.sections)}
      data-lp-section={s.id}
      className={`lp-sec lp-t-${s.type} bg-${bg} sp-${st.spacing ?? 'normal'} al-${st.align ?? 'left'} ${className}`}
      style={style}
    >
      <div className={`lp-wrap${narrow ? ' narrow' : ''}`}>{children}</div>
    </section>
  );
}

const Heading = ({ text }: { text?: string }) => (text ? <h2>{text}</h2> : null);
const formOn = (ctx: Ctx) => ctx.sections.some((x) => x.type === 'enquiry');

function Hero({ s, ctx }: { s: Of<'hero'>; ctx: Ctx }) {
  const d = s.data;
  const b = ctx.page.content.branding;
  const href = actionHref(d.buttonAction, d.buttonLink, b, formOn(ctx));
  const split = d.layout === 'split';
  const video = split ? null : videoEmbed(d.video);
  // Only an uploaded video file can play behind the heading; a YouTube link can't.
  const file = video?.kind === 'file' ? video.src : null;
  const dark = !split && !!(d.image || file);
  const align = s.style?.align ?? 'left';
  const text = (
    <div className="inner">
      <h1>{d.heading}</h1>
      {d.subheading ? <p className="sub">{d.subheading}</p> : null}
      {d.buttonLabel ? <a className="btn lp-btn arrow" href={href}>{d.buttonLabel}</a> : null}
    </div>
  );
  return (
    <section
      id={anchorOf(s, ctx.sections)}
      data-lp-section={s.id}
      className={`lp-hero ${split ? 'split' : 'full'} h-${d.height ?? 'tall'} al-${align}${dark ? ' has-media' : ''}`}
    >
      {!split && file ? <video className="bg" src={file} autoPlay muted loop playsInline poster={d.image} aria-hidden="true" />
        : !split && d.image ? <Photo className="bg" src={d.image} alt="" fetchPriority="high" /> : null}
      <div className="lp-wrap">
        {text}
        {split && d.image ? <Photo className="side" src={d.image} sizes="(max-width: 860px) 100vw, 50vw" alt="" fetchPriority="high" /> : null}
      </div>
    </section>
  );
}

/** A listing from the CRM, opening on the main website. */
function ListingCard({ h, siteUrl }: { h: Card; siteUrl: string }) {
  return (
    <a className="lp-listing" href={`${siteUrl}/properties/${h.slug}`} target="_blank" rel="noopener">
      <Photo src={h.images[0] ?? '/placeholder/1.svg'} sizes="(max-width: 860px) 100vw, 33vw" alt="" loading="lazy" />
      <span className="tag">{PURPOSE_TEXT[h.purpose]}</span>
      <span className="body">
        <strong>{price(h.price, h.purpose, h.rentFrequency)}</strong>
        <span className="title">{h.title}</span>
        <span className="icons">
          {beds(h.bedrooms) ? <span><Bed />{beds(h.bedrooms)}</span> : null}
          {h.bathrooms ? <span><Bath />{h.bathrooms}</span> : null}
          {h.sizeSqft ? <span><Size />{h.sizeSqft.toLocaleString('en-AE')} sq ft</span> : null}
        </span>
        <small>{typeText(h.propertyType)} · {[h.building, h.areaName ?? h.community].filter(Boolean).join(', ')}</small>
      </span>
    </a>
  );
}

export function Section({ s, ctx }: { s: LandingSection; ctx: Ctx }) {
  const b = ctx.page.content.branding;
  switch (s.type) {
    case 'hero':
      return <Hero s={s} ctx={ctx} />;
    case 'highlights':
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
          <dl>{s.data.items.map((it, i) => <div key={i}><dt>{it.label}</dt><dd>{it.value}</dd></div>)}</dl>
        </Shell>
      );
    case 'about':
      return (
        <Shell s={s} ctx={ctx}>
          <div className={`lp-about${s.data.image ? ' with-image' : ''}${s.data.imageSide === 'left' ? ' left' : ''}`}>
            <div>
              <Heading text={s.data.heading} />
              <Text text={s.data.body} />
            </div>
            {s.data.image ? <Photo src={s.data.image} sizes="(max-width: 860px) 100vw, 50vw" alt="" loading="lazy" /> : null}
          </div>
        </Shell>
      );
    case 'gallery':
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
          {s.data.layout === 'grid' ? (
            <div className="lp-grid">
              {s.data.images.map((im, i) => (
                <figure key={i}>
                  <a href={im.url} target="_blank" rel="noopener"><Photo src={im.url} sizes="(max-width: 860px) 50vw, 33vw" alt={im.caption ?? ''} loading="lazy" /></a>
                  {im.caption ? <figcaption>{im.caption}</figcaption> : null}
                </figure>
              ))}
            </div>
          ) : (
            <Gallery title={s.data.heading || b.siteName || ctx.page.name} images={s.data.images.map((im) => pic(im.url))} />
          )}
        </Shell>
      );
    case 'video':
      return (
        <Shell s={s} ctx={ctx} narrow>
          <Heading text={s.data.heading} />
          <Video url={s.data.url} title={s.data.heading || ctx.page.name} />
          <Text text={s.data.text} />
        </Shell>
      );
    case 'payment_plan':
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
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
        </Shell>
      );
    case 'amenities':
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
          <ul className="lp-amenities">{s.data.items.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </Shell>
      );
    case 'map':
      return (
        <Shell s={s} ctx={ctx}>
          <div className="lp-map">
            <div>
              <Heading text={s.data.heading} />
              {s.data.address ? <p>{s.data.address}</p> : null}
              {s.data.nearby?.length ? <ul className="lp-nearby">{s.data.nearby.map((n, i) => <li key={i}><span>{n.place}</span><span>{n.time}</span></li>)}</ul> : null}
              <a className="small-link" href={`https://www.google.com/maps/search/?api=1&query=${s.data.latitude},${s.data.longitude}`} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
            </div>
            <SlippyMap
              pins={[{ id: s.id, lat: s.data.latitude, lng: s.data.longitude, label: '', title: s.data.address ?? ctx.page.name }]}
              tileUrl={ctx.map.tileUrl}
              attribution={ctx.map.attribution}
              maxZoom={s.data.zoom ?? 15}
              label={s.data.heading || 'Location'}
            />
          </div>
        </Shell>
      );
    case 'faq':
      return (
        <Shell s={s} ctx={ctx} narrow>
          <Heading text={s.data.heading} />
          <div className="lp-faq">
            {s.data.items.map((f, i) => (
              <details key={i}>
                <summary>{f.question}</summary>
                <Text text={f.answer} />
              </details>
            ))}
          </div>
        </Shell>
      );
    case 'enquiry':
      return (
        <Shell s={s} ctx={ctx}>
          <div className="lp-enquire">
            <div>
              <h2>{s.data.heading || 'Get in touch'}</h2>
              <Text text={s.data.text} />
              <p className="lp-direct">
                {s.data.showCall && b.phone ? <a className="btn outline" href={tel(b.phone)}><Phone /> Call</a> : null}
                {s.data.showWhatsapp && digits(b.whatsapp) ? <a className="btn wa" href={`https://wa.me/${digits(b.whatsapp)}`}><WhatsApp /> WhatsApp</a> : null}
              </p>
            </div>
            <LandingEnquiryForm
              pageId={ctx.page.id}
              sectionId={s.id}
              host={ctx.host}
              button={s.data.buttonLabel}
              preview={ctx.preview}
              redirectPath={ctx.page.content.afterEnquiry?.redirectPath}
            />
          </div>
        </Shell>
      );
    case 'testimonials':
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
          <div className="lp-quotes">
            {s.data.items.map((q, i) => (
              <figure key={i}>
                <blockquote><Text text={q.quote} /></blockquote>
                <figcaption>
                  {q.photo ? <Photo src={q.photo} widths={[96, 192]} sizes="48px" alt="" loading="lazy" /> : <span className="avatar" aria-hidden="true">{initials(q.name)}</span>}
                  <span><b>{q.name}</b>{q.detail ? <small>{q.detail}</small> : null}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </Shell>
      );
    case 'cta':
      return (
        <Shell s={s} ctx={ctx} narrow>
          <h2>{s.data.heading}</h2>
          <Text text={s.data.text} />
          {s.data.buttonLabel ? <a className="btn lp-btn arrow" href={actionHref(s.data.buttonAction, s.data.buttonLink, b, formOn(ctx))}>{s.data.buttonLabel}</a> : null}
        </Shell>
      );
    case 'floor_plans':
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
          <Text text={s.data.text} />
          <div className="lp-plans">
            {s.data.items.map((f, i) => (
              <article key={i}>
                {f.image ? <a href={f.image} target="_blank" rel="noopener"><Photo src={f.image} sizes="(max-width: 860px) 100vw, 33vw" alt={`${f.name} floor plan`} loading="lazy" /></a> : null}
                <h3>{f.name}</h3>
                {f.size || f.price ? <p className="meta">{[f.size, f.price].filter(Boolean).join(' · ')}</p> : null}
                <Text text={f.details} />
                <a className="small-link" href={formOn(ctx) ? '#enquire' : '/#enquire'}>Ask about this layout</a>
              </article>
            ))}
          </div>
        </Shell>
      );
    case 'listings': {
      const items = ctx.extras.listings[s.id] ?? [];
      // Live listings come and go; with none to show the section steps aside rather than show an empty box.
      if (!items.length && !ctx.preview) return null;
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
          {items.length ? (
            <div className="lp-listings">{items.map((h) => <ListingCard key={h.id} h={h} siteUrl={ctx.extras.siteUrl} />)}</div>
          ) : (
            <p className="note">No live listings match this section right now, so visitors won’t see it.</p>
          )}
        </Shell>
      );
    }
    case 'brochure':
      return (
        <Shell s={s} ctx={ctx}>
          <div className="lp-enquire">
            <div>
              <h2>{s.data.heading || 'Download the brochure'}</h2>
              <Text text={s.data.text} />
              {s.data.image ? <Photo className="lp-cover" src={s.data.image} sizes="(max-width: 860px) 100vw, 40vw" alt="" loading="lazy" /> : null}
            </div>
            <LandingBrochureForm pageId={ctx.page.id} sectionId={s.id} host={ctx.host} button={s.data.buttonLabel} preview={ctx.preview} />
          </div>
        </Shell>
      );
    case 'countdown':
      return (
        <Shell s={s} ctx={ctx} narrow>
          <Heading text={s.data.heading} />
          <Text text={s.data.text} />
          {s.data.endsAt ? <Countdown endsAt={s.data.endsAt} endedText={s.data.endedText} /> : ctx.preview ? <p className="note">Set the date and time it counts down to.</p> : null}
        </Shell>
      );
    case 'text':
      return (
        <Shell s={s} ctx={ctx} narrow>
          <Heading text={s.data.heading} />
          <Text text={s.data.body} />
        </Shell>
      );
    case 'logos':
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
          <ul className="lp-logos">
            {s.data.items.map((l, i) => {
              // eslint-disable-next-line @next/next/no-img-element
              const img = <img src={l.image} alt={l.name} loading="lazy" />;
              return <li key={i}>{l.link ? <a href={l.link} target="_blank" rel="noopener">{img}</a> : img}</li>;
            })}
          </ul>
        </Shell>
      );
    case 'team': {
      const bySlug = new Map(ctx.extras.agents.map((a) => [a.slug, a]));
      const people = s.data.agents.map((slug) => bySlug.get(slug)).filter((a) => !!a);
      return (
        <Shell s={s} ctx={ctx}>
          <Heading text={s.data.heading} />
          <Text text={s.data.text} />
          <div className="lp-team">
            {people.map((a) => (
              <a key={a.slug} href={`${ctx.extras.siteUrl}/agents/${a.slug}`} target="_blank" rel="noopener">
                {a.photoUrl ? <Photo src={a.photoUrl} widths={[256, 512]} sizes="160px" alt="" loading="lazy" /> : <span className="avatar" aria-hidden="true">{initials(a.name)}</span>}
                <b>{a.name}</b>
                <small>{a.role === 'team_leader' ? 'Team leader' : 'Property consultant'}{a.languages.length ? ` · ${a.languages.join(', ')}` : ''}</small>
              </a>
            ))}
          </div>
          {!people.length && ctx.preview ? <p className="note">None of the chosen advisors are on the website.</p> : null}
        </Shell>
      );
    }
  }
}
