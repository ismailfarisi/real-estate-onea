'use client';

import { useRef } from 'react';

/** The phone menu: a button that opens the section links, and closes again once one is chosen. */
export function LandingMenu({ items, label = 'Menu' }: { items: { label: string; href: string }[]; label?: string }) {
  const box = useRef<HTMLDetailsElement>(null);
  return (
    <details className="lp-burger" ref={box}>
      <summary aria-label={label}><span /><span /><span /></summary>
      <nav aria-label="Sections" onClick={() => box.current?.removeAttribute('open')}>
        {items.map((m) => <a key={m.href} href={m.href}>{m.label}</a>)}
      </nav>
    </details>
  );
}
