import type { CSSProperties } from 'react';
import { BUTTON_SHAPES, DEFAULT_BRANDING, LANDING_FONTS } from '@re/shared';
import { Phone, WhatsApp } from '../icons';
import { CookieChoice } from '../tracking';
import { actionHref, anchorOf, contrast, onColour, targetsOf, tel, waHref } from './bits';
import { LandingMenu } from './menu';
import { Section, type Ctx } from './sections';
import type { LandingExtras, LandingMapSettings, VisitorPage } from './types';
import { wordsFor } from './words';

export interface LandingPageProps {
  page: VisitorPage;
  map: LandingMapSettings;
  extras: LandingExtras;
  /** The domain it is shown on: sent with enquiries. */
  host?: string;
  /** static: the preview link (with its notice); live: inside the editor. Forms don't send in either. */
  preview?: 'static' | 'live';
  /** The preview link's token: links between pages stay inside the preview. */
  previewToken?: string;
  /** An extra page's path; the home page when left out. */
  path?: string;
}

/**
 * A whole landing site page, in its own branding. It imports nothing server-only, so the editor's live
 * preview renders the very same thing in the browser.
 */
export function LandingPage({ page, map, extras, host, preview, previewToken, path }: LandingPageProps) {
  const c = page.content;
  const b = { ...DEFAULT_BRANDING, ...c.branding };
  const font = LANDING_FONTS.includes(b.font!) ? b.font : DEFAULT_BRANDING.font;
  const shape = BUTTON_SHAPES.includes(b.buttonShape!) ? b.buttonShape : 'square';
  const bodyFont = LANDING_FONTS.includes(b.bodyFont!) ? b.bodyFont : font;
  // The main colour is used for figures and icons only where it can be read; elsewhere they take the text colour.
  const DARK = '#121212';
  const primaryOnDark = contrast(b.primaryColor!, DARK) >= 3;
  const style = {
    '--lp-primary': b.primaryColor,
    '--lp-on-primary': onColour(b.primaryColor!),
    '--lp-accent': contrast(b.primaryColor!, b.backgroundColor!) >= 2.4 ? b.primaryColor : b.textColor,
    '--lp-accent-dark': primaryOnDark ? b.primaryColor : '#ffffff',
    '--lp-on-accent-dark': primaryOnDark ? onColour(b.primaryColor!) : '#111111',
    '--paper': b.backgroundColor,
    '--surface': b.backgroundColor,
    '--ink': b.textColor,
    '--lp-font': `var(--lp-font-${font})`,
    '--lp-font-body': `var(--lp-font-${bodyFont})`,
  } as CSSProperties;
  const name = b.siteName || page.name;
  const wa = waHref(b);

  const sub = path ? c.pages?.find((p) => p.path === path) : undefined;
  // The live preview gets the draft as it is; hidden sections never show.
  const sections = (sub ? sub.sections : c.sections).filter((s) => !s.hidden);
  const home = c.sections.filter((s) => !s.hidden);
  const lang = sub?.language ?? c.language ?? 'en';
  const w = wordsFor(lang);
  /** The address of a page of this site: '' is the home page. */
  const at = (p: string) => (previewToken ? `/landing-preview?token=${encodeURIComponent(previewToken)}${p ? `&path=${p}` : ''}` : `/${p}`);
  // A page in another language stands on its own: its menu and buttons use its own sections, not the home page's.
  const own = !!sub && lang !== (c.language ?? 'en');
  const main = own ? sections : home;
  const targets = targetsOf(sections, sub && !own ? at('') : '');
  const privacy = (c.pages ?? []).find((p) => /^privacy/.test(p.path));
  const privacyHref = privacy ? at(privacy.path) : extras.siteUrl ? `${extras.siteUrl}/privacy` : undefined;
  const ctx: Ctx = { page, sections, extras, map, host, preview: !!preview, lang, targets, privacyHref };

  // The menu: the sections that have a menu label.
  const menu = main.filter((s) => s.navLabel).map((s) => ({ label: s.navLabel!, href: `${sub && !own ? at('') : ''}#${anchorOf(s, main)}` }));
  const hb = b.headerButton;
  const button = hb?.label ? (
    <a className="btn lp-btn small" href={actionHref(hb.action, hb.link, b, targets)}>{own ? w.register : hb.label}</a>
  ) : b.phone ? (
    <a className="btn lp-btn small" href={tel(b.phone)}><Phone /> <span className="num" dir="ltr">{b.phone}</span></a>
  ) : null;
  // The same site in the other language, when there is a page for it.
  const other = own ? { href: at(''), lang: c.language ?? 'en' } : (() => {
    const p = (c.pages ?? []).find((x) => x.language && x.language !== lang);
    return p ? { href: at(p.path), lang: p.language! } : null;
  })();
  const l = c.legal;
  const legal: [string, string | undefined][] = l ? [[w.permit, l.permitNumber], [w.developer, l.developer], [w.project, l.projectNumber], [w.escrow, l.escrowAccount], [w.orn, l.orn]] : [];
  // Footer links: every extra page except the one visitors are sent to after an enquiry.
  const footerPages = (c.pages ?? []).filter((p) => p.path !== c.afterEnquiry?.redirectPath && (!p.language || p.language === lang) && p !== sub);

  return (
    <div className={`lp shape-${shape}${b.mobileBar ? ' has-bar' : ''}`} style={style} lang={lang} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      {preview === 'static' ? <p className="lp-preview-bar" role="status">Preview of the draft. Visitors still see the live version until you publish.</p> : null}
      <header className="lp-top">
        <div className="lp-wrap">
          <a className="home" href={own ? at(sub!.path) : at('')} aria-label={`${name}, ${w.home}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {b.logo ? <img className="logo" src={b.logo} alt={name} /> : <span className="name">{name}</span>}
          </a>
          {menu.length ? <nav className="lp-nav" aria-label="Sections">{menu.map((m) => <a key={m.href} href={m.href}>{m.label}</a>)}</nav> : null}
          <div className="lp-acts">
            {other ? <a className="lp-lang" href={other.href} lang={other.lang} hrefLang={other.lang}>{other.lang === 'ar' ? 'العربية' : 'English'}</a> : null}
            {button}
            {menu.length ? <LandingMenu items={menu} label={w.menu} /> : null}
          </div>
        </div>
      </header>
      <main id="main">
        {/* An extra page without a hero still has a main heading, for screen readers and search engines. */}
        {sub && !sections.some((s) => s.type === 'hero') ? <h1 className="lp-sr">{sub.title}</h1> : null}
        {sections.map((s) => <Section key={s.id} s={s} ctx={ctx} />)}
      </main>
      <footer className="lp-foot">
        {legal.some(([, v]) => v) || l?.disclaimer || l?.permitQr ? (
          <div className="lp-wrap lp-legal">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {l?.permitQr ? <img className="qr" src={l.permitQr} alt={w.permitQr} loading="lazy" /> : null}
            <div>
              <dl>{legal.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              {l?.disclaimer ? <p>{l.disclaimer}</p> : null}
            </div>
          </div>
        ) : null}
        <div className="lp-wrap">
          <span>© {new Date().getFullYear()} {name}</span>
          {footerPages.length || sub || (l && !privacy && privacyHref) ? (
            <nav aria-label="Pages">
              {sub && !own ? <a href={at('')}>{w.home}</a> : null}
              {footerPages.map((p) => <a key={p.id} href={at(p.path)}>{p.title}</a>)}
              {l && !privacy && privacyHref ? <a href={privacyHref} target="_blank" rel="noopener">{w.privacyLink}</a> : null}
            </nav>
          ) : null}
          <CookieChoice />
        </div>
      </footer>
      {wa ? <a className="wa-float" href={wa} aria-label={w.chat}><WhatsApp /></a> : null}
      {b.mobileBar ? (
        <nav className="lp-bar" aria-label={w.contact}>
          {b.phone ? <a href={tel(b.phone)}><Phone /> {w.call}</a> : null}
          {wa ? <a href={wa}><WhatsApp /> WhatsApp</a> : null}
          <a className="main" href={actionHref('enquiry', undefined, b, targets)}>{w.register}</a>
        </nav>
      ) : null}
    </div>
  );
}
