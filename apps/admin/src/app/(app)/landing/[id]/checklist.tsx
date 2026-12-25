'use client';

import { useEffect, useRef } from 'react';
import type { LandingCheck } from '@re/shared';

/** What is worth fixing before the page goes live. Each item opens the place to fix it; publishing stays possible. */
export function Checklist({ items, label, onPublish, onOpen, onClose }: { items: LandingCheck[]; label: string; onPublish: () => void; onOpen: (item: LandingCheck) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
  }, []);
  return (
    <dialog ref={box} className="lp-library lp-checks" onClose={onClose} onClick={(e) => e.target === box.current && box.current?.close()}>
      <header>
        <div>
          <h3>Before you publish</h3>
          <p className="muted small">{items.length === 1 ? 'One thing is' : `${items.length} things are`} worth a look.</p>
        </div>
        <button type="button" className="btn ghost small" onClick={() => box.current?.close()} aria-label="Close">✕</button>
      </header>
      <ul>
        {items.map((x, i) => (
          <li key={i}>
            <span>{x.text}</span>
            <button type="button" className="btn small" onClick={() => { onOpen(x); box.current?.close(); }}>Fix</button>
          </li>
        ))}
      </ul>
      <footer>
        <button type="button" className="btn small" onClick={() => box.current?.close()}>Keep editing</button>
        <button type="button" className="btn primary small" onClick={onPublish}>{label} anyway</button>
      </footer>
    </dialog>
  );
}
