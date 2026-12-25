/**
 * The website's languages. English is the language a brokerage writes in; any other language here can
 * be switched on per brokerage (Branding.languages) and gets its own addresses (/ar/buy).
 * To add one: add it to LANGS, add its words to apps/web/src/lib/i18n, and translate the content.
 */
export const LANGS = {
  en: { name: 'English', native: 'English', dir: 'ltr', locale: 'en-AE', og: 'en_AE' },
  ar: { name: 'Arabic', native: 'العربية', dir: 'rtl', locale: 'ar-AE', og: 'ar_AE' },
} as const;
export type Lang = keyof typeof LANGS;
export const DEFAULT_LANG = 'en' satisfies Lang;
/** The languages text can be translated into. */
/** Every language, English first. */
export const LANG_CODES = Object.keys(LANGS) as Lang[];
export const EXTRA_LANGS = (Object.keys(LANGS) as Lang[]).filter((l) => l !== DEFAULT_LANG);
export const isLang = (v: unknown): v is Lang => typeof v === 'string' && Object.hasOwn(LANGS, v);
export const isExtraLang = (v: unknown): v is Lang => isLang(v) && v !== DEFAULT_LANG;

/** "/buy" in English, "/ar/buy" in Arabic. Outside addresses, anchors and files are left alone. */
export function localePath(lang: Lang, path: string): string {
  if (lang === DEFAULT_LANG || !path.startsWith('/') || path.startsWith('//')) return path;
  return path === '/' ? `/${lang}` : path.startsWith('/?') || path.startsWith('/#') ? `/${lang}${path.slice(1)}` : `/${lang}${path}`;
}

/** Splits "/ar/buy" into its language and the address without it. */
export function splitLocale(path: string): { lang: Lang; path: string } {
  const m = /^\/([a-z]{2})(?=\/|$)(.*)$/.exec(path);
  return m && isLang(m[1]) ? { lang: m[1], path: m[2] || '/' } : { lang: DEFAULT_LANG, path };
}

/** What can be translated, and the fields of each that visitors read. */
export const TRANSLATABLE = {
  tenant: {
    label: 'Brokerage details',
    fields: { name: 200, descriptor: 200, tagline: 300, promise: 300, address: 300, notice: 200 },
  },
  area: { label: 'Areas', fields: { name: 160 } },
  listing: { label: 'Listings', fields: { title: 220, description: 10_000, community: 160, building: 160 } },
  content: {
    label: 'Website content',
    fields: { title: 220, excerpt: 1000, body: 50_000, seoTitle: 70, seoDescription: 200, developer: 160, location: 200, handover: 60 },
  },
  agent: { label: 'Advisors', fields: { name: 200, bio: 4000 } },
} as const satisfies Record<string, { label: string; fields: Record<string, number> }>;
export type TranslatableEntity = keyof typeof TRANSLATABLE;
export const TRANSLATABLE_ENTITIES = Object.keys(TRANSLATABLE) as TranslatableEntity[];

/** machine: written by software and not read by a speaker yet. checked: a person who speaks the language has read it. */
export const TRANSLATION_STATUSES = ['machine', 'checked'] as const;
export type TranslationStatus = (typeof TRANSLATION_STATUSES)[number];
