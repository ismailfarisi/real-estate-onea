import type { Metadata } from 'next';
import Link from 'next/link';
import { Gloock, Hanken_Grotesk } from 'next/font/google';
import '@re/ui/tokens.css';
import '@re/ui/base.css';
import './site.css';
import { getSite } from '@/lib/api';

const serif = Gloock({ weight: '400', subsets: ['latin'], variable: '--font-serif', display: 'swap' });
const sans = Hanken_Grotesk({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  const name = site?.name ?? 'Real estate';
  return { title: { default: name, template: `%s · ${name}` }, description: site?.profile.tagline };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const site = await getSite();
  const p = site?.profile ?? {};
  const wa = p.whatsapp?.replace(/[^\d]/g, '');
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="logo">{site?.name ?? 'Home'}</Link>
            <nav className="menu" aria-label="Main">
              <Link href="/properties?purpose=sale">Buy</Link>
              <Link href="/properties?purpose=rent">Rent</Link>
              <Link href="/projects">Off-plan</Link>
              <Link href="/areas">Areas</Link>
              <Link href="/agents">Our team</Link>
              <Link href="/blog">Guides</Link>
            </nav>
            {p.phone ? <a className="call" href={`tel:${p.phone.replace(/\s/g, '')}`}>{p.phone}</a> : <span />}
          </div>
        </header>
        {children}
        <footer className="foot">
          <div className="wrap">
            <div>
              <b>{site?.name}</b>
              <p style={{ maxWidth: '36ch' }}>{p.tagline}</p>
            </div>
            <div>
              <Link href="/properties?purpose=sale">Homes for sale</Link>
              <Link href="/properties?purpose=rent">Homes for rent</Link>
              <Link href="/projects">Off-plan projects</Link>
              <Link href="/about">About us</Link>
              <Link href="/contact">Contact</Link>
            </div>
            <div>
              {p.phone ? <a href={`tel:${p.phone.replace(/\s/g, '')}`}>{p.phone}</a> : null}
              {wa ? <a href={`https://wa.me/${wa}`}>WhatsApp</a> : null}
              {p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : null}
              {p.address ? <p style={{ marginTop: 'var(--space-xs)' }}>{p.address}</p> : null}
            </div>
            <p className="legal">© {new Date().getFullYear()} {site?.name}{p.reraOrn ? ` · RERA ORN ${p.reraOrn}` : ''}</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
