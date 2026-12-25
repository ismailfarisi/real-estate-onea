import type { Lang } from '@re/shared';
import type { Dict } from './core';

/** interactive: the words the page's interactive parts use, sent to the browser. pages: the rest, which stays on the server. */
export interface Dictionary { interactive: Dict; pages: Dict }

const EMPTY: Dictionary = { interactive: {}, pages: {} };
const FILES: Record<Lang, () => Promise<Dictionary>> = {
  en: async () => EMPTY,
  ar: () => import('./ar').then((m) => m.ar),
};
export const dictionary = (lang: Lang) => FILES[lang]();
