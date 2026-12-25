'use client';

import Link from './link';
import { useI18n } from '@/lib/i18n/client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface MapPin { id: string; lat: number; lng: number; label: string; href?: string; title?: string; image?: string; sub?: string }

const TILE = 256;
const clampLat = (lat: number) => Math.max(-85, Math.min(85, lat));
/** Web Mercator: degrees to world pixels at a zoom level. */
const project = (lat: number, lng: number, z: number) => {
  const s = TILE * 2 ** z;
  const r = (clampLat(lat) * Math.PI) / 180;
  return { x: ((lng + 180) / 360) * s, y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * s };
};
const unproject = (x: number, y: number, z: number) => {
  const s = TILE * 2 ** z;
  const n = Math.PI - (2 * Math.PI * y) / s;
  return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng: (x / s) * 360 - 180 };
};

/** The zoom and centre that fit every pin in a box of this size. */
function fit(pins: MapPin[], w: number, h: number, maxZoom: number) {
  if (!pins.length) return { center: { lat: 25.15, lng: 55.22 }, zoom: 11 };
  const lats = pins.map((p) => p.lat);
  const lngs = pins.map((p) => p.lng);
  const box = { n: Math.max(...lats), s: Math.min(...lats), e: Math.max(...lngs), w: Math.min(...lngs) };
  let zoom = maxZoom;
  for (; zoom > 3; zoom--) {
    const a = project(box.n, box.w, zoom);
    const b = project(box.s, box.e, zoom);
    if (b.x - a.x < w - 80 && b.y - a.y < h - 100) break;
  }
  return { center: { lat: (box.n + box.s) / 2, lng: (box.e + box.w) / 2 }, zoom };
}

/**
 * A small slippy map over raster tiles (OpenStreetMap by default; any provider's tile address,
 * with its key, can be set in MAP_TILE_URL). No map library: tiles are plain images and pins are links.
 */
export function SlippyMap({ pins, tileUrl, attribution, maxZoom = 16, className = '', label }: { pins: MapPin[]; tileUrl: string; attribution: string; maxZoom?: number; className?: string; label?: string }) {
  const { t } = useI18n();
  const name = label ?? t('Map');
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<{ center: { lat: number; lng: number }; zoom: number } | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit the pins once the map knows its size, and again when the pins change.
  const key = pins.map((p) => p.id).join(',');
  useEffect(() => {
    if (size.w && size.h) setView(fit(pins, size.w, size.h, Math.min(maxZoom, 15)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, size.w > 0, size.h > 0]);

  const zoomBy = useCallback((d: number) => setView((v) => (v ? { ...v, zoom: Math.max(3, Math.min(maxZoom, v.zoom + d)) } : v)), [maxZoom]);

  if (!view) return <div ref={box} className={`map ${className}`} dir="ltr" role="region" aria-label={name} />;

  const z = view.zoom;
  const c = project(view.center.lat, view.center.lng, z);
  const left = c.x - size.w / 2;
  const top = c.y - size.h / 2;
  const n = 2 ** z;
  const tiles: { x: number; y: number; key: string; src: string }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      const src = tileUrl.replace('{z}', String(z)).replace('{x}', String(wx)).replace('{y}', String(ty)).replace('{s}', 'abc'[(wx + ty) % 3]);
      tiles.push({ x: tx * TILE - left, y: ty * TILE - top, key: `${z}/${tx}/${ty}`, src });
    }
  }
  const shown = active ? pins.find((p) => p.id === active) : undefined;

  return (
    <div
      ref={box}
      className={`map ${className}${dragging ? ' dragging' : ''}`}
      dir="ltr"
      role="region"
      aria-label={name}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button, a')) return;
        drag.current = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, moved: false };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setDragging(true);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
        setView({ zoom: z, center: unproject(d.cx - dx, d.cy - dy, z) });
      }}
      onPointerUp={() => {
        if (drag.current && !drag.current.moved) setActive(null);
        drag.current = null;
        setDragging(false);
      }}
      onKeyDown={(e) => {
        const step = 80;
        const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (moves[e.key] && e.target === e.currentTarget) {
          e.preventDefault();
          setView({ zoom: z, center: unproject(c.x + moves[e.key][0], c.y + moves[e.key][1], z) });
        } else if (e.key === '+' || e.key === '=') zoomBy(1);
        else if (e.key === '-') zoomBy(-1);
      }}
      tabIndex={0}
    >
      <div className="layer" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {tiles.map((t) => <img key={t.key} src={t.src} alt="" draggable={false} style={{ left: t.x, top: t.y }} />)}
      </div>
      {pins.map((p) => {
        const pt = project(p.lat, p.lng, z);
        const x = pt.x - left;
        const y = pt.y - top;
        if (x < -60 || y < -20 || x > size.w + 60 || y > size.h + 40) return null;
        return (
          <button key={p.id} type="button" className={`pin${active === p.id ? ' on' : ''}`} style={{ left: x, top: y }} onClick={() => setActive(p.id === active ? null : p.id)} aria-label={`${p.label}${p.title ? `, ${p.title}` : ''}`}>
            {p.label}
          </button>
        );
      })}
      {shown?.href ? (
        <Link className="peek" href={shown.href}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {shown.image ? <img src={shown.image} alt="" /> : <span />}
          <div><b>{shown.label}</b>{shown.title}{shown.sub ? <><br /><span className="muted">{shown.sub}</span></> : null}</div>
        </Link>
      ) : null}
      <div className="zoom">
        <button type="button" onClick={() => zoomBy(1)} aria-label={t('Zoom in')}>+</button>
        <button type="button" onClick={() => zoomBy(-1)} aria-label={t('Zoom out')}>−</button>
      </div>
      <div className="attrib">{attribution}</div>
    </div>
  );
}
