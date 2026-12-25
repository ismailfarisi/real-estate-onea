/**
 * The website's words in more than one language, used on the server and in the browser.
 *
 * Text is written in English where it's used, wrapped in t(): t('Popular searches'). A language's file
 * (ar.ts) maps that English to its own words. English itself needs no file, and a text with no
 * translation yet shows in English. To add a language: add it to LANGS in packages/shared, write its
 * file next to ar.ts, and list it in dictionaries.ts.
 */
import { DEFAULT_LANG, LANGS, localePath, type Lang } from '@re/shared';

/** One text, or its forms by number ("one", "two", "few", "many", "other"); {n} is the number. */
export type Entry = string | (Partial<Record<Intl.LDMLPluralRule, string>> & { other: string });
export type Dict = Record<string, Entry>;
export type Vars = Record<string, string | number>;

export interface I18n {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  /** The text in this language, with {name} filled in. */
  t: (text: string, vars?: Vars) => string;
  /** The right form for a number. {n} is the number, written with thousands separators. */
  tn: (n: number, one: string, many: string, vars?: Vars) => string;
  /** An address on this site, in this language. */
  href: (path: string) => string;
}

const NUMBER = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text);

export function makeI18n(lang: Lang, dict: Dict = {}): I18n {
  const rules = lang === DEFAULT_LANG ? null : new Intl.PluralRules(lang);
  const entry = (text: string): Entry | undefined => (Object.hasOwn(dict, text) ? dict[text] : undefined);
  return {
    lang,
    dir: LANGS[lang].dir,
    t(text, vars) {
      const e = entry(text);
      return fill(e === undefined ? text : typeof e === 'string' ? e : e.other, vars);
    },
    tn(n, one, many, vars) {
      const all = { n: NUMBER.format(n), ...vars };
      const e = rules ? entry(many) : undefined;
      if (e === undefined) return fill(n === 1 ? one : many, all);
      return fill(typeof e === 'string' ? e : (e[rules!.select(n)] ?? e.other), all);
    },
    href: (path) => localePath(lang, path),
  };
}

export const EN = makeI18n(DEFAULT_LANG);
