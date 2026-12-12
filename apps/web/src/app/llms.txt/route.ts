import { getSite, pub, type Entry } from '@/lib/api';
import { esc, searchLinks } from '@/lib/markdown';
import { abs } from '@/lib/seo';

export const dynamic = 'force-dynamic';

/** llms.txt (llmstxt.org): a reading list for AI agents, pointing at the markdown copy of each page. */
export async function GET() {
  const [site, guides, projects] = await Promise.all([getSite(), pub<Entry[]>('/content/area_guide'), pub<Entry[]>('/content/project')]);
  const name = site?.name ?? 'Real estate';
  const p = site?.profile ?? {};
  const md = (path: string) => abs(path === '/' ? '/index.md' : `${path}.md`);
  const item = (title: string, path: string, note?: string | null) => `- [${esc(title)}](${md(path)})${note ? `: ${esc(note)}` : ''}`;
  const summary = [p.descriptor, p.tagline].filter(Boolean).join('. ') || 'A Dubai real estate brokerage: homes for sale and rent, and off-plan projects.';
  const lines = [
    `# ${esc(name)}`,
    '',
    `> ${esc(summary)}`,
    '',
    'Every page on this site has a markdown copy: add ".md" to its address, or send "Accept: text/markdown". Search pages take filters as query values (minBeds, maxPrice, type, area…), and the same search is available as JSON at /api/listings, described in /openapi.json.',
    '',
    '## Main pages',
    item('Home', '/'),
    item('About us and common questions', '/about'),
    item('Contact', '/contact'),
    item('Our team', '/agents'),
    item('Sell or let your home', '/sell', 'free valuation'),
    '',
    '## Search',
    ...searchLinks().map((s) => item(s.title, s.path)),
    '',
    '## Areas',
    ...(site?.areas ?? []).map((a) => item(a.name, `/buy/${a.slug}`, 'homes for sale')),
    ...(guides ?? []).map((g) => item(g.title, `/areas/${g.slug}`, 'area guide')),
    '',
    '## New projects',
    ...((projects ?? []).length ? (projects ?? []).map((x) => item(x.title, `/projects/${x.slug}`, x.excerpt)) : ['- None published yet.']),
    '',
    '## Optional',
    item('Articles', '/blog'),
    `- [Site map](${abs('/sitemap.xml')}): every listing, project, area and article`,
    `- [Listing search API](${abs('/openapi.json')}): OpenAPI description of the read-only JSON search`,
    '',
  ];
  return new Response(lines.join('\n'), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=300' } });
}
