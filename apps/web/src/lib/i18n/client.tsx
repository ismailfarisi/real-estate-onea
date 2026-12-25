'use client';

import { createContext, useContext, useMemo } from 'react';
import type { Lang } from '@re/shared';
import { EN, makeI18n, type Dict, type I18n } from './core';

const Context = createContext<I18n>(EN);

/** Gives the page's interactive parts its language. Sits once in the layout. */
export function LangProvider({ lang, dict, children }: { lang: Lang; dict: Dict; children: React.ReactNode }) {
  const value = useMemo(() => makeI18n(lang, dict), [lang, dict]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useI18n = () => useContext(Context);
