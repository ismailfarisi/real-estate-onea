'use client';

import Link from './link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useI18n } from '@/lib/i18n/client';
import { splitLocale } from '@re/shared';
import { readSaved, SAVED_EVENT, SAVED_KEY, toggleSaved } from '@/lib/saved';

const subscribe = (cb: () => void) => {
  const onStorage = (e: StorageEvent) => e.key === SAVED_KEY && cb();
  window.addEventListener(SAVED_EVENT, cb);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(SAVED_EVENT, cb);
    window.removeEventListener('storage', onStorage);
  };
};
// A string snapshot keeps useSyncExternalStore stable between reads.
const snapshot = () => readSaved().join(',');
export const useSaved = () => {
  const s = useSyncExternalStore(subscribe, snapshot, () => '');
  return s ? s.split(',') : [];
};

/**
 * Back to results: if the visitor came from a search page on this site, go back to it (keeping their
 * filters and scroll position); otherwise link to the search page for this area and type.
 */
export function BackLink({ fallback }: { fallback: string }) {
  const { t } = useI18n();
  const [fromSearch, setFromSearch] = useState(false);
  useEffect(() => {
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      setFromSearch(!!ref && ref.origin === window.location.origin && /^\/(buy|rent|off-plan|saved)(\/|$)/.test(splitLocale(ref.pathname).path) && window.history.length > 1);
    } catch {
      setFromSearch(false);
    }
  }, []);
  return (
    <Link
      href={fallback}
      className="back-link"
      onClick={(e) => {
        if (fromSearch) {
          e.preventDefault();
          window.history.back();
        }
      }}
    >
      <span aria-hidden="true" className="back-arrow">←</span> {fromSearch ? t('Back to results') : t('More homes like this')}
    </Link>
  );
}

/** Opens the phone's share sheet; on a computer, copies the link. */
export function ShareButton({ title, url }: { title: string; url: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={async () => {
        const link = url || window.location.href;
        if (navigator.share) {
          try {
            await navigator.share({ title, url: link });
            return;
          } catch (e) {
            if ((e as Error).name === 'AbortError') return;
          }
        }
        try {
          await navigator.clipboard.writeText(link);
          setCopied(true);
          setTimeout(() => setCopied(false), 2500);
        } catch {
          window.prompt(t('Copy this link'), link);
        }
      }}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v7h14v-7" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>
      <span aria-live="polite">{copied ? t('Link copied') : t('Share')}</span>
    </button>
  );
}

/** Saves the home in this browser; the Saved link in the header shows the count. */
export function SaveButton({ slug, label = true }: { slug: string; label?: boolean }) {
  const { t } = useI18n();
  const saved = useSaved().includes(slug);
  return (
    <button type="button" className={`icon-btn${saved ? ' on' : ''}`} aria-pressed={saved} onClick={() => toggleSaved(slug)} aria-label={label ? undefined : saved ? t('Remove from saved homes') : t('Save this home')}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" /></svg>
      {label ? <span>{saved ? t('Saved') : t('Save')}</span> : null}
    </button>
  );
}

/** Header link to the saved homes, with a count once something is saved. */
export function SavedLink() {
  const { t } = useI18n();
  const n = useSaved().length;
  return (
    <Link href="/saved" className="saved-link" aria-label={n ? t('Saved homes, {n}', { n }) : t('Saved homes')}>
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill={n ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" /></svg>
      {n ? <span className="n">{n}</span> : null}
    </Link>
  );
}
