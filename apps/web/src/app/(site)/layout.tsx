import type { Metadata } from 'next';
import Link from 'next/link';
import { Plus_Jakarta_Sans } from 'next/font/google';
import '@re/ui/tokens.css';
import '@re/ui/theme-onea.css';
import '@re/ui/base.css';
import './site.css';
import { WhatsApp } from '@/components/icons';
import { SavedLink } from '@/components/listing-actions';
import { Wordmark } from '@/components/wordmark';
import { digits } from '@/components/home-card';
import { CookieChoice, Tracking } from '@/components/tracking';
import { AgentTools } from '@/components/agent-tools';
import { getSite } from '@/lib/api';
import { abs, jsonLd, SITE_URL } from '@/lib/seo';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['300', '400', '500', '600', '700', '800'], variable: '--font-sans', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite();
  const name = site?.name ?? 'Real estate';
  const p = site?.profile ?? {};
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: [name, p.descriptor].filter(Boolean).join(' · '), template: `%s · ${name}` },
    description: [p.tagline, p.promise].filter(Boolean).join(' '),
    openGraph: { siteName: name, type: 'website', locale: 'en_AE' },
    alternates: { canonical: '/' },
  };
}

const NAV = [
  ['Buy', '/buy'],
  ['Rent', '/rent'],
  ['Off-plan', '/projects'],
  ['Sell', '/sell'],
  ['Areas', '/areas'],
  ['Team', '/agents'],
  ['About', '/about'],
  ['Contact', '/contact'],
] as const;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const site = await getSite();
  const name = site?.name ?? 'Home';
  const p = site?.profile ?? {};
  const wa = digits(p.whatsapp);
  const org = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateAgent',
    name,
    url: SITE_URL,
    logo: abs('/icon.svg'),
    slogan: p.tagline,
    ...(p.address ? { address: { '@type': 'PostalAddress', streetAddress: p.address, addressLocality: 'Dubai', addressCountry: 'AE' } } : {}),
    ...(p.phone ? { telephone: p.phone } : {}),
    ...(p.email ? { email: p.email } : {}),
    areaServed: { '@type': 'City', name: 'Dubai' },
  };
  return (
    <html lang="en" className={sans.variable}>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(org)} />
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name,
          url: SITE_URL,
          publisher: { '@type': 'RealEstateAgent', name, url: SITE_URL },
          potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/search?q={search_term_string}` }, 'query-input': 'required name=search_term_string' },
        })} />
        <AgentTools />
        <a className="visually-hidden" href="#main">Skip to content</a>
        <header className="top">
          <div className="wrap">
            <Link href="/" className="logo" aria-label={`${name} home`}><Wordmark name={name} /></Link>
            <nav className="menu" aria-label="Main">
              {NAV.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
            </nav>
            <SavedLink />
            <Link href="/sell" className="btn outline-light small cta">Get a Valuation</Link>
            <details className="burger">
              <summary>Menu</summary>
              <nav aria-label="Main">
                {NAV.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}
                <Link href="/saved">Saved homes</Link>
                <Link href="/sell" className="btn light">Get a Valuation</Link>
              </nav>
            </details>
          </div>
        </header>
        <div id="main">{children}</div>
        <footer className="foot">
          <div className="wrap">
            <div className="cols">
              <div>
                <Link href="/" className="logo"><Wordmark name={name} /></Link>
                {p.descriptor ? <p>{p.descriptor}</p> : null}
                {p.promise ? <p style={{ marginTop: 'var(--space-xs)' }}>{p.promise}</p> : null}
              </div>
              <div>
                <h2>Explore</h2>
                <Link href="/buy">Properties for sale</Link>
                <Link href="/rent">Properties for rent</Link>
                <Link href="/projects">Off-plan projects</Link>
                <Link href="/sell">Sell or let with us</Link>
                <Link href="/blog">Guides</Link>
                <Link href="/about">About</Link>
              </div>
              <div>
                <h2>Popular searches</h2>
                {(site?.areas ?? []).slice(0, 6).map((a) => <Link key={a.slug} href={`/buy/apartments/${a.slug}`}>Apartments for sale in {a.name}</Link>)}
              </div>
              <div>
                <h2>Contact</h2>
                {p.phone ? <a href={`tel:${p.phone.replace(/\s/g, '')}`}>{p.phone}</a> : null}
                {wa ? <a href={`https://wa.me/${wa}`}>WhatsApp</a> : null}
                {p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : null}
                {p.address ? <p style={{ marginTop: 'var(--space-xs)' }}>{p.address}</p> : null}
              </div>
            </div>
            <div className="legal">
              <span>© {new Date().getFullYear()} {name}{p.reraOrn ? ` · RERA ORN ${p.reraOrn}` : ''}</span>
              <span><Link href="/privacy" style={{ display: 'inline' }}>Privacy</Link> <Link href="/terms" style={{ display: 'inline' }}>Terms</Link> <Link href="/sitemap.xml" style={{ display: 'inline' }}>Sitemap</Link> <CookieChoice /></span>
            </div>
          </div>
        </footer>
        {wa ? <a className="wa-float" href={`https://wa.me/${wa}`} aria-label="Chat on WhatsApp"><WhatsApp /></a> : null}
        <Tracking config={site?.tracking ?? null} />
      </body>
    </html>
  );
}
