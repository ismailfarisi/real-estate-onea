'use client';

import { useEffect, useState } from 'react';
import type { LandingLanguage } from '@re/shared';
import { wordsFor } from './words';

const UNITS = [['days', 86_400_000], ['hours', 3_600_000], ['minutes', 60_000], ['seconds', 1000]] as const;

/**
 * Days, hours, minutes and seconds to a moment, ticking in the visitor's browser. The server renders
 * dashes (it can't know when the visitor reads the page), so nothing jumps when the page wakes up.
 */
export function Countdown({ endsAt, endedText, lang }: { endsAt: string; endedText?: string; lang?: LandingLanguage }) {
  const end = Date.parse(endsAt);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  if (Number.isNaN(end)) return null;
  if (now !== null && now >= end) return <p className="lp-ended">{endedText || wordsFor(lang).ended}</p>;
  let left = now === null ? null : end - now;
  return (
    <div className="lp-count" role="timer" aria-live="off">
      {UNITS.map(([label, ms]) => {
        const n = left === null ? null : Math.floor(left / ms);
        if (left !== null && n !== null) left -= n * ms;
        return (
          <div key={label}>
            <strong>{n === null ? '–' : String(n).padStart(2, '0')}</strong>
            <span>{wordsFor(lang)[label]}</span>
          </div>
        );
      })}
    </div>
  );
}
