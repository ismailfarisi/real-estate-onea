/**
 * How the public website looks and speaks for one brokerage: theme, colours, fonts, logo and the
 * wording of its headline copy. Stored on the brokerage; anything left out falls back to the theme,
 * and a brokerage with nothing stored gets the "mono" theme with the "advisory" wording.
 */
import { isMediaUrl } from './validation.js';
import { EXTRA_LANGS, isExtraLang, type Lang } from './languages.js';

/** mono: black and white, square corners, spaced capitals. harbour: light header, colour, soft corners. */
export const SITE_THEMES = ['mono', 'harbour'] as const;
export type SiteTheme = (typeof SITE_THEMES)[number];
export const SITE_FONTS = ['jakarta', 'figtree', 'inter', 'montserrat', 'playfair', 'lora'] as const;
export type SiteFont = (typeof SITE_FONTS)[number];
export const SITE_FONT_LABELS: Record<SiteFont, string> = { jakarta: 'Plus Jakarta Sans', figtree: 'Figtree', inter: 'Inter', montserrat: 'Montserrat', playfair: 'Playfair Display (serif)', lora: 'Lora (serif)' };
export const CORNERS = ['square', 'soft', 'round'] as const;
export type Corners = (typeof CORNERS)[number];
/** statement: "Know Where You’re Moving." plain: "Know where you’re moving" */
export const HEADLINE_STYLES = ['statement', 'plain'] as const;
export type HeadlineStyle = (typeof HEADLINE_STYLES)[number];

export interface BrandColors {
  /** Buttons, links and chosen options. */
  brand?: string;
  /** Footer and dark bands. White text sits on it. */
  dark?: string;
  /** The small highlight (labels, markers). */
  accent?: string;
  /** Page background. */
  paper?: string;
  /** Main text. */
  ink?: string;
}
export const BRAND_COLOR_KEYS = ['brand', 'dark', 'accent', 'paper', 'ink'] as const;

export interface TitleText { title: string; text: string }

/** The website's own headline copy: what makes one brokerage sound different from another. */
export interface SiteVoice {
  briefEyebrow: string;
  briefTitle: string;
  briefs: { buy: string; sell: string; rent: string; offPlan: string };
  featuredTitle: string;
  whyTitle: string;
  values: TitleText[];
  /** The same values in fewer words, for the About page. */
  valuesShort: TitleText[];
  processTitle: string;
  process: TitleText[];
  sellProcess: TitleText[];
  launchesTitle: string;
  guidesTitle: string;
  quotesTitle: string;
  closingTitle: string;
  notFoundTitle: string;
}
export const WORDINGS = ['advisory', 'plain'] as const;
export type Wording = (typeof WORDINGS)[number];

