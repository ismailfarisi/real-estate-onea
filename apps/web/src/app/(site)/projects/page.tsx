import type { Metadata } from 'next';
import Link from 'next/link';
import { Homes, digits } from '@/components/home-card';
import { pub, type Entry, projectData, type SearchResult } from '@/lib/api';
import { aedNumber } from '@/lib/format';
import { Photo } from '@/components/photo';
import { CARD_SIZES, CARD_WIDTHS } from '@/lib/images';
import { getBrand } from '@/lib/brand';

export const revalidate = 60;
export const metadata: Metadata = {
  title: 'Off-Plan Projects in Dubai',
  description: 'New launches in Dubai with the payment plan, unit types, handover date and developer set out, and the brochure to download.',
  alternates: { canonical: '/projects' },
};

export default async function ProjectsPage() {
  const [projects, homes, { site, h }] = await Promise.all([pub<Entry[]>('/content/project'), pub<SearchResult>('/listings', { purpose: 'off_plan', pageSize: 6 }), getBrand()]);
  return (
    <main>
      <header className="wrap page-top">
        <p className="eyebrow"><span className="n">01</span>Off-plan</p>
        <h1 className="display">{h('New launches, explained')}</h1>
        <p className="lede">Each project with its payment plan, unit types, handover date and developer set out, and the brochure to download.</p>
      </header>
      {projects?.length ? (
        <section className="wrap" style={{ paddingBottom: 'var(--space-4xl)' }}>
          <div className="project-cards">
            {projects.map((pr) => {
              const d = projectData(pr.data);
              return (
                <Link key={pr.id} href={`/projects/${pr.slug}`} className="project-card">
                  <Photo src={pr.coverImage ?? d.images?.[0] ?? '/placeholder/3.svg'} widths={CARD_WIDTHS} sizes={CARD_SIZES} loading="lazy" />
                  <div>
                    <span className="label">{[d.developer, d.handover ? `Handover ${d.handover}` : null].filter(Boolean).join(' · ')}</span>
                    <h3>{pr.title}</h3>
                    {d.startingPrice ? <p>From AED {aedNumber(d.startingPrice)}{d.paymentPlan?.length ? ` · ${d.paymentPlan.map((s) => s.percent).join('/')} plan` : ''}</p> : null}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="wrap empty"><p>New projects are on their way. <Link href="/contact">Ask us about launches</Link>.</p></section>
      )}
      {homes?.items.length ? (
        <section className="band mist">
          <div className="wrap">
            <div className="band-head">
              <div><p className="eyebrow"><span className="n">02</span>Available now</p><h2 className="display">{h('Off-plan homes')}</h2></div>
              <Link className="text-link" href="/off-plan">View all</Link>
            </div>
            <Homes items={homes.items} phone={site?.profile.phone} whatsapp={digits(site?.profile.whatsapp)} />
          </div>
        </section>
      ) : null}
    </main>
  );
}
