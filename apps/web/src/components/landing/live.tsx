'use client';

import { useEffect, useMemo, useState } from 'react';
import { withBrokerage, type LandingBrokerage, type LandingContent, type LandingSection } from '@re/shared';
import { LandingPage } from './page';
import type { LandingExtras, LandingMapSettings, VisitorContent, VisitorPage } from './types';

/** From the editor: the draft as it is now, the page being edited ('' = home) and the section being edited. */
interface DraftMessage { type: 're-landing'; content: LandingContent; path?: string; selected?: string }

const ID = /^[a-z0-9]{6,24}$/;
const all = (c: VisitorContent): LandingSection[] => [...c.sections, ...(c.pages ?? []).flatMap((p) => p.sections)];

/**
 * The page as the editor has it, redrawn on every change. Messages are taken from the admin panel only
 * (admin is its origin); clicking a section tells the editor to open it, and links don't navigate away.
 */
export function LiveLanding({ initial, brokerage, map, extras: first, token, admin }: {
  initial: VisitorPage; brokerage: LandingBrokerage; map: LandingMapSettings; extras: LandingExtras; token: string; admin: string;
}) {
  const [content, setContent] = useState<VisitorContent>(initial.content);
  const [path, setPath] = useState<string>();
  const [selected, setSelected] = useState<string>();
  const [extras, setExtras] = useState(first);

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== admin || e.source !== window.parent) return;
      const m = e.data as Partial<DraftMessage> | null;
      if (!m || m.type !== 're-landing' || !m.content || !Array.isArray(m.content.sections) || !m.content.branding) return;
      setContent(m.content);
      setPath(typeof m.path === 'string' && m.path ? m.path : undefined);
      setSelected(typeof m.selected === 'string' && ID.test(m.selected) ? m.selected : undefined);
    };
    window.addEventListener('message', on);
    // Ask for the editor's draft: it may have changes that aren't saved yet.
    if (window.parent !== window && admin !== 'none') window.parent.postMessage({ type: 're-landing-ready' }, admin);
    return () => window.removeEventListener('message', on);
  }, [admin]);

  // Listings and advisors come from the CRM: asked for again when those sections change.
  const wants = useMemo(() => JSON.stringify(all(content).filter((s) => s.type === 'listings' || s.type === 'team').map((s) => ({ id: s.id, type: s.type, data: s.data }))), [content]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      fetch('/landing-preview/extras', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, sections: JSON.parse(wants) }) })
        .then((r) => (r.ok ? (r.json() as Promise<LandingExtras>) : null))
        .then((x) => x && setExtras(x))
        .catch(() => undefined);
    }, 500);
    return () => window.clearTimeout(t);
  }, [wants, token]);

  // Another page of the site starts at its top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [path]);

  // The section being edited: outlined, and scrolled to when it changes.
  useEffect(() => {
    document.querySelectorAll('[data-lp-selected]').forEach((el) => el.removeAttribute('data-lp-selected'));
    if (!selected) return;
    const el = document.querySelector(`[data-lp-section="${selected}"]`);
    el?.setAttribute('data-lp-selected', '');
    // Scrolls this page only: scrollIntoView would scroll the editor around the frame too.
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 64, behavior: 'smooth' });
  }, [selected, path]);
  // Content changes re-render the sections; keep the outline on the one being edited.
  useEffect(() => {
    if (selected) document.querySelector(`[data-lp-section="${selected}"]`)?.setAttribute('data-lp-selected', '');
  });

  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    const a = t.closest('a');
    if (a && !(a.getAttribute('href') ?? '').startsWith('#')) e.preventDefault();
    const id = t.closest('[data-lp-section]')?.getAttribute('data-lp-section');
    if (id && admin !== 'none') window.parent.postMessage({ type: 're-landing-select', id }, admin);
  };

  const page: VisitorPage = { ...initial, content: withBrokerage(content, brokerage) };
  return (
    <div className="lp-live" onClickCapture={onClick}>
      <LandingPage page={page} map={map} extras={extras} preview="live" path={path} />
    </div>
  );
}
