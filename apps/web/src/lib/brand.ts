import 'server-only';
import type { CSSProperties } from 'react';
import { contrastRatio, DEFAULT_LANG, endStop, headline, resolveBranding, SITE_VOICES, textOn, THEME_DEFAULTS, type ResolvedBranding, type SiteVoice } from '@re/shared';
import { getSite, type Site } from './api';
import { EN, type I18n } from './i18n/core';

export interface Brand extends ResolvedBranding {
  site: Site | null;
  /** The brokerage's name, or a neutral word when the API can't be reached. */
  name: string;
  /** The headline copy in the chosen wording. */
  voice: SiteVoice;
  /** A headline written in English in sentence case, shown in the page's language and the site's headline style. */
  h: (text: string) => string;
  /** The same for text that is already written as it should read (a project's name, a search heading). */
  stop: (text: string) => string;
}

/** A headline word that means something else on a button ("Close" a deal, "Close" a window) has its own entry. */
const word = (v: string, t: I18n['t']) => {
  const own = t(`(headline) ${v}`);
  return own.startsWith('(headline)') ? t(v) : own;
};
/** The voice in the page's language. */
const translated = <T,>(v: T, t: I18n['t']): T =>
  (typeof v === 'string' ? word(v, t) : Array.isArray(v) ? v.map((x) => translated(x, t)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, translated(x, t)])) : v) as T;

export function brandOf(site: Site | null, i: I18n = EN): Brand {
  const resolved = resolveBranding(site?.branding);
  // "Every Word Capitalised, With A Full Stop" is an English way to set a headline.
  const b = i.lang === DEFAULT_LANG ? resolved : { ...resolved, headlines: 'plain' as const };
  return {
    ...b,
    site,
    name: site?.name ?? i.t('Real estate'),
    voice: i.lang === DEFAULT_LANG ? SITE_VOICES[b.wording] : translated(SITE_VOICES[b.wording], i.t),
    h: (t) => headline(i.t(t), b.headlines),
    stop: (t) => endStop(t, b.headlines),
  };
}

/** The brokerage's look and wording. Reads are shared with getSite, so calling it in every component costs nothing. */
export const getBrand = async (): Promise<Brand> => brandOf(await getSite());

/** Attributes for <html>: the theme and the brokerage's own colours and fonts over it. */
export function brandAttributes(b: ResolvedBranding): { 'data-theme'?: string; 'data-corners'?: string; style?: CSSProperties } {
  const c = b.colors;
  const d = THEME_DEFAULTS[b.theme];
  const style: Record<string, string> = {};
  if (c.paper) Object.assign(style, { '--paper': c.paper, '--surface': c.paper });
  if (c.ink) Object.assign(style, { '--ink': c.ink });
  if (c.ink || c.paper) {
    Object.assign(style, {
      '--ink-2': 'color-mix(in oklab, var(--ink) 80%, var(--paper))',
      '--ink-3': 'color-mix(in oklab, var(--ink) 66%, var(--paper))',
      '--line': 'color-mix(in oklab, var(--ink) 11%, var(--paper))',
      '--line-strong': 'color-mix(in oklab, var(--ink) 24%, var(--paper))',
      '--surface-sunk': 'color-mix(in oklab, var(--ink) 4%, var(--paper))',
    });
  }
  if (c.brand) {
    Object.assign(style, {
      '--brand': c.brand, '--brand-ink': textOn(c.brand), '--brand-strong': `color-mix(in oklab, ${c.brand} 82%, black)`,
      '--brand-soft': `color-mix(in oklab, ${c.brand} 9%, var(--paper))`,
      '--action': c.brand, '--action-strong': 'var(--brand-strong)', '--on-action': textOn(c.brand),
    });
  }
  if (c.dark) style['--dark'] = c.dark;
  if (c.accent) {
    style['--accent'] = c.accent;
    // The accent is also used for small text; one too pale to read on the page takes a darker shade there.
    style['--accent-strong'] = contrastRatio(c.accent, c.paper ?? '#ffffff') >= 4.5 ? c.accent : `color-mix(in oklab, ${c.accent} 62%, black)`;
  }
  if (b.font !== d.font || b.theme !== 'mono') style['--font-text'] = `var(--font-${b.font})`;
  if (b.headingFont !== d.headingFont || b.theme !== 'mono') style['--font-heading'] = `var(--font-${b.headingFont})`;
  return {
    ...(b.theme === 'mono' ? {} : { 'data-theme': b.theme }),
    ...(b.corners === 'square' && b.theme === 'mono' ? {} : { 'data-corners': b.corners }),
    ...(Object.keys(style).length ? { style: style as CSSProperties } : {}),
  };
}

/** The browser tab icon when none was uploaded: the name's first letter on the brand colour. */
export function letterIcon(name: string, b: ResolvedBranding) {
  const bg = b.colors.brand ?? THEME_DEFAULTS[b.theme].iconColor;
  const letter = (name.match(/[\p{L}\p{N}]/u)?.[0] ?? 'H').toUpperCase().replace(/[<>&]/g, '');
  const radius = b.corners === 'square' ? '' : ` rx="${b.corners === 'round' ? 32 : 14}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64"${radius} fill="${bg}"/><text x="32" y="41" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-weight="800" font-size="26" letter-spacing="2" fill="${textOn(bg) === '#ffffff' ? '#fff' : textOn(bg)}">${letter}</text></svg>`;
}
