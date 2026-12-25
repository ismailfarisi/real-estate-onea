'use client';

import Link from '@/components/link';
import { headline } from '@re/shared';
import { useI18n } from '@/lib/i18n/client';

/** Shown when a page can't load, usually because the listings service is briefly unavailable. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n();
  // The layout is still on the page: it says which headline style the site uses.
  const style = typeof document !== 'undefined' && document.documentElement.dataset.headlines === 'plain' ? 'plain' : 'statement';
  return (
    <main className="wrap page-top" style={{ minHeight: '50vh' }}>
      <h1 className="display sm">{headline(t('We couldn’t load this page'), style)}</h1>
      <p className="lede">{t('Please try again in a moment, or call or WhatsApp us and we’ll help straight away.')}</p>
      <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn" type="button" onClick={reset}>{t('Try again')}</button>
        <Link className="btn outline" href="/contact">{t('Contact us')}</Link>
      </p>
      {error.digest ? <p className="muted small">{t('Reference {code}', { code: error.digest })}</p> : null}
    </main>
  );
}
