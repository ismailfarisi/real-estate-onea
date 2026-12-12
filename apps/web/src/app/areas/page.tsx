import Link from 'next/link';
import { pub, type Entry } from '@/lib/api';

export const metadata = { title: 'Areas' };

export default async function AreasPage() {
  const guides = (await pub<Entry[]>('/content/area_guide')) ?? [];
  return (
    <main>
      <header className="wrap page-top">
        <h1 className="display">Areas we know well</h1>
        <p className="lede">What it’s like to live there, what it costs, and the homes we have on the market now.</p>
      </header>
      <section className="band deep">
        <div className="wrap areas">
          {guides.map((g) => (
            <Link key={g.id} href={`/areas/${g.slug}`}>
              <b>{g.title.replace(/^Living in /, '')}</b>
              <span>{g.excerpt}</span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
