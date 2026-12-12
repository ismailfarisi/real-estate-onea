import Link from 'next/link';
import { Homes } from '@/components/home-card';
import { pub, type Card, type Entry } from '@/lib/api';

export const metadata = { title: 'Off-plan projects' };

export default async function ProjectsPage() {
  const [projects, homes] = await Promise.all([pub<Entry[]>('/content/project'), pub<{ items: Card[] }>('/listings', { purpose: 'off_plan', pageSize: 12 })]);
  return (
    <main>
      <header className="wrap page-top">
        <h1 className="display">Off-plan</h1>
        <p className="lede">New launches with the payment plan, handover date and developer spelled out.</p>
      </header>
      {projects?.length ? (
        <section className="wrap posts" style={{ paddingBottom: 'var(--space-3xl)' }}>
          {projects.map((p) => (
            <Link key={p.id} href={`/projects/${p.slug}`} className="post">
              <b>{p.title}</b>
              <span>{p.excerpt}</span>
            </Link>
          ))}
        </section>
      ) : null}
      {homes?.items.length ? (
        <section className="band tint">
          <div className="wrap">
            <div className="band-head"><h2 className="display">Off-plan homes available</h2></div>
            <Homes items={homes.items} />
          </div>
        </section>
      ) : null}
    </main>
  );
}
