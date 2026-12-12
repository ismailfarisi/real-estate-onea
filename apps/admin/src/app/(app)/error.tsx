'use client';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="empty" style={{ alignItems: 'flex-start', textAlign: 'left' }}>
      <b>Something went wrong loading this page</b>
      <p>Try again in a moment. If it keeps happening, the reference below helps whoever looks after the system.</p>
      {error.digest ? <code className="muted">{error.digest}</code> : null}
      <button className="btn" type="button" onClick={reset}>Try again</button>
    </div>
  );
}
