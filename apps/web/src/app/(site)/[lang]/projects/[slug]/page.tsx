import type { Metadata } from 'next';
import Link from '@/components/link';
import { notFound } from 'next/navigation';
import { BrochureForm, EnquiryForm } from '@/components/enquiry';
import { Body } from '@/components/entry';
import { Gallery } from '@/components/gallery';
import { SlippyMap } from '@/components/map';
import { FloorPlans, Video } from '@/components/media';
import { type Entry, projectData } from '@/lib/api';
import { beds, money, typeText } from '@/lib/format';
import { mapConfig } from '@/lib/map';
import { abs, breadcrumbLd, jsonLd } from '@/lib/seo';
import { pic } from '@/lib/images';
import { Photo } from '@/components/photo';
import { getBrand, getI18n, getSite, pub } from '@/lib/i18n/server';

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const p = await pub<Entry>(`/content/project/${(await params).slug}`);
  if (!p) return {};
  const d = projectData(p.data);
  const { t, alternates } = await getI18n();
  return {
    title: p.seo?.title || t('{title}: Off-Plan Project', { title: p.title }),
    description: p.seo?.description || p.excerpt || t('{title}: payment plan, unit types and brochure.', { title: d.developer ? t('{title} by {developer}', { title: p.title, developer: d.developer }) : p.title }),
    alternates: alternates(`/projects/${p.slug}`),
    openGraph: { images: p.coverImage ? [abs(p.coverImage)] : undefined },
  };
}

