import type { Metadata } from 'next';
import NextLink from 'next/link';
import Link from '@/components/link';
import { LanguageSwitch } from '@/components/language-switch';
import { Cairo, Figtree, Inter, Lora, Montserrat, Playfair_Display, Plus_Jakarta_Sans } from 'next/font/google';
import '@re/ui/tokens.css';
import '@re/ui/theme-mono.css';
import '@re/ui/theme-harbour.css';
import '@re/ui/base.css';
import '../site.css';
import { WhatsApp } from '@/components/icons';
import { SavedLink } from '@/components/listing-actions';
import { Wordmark } from '@/components/wordmark';
import { digits } from '@/components/home-card';
import { CookieChoice, Tracking } from '@/components/tracking';
import { Assistant } from '@/components/assistant';
import { AgentTools } from '@/components/agent-tools';
import { DEFAULT_LANG, LANGS, type Lang } from '@re/shared';
import { brandAttributes, type Brand } from '@/lib/brand';
import { LangProvider } from '@/lib/i18n/client';
import { dictionary } from '@/lib/i18n/dictionaries';
import { abs, jsonLd, SITE_URL } from '@/lib/seo';
import { openSite } from '@/lib/i18n/server';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['300', '400', '500', '600', '700', '800'], variable: '--font-sans', display: 'swap' });
// The other fonts a brokerage can choose. preload is off, so a visitor downloads only the ones their site uses.
const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap', preload: false });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap', preload: false });
const montserrat = Montserrat({ subsets: ['latin'], variable: '--font-montserrat', display: 'swap', preload: false });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-playfair', display: 'swap', preload: false });
const lora = Lora({ subsets: ['latin'], variable: '--font-lora', display: 'swap', preload: false });
const arabic = Cairo({ subsets: ['arabic', 'latin'], variable: '--font-arabic', display: 'swap', preload: false });
const FONTS = { figtree, inter, montserrat, playfair, lora };
/** The font classes this brokerage's site needs. Jakarta is always there as --font-sans. */
const fontClasses = (b: Brand, lang: Lang) => [sans.variable, ...(lang === 'ar' ? [arabic.variable] : []), ...new Set([b.font, b.headingFont].flatMap((f) => (f === 'jakarta' ? [] : [FONTS[f].variable])))].join(' ');

/** English pages are made ahead; the others are made on their first visit, for a brokerage that has them. */
export const generateStaticParams = () => [{ lang: DEFAULT_LANG }];

