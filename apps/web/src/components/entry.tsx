import { DEFAULT_LANG, type TranslationStatus } from '@re/shared';
import { isPlaceholder, paragraphs, stripPlaceholder } from '@/lib/format';
import { getI18n } from '@/lib/i18n/server';

/**
 * Renders a CMS body (plain text with ## headings). A paragraph that starts with "[Placeholder…]"
 * is text the brokerage still has to supply, so it shows in a dashed box labelled Placeholder.
 * On a translated page it says when the text was translated by software, or is only there in English.
 */
export async function Body({ text, translation }: { text: string | null | undefined; translation?: TranslationStatus | null }) {
  const { t, lang } = await getI18n();
  return (
    <>
      <TranslationNote status={translation} />
      <div className="prose" {...(translation === null ? ENGLISH : {})}>
        {paragraphs(text).map((b, i) => ('h' in b ? <h2 key={i}>{b.h}</h2> : isPlaceholder(b.p) ? <p key={i} className="placeholder" data-label={lang === DEFAULT_LANG ? undefined : t('Placeholder')}>{stripPlaceholder(b.p)}</p> : <p key={i}>{b.p}</p>))}
      </div>
    </>
  );
}

/** For text shown in English on a page in another language. */
export const ENGLISH = { lang: 'en', dir: 'ltr' } as const;

/** undefined: an English page, nothing to say. null: no translation yet. machine: no speaker has read it yet. */
export async function TranslationNote({ status }: { status?: TranslationStatus | null }) {
  if (status === undefined || status === 'checked') return null;
  const { t } = await getI18n();
  return <p className="translation-note">{status === null ? t('This text is only available in English for now.') : t('Translated automatically. A person has not checked it yet.')}</p>;
}
