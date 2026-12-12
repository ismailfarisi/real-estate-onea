'use client';

import Link from 'next/link';

/** Shown when a page can't load, usually because the listings service is briefly unavailable. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="wrap page-top" style={{ minHeight: '50vh' }}>
      <h1 className="display sm">We Couldn’t Load This Page.</h1>
      <p className="lede">Please try again in a moment, or call or WhatsApp us and we’ll help straight away.</p>
      <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn" type="button" onClick={reset}>Try again</button>
        <Link className="btn outline" href="/contact">Contact us</Link>
      </p>
      {error.digest ? <p className="muted small">Reference {error.digest}</p> : null}
    </main>
  );
}
