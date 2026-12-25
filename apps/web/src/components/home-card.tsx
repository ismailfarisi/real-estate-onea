import Link from './link';
import type { Card } from '@/lib/api';
import { beds, listedOn, perSqft, price, PURPOSE_TEXT, sqft, typeText } from '@/lib/format';
import { EN, type I18n } from '@/lib/i18n/core';
import type { Pic } from '@/lib/images';
import { CARD_SIZES, CARD_WIDTHS } from '@/lib/images';
import { Bath, Bed, Phone, Size, WhatsApp } from './icons';
import { SaveButton } from './listing-actions';
import { Photo } from './photo';

/**
 * A square card: photo with its purpose and photo count, the price with price per sq ft,
 * an icon row, the area, and quick call / WhatsApp actions. The whole card opens the listing.
 */
export function HomeCard({ h, priority, phone, whatsapp, img, i = EN }: { h: Card; priority?: boolean; phone?: string; whatsapp?: string; img?: Pic; i?: I18n }) {
  const href = `/properties/${h.slug}`;
  const ppsf = perSqft(h.price, h.sizeSqft, h.purpose, i);
  const listed = listedOn(h.approvedAt, i);
  return (
    <article className="card">
      <figure>
        <Photo src={h.images[0] ?? '/placeholder/1.svg'} given={img} widths={CARD_WIDTHS} sizes={CARD_SIZES} loading={priority ? 'eager' : 'lazy'} />
        <span className="tag">{i.t(PURPOSE_TEXT[h.purpose])}</span>
        <span className="card-save"><SaveButton slug={h.slug} label={false} /></span>
        {h.images.length > 1 ? <span className="count">{i.tn(h.images.length, '{n} photo', '{n} photos')}{h.videoUrl ? ` · ${i.t('video')}` : ''}</span> : null}
      </figure>
      <div className="body">
        <div className="price">{price(h.price, h.purpose, h.rentFrequency, i)}{ppsf ? <span className="ppsf">{ppsf}</span> : null}</div>
        <h3><Link href={href}>{h.title}</Link></h3>
        <div className="icons">
          {beds(h.bedrooms, i) ? <span><Bed />{beds(h.bedrooms, i)}</span> : null}
          {h.bathrooms ? <span><Bath />{i.tn(h.bathrooms, '{n} bath', '{n} baths')}</span> : null}
          {h.sizeSqft ? <span><Size />{sqft(h.sizeSqft, i)}</span> : null}
        </div>
        <div className="where">{typeText(h.propertyType, i)} · {[h.building, h.areaName ?? h.community].filter(Boolean).join(', ')}</div>
      </div>
      <div className="foot">
        <small>{listed ?? h.reference}</small>
        <span className="acts">
          {phone ? <a className="btn outline small" href={`tel:${phone.replace(/\s/g, '')}`} aria-label={i.t('Call about {title}', { title: h.title })}><Phone /></a> : null}
          {whatsapp ? <a className="btn wa small" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(i.t('Hello, I\'m interested in {reference}: {title}', { reference: h.reference, title: h.title }))}`} aria-label={i.t('WhatsApp about {title}', { title: h.title })}><WhatsApp /></a> : null}
        </span>
      </div>
    </article>
  );
}

export function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export const digits = (v?: string | null) => v?.replace(/[^\d]/g, '') || undefined;
