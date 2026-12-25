import type { Metadata } from 'next';
import Link from '@/components/link';
import { notFound } from 'next/navigation';
import { EnquiryForm } from '@/components/enquiry';
import { Gallery } from '@/components/gallery';
import { BackLink, SaveButton, ShareButton } from '@/components/listing-actions';
import { MortgageCalc } from '@/components/mortgage-calc';
import { ReadMore } from '@/components/read-more';
import { digits, initials } from '@/components/home-card';
import { Homes } from '@/components/homes';
import { Bath, Bed, Phone, Size, WhatsApp } from '@/components/icons';
import { SlippyMap } from '@/components/map';
import { FloorPlans, Video } from '@/components/media';
import type { Listing, SearchResult } from '@/lib/api';
import { mortgage, MORTGAGE_RULES, minimumDeposit } from '@re/shared';
import { aedNumber, beds, money, paragraphs, perSqft, price, PURPOSE_TEXT, sqft, typeText } from '@/lib/format';
import { ENGLISH, TranslationNote } from '@/components/entry';
import { pic } from '@/lib/images';
import { mapConfig } from '@/lib/map';
import { abs, breadcrumbLd, jsonLd, PURPOSE_PATH, searchPath, typeSlug } from '@/lib/seo';
import { getBrand, getI18n, pub } from '@/lib/i18n/server';

type Params = Promise<{ slug: string }>;

/** What the API knows about prices around this home (see GET /public/:tenant/listings/:slug/market). */
interface Market {
  rent: { median: number; low: number; high: number; count: number } | null;
  grossYield: number | null;
  askingPsf: { average: number; count: number } | null;
  thisPsf: number | null;
  minSample: number;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const l = await pub<Listing>(`/listings/${(await params).slug}`);
  if (!l) return {};
  const i = await getI18n();
  const desc = `${price(l.price, l.purpose, l.rentFrequency, i)}. ${i.t('{homes} in {place}', { homes: [beds(l.bedrooms, i), l.sizeSqft ? sqft(l.sizeSqft, i) : null, typeText(l.propertyType, i)].filter(Boolean).join(i.t(', ')), place: l.areaName ?? l.community ?? i.t('Dubai') })}. ${l.description?.slice(0, 100) ?? ''}`;
  return {
    title: l.title,
    description: desc.slice(0, 160),
    alternates: i.alternates(`/properties/${l.slug}`),
    openGraph: { title: l.title, description: desc.slice(0, 160), images: l.images[0] ? [abs(l.images[0])] : undefined, url: abs(i.href(`/properties/${l.slug}`)) },
  };
}

