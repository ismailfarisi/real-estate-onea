import type { CSSProperties } from 'react';
import { BUTTON_SHAPES, DEFAULT_BRANDING, LANDING_FONTS } from '@re/shared';
import { Phone, WhatsApp } from '../icons';
import { CookieChoice } from '../tracking';
import { actionHref, anchorOf, digits, onColour, tel } from './bits';
import { LandingMenu } from './menu';
import { Section, type Ctx } from './sections';
import type { LandingExtras, LandingMapSettings, VisitorPage } from './types';

export interface LandingPageProps {
  page: VisitorPage;
  map: LandingMapSettings;
  extras: LandingExtras;
  /** The domain it is shown on: sent with enquiries. */
  host?: string;
  /** static: the preview link (with its notice); live: inside the editor. Forms don't send in either. */
  preview?: 'static' | 'live';
  /** An extra page's path; the home page when left out. */
  path?: string;
}

/**
 * A whole landing site page, in its own branding. It imports nothing server-only, so the editor's live
 * preview renders the very same thing in the browser.
 */
export function LandingPage({ page, map, extras, host, preview, path }: LandingPageProps) {
  const c = page.content;
  const b = { ...DEFAULT_BRANDING, ...c.branding };
  const font = LANDING_FONTS.includes(b.font!) ? b.font : DEFAULT_BRANDING.font;
  const shape = BUTTON_SHAPES.includes(b.buttonShape!) ? b.buttonShape : 'square';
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

  const sub = path ? c.pages?.find((p) => p.path === path) : undefined;
  // The live preview gets the draft as it is; hidden sections never show.
  const sections = (sub ? sub.sections : c.sections).filter((s) => !s.hidden);
  const home = c.sections.filter((s) => !s.hidden);
  const ctx: Ctx = { page, sections, extras, map, host, preview: !!preview };

  // The menu: the home page's sections that have a menu label.
  const menu = home.filter((s) => s.navLabel).map((s) => ({ label: s.navLabel!, href: `${sub ? '/' : ''}#${anchorOf(s, home)}` }));
  const hb = b.headerButton;
  const button = hb?.label ? (
    <a className="btn lp-btn small" href={actionHref(hb.action, hb.link, b, !sub && home.some((s) => s.type === 'enquiry'))}>{hb.label}</a>
  ) : b.phone ? (
    <a className="btn lp-btn small" href={tel(b.phone)}><Phone /> <span className="num">{b.phone}</span></a>
  ) : null;
  // Footer links: every extra page except the one visitors are sent to after an enquiry.
  const footerPages = (c.pages ?? []).filter((p) => p.path !== c.afterEnquiry?.redirectPath);

  return (
    <div className={`lp shape-${shape}`} style={style}>
      {preview === 'static' ? <p className="lp-preview-bar" role="status">Preview of the draft. Visitors still see the live version until you publish.</p> : null}
      <header className="lp-top">
        <div className="lp-wrap">
          <a className="home" href="/" aria-label={`${name}, home`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {b.logo ? <img className="logo" src={b.logo} alt={name} /> : <span className="name">{name}</span>}
          </a>
          {menu.length ? <nav className="lp-nav" aria-label="Sections">{menu.map((m) => <a key={m.href} href={m.href}>{m.label}</a>)}</nav> : null}
          <div className="lp-acts">
            {button}
            {menu.length ? <LandingMenu items={menu} /> : null}
          </div>
        </div>
      </header>
      <main id="main">
        {/* An extra page without a hero still has a main heading, for screen readers and search engines. */}
        {sub && !sections.some((s) => s.type === 'hero') ? <h1 className="lp-sr">{sub.title}</h1> : null}
        {sections.map((s) => <Section key={s.id} s={s} ctx={ctx} />)}
      </main>
      <footer className="lp-foot">
        <div className="lp-wrap">
          <span>© {new Date().getFullYear()} {name}</span>
          {footerPages.length || sub ? (
            <nav aria-label="Pages">
              {sub ? <a href="/">Home</a> : null}
              {footerPages.map((p) => <a key={p.id} href={`/${p.path}`}>{p.title}</a>)}
            </nav>
          ) : null}
          <CookieChoice />
        </div>
      </footer>
      {wa ? <a className="wa-float" href={`https://wa.me/${wa}`} aria-label="Chat on WhatsApp"><WhatsApp /></a> : null}
    </div>
  );
}
