import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EnquiryForm } from '@/components/enquiry';
import { Gallery } from '@/components/gallery';
import { BackLink, SaveButton, ShareButton } from '@/components/listing-actions';
import { MortgageCalc } from '@/components/mortgage-calc';
import { ReadMore } from '@/components/read-more';
import { Homes, digits, initials } from '@/components/home-card';
import { Bath, Bed, Phone, Size, WhatsApp } from '@/components/icons';
import { SlippyMap } from '@/components/map';
import { FloorPlans, Video } from '@/components/media';
import { pub, type Listing, type SearchResult } from '@/lib/api';
import { mortgage, MORTGAGE_RULES, minimumDeposit } from '@re/shared';
import { aedNumber, beds, paragraphs, perSqft, price, PURPOSE_TEXT, typeText } from '@/lib/format';
import { pic } from '@/lib/images';
import { mapConfig } from '@/lib/map';
import { abs, breadcrumbLd, jsonLd, PURPOSE_PATH, searchPath, typeSlug } from '@/lib/seo';
import { getBrand } from '@/lib/brand';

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
  const desc = `${price(l.price, l.purpose, l.rentFrequency)}. ${[beds(l.bedrooms), l.sizeSqft ? `${l.sizeSqft.toLocaleString('en-AE')} sq ft` : null, typeText(l.propertyType)].filter(Boolean).join(', ')} in ${l.areaName ?? l.community ?? 'Dubai'}. ${l.description?.slice(0, 100) ?? ''}`;
  return {
    title: l.title,
    description: desc.slice(0, 160),
    alternates: { canonical: `/properties/${l.slug}` },
    openGraph: { title: l.title, description: desc.slice(0, 160), images: l.images[0] ? [abs(l.images[0])] : undefined, url: abs(`/properties/${l.slug}`) },
  };
}

