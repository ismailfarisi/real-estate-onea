'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Long text clamped to a few lines with a Read more button. The button only appears when the text is
 * actually cut off, and it is checked again when the screen changes size (a phone turned sideways).
 * Without JavaScript the whole text shows.
 */
export function ReadMore({ children, lines = 6 }: { children: React.ReactNode; lines?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      if (open) return;
      setCut(el.scrollHeight - el.clientHeight > 4);
    };
    setReady(true);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  return (
    <div className="read-more">
      <div
        ref={box}
        id="about-text"
        className={`prose${ready && !open ? ' clamped' : ''}`}
        style={{ '--clamp': lines } as React.CSSProperties}
      >
        {children}
      </div>
      {ready && (cut || open) ? (
        <button type="button" className="text-link more-toggle" aria-expanded={open} aria-controls="about-text" onClick={() => setOpen((o) => !o)}>
          {open ? 'Show less' : 'Read more'}
        </button>
      ) : null}
    </div>
  );
}