export const SITE_VOICES: Record<Wording, SiteVoice> = {
  advisory: {
    briefEyebrow: 'Submit your brief',
    briefTitle: 'What would you like to do',
    briefs: {
      buy: 'Tell us what you need and we’ll shortlist the homes worth seeing.',
      sell: 'Get a valuation and a plan to sell at the right price.',
      rent: 'Homes to rent across Dubai, viewed and negotiated for you.',
      offPlan: 'New launches with payment plans, explained line by line.',
    },
    featuredTitle: 'Selected homes',
    whyTitle: 'Advice first',
    values: [
      { title: 'Honest advice', text: 'We say what a home is worth and whether it suits you, even when that means waiting.' },
      { title: 'Client first', text: 'Your goals set the plan, not our listings.' },
      { title: 'Full transparency', text: 'Prices, fees and every step written down before you commit.' },
      { title: 'Selective by design', text: 'Fewer homes, each one checked, so your time goes to the right ones.' },
    ],
    valuesShort: [
      { title: 'Honest advice', text: 'We tell you what a home is worth and whether it suits you.' },
      { title: 'Client first', text: 'Your goals set the plan, not our listings.' },
      { title: 'Full transparency', text: 'Prices, fees and every step written down before you commit.' },
      { title: 'Selective by design', text: 'Fewer homes, each one checked.' },
    ],
    processTitle: 'From first call to keys',
    process: [
      { title: 'Consult', text: 'We listen first: your budget, timing and what the move is for.' },
      { title: 'Strategy', text: 'A clear plan: the right areas, the right price, the right moment.' },
      { title: 'Close', text: 'Offer, paperwork and transfer, handled through to registration with the Dubai Land Department.' },
    ],
    sellProcess: [
      { title: 'Consult', text: 'We call you, ask about the home and your plans, and arrange a visit.' },
      { title: 'Strategy', text: 'A price based on recent sales and live listings nearby, and a plan to market it.' },
      { title: 'Close', text: 'Viewings, offers and paperwork, handled through to transfer at the Dubai Land Department.' },
    ],
    launchesTitle: 'New launches',
    guidesTitle: 'Know where you’re moving',
    quotesTitle: 'In their words',
    closingTitle: 'Ready to make the right move?',
    notFoundTitle: 'This page has moved on',
  },
  plain: {
    briefEyebrow: 'Start here',
    briefTitle: 'How can we help?',
    briefs: {
      buy: 'Browse homes for sale, or tell us your budget and we’ll send a short list.',
      sell: 'Find out what your home could sell for, and what it takes to sell it.',
      rent: 'Homes to rent across the city, with the full cost shown up front.',
      offPlan: 'New projects with prices, handover dates and payment plans side by side.',
    },
    featuredTitle: 'Homes on the market now',
    whyTitle: 'What you can expect from us',
    values: [
      { title: 'Prices you can check', text: 'Every home shows its price, size, permit number and the date it was last updated.' },
      { title: 'One person to call', text: 'The agent who knows the area handles your search from the first message to the handover.' },
      { title: 'No surprises on cost', text: 'Fees, deposits and service charges are listed before you make an offer.' },
      { title: 'Answers in your language', text: 'Our team speaks the languages our clients do, so nothing is lost on the way.' },
    ],
    valuesShort: [
      { title: 'Prices you can check', text: 'Every home shows its price, size and permit number.' },
      { title: 'One person to call', text: 'The agent who knows the area stays with you throughout.' },
      { title: 'No surprises on cost', text: 'Fees and charges are listed before you make an offer.' },
      { title: 'Answers in your language', text: 'Our team speaks the languages our clients do.' },
    ],
    processTitle: 'How it works',
    process: [
      { title: 'Tell us what you need', text: 'Budget, area, number of rooms and when you want to move.' },
      { title: 'See the homes that fit', text: 'We line up viewings and tell you what we know about each building.' },
      { title: 'Agree and move in', text: 'We handle the offer, the paperwork and the transfer with you.' },
    ],
    sellProcess: [
      { title: 'We visit', text: 'An agent sees your home and asks about your plans and timing.' },
      { title: 'You get a price', text: 'A figure based on homes nearby, with the reasons behind it.' },
      { title: 'We sell or let it', text: 'Photos, viewings, offers and paperwork until the transfer is done.' },
    ],
    launchesTitle: 'New projects',
    guidesTitle: 'Get to know the areas',
    quotesTitle: 'What clients say',
    closingTitle: 'Thinking about a move?',
    notFoundTitle: 'We can’t find that page',
  },
};

/** What a brokerage has chosen. Every field is optional. */
export interface Branding {
  theme?: SiteTheme;
  colors?: BrandColors;
  font?: SiteFont;
  headingFont?: SiteFont;
  corners?: Corners;
  headlines?: HeadlineStyle;
  /** Shown in the header. Without one, the brokerage's name is set as text. */
  logo?: string;
  /** For the footer and other dark backgrounds; the main logo is used when it's missing. */
  logoOnDark?: string;
  /** The browser tab icon. Without one, the first letter of the name on the brand colour. */
  icon?: string;
  wording?: Wording;
  /** One line across the top of every page, e.g. "Demonstration site: homes and prices are invented". */
  notice?: string;
  /** Ask search engines and AI crawlers to stay away (a demo or a site that isn't open yet). */
  hideFromSearch?: boolean;
  /** Languages the website is also shown in, besides English. */
  languages?: Lang[];
}

export interface ResolvedBranding {
  theme: SiteTheme;
  colors: BrandColors;
  font: SiteFont;
  headingFont: SiteFont;
  corners: Corners;
  headlines: HeadlineStyle;
  logo?: string;
  logoOnDark?: string;
  icon?: string;
  wording: Wording;
  notice?: string;
  hideFromSearch: boolean;
  /** Besides English, in the order they're offered. */
  languages: Lang[];
}

/** What each theme uses when the brokerage hasn't chosen otherwise. */
export const THEME_DEFAULTS: Record<SiteTheme, Pick<ResolvedBranding, 'font' | 'headingFont' | 'corners' | 'headlines' | 'wording'> & { iconColor: string }> = {
  mono: { font: 'jakarta', headingFont: 'jakarta', corners: 'square', headlines: 'statement', wording: 'advisory', iconColor: '#0e0e0e' },
  harbour: { font: 'figtree', headingFont: 'figtree', corners: 'soft', headlines: 'plain', wording: 'plain', iconColor: '#0b5563' },
};

