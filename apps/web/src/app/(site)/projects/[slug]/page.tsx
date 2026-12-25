import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BrochureForm, EnquiryForm } from '@/components/enquiry';
import { Body } from '@/components/entry';
import { Gallery } from '@/components/gallery';
import { SlippyMap } from '@/components/map';
import { FloorPlans, Video } from '@/components/media';
import { getSite, pub, type Entry, projectData } from '@/lib/api';
import { aedNumber, beds, typeText } from '@/lib/format';
import { mapConfig } from '@/lib/map';
import { abs, breadcrumbLd, jsonLd } from '@/lib/seo';
import { pic } from '@/lib/images';
import { Photo } from '@/components/photo';
import { getBrand } from '@/lib/brand';

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const p = await pub<Entry>(`/content/project/${(await params).slug}`);
  if (!p) return {};
  const d = projectData(p.data);
  return {
    title: p.seo?.title || `${p.title}: Off-Plan Project`,
    description: p.seo?.description || p.excerpt || `${p.title}${d.developer ? ` by ${d.developer}` : ''}: payment plan, unit types and brochure.`,
    alternates: { canonical: `/projects/${p.slug}` },
    openGraph: { images: p.coverImage ? [abs(p.coverImage)] : undefined },
  };
}

export default async function ProjectPage({ params }: { params: Params }) {
  const { slug } = await params;
  const [p, { site, h, stop }] = await Promise.all([pub<Entry>(`/content/project/${slug}`), getBrand()]);
  if (!p) notFound();
  const d = projectData(p.data);
  const area = site?.areas.find((a) => a.slug === d.areaSlug);
  const lat = d.latitude ?? (area?.latitude ? Number(area.latitude) : undefined);
  const lng = d.longitude ?? (area?.longitude ? Number(area.longitude) : undefined);
  const cfg = mapConfig();
  const images = [...(p.coverImage ? [p.coverImage] : []), ...(d.images ?? [])];
  const facts = [
    ['Developer', d.developer],
    ['Location', d.location ?? area?.name],
    ['Handover', d.handover],
    ['Starting from', d.startingPrice ? `AED ${aedNumber(d.startingPrice)}` : null],
    ['Payment plan', d.paymentPlan?.length ? d.paymentPlan.map((s) => s.percent).join(' / ') : d.paymentPlanText],
  ].filter(([, v]) => v) as [string, string][];
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Off-plan', path: '/projects' }, { name: p.title, path: `/projects/${p.slug}` }];

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(crumbs))} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        '@context': 'https://schema.org', '@type': 'Residence', name: p.title, url: abs(`/projects/${p.slug}`), description: p.excerpt ?? undefined,
        image: images.slice(0, 6).map(abs),
        address: { '@type': 'PostalAddress', addressLocality: d.location ?? area?.name ?? 'Dubai', addressRegion: 'Dubai', addressCountry: 'AE' },
        geo: lat !== undefined && lng !== undefined ? { '@type': 'GeoCoordinates', latitude: lat, longitude: lng } : undefined,
      })} />

      <section className="hero short">
        <Photo src={images[0] ?? '/placeholder/3.svg'} fetchPriority="high" />
        <div className="wrap">
          <p className="eyebrow"><Link href="/projects">Off-plan</Link>{d.developer ? ` · ${d.developer}` : ''}</p>
          <h1 className="display xl">{stop(p.title)}</h1>
          {p.excerpt ? <p className="lede">{p.excerpt}</p> : null}
          <p><a className="btn light arrow" href="#brochure">Download brochure</a></p>
        </div>
      </section>

      <div className="wrap">
        {facts.length ? <div className="project-facts">{facts.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div> : null}

        <div className="detail">
          <article>
            {p.body ? <section><h2 className="label">About the project</h2><Body text={p.body} /></section> : null}

            {d.paymentPlan?.length ? (
              <section>
                <h2 className="label">Payment plan</h2>
                <ol className="steps">
                  {d.paymentPlan.map((s, i) => (
                    <li key={i}><b>{s.percent}%</b><span>{s.label}</span>{s.milestone ? <small>{s.milestone}</small> : null}</li>
                  ))}
                </ol>
              </section>
            ) : null}

            {d.unitTypes?.length ? (
              <section>
                <h2 className="label">Unit types</h2>
                <div className="table-scroll">
                  <table className="units">
                    <thead><tr><th scope="col">Type</th><th scope="col">Bedrooms</th><th scope="col">Size (sq ft)</th><th scope="col">Starting price</th></tr></thead>
                    <tbody>
                      {d.unitTypes.map((u, i) => (
                        <tr key={i}>
                          <td>{typeText(u.type)}</td>
                          <td>{u.bedrooms !== undefined ? beds(u.bedrooms) : '–'}</td>
                          <td>{u.sizeFrom ? `${u.sizeFrom.toLocaleString('en-AE')}${u.sizeTo && u.sizeTo !== u.sizeFrom ? ` to ${u.sizeTo.toLocaleString('en-AE')}` : ''}` : '–'}</td>
                          <td>{u.priceFrom ? `AED ${aedNumber(u.priceFrom)}` : 'On request'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {images.length > 1 ? <section><h2 className="label">Gallery</h2><Gallery images={images.map((src) => pic(src))} title={p.title} /></section> : null}
            {d.amenities?.length ? <section><h2 className="label">Amenities</h2><ul className="chips">{d.amenities.map((a) => <li key={a}>{a}</li>)}</ul></section> : null}
            {d.floorPlans?.length ? <section id="plans"><h2 className="label">Floor plans</h2><FloorPlans plans={d.floorPlans} /></section> : null}
            {d.videoUrl ? <section><h2 className="label">Video</h2><Video url={d.videoUrl} title={p.title} /></section> : null}
            {lat !== undefined && lng !== undefined ? (
              <section>
                <h2 className="label">Location</h2>
                <SlippyMap className="single" pins={[{ id: p.id, lat, lng, label: d.location ?? area?.name ?? p.title }]} tileUrl={cfg.tileUrl} attribution={cfg.attribution} label={`Map showing ${p.title}`} />
              </section>
            ) : null}
          </article>

          <aside className="aside">
            {d.brochureUrl ? (
              <div id="brochure">
                <p className="label">Brochure</p>
                <h2 className="display sm">{h('Get the brochure')}</h2>
                <BrochureForm project={p.slug} />
              </div>
            ) : (
              <div id="brochure">
                <p className="label">Register interest</p>
                <EnquiryForm purpose="off_plan" area={d.areaSlug} source={`project ${slug}`} prompt="Which unit sizes interest you?" cta="Register interest" />
              </div>
            )}
          </aside>
        </div>

        {d.brochureUrl ? (
          <section className="band tight">
            <div className="band-head"><div><p className="eyebrow">Questions</p><h2 className="display sm">{h('Speak to an off-plan advisor')}</h2></div></div>
            <div style={{ maxWidth: 640 }}><EnquiryForm purpose="off_plan" area={d.areaSlug} source={`project ${slug}`} prompt="Which unit sizes interest you?" /></div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