export default async function ProjectPage({ params }: { params: Params }) {
  const { slug } = await params;
  const [p, { site, h, stop }] = await Promise.all([pub<Entry>(`/content/project/${slug}`), getBrand()]);
  if (!p) notFound();
  const i = await getI18n();
  const { t } = i;
  const d = projectData(p.data);
  const area = site?.areas.find((a) => a.slug === d.areaSlug);
  const lat = d.latitude ?? (area?.latitude ? Number(area.latitude) : undefined);
  const lng = d.longitude ?? (area?.longitude ? Number(area.longitude) : undefined);
  const cfg = mapConfig();
  const images = [...(p.coverImage ? [p.coverImage] : []), ...(d.images ?? [])];
  const facts = [
    [t('Developer'), d.developer],
    [t('Location'), d.location ?? area?.name],
    [t('Handover'), d.handover],
    [t('Starting from'), d.startingPrice ? money(d.startingPrice, i) : null],
    [t('Payment plan'), d.paymentPlan?.length ? d.paymentPlan.map((s) => s.percent).join(' / ') : d.paymentPlanText],
  ].filter(([, v]) => v) as [string, string][];
  const crumbs = [{ name: t('Home'), path: '/' }, { name: t('Off-plan'), path: '/projects' }, { name: p.title, path: `/projects/${p.slug}` }];

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(breadcrumbLd(crumbs, i))} />
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd({
        '@context': 'https://schema.org', '@type': 'Residence', name: p.title, url: abs(i.href(`/projects/${p.slug}`)), description: p.excerpt ?? undefined,
        image: images.slice(0, 6).map(abs),
        address: { '@type': 'PostalAddress', addressLocality: d.location ?? area?.name ?? 'Dubai', addressRegion: 'Dubai', addressCountry: 'AE' },
        geo: lat !== undefined && lng !== undefined ? { '@type': 'GeoCoordinates', latitude: lat, longitude: lng } : undefined,
      })} />

      <section className="hero short">
        <Photo src={images[0] ?? '/placeholder/3.svg'} fetchPriority="high" />
        <div className="wrap">
          <p className="eyebrow"><Link href="/projects">{t('Off-plan')}</Link>{d.developer ? ` · ${d.developer}` : ''}</p>
          <h1 className="display xl">{stop(p.title)}</h1>
          {p.excerpt ? <p className="lede">{p.excerpt}</p> : null}
          <p><a className="btn light arrow" href="#brochure">{t('Download brochure')}</a></p>
        </div>
      </section>

      <div className="wrap">
        {facts.length ? <div className="project-facts">{facts.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div> : null}

        <div className="detail">
          <article>
            {p.body ? <section><h2 className="label">{t('About the project')}</h2><Body text={p.body} translation={p.translation} /></section> : null}

            {d.paymentPlan?.length ? (
              <section>
                <h2 className="label">{t('Payment plan')}</h2>
                <ol className="steps">
                  {d.paymentPlan.map((s, k) => (
                    <li key={k}><b>{s.percent}%</b><span>{t(s.label)}</span>{s.milestone ? <small>{t(s.milestone)}</small> : null}</li>
                  ))}
                </ol>
              </section>
            ) : null}

            {d.unitTypes?.length ? (
              <section>
                <h2 className="label">{t('Unit types')}</h2>
                <div className="table-scroll">
                  <table className="units">
                    <thead><tr><th scope="col">{t('Type')}</th><th scope="col">{t('Bedrooms')}</th><th scope="col">{t('Size (sq ft)')}</th><th scope="col">{t('Starting price')}</th></tr></thead>
                    <tbody>
                      {d.unitTypes.map((u, k) => (
                        <tr key={k}>
                          <td>{typeText(u.type, i)}</td>
                          <td>{u.bedrooms !== undefined ? beds(u.bedrooms, i) : '–'}</td>
                          <td>{u.sizeFrom ? u.sizeTo && u.sizeTo !== u.sizeFrom ? t('{min} to {max}', { min: u.sizeFrom.toLocaleString('en-AE'), max: u.sizeTo.toLocaleString('en-AE') }) : u.sizeFrom.toLocaleString('en-AE') : '–'}</td>
                          <td>{u.priceFrom ? money(u.priceFrom, i) : t('On request')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}

            {p.units?.items.length ? (
              <section id="units">
                <h2 className="label">{t('Homes for sale now')}</h2>
                <div className="table-scroll">
                  <table className="units">
                    <thead><tr><th scope="col">{t('Bedrooms')}</th><th scope="col">{t('Type')}</th><th scope="col">{t('Size (sq ft)')}</th><th scope="col">{t('Floor')}</th><th scope="col">{t('Price')}</th></tr></thead>
                    <tbody>
                      {p.units.items.slice(0, 20).map((u, k) => (
                        <tr key={k}>
                          <td>{u.bedrooms !== null ? beds(u.bedrooms, i) : '–'}</td>
                          <td>{u.type ? typeText(u.type, i) : '–'}</td>
                          <td>{u.sizeSqft ? u.sizeSqft.toLocaleString('en-AE') : '–'}</td>
                          <td>{u.floor ?? '–'}</td>
                          <td>{money(u.price, i)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted">{t('{count} homes in all. Prices are from the developer’s list, last checked on {date}, and can change before you book.', { count: p.units.total, date: new Intl.DateTimeFormat(i.lang === 'ar' ? 'ar-AE-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' }).format(new Date(p.units.checkedAt)) })}</p>
              </section>
            ) : null}

            {images.length > 1 ? <section><h2 className="label">{t('Gallery')}</h2><Gallery images={images.map((src) => pic(src))} title={p.title} /></section> : null}
            {d.amenities?.length ? <section><h2 className="label">{t('Amenities')}</h2><ul className="chips">{d.amenities.map((a) => <li key={a}>{t(a)}</li>)}</ul></section> : null}
            {d.floorPlans?.length ? <section id="plans"><h2 className="label">{t('Floor plans')}</h2><FloorPlans plans={d.floorPlans} i={i} /></section> : null}
            {d.videoUrl ? <section><h2 className="label">{t('Video')}</h2><Video url={d.videoUrl} title={p.title} i={i} /></section> : null}
            {lat !== undefined && lng !== undefined ? (
              <section>
                <h2 className="label">{t('Location')}</h2>
                <SlippyMap className="single" pins={[{ id: p.id, lat, lng, label: d.location ?? area?.name ?? p.title }]} tileUrl={cfg.tileUrl} attribution={cfg.attribution} label={t('Map showing {place}', { place: p.title })} />
              </section>
            ) : null}
          </article>

          <aside className="aside">
            {d.brochureUrl ? (
              <div id="brochure">
                <p className="label">{t('Brochure')}</p>
                <h2 className="display sm">{h('Get the brochure')}</h2>
                <BrochureForm project={p.slug} />
              </div>
            ) : (
              <div id="brochure">
                <p className="label">{t('Register interest')}</p>
                <EnquiryForm purpose="off_plan" area={d.areaSlug} source={`project ${slug}`} prompt={t('Which unit sizes interest you?')} cta={t('Register interest')} />
              </div>
            )}
          </aside>
        </div>

        {d.brochureUrl ? (
          <section className="band tight">
            <div className="band-head"><div><p className="eyebrow">{t('Questions')}</p><h2 className="display sm">{h('Speak to an off-plan advisor')}</h2></div></div>
            <div style={{ maxWidth: 640 }}><EnquiryForm purpose="off_plan" area={d.areaSlug} source={`project ${slug}`} prompt={t('Which unit sizes interest you?')} /></div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