export default async function PropertyPage({ params }: { params: Params }) {
  const l = await pub<Listing>(`/listings/${(await params).slug}`, {}, { fresh: true });
  if (!l) notFound();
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
  const ppsf = perSqft(l.price, l.sizeSqft, l.purpose);
  const priceNum = l.price ? Number(l.price) : 0;
  const offPlan = l.purpose === 'off_plan';
  const forSale = l.purpose !== 'rent' && priceNum > 0;
  const monthly = forSale
    ? mortgage({ price: priceNum, depositPercent: minimumDeposit(priceNum, offPlan), years: MORTGAGE_RULES.years.default, ratePercent: MORTGAGE_RULES.rate.default }, offPlan)?.monthly ?? null
    : null;
  const backTo = l.areaSlug ? searchPath({ purpose: l.purpose, type: l.propertyType, area: l.areaSlug }) : `/${PURPOSE_PATH[l.purpose]}`;
  const viewing = `Hello, I'm interested in ${l.reference}: ${l.title}`;
  const about = paragraphs(l.description);

  const facts = [
    ['Type', typeText(l.propertyType)],
    ['Bedrooms', beds(l.bedrooms)],
    ['Bathrooms', l.bathrooms],
    ['Size', l.sizeSqft ? `${l.sizeSqft.toLocaleString('en-AE')} sq ft` : null],
    ['Furnishing', l.furnished ? typeText(l.furnished) : null],
    ['Status', l.completionStatus ? typeText(l.completionStatus) : null],
    ['Developer', l.developer],
    ['Handover', l.handoverDate],
    ['Reference', l.reference],
  ].filter(([, v]) => v !== null && v !== undefined && v !== '') as [string, string | number][];

  const purposeLabel = l.purpose === 'sale' ? 'Buy' : l.purpose === 'rent' ? 'Rent' : 'Off-plan';
  const crumbs = [
    { name: 'Home', path: '/' },
    { name: purposeLabel, path: `/${PURPOSE_PATH[l.purpose]}` },
    ...(l.areaSlug ? [{ name: l.areaName ?? l.areaSlug, path: searchPath({ purpose: l.purpose, area: l.areaSlug }) }] : []),
    { name: l.title, path: `/properties/${l.slug}` },
  ];

  const ld = {
    '@context': 'https://schema.org',
    '@type': 'RealEstateListing',
    name: l.title,
    url: abs(`/properties/${l.slug}`),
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
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(crumbs))} />

      <div className="listing-bar">
        <BackLink fallback={backTo} />
        <ol className="crumbs" aria-label="Breadcrumb">
          {crumbs.map((c, i) => <li key={c.path}>{i < crumbs.length - 1 ? <Link href={c.path}>{c.name}</Link> : <span aria-current="page">{c.name}</span>}</li>)}
        </ol>
        <div className="listing-acts">
          <ShareButton title={l.title} url={abs(`/properties/${l.slug}`)} />
          <SaveButton slug={l.slug} />
        </div>
      </div>

      <Gallery
        images={l.images.map((src) => pic(src))}
        title={l.title}
        extras={
          <>
            {hasPin ? <a className="btn small" href="#location">Map</a> : null}
            {l.floorPlans.length ? <a className="btn small" href="#plans">Floor plans</a> : null}
            {l.videoUrl ? <a className="btn small" href="#video">Video</a> : null}
            {l.tourUrl ? <a className="btn small" href={l.tourUrl} target="_blank" rel="noopener nofollow">360° tour</a> : null}
          </>
        }
      />

      <header className="listing-head">
        <div>
          <p className="eyebrow">{PURPOSE_TEXT[l.purpose]} · {[l.building, l.areaName ?? l.community].filter(Boolean).join(', ')}</p>
          <h1 className="display sm">{l.title}</h1>
        </div>
        <div className="price-big">
          {price(l.price, l.purpose, l.rentFrequency)}
          {ppsf ? <small>{ppsf}</small> : null}
          {monthly ? <a className="small-link" href="#mortgage">Mortgage from AED {aedNumber(monthly)} a month</a> : null}
        </div>
      </header>

      <div className="facts-row">
        {beds(l.bedrooms) ? <div><span><Bed /> Bedrooms</span><b>{beds(l.bedrooms)}</b></div> : null}
        {l.bathrooms ? <div><span><Bath /> Bathrooms</span><b>{l.bathrooms}</b></div> : null}
        {l.sizeSqft ? <div><span><Size /> Size</span><b>{l.sizeSqft.toLocaleString('en-AE')} sq ft</b></div> : null}
        <div><span>Type</span><b>{typeText(l.propertyType)}</b></div>
      </div>

      <div className="detail">
        <article>
          <section>
            <h2 className="label">About this home</h2>
            <ReadMore>{about.map((b, i) => ('h' in b ? <h3 key={i}>{b.h}</h3> : <p key={i}>{b.p}</p>))}</ReadMore>
          </section>

          <section>
            <h2 className="label">Details</h2>
            <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </section>

          {l.amenities.length ? (
            <section>
              <h2 className="label">Features and amenities</h2>
              <ul className="chips">{l.amenities.map((a) => <li key={a}>{a}</li>)}</ul>
            </section>
          ) : null}

          {l.videoUrl ? (
            <section id="video">
              <h2 className="label">Video</h2>
              <Video url={l.videoUrl} title={l.title} />
            </section>
          ) : null}

          {l.floorPlans.length ? (
            <section id="plans">
              <h2 className="label">Floor plans</h2>
              <FloorPlans plans={l.floorPlans} />
            </section>
          ) : null}

          {hasPin ? (
            <section id="location">
              <h2 className="label">Location</h2>
              <SlippyMap
                className="single"
                pins={[{ id: l.id, lat, lng, label: l.areaName ?? 'Here' }]}
                tileUrl={cfg.tileUrl}
                attribution={cfg.attribution}
                label={`Map showing ${l.title}`}
              />
              {!l.latitude ? <p className="muted">The pin shows the centre of {l.areaName}; ask us for the exact location.</p> : null}
            </section>
          ) : null}

          {market && (market.rent || (avgPsf && thisPsf && l.purpose !== 'rent')) ? (
            <section id="prices">
              <h2 className="label">Prices nearby</h2>
              <div className="compare">
                {market.rent ? (
                  <div>
                    <span>{l.purpose === 'rent' ? 'Typical rent for similar homes' : 'Estimated rent'}</span>
                    <b>AED {aedNumber(market.rent.median)}</b>
                    <small>a year; similar homes ask AED {aedNumber(market.rent.low)} to {aedNumber(market.rent.high)} ({market.rent.count} live rentals)</small>
                  </div>
                ) : null}
                {market.grossYield !== null ? (
                  <div>
                    <span>Gross rental yield</span>
                    <b>{market.grossYield.toFixed(1)}%</b>
                    <small>a year, before service charges and other costs</small>
                  </div>
                ) : null}
                {avgPsf && thisPsf && l.purpose !== 'rent' ? (
                  <div>
                    <span>Asking price per sq ft</span>
                    <b>AED {aedNumber(thisPsf)}</b>
                    <small>
                      {thisPsf === avgPsf ? 'the same as' : `${Math.abs(Math.round(((thisPsf - avgPsf) / avgPsf) * 100))}% ${thisPsf > avgPsf ? 'above' : 'below'}`} the AED {aedNumber(avgPsf)} average of {market.askingPsf!.count} {typeText(typeSlug(l.propertyType)).toLowerCase()} in {l.areaName}
                    </small>
                  </div>
                ) : null}
              </div>
              <p className="muted small">Worked out from homes we have on the market in {l.areaName} with the same type{market.rent ? ' and bedrooms' : ''}. These are asking prices, not registered sale or rent prices.</p>
            </section>
          ) : null}

          {forSale ? (
            <section id="mortgage">
              <h2 className="label">Mortgage calculator</h2>
              <MortgageCalc price={priceNum} offPlan={offPlan}>
                <EnquiryForm listingId={l.id} source={`mortgage pre-approval ${l.reference}`} prompt="Your monthly income and whether you are a UAE resident help us match you with the right lender." cta="Ask about pre-approval" />
              </MortgageCalc>
            </section>
          ) : null}

          {l.permitNumber ? (
            <section>
              <div className="permit">
                <span className="code" aria-hidden="true">DLD<br />PERMIT</span>
                <div><b>Advertising permit {l.permitNumber}</b><br /><span className="muted">Check this permit with the Dubai Land Department before you pay a deposit.</span></div>
              </div>
            </section>
          ) : null}
        </article>

        <aside className="aside" aria-label="Contact the advisor">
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
                <small>{[l.agent.languages.join(', '), l.agent.brn ? `BRN ${l.agent.brn}` : null].filter(Boolean).join(' · ')}</small>
              </div>
            </div>
          ) : null}
          <div className="contact-row">
            {phone ? <a className="btn outline" href={`tel:${phone.replace(/\s/g, '')}`}><Phone /> Call</a> : null}
            {wa ? <a className="btn wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(viewing)}`}><WhatsApp /> WhatsApp</a> : null}
          </div>
          <div id="enquire" className="enquire">
            <EnquiryForm listingId={l.id} source={`listing ${l.reference}`} prompt="When would you like to view it?" cta="Request a viewing" />
          </div>
        </aside>
      </div>

      <nav className="contact-bar" aria-label="Contact about this home">
        {phone ? <a className="btn outline" href={`tel:${phone.replace(/\s/g, '')}`}><Phone /> Call</a> : null}
        {wa ? <a className="btn wa" href={`https://wa.me/${wa}?text=${encodeURIComponent(viewing)}`}><WhatsApp /> WhatsApp</a> : null}
        <a className="btn" href="#enquire">Book a viewing</a>
      </nav>

      {others.length ? (
        <section className="band tight">
          <div className="band-head">
            <div><p className="eyebrow">Similar homes</p><h2 className="display sm">{headlines === 'statement' ? `More In ${l.areaName}.` : `More in ${l.areaName}`}</h2></div>
            {l.areaSlug ? <Link className="text-link" href={searchPath({ purpose: l.purpose, type: l.propertyType, area: l.areaSlug })}>View all</Link> : null}
          </div>
          <Homes items={others.slice(0, 3)} phone={site?.profile.phone} whatsapp={digits(site?.profile.whatsapp)} />
        </section>
      ) : null}
    </main>
  );
}