export default async function PropertyPage({ params }: { params: Params }) {
  const l = await pub<Listing>(`/listings/${(await params).slug}`, {}, { fresh: true });
  if (!l) notFound();
  const i = await getI18n();
  const { t } = i;
  const [{ site, headlines }, similar, market] = await Promise.all([
    getBrand(),
    l.areaSlug ? pub<SearchResult>('/listings', { purpose: l.purpose, type: l.propertyType, area: l.areaSlug, pageSize: 4 }) : null,
    pub<Market>(`/listings/${l.slug}/market`).catch(() => null),
  ]);

  const others = (similar?.items ?? []).filter((h) => h.id !== l.id);
  const avgPsf = market?.askingPsf?.average ?? null;
  const thisPsf = market?.thisPsf ?? null;

  const lat = Number(l.latitude ?? l.areaLatitude);
  const lng = Number(l.longitude ?? l.areaLongitude);
  const hasPin = (l.latitude || l.areaLatitude) && Number.isFinite(lat) && Number.isFinite(lng);
  const cfg = mapConfig();
  const wa = digits(l.agent?.phone) ?? digits(site?.profile.whatsapp);
  const phone = l.agent?.phone ?? site?.profile.phone;
  const ppsf = perSqft(l.price, l.sizeSqft, l.purpose, i);
  const priceNum = l.price ? Number(l.price) : 0;
  const offPlan = l.purpose === 'off_plan';
  const forSale = l.purpose !== 'rent' && priceNum > 0;
  const monthly = forSale
    ? mortgage({ price: priceNum, depositPercent: minimumDeposit(priceNum, offPlan), years: MORTGAGE_RULES.years.default, ratePercent: MORTGAGE_RULES.rate.default }, offPlan)?.monthly ?? null
    : null;
  const backTo = l.areaSlug ? searchPath({ purpose: l.purpose, type: l.propertyType, area: l.areaSlug }) : `/${PURPOSE_PATH[l.purpose]}`;
  const viewing = t('Hello, I\'m interested in {reference}: {title}', { reference: l.reference, title: l.title });
  const about = paragraphs(l.description);

  const facts = [
    [t('Type'), typeText(l.propertyType, i)],
    [t('Bedrooms'), beds(l.bedrooms, i)],
    [t('Bathrooms'), l.bathrooms],
    [t('Size'), l.sizeSqft ? sqft(l.sizeSqft, i) : null],
    [t('Furnishing'), l.furnished ? typeText(l.furnished, i) : null],
    [t('Status'), l.completionStatus ? typeText(l.completionStatus, i) : null],
    [t('Developer'), l.developer],
    [t('Handover'), l.handoverDate],
    [t('Reference'), l.reference],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '') as [string, string | number][];

  const purposeLabel = t(l.purpose === 'sale' ? 'Buy' : l.purpose === 'rent' ? 'Rent' : 'Off-plan');
  const crumbs = [
    { name: t('Home'), path: '/' },
    { name: purposeLabel, path: `/${PURPOSE_PATH[l.purpose]}` },
    ...(l.areaSlug ? [{ name: l.areaName ?? l.areaSlug, path: searchPath({ purpose: l.purpose, area: l.areaSlug }) }] : []),
    { name: l.title, path: `/properties/${l.slug}` },
  ];

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: l.title,
    url: abs(i.href(`/properties/${l.slug}`)),
    description: l.description?.slice(0, 500) ?? undefined,
    image: l.images.slice(0, 6).map(abs),
    datePosted: l.approvedAt ?? undefined,
    offers: l.price ? { '@type': 'Offer', price: Number(l.price), priceCurrency: 'AED', businessFunction: l.purpose === 'rent' ? 'http://purl.org/goodrelations/v1#LeaseOut' : 'http://purl.org/goodrelations/v1#Sell' } : undefined,
    about: {
      '@type': l.propertyType === 'villa' || l.propertyType === 'townhouse' ? 'House' : 'Apartment',
      numberOfRooms: l.bedrooms ?? undefined,
      numberOfBathroomsTotal: l.bathrooms ?? undefined,
      floorSize: l.sizeSqft ? { '@type': 'QuantitativeValue', value: l.sizeSqft, unitCode: 'FTK' } : undefined,
      address: { '@type': 'PostalAddress', addressLocality: l.areaName ?? l.community ?? 'Dubai', addressRegion: 'Dubai', addressCountry: 'AE' },
      geo: hasPin ? { '@type': 'GeoCoordinates', latitude: lat, longitude: lng } : undefined,
    },
  };

  return (
    <main className="wrap">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(crumbs, i))} />

      <div className="listing-bar">
        <BackLink fallback={backTo} />
        <ol className="crumbs" aria-label={t('Breadcrumb')}>
          {crumbs.map((c, k) => <li key={c.path}>{k < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : <span aria-current="page">{c.name}</span>}</li>)}
        </ol>
        <div className="listing-acts">
          <ShareButton title={l.title} url={abs(i.href(`/properties/${l.slug}`))} />
          <SaveButton slug={l.slug} />
        </div>
      </div>

      <Gallery
        images={l.images.map((src) => pic(src))}
        title={l.title}
        extras={
          <>
            {hasPin ? <a className="btn small" href="#location">{t('Map')}</a> : null}
            {l.floorPlans.length ? <a className="btn small" href="#plans">{t('Floor plans')}</a> : null}
            {l.videoUrl ? <a className="btn small" href="#video">{t('Video')}</a> : null}
            {l.tourUrl ? <a className="btn small" href={l.tourUrl} target="_blank" rel="noopener nofollow">{t('360° tour')}</a> : null}
          </>
        }
      />

      <header className="listing-head">
        <div>
          <p className="eyebrow">{t(PURPOSE_TEXT[l.purpose])} · {[l.building, l.areaName ?? l.community].filter(Boolean).join(', ')}</p>
          <h1 className="display sm">{l.title}</h1>
        </div>
        <div className="price-big">
          {price(l.price, l.purpose, l.rentFrequency, i)}
          {ppsf ? <small>{ppsf}</small> : null}
          {monthly ? <a className="small-link" href="#mortgage">{t('Mortgage from {price} a month', { price: money(monthly, i) })}</a> : null}
        </div>
      </header>

      <div className="facts-row">
        {beds(l.bedrooms) ? <div><span><Bed /> {t('Bedrooms')}</span><b>{beds(l.bedrooms, i)}</b></div> : null}
        {l.bathrooms ? <div><span><Bath /> {t('Bathrooms')}</span><b>{l.bathrooms}</b></div> : null}
        {l.sizeSqft ? <div><span><Size /> {t('Size')}</span><b>{sqft(l.sizeSqft, i)}</b></div> : null}
        <div><span>{t('Type')}</span><b>{typeText(l.propertyType, i)}</b></div>
      </div>

      <div className="detail">
        <article>
          <section>
            <h2 className="label">{t('About this home')}</h2>
            {about.length ? <TranslationNote status={i.lang === 'en' ? undefined : l.descriptionTranslated ? l.translation : null} /> : null}
            <ReadMore {...(i.lang === 'en' || l.descriptionTranslated ? {} : ENGLISH)}>{about.map((b, k) => ('h' in b ? <h3 key={k}>{b.h}</h3> : <p key={k}>{b.p}</p>))}</ReadMore>
          </section>

          <section>
            <h2 className="label">{t('Details')}</h2>
            <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>

          {l.amenities.length ? (
            <section>
              <h2 className="label">{t('Features and amenities')}</h2>
              <ul className="chips">{l.amenities.map((a) => <li key={a}>{t(a)}</li>)}</ul>
            </section>
          ) : null}

          {l.videoUrl ? (
            <section id="video">
              <h2 className="label">{t('Video')}</h2>
              <Video url={l.videoUrl} title={l.title} i={i} />
            </section>
          ) : null}

          {l.floorPlans.length ? (
            <section id="plans">
              <h2 className="label">{t('Floor plans')}</h2>
              <FloorPlans plans={l.floorPlans} i={i} />
            </section>
          ) : null}

          {hasPin ? (
            <section id="location">
              <h2 className="label">{t('Location')}</h2>
              <SlippyMap
                className="single"
                pins={[{ id: l.id, lat, lng, label: l.areaName ?? t('Here') }]}
                tileUrl={cfg.tileUrl}
                attribution={cfg.attribution}
                label={t('Map showing {place}', { place: l.title })}
              />
              {!l.latitude ? <p className="muted">{t('The pin shows the centre of {area}; ask us for the exact location.', { area: l.areaName ?? '' })}</p> : null}
            </section>
          ) : null}

          {market && (market.rent || (avgPsf && thisPsf && l.purpose !== 'rent')) ? (
            <section id="prices">
              <h2 className="label">{t('Prices nearby')}</h2>
              <div className="compare">
                {market.rent ? (
                  <div>
                    <span>{l.purpose === 'rent' ? t('Typical rent for similar homes') : t('Estimated rent')}</span>
                    <b>{money(market.rent.median, i)}</b>
                    <small>{t('a year; similar homes ask AED {low} to {high} ({n} live rentals)', { low: aedNumber(market.rent.low), high: aedNumber(market.rent.high), n: market.rent.count })}</small>
                  </div>
                ) : null}
                {market.grossYield !== null ? (
                  <div>
                    <span>{t('Gross rental yield')}</span>
                    <b>{market.grossYield.toFixed(1)}%</b>
                    <small>{t('a year, before service charges and other costs')}</small>
                  </div>
                ) : null}
                {avgPsf && thisPsf && l.purpose !== 'rent' ? (
                  <div>
                    <span>{t('Asking price per sq ft')}</span>
                    <b>{money(thisPsf, i)}</b>
                    <small>
                      {t(thisPsf === avgPsf ? 'the same as the {average} average of {n} {homes} in {area}' : thisPsf > avgPsf ? '{percent}% above the {average} average of {n} {homes} in {area}' : '{percent}% below the {average} average of {n} {homes} in {area}', {
                        percent: Math.abs(Math.round(((thisPsf - avgPsf) / avgPsf) * 100)), average: money(avgPsf, i), n: market.askingPsf!.count, homes: typeText(typeSlug(l.propertyType), i).toLowerCase(), area: l.areaName ?? '',
                      })}
                    </small>
                  </div>
                ) : null}
              </div>
              <p className="muted small">{t(market.rent ? 'Worked out from homes we have on the market in {area} with the same type and bedrooms. These are asking prices, not registered sale or rent prices.' : 'Worked out from homes we have on the market in {area} with the same type. These are asking prices, not registered sale or rent prices.', { area: l.areaName ?? '' })}</p>
            </section>
          ) : null}

          {forSale ? (
            <section id="mortgage">
              <h2 className="label">{t('Mortgage calculator')}</h2>
              <MortgageCalc price={priceNum} offPlan={offPlan}>
                <EnquiryForm listingId={l.id} source={`mortgage pre-approval ${l.reference}`} prompt={t('Your monthly income and whether you are a UAE resident help us match you with the right lender.')} cta={t('Ask about pre-approval')} />
              </MortgageCalc>
            </section>
          ) : null}

          {l.permitNumber ? (
            <section>
              <div className="permit">
                <span className="code" aria-hidden="true">DLD<br />PERMIT</span>
                <div><b>{t('Advertising permit {number}', { number: l.permitNumber })}</b><br /><span className="muted">{t('Check this permit with the Dubai Land Department before you pay a deposit.')}</span></div>
              </div>
            </section>
          ) : null}
        </article>

        <aside className="aside" aria-label={t('Contact the advisor')}>
          {l.agent ? (
            <div className="agent-card">
              {l.agent.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="avatar" src={l.agent.photoUrl} alt="" />
              ) : (
                <span className="avatar" aria-hidden="true">{initials(l.agent.name)}</span>
              )}
              <div>
                {l.agent.slug ? <Link href={`/agents/${l.agent.slug}`}><b>{l.agent.name}</b></Link> : <b>{l.agent.name}</b>}
                <small>{[l.agent.languages.map((x) => t(x)).join(t(', ')), l.agent.brn ? `BRN ${l.agent.brn}` : null].filter(Boolean).join(' · ')}</small>
              </div>
            </div>
          ) : null}
          <div className="contact-row">
            {phone ? <a className="btn outline" href={`tel:${phone.replace(/\s/g, '')}`}><Phone /> {t('Call')}</a> : null}
            {wa ? <a className="btn wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(viewing)}`}><WhatsApp /> {t('WhatsApp')}</a> : null}
          </div>
          <div id="enquire" className="enquire">
            <EnquiryForm listingId={l.id} source={`listing ${l.reference}`} prompt={t('When would you like to view it?')} cta={t('Request a viewing')} />
          </div>
        </aside>
      </div>

      <nav className="contact-bar" aria-label={t('Contact about this home')}>
        {phone ? <a className="btn outline" href={`tel:${phone.replace(/\s/g, '')}`}><Phone /> {t('Call')}</a> : null}
        {wa ? <a className="btn wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(viewing)}`}><WhatsApp /> {t('WhatsApp')}</a> : null}
        <a className="btn" href="#enquire">{t('Book a viewing')}</a>
      </nav>

      {others.length ? (
        <section className="band tight">
          <div className="band-head">
            <div><p className="eyebrow">{t('Similar homes')}</p><h2 className="display sm">{headlines === 'statement' ? `More In ${l.areaName}.` : t('More in {area}', { area: l.areaName ?? '' })}</h2></div>
            {l.areaSlug ? <Link className="text-link" href={searchPath({ purpose: l.purpose, type: l.propertyType, area: l.areaSlug })}>{t('View all')}</Link> : null}
          </div>
          <Homes items={others.slice(0, 3)} phone={site?.profile.phone} whatsapp={digits(site?.profile.whatsapp)} />
        </section>
      ) : null}
    </main>
  );
}
