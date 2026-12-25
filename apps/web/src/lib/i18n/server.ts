import 'server-only';
import { cache } from 'react';
import { notFound } from 'next/navigation';
import { lang as rootLang } from 'next/root-params';
import { DEFAULT_LANG, isLang, LANGS, localePath, type Lang } from '@re/shared';
import * as api from '../api';
import { brandOf, type Brand } from '../brand';
import { dictionary } from './dictionaries';
import { makeI18n, type I18n } from './core';

/**
 * What the site's pages read from: the brokerage's public API and its look, in the page's language
 * (the [lang] part of the address: see proxy.ts). Route handlers and landing pages have no such part
 * and use lib/api directly.
 */
export const siteLang = async (): Promise<Lang> => {
  const l = (await rootLang()) as string;
  return isLang(l) ? l : DEFAULT_LANG;
};

export const pub: typeof api.pub = async (path, query = {}, opts) => {
  const lang = await siteLang();
  return api.pub(path, lang === DEFAULT_LANG ? query : { ...query, lang }, opts);
};
export const getSite = async () => api.getSite(await siteLang());
export const getFacets = () => pub<api.Facets>('/facets');

export interface SiteI18n extends I18n {
  /** Every language the site is shown in, English first. One entry when it's English only. */
  languages: Lang[];
  /** A page's own address and the same page in the other languages, for search engines. */
  alternates: (path: string) => { canonical: string; languages?: Record<string, string> };
}

/** The site as it is, without checking that the language is switched on: for the layout and the "not found" page. */
export const openSite = cache(async (): Promise<{ i: SiteI18n; brand: Brand }> => {
  const [asked, site] = await Promise.all([siteLang(), getSite()]);
  const languages: Lang[] = [DEFAULT_LANG, ...brandOf(site).languages];
  const lang = languages.includes(asked) ? asked : DEFAULT_LANG;
  const d = await dictionary(lang);
  const i = makeI18n(lang, { ...d.pages, ...d.interactive });
  return {
    brand: brandOf(site, i),
    i: {
      ...i,
      languages,
      alternates: (path) => ({
        canonical: i.href(path),
        ...(languages.length > 1 ? { languages: { ...Object.fromEntries(languages.map((l) => [LANGS[l].locale, localePath(l, path)])), 'x-default': path } } : {}),
      }),
    },
  };
});

/** The words for this page. A language the brokerage hasn't switched on has no pages. */
export async function getI18n(): Promise<SiteI18n> {
  const { i } = await openSite();
  if (i.lang !== (await siteLang())) notFound();
  return i;
}
export async function getBrand(): Promise<Brand> {
  const { i, brand } = await openSite();
  if (i.lang !== (await siteLang())) notFound();
  return brand;
}
