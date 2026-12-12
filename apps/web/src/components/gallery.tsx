'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/** Five photos in a grid with buttons for the rest; any photo opens a full-screen viewer (arrow keys, swipe, thumbnails). */
export function Gallery({ images, title, extras }: { images: string[]; title: string; extras?: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(0);
  const touch = useRef<number | null>(null);
  const list = images.length ? images : ['/placeholder/1.svg'];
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

  return (
    <>
      <div className="gallery">
        {list.slice(0, 5).map((src, k) => (
          <button key={src + k} type="button" onClick={() => open(k)} aria-label={`Open photo ${k + 1} of ${list.length}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={k === 0 ? title : ''} loading={k === 0 ? 'eager' : 'lazy'} />
          </button>
        ))}
        <div className="tools">
          <button type="button" className="btn small" onClick={() => open(0)}>{list.length} photos</button>
          {extras}
        </div>
      </div>
      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={`${title}: photos`}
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
          <button type="button" className="close" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <div className="stage">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={list[i]} alt={`${title}, photo ${i + 1}`} />
        </div>
        {list.length > 1 ? (
          <>
            <button type="button" className="nav prev" onClick={() => go(-1)} aria-label="Previous photo">←</button>
            <button type="button" className="nav next" onClick={() => go(1)} aria-label="Next photo">→</button>
            <div className="thumbs">
              {list.map((src, k) => (
                <button key={src + k} type="button" aria-current={k === i} onClick={() => setI(k)} aria-label={`Photo ${k + 1}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          </>
        ) : null}
      </dialog>
    </>
  );
}