export function resolveBranding(b: Branding | null | undefined): ResolvedBranding {
  const s = b ?? {};
  const theme = pick(SITE_THEMES, s.theme) ?? 'mono';
  const d = THEME_DEFAULTS[theme];
  const font = pick(SITE_FONTS, s.font) ?? d.font;
  const colors: BrandColors = {};
  for (const k of BRAND_COLOR_KEYS) if (isHex(s.colors?.[k])) colors[k] = s.colors![k]!.toLowerCase();
  return {
    theme,
    colors,
    font,
    headingFont: pick(SITE_FONTS, s.headingFont) ?? (s.font ? font : d.headingFont),
    corners: pick(CORNERS, s.corners) ?? d.corners,
    headlines: pick(HEADLINE_STYLES, s.headlines) ?? d.headlines,
    logo: s.logo || undefined,
    logoOnDark: s.logoOnDark || undefined,
    icon: s.icon || undefined,
    wording: pick(WORDINGS, s.wording) ?? d.wording,
    notice: s.notice?.trim() || undefined,
    hideFromSearch: s.hideFromSearch === true,
    languages: EXTRA_LANGS.filter((l) => Array.isArray(s.languages) && s.languages.includes(l)),
  };
}
const pick = <T extends string>(all: readonly T[], v: unknown) => (all.includes(v as T) ? (v as T) : undefined);

/** A headline in the site's style. The text itself is written in sentence case with no full stop. */
export function headline(text: string, style: HeadlineStyle): string {
  if (style === 'plain') return text;
  return endStop(text.replace(/(^|[\s-])(\S)/g, (_, gap: string, c: string) => gap + c.toUpperCase()), style);
}
/** Closes a title that is already written the way it should read (a name, a search heading). */
export function endStop(text: string, style: HeadlineStyle): string {
  return style === 'plain' || /[.?!…]$/.test(text) ? text : `${text}.`;
}

// ─── Colours ────────────────────────────────────────────────────────────────

const HEX = /^#[0-9a-f]{6}$/i;
export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

/** WCAG relative luminance of a #rrggbb colour. */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
/** WCAG contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}
/** White or near-black, whichever reads better on this colour. */
export const textOn = (hex: string) => (contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#111111') ? '#ffffff' : '#111111');

/** Problems with a branding choice, by field, in words an editor can act on. Empty when it can be saved. */
export function brandingProblems(b: Branding): Record<string, string> {
  const out: Record<string, string> = {};
  const oneOf = (key: keyof Branding, all: readonly string[]) => {
    if (b[key] !== undefined && !all.includes(b[key] as string)) out[key] = `Choose one of: ${all.join(', ')}`;
  };
  oneOf('theme', SITE_THEMES);
  oneOf('font', SITE_FONTS);
  oneOf('headingFont', SITE_FONTS);
  oneOf('corners', CORNERS);
  oneOf('headlines', HEADLINE_STYLES);
  oneOf('wording', WORDINGS);
  for (const k of ['logo', 'logoOnDark', 'icon'] as const) {
    if (b[k] !== undefined && (typeof b[k] !== 'string' || !isMediaUrl(b[k]!))) out[k] = 'Upload an image, or give a web address starting with https://';
  }
  if (b.notice !== undefined && (typeof b.notice !== 'string' || b.notice.length > 200)) out.notice = 'Keep the notice under 200 characters';
  if (b.hideFromSearch !== undefined && typeof b.hideFromSearch !== 'boolean') out.hideFromSearch = 'Must be on or off';
  if (b.languages !== undefined && (!Array.isArray(b.languages) || !b.languages.every(isExtraLang) || new Set(b.languages).size !== b.languages.length)) out.languages = `Choose from: ${EXTRA_LANGS.join(', ')}`;
  const c = b.colors ?? {};
  for (const [k, v] of Object.entries(c)) {
    if (!BRAND_COLOR_KEYS.includes(k as keyof BrandColors)) out[`colors.${k}`] = 'Unknown colour';
    else if (!isHex(v)) out[`colors.${k}`] = 'Use a colour like #1a1a1a';
  }
  if (Object.keys(out).length) return out;
  // Colours people have to read text on or in.
  const paper = c.paper ?? '#ffffff';
  if (c.dark && contrastRatio(c.dark, '#ffffff') < 7) out['colors.dark'] = 'Too light: white text on the footer would be hard to read. Pick a darker shade';
  if (c.ink && contrastRatio(c.ink, paper) < 7) out['colors.ink'] = 'Text in this colour would be hard to read on the page background. Pick a stronger contrast';
  if (c.brand && contrastRatio(c.brand, paper) < 3) out['colors.brand'] = 'Buttons in this colour would be hard to see on the page background. Pick a stronger contrast';
  if (c.paper && luminance(c.paper) < 0.75) out['colors.paper'] = 'The page background should be white or a very light shade';
  return out;
}