export async function generateMetadata(): Promise<Metadata> {
  const { i, brand: { site, name, hideFromSearch } } = await openSite();
  const p = site?.profile ?? {};
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: [name, p.descriptor].filter(Boolean).join(' · '), template: `%s · ${name}` },
    description: [p.tagline, p.promise].filter(Boolean).join(' '),
    openGraph: { siteName: name, type: 'website', locale: LANGS[i.lang].og },
    alternates: { canonical: i.href('/') },
    ...(hideFromSearch ? { robots: { index: false, follow: false } } : {}),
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
  const { i, brand } = await openSite();
  const { t } = i;
  const { site } = brand;
  const name = site?.name ?? t('Home');
  const p = site?.profile ?? {};
  const wa = digits(p.whatsapp);
  const org = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateAgent',
    name,
    url: SITE_URL,
    logo: abs(brand.logo ?? brand.icon ?? '/icon.svg'),
    slogan: p.tagline,
    ...(p.address ? { address: { '@type': 'PostalAddress', streetAddress: p.address, addressLocality: 'Dubai', addressCountry: 'AE' } } : {}),
    ...(p.phone ? { telephone: p.phone } : {}),
    ...(p.email ? { email: p.email } : {}),
    areaServed: { '@type': 'City', name: 'Dubai' },
  };
  return (
    <html lang={i.lang} dir={i.lang === DEFAULT_LANG ? undefined : i.dir} className={fontClasses(brand, i.lang)} data-headlines={brand.headlines === 'statement' ? undefined : brand.headlines} {...brandAttributes(brand)}>
      <body>
        <LangProvider lang={i.lang} dict={(await dictionary(i.lang)).interactive}>
        <link rel="icon" href={brand.icon ?? '/icon.svg'} {...(brand.icon ? {} : { type: 'image/svg+xml', sizes: 'any' })} />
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
        <a className="visually-hidden" href="#main">{t('Skip to content')}</a>
        {brand.notice ? <p className="site-notice">{brand.notice}</p> : null}
        <header className="top">
          <div className="wrap">
            <Link href="/" className="logo" aria-label={t('{name} home', { name })}><Wordmark name={name} logo={brand.logo} caps={brand.headlines === 'statement'} /></Link>
            <nav className="menu" aria-label={t('Main')}>
              {NAV.map(([label, href]) => <Link key={href} href={href}>{t(label)}</Link>)}
            </nav>
            {i.languages.length > 1 ? <LanguageSwitch languages={i.languages} /> : null}
            <SavedLink />
            <Link href="/sell" className="btn outline-light small cta">{t('Get a Valuation')}</Link>
            <details className="burger">
              <summary>{t('Menu')}</summary>
              <nav aria-label={t('Main')}>
                {NAV.map(([label, href]) => <Link key={href} href={href}>{t(label)}</Link>)}
                <Link href="/saved">{t('Saved homes')}</Link>
                <Link href="/sell" className="btn light">{t('Get a Valuation')}</Link>
              </nav>
            </details>
          </div>
        </header>
        <div id="main">{children}</div>
        <footer className="foot">
          <div className="wrap">
            <div className="cols">
              <div>
                <Link href="/" className="logo"><Wordmark name={name} logo={brand.logoOnDark ?? brand.logo} caps={brand.headlines === 'statement'} /></Link>
                {p.descriptor ? <p>{p.descriptor}</p> : null}
                {p.promise ? <p style={{ marginTop: 'var(--space-xs)' }}>{p.promise}</p> : null}
              </div>
              <div>
                <h2>{t('Explore')}</h2>
                <Link href="/buy">{t('Properties for sale')}</Link>
                <Link href="/rent">{t('Properties for rent')}</Link>
                <Link href="/projects">{t('Off-plan projects')}</Link>
                <Link href="/sell">{t('Sell or let with us')}</Link>
                <Link href="/blog">{t('Guides')}</Link>
                <Link href="/about">{t('About')}</Link>
              </div>
              <div>
                <h2>{t('Popular searches')}</h2>
                {(site?.areas ?? []).slice(0, 6).map((a) => <Link key={a.slug} href={`/buy/apartments/${a.slug}`}>{t('Apartments for sale in {area}', { area: a.name })}</Link>)}
              </div>
              <div>
                <h2>{t('Contact')}</h2>
                {p.phone ? <a href={`tel:${p.phone.replace(/\s/g, '')}`} dir="ltr">{p.phone}</a> : null}
                {wa ? <a href={`https://wa.me/${wa}`}>{t('WhatsApp')}</a> : null}
                {p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : null}
                {p.address ? <p style={{ marginTop: 'var(--space-xs)' }}>{p.address}</p> : null}
              </div>
            </div>
            <div className="legal">
              <span>© {new Date().getFullYear()} {name}{p.reraOrn ? ` · ${t('RERA ORN')} ${p.reraOrn}` : ''}</span>
              <span><Link href="/privacy" style={{ display: 'inline' }}>{t('Privacy')}</Link> <Link href="/terms" style={{ display: 'inline' }}>{t('Terms')}</Link> <NextLink href="/sitemap.xml" style={{ display: 'inline' }}>{t('Sitemap')}</NextLink> <CookieChoice /></span>
            </div>
          </div>
        </footer>
        {wa ? <a className="wa-float" href={`https://wa.me/${wa}`} aria-label={t('Chat on WhatsApp')}><WhatsApp /></a> : null}
        {site?.assistant?.chat ? <Assistant name={site.assistant.name} brokerage={name} voice={site.assistant.voice} /> : null}
        <Tracking config={site?.tracking ?? null} />
        </LangProvider>
      </body>
    </html>
  );
}
