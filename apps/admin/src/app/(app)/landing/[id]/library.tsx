'use client';

import { useEffect, useRef } from 'react';
import { LANDING_SECTION_INFO, type LandingSectionType } from '@re/shared';

/** The section types, grouped by what they're for. */
const GROUPS: [string, LandingSectionType[]][] = [
  ['Open the page', ['hero', 'highlights', 'countdown']],
  ['Show the project', ['about', 'units', 'payment_plan', 'gallery', 'video', 'floor_plans', 'amenities', 'map']],
  ['Build trust', ['features', 'developer', 'testimonials', 'logos', 'team', 'listings']],
  ['Get leads', ['enquiry', 'brochure', 'cta']],
  ['More', ['faq', 'text']],
];

/** Picks a section type to add; opened as a dialog over the editor. */
export function Library({ onPick, onClose, where }: { onPick: (t: LandingSectionType) => void; onClose: () => void; where: string }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    box.current?.showModal();
  }, []);
  return (
    <dialog ref={box} className="lp-library" onClose={onClose} onClick={(e) => e.target === box.current && box.current?.close()}>
      <header>
        <div>
          <h3>Add a section</h3>
          <p className="muted small">{where}</p>
        </div>
        <button type="button" className="btn ghost small" onClick={() => box.current?.close()} aria-label="Close">✕</button>
      </header>
      {GROUPS.map(([title, types]) => (
        <section key={title}>
          <h4>{title}</h4>
          <div className="lp-library-grid">
            {types.map((t) => (
              <button key={t} type="button" onClick={() => { onPick(t); box.current?.close(); }}>
                <b>{LANDING_SECTION_INFO[t].label}</b>
                <span>{LANDING_SECTION_INFO[t].help}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </dialog>
  );
}
