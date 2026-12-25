'use client';

import { usePathname } from 'next/navigation';
import { LANGS, localePath, splitLocale, type Lang } from '@re/shared';
import { useI18n } from '@/lib/i18n/client';

/** The same page in the site's other languages. A full page load, so the reading direction and fonts change with it. */
export function LanguageSwitch({ languages }: { languages: Lang[] }) {
  const { lang } = useI18n();
  const { path } = splitLocale(usePathname());
  return (
    <span className="lang-switch">
      {languages.filter((l) => l !== lang).map((l) => (
        <a key={l} href={localePath(l, path)} hrefLang={l} lang={l} dir={LANGS[l].dir}>{LANGS[l].native}</a>
      ))}
    </span>
  );
}
