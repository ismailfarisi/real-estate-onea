import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="wrap page-top" style={{ minHeight: '50vh' }}>
      <h1 className="display">This page has moved on</h1>
      <p className="lede">The home may have sold or been let. <Link href="/properties">See what’s available now</Link>.</p>
    </main>
  );
}
