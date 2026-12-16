'use client';

import { useEffect, useRef, useState } from 'react';
import type { LandingContent } from '@re/shared';

export type Device = 'desktop' | 'tablet' | 'phone';
/** Each device is drawn at its real width and scaled down to fit the space, so the layout is the real one. */
const WIDTH: Record<Device, number> = { desktop: 1280, tablet: 820, phone: 390 };

/**
 * The website's live preview in a frame. It is sent the draft as it changes (and again whenever it asks,
 * after loading); clicking a section in it opens that section here. Messages are exchanged with the
 * website's origin only.
 */
export function Preview({ src, content, path, selected, device, onSelect }: {
  src: string; content: LandingContent; path: string; selected?: string; device: Device; onSelect: (id: string) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const origin = new URL(src).origin;
  const [ready, setReady] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setRoom({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const latest = useRef({ content, path, selected });
  latest.current = { content, path, selected };

  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data as { type?: string; id?: unknown } | null;
      if (m?.type === 're-landing-ready') setReady((n) => n + 1);
      if (m?.type === 're-landing-select' && typeof m.id === 'string') onSelect(m.id);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [origin, onSelect]);

  // Sent a moment after the last change, so typing doesn't redraw the page on every key.
  useEffect(() => {
    const t = window.setTimeout(() => {
      frame.current?.contentWindow?.postMessage({ type: 're-landing', ...latest.current }, origin);
    }, 120);
    return () => window.clearTimeout(t);
  }, [content, path, selected, ready, origin]);

  const w = WIDTH[device];
  const scale = room.w ? Math.min(1, room.w / w) : 1;
  return (
    <div className={`lp-preview ${device}`} ref={box}>
      <iframe
        ref={frame}
        src={src}
        title="Live preview"
        style={{ width: w, height: room.h ? room.h / scale : '100%', transform: `scale(${scale})`, transformOrigin: 'top center', marginInline: scale < 1 ? (room.w - w) / 2 : undefined }}
      />
    </div>
  );
}
