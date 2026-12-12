import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Body } from '@/components/entry';
import { EnquiryForm } from '@/components/enquiry';
import { pub, type Entry } from '@/lib/api';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await pub<Entry>(`/content/project/${(await params).slug}`);
  return p ? { title: p.seo?.title || p.title, description: p.seo?.description || p.excerpt || undefined } : {};
}

const FACTS: [string, string][] = [['developer', 'Developer'], ['handover', 'Handover'], ['startingPrice', 'Starting from'], ['paymentPlan', 'Payment plan']];

export default async function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = await pub<Entry>(`/content/project/${slug}`);
  if (!p) notFound();
  const facts = FACTS.filter(([k]) => p.data[k]);
  return (
    <main className="wrap">
      <header className="page-top">
        <p className="eyebrow"><Link href="/projects">Off-plan</Link></p>
        <h1 className="display" style={{ fontSize: 'var(--display-2)', marginTop: 'var(--space-xs)' }}>{p.title}</h1>
        {p.excerpt ? <p className="lede">{p.excerpt}</p> : null}
      </header>
      {facts.length ? (
        <div className="facts">{facts.map(([k, label]) => <div key={k}><span>{label}</span><b>{k === 'startingPrice' && !Number.isNaN(Number(p.data[k])) ? `AED ${Number(p.data[k]).toLocaleString('en-AE')}` : String(p.data[k])}</b></div>)}</div>
      ) : null}
      <div className="detail">
        <Body text={p.body} />
        <aside className="aside">
          <b>Get the brochure and floor plans</b>
          <EnquiryForm purpose="off_plan" source={`project ${slug}`} prompt="Which unit sizes interest you?" />
        </aside>
      </div>
    </main>
  );
}
