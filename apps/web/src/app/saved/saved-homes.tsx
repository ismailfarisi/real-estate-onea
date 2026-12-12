'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { HomeCard } from '@/components/home-card';
import { useSaved } from '@/components/listing-actions';
import type { Card } from '@/lib/api';
import type { Pic } from '@/lib/images';
import { writeSaved } from '@/lib/saved';

type Item = Card & { img: Pic };

export function SavedHomes({ phone, whatsapp }: { phone?: string; whatsapp?: string }) {
  const saved = useSaved();
  const key = saved.join(',');
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!key) {
      setItems([]);
      return;
    }
    let live = true;
    fetch(`/api/saved?slugs=${encodeURIComponent(key)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { items: Item[] }) => {
        if (!live) return;
        setItems(d.items);
        setFailed(false);
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [key]);

  if (failed) return <p className="note err" role="alert">We couldn&apos;t load your saved homes just now. Please try again in a moment.</p>;
  if (items === null) return <p className="muted" role="status">Loading your saved homes…</p>;
  if (!items.length) {
    return (
      <div className="empty">
        <p>You haven&apos;t saved any homes yet. Tap the heart on any home to keep it here.</p>
        <p><Link className="btn" href="/buy">Browse homes for sale</Link> <Link className="btn outline" href="/rent">Browse rentals</Link></p>
      </div>
    );
  }
  const gone = saved.length - items.length;
  return (
    <>
      {gone > 0 ? (
        <p className="note">
          {gone === 1 ? 'One saved home is' : `${gone} saved homes are`} no longer on the market.{' '}
          <button type="button" className="text-link" onClick={() => writeSaved(items.map((h) => h.slug))}>Remove {gone === 1 ? 'it' : 'them'}</button>
        </p>
      ) : null}
      <div className="cards">
        {items.map((h, i) => <HomeCard key={h.id} h={h} img={h.img} priority={i < 3} phone={phone} whatsapp={whatsapp} />)}
      </div>
    </>
  );
}
