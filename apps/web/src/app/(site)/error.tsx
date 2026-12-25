'use client';

import Link from 'next/link';
import { headline } from '@re/shared';

/** Shown when a page can't load, usually because the listings service is briefly unavailable. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // The layout is still on the page: it says which headline style the site uses.
  const style = typeof document !== 'undefined' && document.documentElement.dataset.headlines === 'plain' ? 'plain' : 'statement';
  return (
    <main className="wrap page-top" style={{ minHeight: '50vh' }}>
      <h1 className="display sm">{headline('We couldn’t load this page', style)}</h1>
      <p className="lede">Please try again in a moment, or call or WhatsApp us and we’ll help straight away.</p>
      <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn" type="button" onClick={reset}>Try again</button>
        <Link className="btn outline" href="/contact">Contact us</Link>
      </p>
      {error.digest ? <p className="muted small">Reference {error.digest}</p> : null}
    </main>
  );
}
