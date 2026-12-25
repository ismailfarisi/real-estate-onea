'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useI18n } from '@/lib/i18n/client';
import type { Pic } from '@/lib/images';

/**
 * Photos. On larger screens: five in a grid. On phones: one full-width photo at a time that you swipe
 * through, with a counter. Any photo opens a full-screen viewer (arrow keys, swipe, thumbnails).
 * Photos run left to right on an Arabic page too, so the arrows, swipes and counter keep agreeing.
 */
export function Gallery({ images, title, extras, top, lang }: { images: Pic[]; title: string; extras?: React.ReactNode; top?: React.ReactNode; lang?: 'en' | 'ar' }) {
  const { t, tn, dir } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(0);
  const touch = useRef<number | null>(null);
  const list: Pic[] = images.length ? images : [{ src: '/placeholder/1.svg' }];
  const open = (k: number) => {
    setI(k);
    dialog.current?.showModal();
  };
  const go = useCallback((d: number) => setI((k) => (k + d + list.length) % list.length), [list.length]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  }, [go]);

  // Keep the phone strip's counter in step with the photo in view.
  const onScroll = () => {
    const el = strip.current;
    if (el && el.clientWidth) setShown(Math.round(el.scrollLeft / el.clientWidth));
  };
  const step = (d: number) => strip.current?.scrollBy({ left: d * strip.current.clientWidth, behavior: 'smooth' });

  return (
    <>
      <div className="gallery-wrap" dir="ltr">
        <div className="gallery">
          {list.slice(0, 5).map((p, k) => (
            <button key={p.src + k} type="button" onClick={() => open(k)} aria-label={t('Open photo {n} of {total}', { n: k + 1, total: list.length })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.src} srcSet={p.srcSet} sizes={k === 0 ? '(max-width: 1080px) 100vw, 50vw' : '25vw'} alt={k === 0 ? title : ''} loading={k === 0 ? 'eager' : 'lazy'} />
            </button>
          ))}
        </div>

        <div className="swipe" ref={strip} onScroll={onScroll} role="region" aria-roledescription="carousel" aria-label={t('{title}: photos', { title })} tabIndex={0}>
          {list.map((p, k) => (
            <button key={p.src + k} type="button" onClick={() => open(k)} aria-label={t('Photo {n} of {total}, open full screen', { n: k + 1, total: list.length })}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.src} srcSet={p.srcSet} sizes="100vw" alt={k === 0 ? title : ''} loading={k === 0 ? 'eager' : 'lazy'} fetchPriority={k === 0 ? 'high' : undefined} />
            </button>
          ))}
        </div>
        {list.length > 1 ? (
          <>
            <span className="swipe-count" aria-live="polite">{shown + 1} / {list.length}</span>
            <button type="button" className="swipe-nav prev" onClick={() => step(-1)} aria-label={t('Previous photo')}>←</button>
            <button type="button" className="swipe-nav next" onClick={() => step(1)} aria-label={t('Next photo')}>→</button>
          </>
        ) : null}

        {top ? <div className="gallery-top">{top}</div> : null}
        <div className="tools">
          <button type="button" className="btn small all-photos" dir={dir === 'rtl' ? dir : undefined} onClick={() => open(0)}>{lang === 'ar' ? <bdi>{`الصور (${list.length})`}</bdi> : tn(list.length, '{n} photo', '{n} photos')}</button>
          {extras}
        </div>
      </div>

      <dialog
        ref={dialog}
        className="lightbox"
        dir="ltr"
        aria-label={t('{title}: photos', { title })}
        onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touch.current === null) return;
          const dx = e.changedTouches[0].clientX - touch.current;
          if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
          touch.current = null;
        }}
      >
        <div className="bar">
          <span>{i + 1} / {list.length}</span>
          <button type="button" className="close" onClick={() => dialog.current?.close()}>{lang === 'ar' ? 'إغلاق' : t('Close')}</button>
        </div>
        <div className="stage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={list[i].src} srcSet={list[i].srcSet} sizes="100vw" alt={t('{title}, photo {n}', { title, n: i + 1 })} />
        </div>
        {list.length > 1 ? (
          <>
            <button type="button" className="nav prev" onClick={() => go(-1)} aria-label={t('Previous photo')}>←</button>
            <button type="button" className="nav next" onClick={() => go(1)} aria-label={t('Next photo')}>→</button>
            <div className="thumbs">
              {list.map((p, k) => (
                <button key={p.src + k} type="button" aria-current={k === i} onClick={() => setI(k)} aria-label={t('Photo {n}', { n: k + 1 })}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.src} srcSet={p.srcSet} sizes="80px" alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
