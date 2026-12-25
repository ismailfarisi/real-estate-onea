import Link from 'next/link';
import { getBrand } from '@/lib/brand';

export default async function NotFound() {
  const { voice, h } = await getBrand();
  return (
    <main className="wrap page-top" style={{ minHeight: '50vh' }}>
      <h1 className="display">{h(voice.notFoundTitle)}</h1>
      <p className="lede">The home may have sold or been let. <Link href="/buy">See what’s available now</Link>.</p>
    </main>
  );
}
