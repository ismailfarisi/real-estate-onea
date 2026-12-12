import Link from 'next/link';
import type { Card } from '@/lib/api';
import { beds, listedOn, perSqft, price, PURPOSE_TEXT, typeText } from '@/lib/format';
import { Bath, Bed, Phone, Size, WhatsApp } from './icons';

/**
 * A square card: photo with its purpose and photo count, the price with price per sq ft,
 * an icon row, the area, and quick call / WhatsApp actions. The whole card opens the listing.
 */
export function HomeCard({ h, priority, phone, whatsapp }: { h: Card; priority?: boolean; phone?: string; whatsapp?: string }) {
  const href = `/properties/${h.slug}`;
  const ppsf = perSqft(h.price, h.sizeSqft, h.purpose);
  const listed = listedOn(h.approvedAt);
  return (
    <article className="card">
      <figure>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={h.images[0] ?? '/placeholder/1.svg'} alt="" loading={priority ? 'eager' : 'lazy'} />
        <span className="tag">{PURPOSE_TEXT[h.purpose]}</span>
        {h.images.length > 1 ? <span className="count">{h.images.length} photos{h.videoUrl ? ' · video' : ''}</span> : null}
      </figure>
      <div className="body">
        <div className="price">{price(h.price, h.purpose, h.rentFrequency)}{ppsf ? <span className="ppsf">{ppsf}</span> : null}</div>
        <h3><Link href={href}>{h.title}</Link></h3>
        <div className="icons">
          {beds(h.bedrooms) ? <span><Bed />{beds(h.bedrooms)}</span> : null}
          {h.bathrooms ? <span><Bath />{h.bathrooms} bath{h.bathrooms === 1 ? '' : 's'}</span> : null}
          {h.sizeSqft ? <span><Size />{h.sizeSqft.toLocaleString('en-AE')} sq ft</span> : null}
        </div>
        <div className="where">{typeText(h.propertyType)} · {[h.building, h.areaName ?? h.community].filter(Boolean).join(', ')}</div>
      </div>
      <div className="foot">
        <small>{listed ?? h.reference}</small>
        <span className="acts">
          {phone ? <a className="btn outline small" href={`tel:${phone.replace(/\s/g, '')}`} aria-label={`Call about ${h.title}`}><Phone /></a> : null}
          {whatsapp ? <a className="btn wa small" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello, I'm interested in ${h.reference}: ${h.title}`)}`} aria-label={`WhatsApp about ${h.title}`}><WhatsApp /></a> : null}
        </span>
      </div>
    </article>
  );
}

export function Homes({ items, phone, whatsapp }: { items: Card[]; phone?: string; whatsapp?: string }) {
  return (
    <div className="cards">
      {items.map((h, i) => <HomeCard key={h.id} h={h} priority={i < 3} phone={phone} whatsapp={whatsapp} />)}
    </div>
  );
}

export function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export const digits = (v?: string | null) => v?.replace(/[^\d]/g, '') || undefined;
