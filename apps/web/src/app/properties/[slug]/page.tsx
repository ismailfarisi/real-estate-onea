import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EnquiryForm } from '@/components/enquiry';
import { initials } from '@/components/home-card';
import { pub } from '@/lib/api';
import { beds, paragraphs, price, PURPOSE_TEXT, typeText } from '@/lib/format';

interface Listing {
  id: string; reference: string; slug: string; title: string; description: string | null; purpose: string; propertyType: string; price: string | null; rentFrequency: string | null;
  bedrooms: number | null; bathrooms: number | null; sizeSqft: number | null; community: string | null; building: string | null; furnished: string | null; completionStatus: string | null;
  developer: string | null; handoverDate: string | null; amenities: string[]; images: string[]; permitNumber: string | null; areaName: string | null;
  agent: { name: string; slug: string; phone: string | null; email: string | null; photoUrl: string | null; brn: string | null; languages: string[] } | null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const l = await pub<Listing>(`/listings/${(await params).slug}`);
  return l ? { title: l.title, description: l.description?.slice(0, 160) } : {};
}

export default async function PropertyPage({ params }: { params: Promise<{ slug: string }> }) {
  const l = await pub<Listing>(`/listings/${(await params).slug}`, {}, { fresh: true });
  if (!l) notFound();
  const images = l.images.length ? l.images : ['/placeholder/1.svg'];
  const facts = [
    ['Price', price(l.price, l.purpose, l.rentFrequency)],
    ['Bedrooms', beds(l.bedrooms)],
    ['Bathrooms', l.bathrooms],
    ['Size', l.sizeSqft ? `${l.sizeSqft.toLocaleString('en-AE')} sq ft` : null],
    ['Type', typeText(l.propertyType)],
    ['Furnishing', l.furnished ? typeText(l.furnished) : null],
    ['Handover', l.handoverDate],
    ['Developer', l.developer],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '');
  const wa = l.agent?.phone?.replace(/[^\d]/g, '');

  return (
    <main className="wrap">
      <header className="page-top" style={{ paddingBottom: 0 }}>
        <p className="eyebrow">{PURPOSE_TEXT[l.purpose]} · {l.areaName ?? l.community}</p>
        <h1 className="display" style={{ fontSize: 'var(--display-2)', marginTop: 'var(--space-xs)' }}>{l.title}</h1>
      </header>

      <div className="gallery">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={images[0]} alt={l.title} />
        {images.length > 1 ? (
          <div className="more">
            {images.slice(1, 3).map((src) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={src} alt="" loading="lazy" />
            ))}
          </div>
        ) : null}
      </div>

      <div className="detail">
        <article>
          <div className="facts" style={{ marginTop: 0 }}>
            {facts.map(([k, v]) => (
              <div key={String(k)}><span>{k}</span><b>{v}</b></div>
            ))}
          </div>
          <div className="prose">
            {paragraphs(l.description).map((b, i) => ('h' in b ? <h2 key={i}>{b.h}</h2> : <p key={i}>{b.p}</p>))}
          </div>
          {l.amenities.length ? (
            <ul className="tags" aria-label="Features">{l.amenities.map((a) => <li key={a}>{a}</li>)}</ul>
          ) : null}
          <p className="eyebrow" style={{ marginTop: 'var(--space-2xl)' }}>
            Reference {l.reference}{l.permitNumber ? ` · Permit ${l.permitNumber}` : ''}
          </p>
        </article>

        <aside className="aside" aria-label="Contact the agent">
          {l.agent ? (
            <Link href={`/agents/${l.agent.slug}`} className="agent" style={{ textDecoration: 'none' }}>
              {l.agent.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="avatar" src={l.agent.photoUrl} alt="" />
              ) : (
                <span className="avatar" aria-hidden="true">{initials(l.agent.name)}</span>
              )}
              <span>
                <b>{l.agent.name}</b>
                <small>{l.agent.languages.join(', ')}{l.agent.brn ? ` · ${l.agent.brn}` : ''}</small>
              </span>
            </Link>
          ) : null}
          {l.agent?.phone ? (
            <div style={{ display: 'flex', gap: 'var(--space-xs)', flexWrap: 'wrap' }}>
              <a className="button" href={`tel:${l.agent.phone.replace(/\s/g, '')}`}>Call</a>
              {wa ? <a className="button" href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi, I'm interested in ${l.reference}`)}`}>WhatsApp</a> : null}
            </div>
          ) : null}
          <EnquiryForm listingId={l.id} source={`listing ${l.reference}`} prompt="When would you like to view it?" />
        </aside>
      </div>
    </main>
  );
}
