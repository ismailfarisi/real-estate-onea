import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EnquiryForm } from '@/components/enquiry';
import { Homes, initials } from '@/components/home-card';
import { pub, type Card } from '@/lib/api';
import { abs, jsonLd, SITE_URL } from '@/lib/seo';

interface Agent { name: string; slug: string; photoUrl: string | null; languages: string[]; brn: string | null; bio: string | null; phone: string | null; email: string | null; listings: Card[] }

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await pub<Agent>(`/agents/${(await params).slug}`);
  return a ? { title: a.name } : {};
}

export default async function AgentPage({ params }: { params: Promise<{ slug: string }> }) {
  const a = await pub<Agent>(`/agents/${(await params).slug}`);
  if (!a) notFound();
  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        '@context': 'https://schema.org',
        '@type': 'RealEstateAgent',
        name: a.name,
        url: abs(`/agents/${a.slug}`),
        ...(a.photoUrl ? { image: abs(a.photoUrl) } : {}),
        ...(a.phone ? { telephone: a.phone } : {}),
        ...(a.email ? { email: a.email } : {}),
        ...(a.bio ? { description: a.bio } : {}),
        knowsLanguage: a.languages,
        ...(a.brn ? { identifier: { '@type': 'PropertyValue', name: 'BRN', value: a.brn } } : {}),
        parentOrganization: { '@type': 'RealEstateAgent', url: SITE_URL },
        areaServed: { '@type': 'City', name: 'Dubai' },
      })} />
      <div className="wrap detail page-top">
        <div>
          <p className="eyebrow"><Link href="/agents">Our team</Link></p>
          <div className="agent-card" style={{ marginTop: 'var(--space-md)' }}>
            {a.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="avatar big" src={a.photoUrl} alt="" />
            ) : (
              <span className="avatar big" aria-hidden="true">{initials(a.name)}</span>
            )}
            <div>
              <h1 className="display" style={{ fontSize: 'var(--display-2)' }}>{a.name}</h1>
              <p className="lede" style={{ marginTop: 'var(--space-2xs)' }}>{a.languages.join(', ')}{a.brn ? ` · ${a.brn}` : ''}</p>
            </div>
          </div>
          {a.bio ? <p style={{ marginTop: 'var(--space-xl)', maxWidth: 'var(--measure)' }}>{a.bio}</p> : null}
        </div>
        <aside className="aside">
          <b>Talk to {a.name.split(' ')[0]}</b>
          {a.phone ? <a className="btn outline" href={`tel:${a.phone.replace(/\s/g, '')}`}>{a.phone}</a> : null}
          <EnquiryForm source={`agent ${a.slug}`} />
        </aside>
      </div>
      {a.listings.length ? (
        <section className="band mist">
          <div className="wrap">
            <div className="band-head"><h2 className="display">{a.name.split(' ')[0]}’s listings</h2></div>
            <Homes items={a.listings} />
          </div>
        </section>
      ) : null}
    </main>
  );
}
