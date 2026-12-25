'use client';

import Link from '@/components/link';
import { useEffect, useState } from 'react';
import { HomeCard } from '@/components/home-card';
import { useSaved } from '@/components/listing-actions';
import type { Card } from '@/lib/api';
import type { Pic } from '@/lib/images';
import { useI18n } from '@/lib/i18n/client';
import { writeSaved } from '@/lib/saved';

type Item = Card & { img: Pic };

export function SavedHomes({ phone, whatsapp }: { phone?: string; whatsapp?: string }) {
  const i = useI18n();
  const { t } = i;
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
    fetch(`/api/saved?slugs=${encodeURIComponent(key)}${i.lang === 'en' ? '' : `&lang=${i.lang}`}`)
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
  }, [key, i.lang]);

  if (failed) return <p className="note err" role="alert">{t('We couldn\'t load your saved homes just now. Please try again in a moment.')}</p>;
  if (items === null) return <p className="muted" role="status">{t('Loading your saved homes…')}</p>;
  if (!items.length) {
    return (
      <div className="empty">
        <p>{t('You haven\'t saved any homes yet. Tap the heart on any home to keep it here.')}</p>
        <p><Link className="btn" href="/buy">{t('Browse homes for sale')}</Link> <Link className="btn outline" href="/rent">{t('Browse rentals')}</Link></p>
      </div>
    );
  }
  const gone = saved.length - items.length;
  return (
    <>
      {gone > 0 ? (
        <p className="note">
          {i.tn(gone, 'One saved home is no longer on the market.', '{n} saved homes are no longer on the market.')}{' '}
          <button type="button" className="text-link" onClick={() => writeSaved(items.map((h) => h.slug))}>{i.tn(gone, 'Remove it', 'Remove them')}</button>
        </p>
      ) : null}
      <div className="cards">
        {items.map((h, k) => <HomeCard key={h.id} h={h} i={i} img={h.img} priority={k < 3} phone={phone} whatsapp={whatsapp} />)}
      </div>
    </>
  );
}
