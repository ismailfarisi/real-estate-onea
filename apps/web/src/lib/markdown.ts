import 'server-only';
import { getFacets, getSite, projectData, pub, type AgentCard, type Card, type Entry, type Listing, type SearchResult, type Site } from './api';
import { apiQuery, COMPLETION_TEXT, FURNISHING_TEXT, parseFilters } from './filters';
import { beds, isPlaceholder, paragraphs, price, PURPOSE_TEXT, stripPlaceholder, typeText } from './format';
import { abs, parseSearchPath, searchHeading, searchPath, type Purpose } from './seo';

/**
 * Markdown copies of the website's pages, for AI agents: the same facts as the HTML page without the
 * layout, scripts and images, so an assistant reading a listing spends a fraction of the tokens.
 * Served at the page's address plus ".md", or at the page's own address with Accept: text/markdown.
 */
export interface MarkdownPage { title: string; body: string; path: string }

/** Text from the database, made safe to sit inside markdown (no stray links, emphasis or HTML). */
export const esc = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().replace(/([\\`*_[\]<>#|])/g, '\\$1');
/** A paragraph of text from the database; blank lines are kept as paragraph breaks. */
const prose = (s: string | null | undefined) =>
  paragraphs(s)
    .flatMap((b) => ('h' in b ? [`### ${esc(b.h)}`] : isPlaceholder(b.p) ? [] : [esc(stripPlaceholder(b.p))]))
    .join('\n\n');
const link = (text: string, path: string) => `[${esc(text)}](${abs(path)})`;
const sqft = (n: number | null) => (n ? `${new Intl.NumberFormat('en-AE').format(n)} sqft` : null);
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join('\n\n');
const facts = (rows: [string, string | number | null | undefined][]) =>
  rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `- **${k}:** ${esc(String(v))}`).join('\n');

/** One line per home: what it is, the price and where. */
export function cardLine(c: Card) {
  const bits = [price(c.price, c.purpose, c.rentFrequency), beds(c.bedrooms), c.bathrooms ? `${c.bathrooms} bath${c.bathrooms === 1 ? '' : 's'}` : null, sqft(c.sizeSqft), typeText(c.propertyType), c.areaName ?? c.community, `ref ${c.reference}`];
  return `- ${link(c.title, `/properties/${c.slug}`)}: ${bits.filter(Boolean).map((b) => esc(String(b))).join(' · ')}`;
}
const cards = (items: Card[] | undefined, empty = 'No homes listed right now.') => (items?.length ? items.map(cardLine).join('\n') : empty);

const contactBlock = (site: Site | null) => {
  const p = site?.profile ?? {};
  return join('## Contact', facts([['Phone', p.phone], ['WhatsApp', p.whatsapp], ['Email', p.email], ['Office', p.address]]) || `See ${abs('/contact')}`);
};

async function home(): Promise<MarkdownPage> {
  const [site, guides, projects] = await Promise.all([getSite(), pub<Entry[]>('/content/area_guide'), pub<Entry[]>('/content/project')]);
  const name = site?.name ?? 'Real estate';
  const p = site?.profile ?? {};
  return {
    title: name,
    path: '/',
    body: join(
      [p.descriptor, p.tagline, p.promise].filter(Boolean).map((s) => `> ${esc(s)}`).join('\n'),
      '## Find a home',
      [link('Homes for sale', '/buy'), link('Homes for rent', '/rent'), link('Off-plan homes', '/off-plan'), link('New projects', '/projects'), link('Sell or let your home (free valuation)', '/sell')].map((l) => `- ${l}`).join('\n'),
      site?.featured?.length ? join('## Featured homes', cards(site.featured)) : null,
      site?.areas?.length ? join('## Areas we cover', site.areas.map((a) => `- ${link(a.name, searchPath({ purpose: 'sale', area: a.slug }))}: homes for sale`).join('\n')) : null,
      projects?.length ? join('## New projects', projects.slice(0, 10).map((x) => `- ${link(x.title, `/projects/${x.slug}`)}${x.excerpt ? `: ${esc(x.excerpt)}` : ''}`).join('\n')) : null,
      guides?.length ? join('## Area guides', guides.slice(0, 10).map((g) => `- ${link(g.title, `/areas/${g.slug}`)}`).join('\n')) : null,
      contactBlock(site),
    ),
  };
}

async function listing(slug: string): Promise<MarkdownPage | null> {
  const l = await pub<Listing>(`/listings/${encodeURIComponent(slug)}`);
  if (!l) return null;
  const path = `/properties/${l.slug}`;
  return {
    title: l.title,
    path,
    body: join(
      `**${esc(price(l.price, l.purpose, l.rentFrequency))}** · ${esc(PURPOSE_TEXT[l.purpose] ?? l.purpose)}`,
      facts([
        ['Type', typeText(l.propertyType)],
        ['Bedrooms', beds(l.bedrooms)],
        ['Bathrooms', l.bathrooms],
        ['Size', sqft(l.sizeSqft)],
        ['Area', l.areaName],
        ['Community', l.community],
        ['Building', l.building],
        ['Furnishing', l.furnished ? FURNISHING_TEXT[l.furnished] ?? l.furnished : null],
        ['Completion', l.completionStatus ? COMPLETION_TEXT[l.completionStatus] ?? l.completionStatus : null],
        ['Developer', l.developer],
        ['Handover', l.handoverDate],
        ['Reference', l.reference],
        ['Permit number', l.permitNumber],
        ['Floor plans', l.floorPlans.length || null],
        ['Updated', l.updatedAt?.slice(0, 10)],
      ]),
      l.description ? join('## Description', prose(l.description)) : null,
      l.amenities.length ? join('## Amenities', l.amenities.map((a) => `- ${esc(a)}`).join('\n')) : null,
      join(
        '## Agent',
        facts([['Name', l.agent.name], ['Phone', l.agent.phone], ['Email', l.agent.email], ['Languages', l.agent.languages.join(', ')], ['Broker number (BRN)', l.agent.brn]]),
        l.agent.slug ? `Profile: ${abs(`/agents/${l.agent.slug}`)}` : null,
      ),
      `To enquire or book a viewing, use the form at ${abs(path)}.`,
    ),
  };
}

async function search(purposeSeg: string, rest: string[], query: URLSearchParams): Promise<MarkdownPage | null> {
  const site = await getSite();
  const key = parseSearchPath(purposeSeg, rest, (site?.areas ?? []).map((a) => a.slug));
  if (!key) return null;
  const raw: Record<string, string | string[]> = {};
  for (const k of new Set(query.keys())) raw[k] = query.getAll(k);
  const filters = parseFilters(raw, key);
  const page = Math.max(1, Math.min(500, Number(query.get('page')) || 1));
  const res = await pub<SearchResult>('/listings', { ...apiQuery(key.purpose, filters), page, pageSize: 24 });
  const areaName = site?.areas.find((a) => a.slug === key.area)?.name;
  const pages = res ? Math.max(1, Math.ceil(res.total / res.pageSize)) : 1;
  const path = searchPath(key);
  const next = new URLSearchParams(query);
  next.set('page', String(page + 1));
  return {
    title: searchHeading(key, areaName),
    path,
    body: join(
      `${res?.total ?? 0} ${res?.total === 1 ? 'home' : 'homes'}${pages > 1 ? `, page ${page} of ${pages}` : ''}.`,
      cards(res?.items, 'No homes match this search right now.'),
      page < pages ? `Next page: ${abs(`${path}.md`)}?${next.toString()}` : null,
      `Narrow the search with query values: minBeds, maxBeds, minBaths, minPrice, maxPrice, minSize, maxSize (sqft), type, area (comma-separated slugs), furnished, amenity, sort (price_asc, price_desc, size_desc). The same search as JSON: ${abs('/api/listings')} (described at ${abs('/openapi.json')}).`,
    ),
  };
}

async function entryList(kind: 'area_guide' | 'project' | 'blog', title: string, base: string, intro: string): Promise<MarkdownPage> {
  const items = (await pub<Entry[]>(`/content/${kind}`)) ?? [];
  return {
    title,
    path: base,
    body: join(intro, items.length ? items.map((e) => `- ${link(e.title, `${base}/${e.slug}`)}${e.excerpt ? `: ${esc(e.excerpt)}` : ''}`).join('\n') : 'Nothing published yet.'),
  };
}

async function area(slug: string): Promise<MarkdownPage | null> {
  const guide = await pub<Entry>(`/content/area_guide/${encodeURIComponent(slug)}`);
  if (!guide) return null;
  const areaSlug = typeof guide.data.areaSlug === 'string' ? guide.data.areaSlug : slug;
  const homes = await pub<SearchResult>('/listings', { area: areaSlug, pageSize: 6 });
  return {
    title: guide.title,
    path: `/areas/${guide.slug}`,
    body: join(
      guide.excerpt ? `> ${esc(guide.excerpt)}` : null,
      prose(guide.body),
      join('## Homes here', cards(homes?.items)),
      `More: ${abs(searchPath({ purpose: 'sale', area: areaSlug }))} (buy), ${abs(searchPath({ purpose: 'rent', area: areaSlug }))} (rent)`,
    ),
  };
}

async function project(slug: string): Promise<MarkdownPage | null> {
  const p = await pub<Entry>(`/content/project/${encodeURIComponent(slug)}`);
  if (!p) return null;
  const d = projectData(p.data);
  return {
    title: p.title,
    path: `/projects/${p.slug}`,
    body: join(
      p.excerpt ? `> ${esc(p.excerpt)}` : null,
      facts([
        ['Developer', d.developer],
        ['Location', d.location],
        ['Handover', d.handover],
        ['Starting price', d.startingPrice ? `AED ${new Intl.NumberFormat('en-AE').format(d.startingPrice)}` : null],
        ['Payment plan', d.paymentPlan?.length ? d.paymentPlan.map((s) => `${s.percent}% ${s.label}`).join(', ') : d.paymentPlanText],
      ]),
      d.unitTypes?.length
        ? join('## Unit types', d.unitTypes.map((u) => `- ${esc([u.type, u.bedrooms !== undefined ? beds(u.bedrooms) : null, u.sizeFrom ? `from ${u.sizeFrom} sqft` : null, u.priceFrom ? `from AED ${new Intl.NumberFormat('en-AE').format(u.priceFrom)}` : null].filter(Boolean).join(' · '))}`).join('\n'))
        : null,
      prose(p.body),
      d.amenities?.length ? join('## Amenities', d.amenities.map((a) => `- ${esc(a)}`).join('\n')) : null,
      `For the brochure and prices, use the form at ${abs(`/projects/${p.slug}`)}.`,
    ),
  };
}

async function post(slug: string): Promise<MarkdownPage | null> {
  const p = await pub<Entry>(`/content/blog/${encodeURIComponent(slug)}`);
  if (!p) return null;
  return { title: p.title, path: `/blog/${p.slug}`, body: join(`Published ${p.publishedAt.slice(0, 10)}.`, p.excerpt ? `> ${esc(p.excerpt)}` : null, prose(p.body)) };
}

async function agents(): Promise<MarkdownPage> {
  const list = (await pub<AgentCard[]>('/agents')) ?? [];
  return {
    title: 'Our team',
    path: '/agents',
    body: list.map((a) => `- ${link(a.name, `/agents/${a.slug}`)}: ${esc([typeText(a.role), a.languages.join(', '), a.brn ? `BRN ${a.brn}` : null].filter(Boolean).join(' · '))}`).join('\n') || 'No advisors listed.',
  };
}

async function agent(slug: string): Promise<MarkdownPage | null> {
  const a = await pub<{ name: string; slug: string; languages: string[]; brn: string | null; bio: string | null; phone: string | null; email: string | null; listings: Card[] }>(`/agents/${encodeURIComponent(slug)}`);
  if (!a) return null;
  return {
    title: a.name,
    path: `/agents/${a.slug}`,
    body: join(
      facts([['Languages', a.languages.join(', ')], ['Broker number (BRN)', a.brn], ['Phone', a.phone], ['Email', a.email]]),
      a.bio ? esc(a.bio) : null,
      join('## Homes listed', cards(a.listings)),
    ),
  };
}

async function about(): Promise<MarkdownPage> {
  const [page, faqs, site] = await Promise.all([pub<Entry>('/content/page/about'), pub<Entry[]>('/content/faq'), getSite()]);
  return {
    title: page?.title ?? 'About us',
    path: '/about',
    body: join(
      page?.excerpt ? `> ${esc(page.excerpt)}` : null,
      prose(page?.body),
      faqs?.length ? join('## Questions people ask', faqs.map((f) => `### ${esc(f.title)}\n\n${prose(f.body)}`).join('\n\n')) : null,
      contactBlock(site),
    ),
  };
}

async function contact(): Promise<MarkdownPage> {
  const site = await getSite();
  return { title: 'Contact', path: '/contact', body: join('Buying, renting, selling or letting: we put you through to the agent who knows the area.', contactBlock(site), `Enquiry form: ${abs('/contact')}`) };
}

async function sell(): Promise<MarkdownPage> {
  const [site, facets] = await Promise.all([getSite(), getFacets()]);
  const n = facets?.listings.length ?? 0;
  return {
    title: 'Sell or let your home',
    path: '/sell',
    body: join(
      `Ask for a free valuation at ${abs('/sell')}: give the area, type, size and bedrooms, and an advisor who knows the area replies with a price range and a plan for selling or letting.`,
      n ? `We list ${n} homes on this site today.` : null,
      contactBlock(site),
    ),
  };
}

/** The markdown copy of the page at this path, or null when there is none. */
export async function markdownFor(path: string, query: URLSearchParams): Promise<MarkdownPage | null> {
  const segs = path.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
  if (segs.some((s) => !/^[a-z0-9][a-z0-9-]{0,159}$/i.test(s))) return null;
  const [head, ...rest] = segs;
  const one = rest.length === 1 ? rest[0] : undefined;
  switch (head) {
    case undefined:
      return home();
    case 'buy':
    case 'rent':
    case 'off-plan':
      return search(head, rest, query);
    case 'properties':
      return one ? listing(one) : rest.length ? null : search('buy', [], query);
    case 'areas':
      return one ? area(one) : rest.length ? null : entryList('area_guide', 'Area guides', '/areas', 'Guides to the communities we cover: what living there is like, prices and the homes we have.');
    case 'projects':
      return one ? project(one) : rest.length ? null : entryList('project', 'New projects', '/projects', 'Off-plan projects we sell, with developers, handover dates and payment plans.');
    case 'blog':
      return one ? post(one) : rest.length ? null : entryList('blog', 'Articles', '/blog', 'Market notes and guides for buyers, tenants and owners.');
    case 'agents':
      return one ? agent(one) : rest.length ? null : agents();
    case 'about':
      return rest.length ? null : about();
    case 'contact':
      return rest.length ? null : contact();
    case 'sell':
      return rest.length ? null : sell();
    default:
      return null;
  }
}

export function renderMarkdown(page: MarkdownPage, siteName: string) {
  return `# ${esc(page.title)}\n\n${page.body.trim()}\n\n---\n${esc(siteName)} · ${abs(page.path)}\n`;
}

/** Search page paths worth listing for agents: each purpose, with its property types. */
export function searchLinks(): { title: string; path: string }[] {
  const out: { title: string; path: string }[] = [];
  for (const purpose of ['sale', 'rent', 'off_plan'] as Purpose[]) {
    out.push({ title: searchHeading({ purpose }), path: searchPath({ purpose }) });
    for (const type of ['apartment', 'villa', 'townhouse', 'penthouse']) if (purpose !== 'off_plan' || type !== 'penthouse') out.push({ title: searchHeading({ purpose, type }), path: searchPath({ purpose, type }) });
  }
  return out;
}
