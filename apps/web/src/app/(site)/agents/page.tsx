import Link from 'next/link';
import { initials } from '@/components/home-card';
import { pub, type AgentCard } from '@/lib/api';
import { getBrand } from '@/lib/brand';

export const metadata = { title: 'Our team' };

export default async function AgentsPage() {
  const [list, { h }] = await Promise.all([pub<AgentCard[]>('/agents'), getBrand()]);
  const agents = list ?? [];
  return (
    <main className="wrap" style={{ paddingBottom: 'var(--space-4xl)' }}>
      <header className="page-top">
        <h1 className="display">{h('Meet the advisors')}</h1>
        <p className="lede">Every advisor is registered with RERA and works the areas they know best.</p>
      </header>
      <div className="people">
        {agents.map((a) => (
          <Link key={a.slug} href={`/agents/${a.slug}`} className="person">
            {a.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="avatar" src={a.photoUrl} alt="" />
            ) : (
              <span className="avatar" aria-hidden="true">{initials(a.name)}</span>
            )}
            <b>{a.name}</b>
            <span>{a.role === 'team_leader' ? 'Team leader' : 'Property consultant'} · {a.languages.join(', ')}</span>
          </Link>
        ))}
      </div>
    </main>
  );
}
