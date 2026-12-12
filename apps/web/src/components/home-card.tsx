import Link from 'next/link';
import type { Card } from '@/lib/api';
import { beds, price, PURPOSE_TEXT, typeText } from '@/lib/format';

export function HomeCard({ h, priority }: { h: Card; priority?: boolean }) {
  return (
    <Link href={`/properties/${h.slug}`} className="home">
      <figure>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={h.images[0] ?? '/placeholder/1.svg'} alt="" loading={priority ? 'eager' : 'lazy'} />
        <span>{PURPOSE_TEXT[h.purpose]}</span>
      </figure>
      <div className="price">{price(h.price, h.purpose, h.rentFrequency)}</div>
      <h3>{h.title}</h3>
      <div className="meta">
        <span>{h.areaName ?? h.community}</span>
        {beds(h.bedrooms) ? <span>{beds(h.bedrooms)}</span> : null}
        {h.sizeSqft ? <span>{h.sizeSqft.toLocaleString('en-AE')} sq ft</span> : null}
        <span>{typeText(h.propertyType)}</span>
      </div>
    </Link>
  );
}

export function Homes({ items, lead }: { items: Card[]; lead?: boolean }) {
  return (
    <div className={`homes${lead && items.length >= 3 ? ' lead' : ''}`}>
      {items.map((h, i) => <HomeCard key={h.id} h={h} priority={i < 3} />)}
    </div>
  );
}

export function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}
