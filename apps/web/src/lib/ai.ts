/**
 * How the site treats AI crawlers and agents, following Cloudflare's agent readiness checks:
 * robots.txt rules per crawler, Content Signals (search / ai-input / ai-train), and the files agents
 * look for (llms.txt, markdown pages, the API catalog, agent skills).
 *
 * The brokerage decides with three switches (yes or no):
 * - AI_SEARCH: AI search engines may list pages (ChatGPT search, Perplexity, Claude search…). Default yes.
 * - AI_INPUT: assistants may read pages to answer a question someone asked. Default yes.
 * - AI_TRAIN: pages may be used to train AI models. Default no.
 */
const flag = (v: string | undefined, fallback: boolean) => (v === undefined || v === '' ? fallback : /^(1|yes|true|on)$/i.test(v.trim()));

export const aiPolicy = () => ({
  search: flag(process.env.AI_SEARCH, true),
  input: flag(process.env.AI_INPUT, true),
  train: flag(process.env.AI_TRAIN, false),
});

/** Crawlers that build AI search results. */
export const AI_SEARCH_BOTS = ['OAI-SearchBot', 'Claude-SearchBot', 'PerplexityBot', 'Applebot', 'DuckAssistBot'];
/** Agents that fetch a page because a person asked them to. */
export const AI_USER_AGENTS = ['ChatGPT-User', 'Claude-User', 'Perplexity-User', 'MistralAI-User'];
/** Crawlers that collect pages to train models. */
export const AI_TRAINING_BOTS = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'Applebot-Extended', 'CCBot', 'Bytespider', 'meta-externalagent', 'Amazonbot', 'cohere-training-data-crawler', 'Diffbot'];

/** Personal or pointless to crawl: /search only redirects, /saved is each visitor's own, /md is the markdown copy. */
const PRIVATE = ['/search', '/saved', '/api/', '/md/'];

export function robotsTxt(siteUrl: string) {
  const p = aiPolicy();
  const yn = (b: boolean) => (b ? 'yes' : 'no');
  const signal = `Content-Signal: search=${yn(p.search)}, ai-input=${yn(p.input)}, ai-train=${yn(p.train)}`;
  // A crawler reads only the group naming it, so each group repeats the signal.
  const group = (agents: string[], allowed: boolean) => [
    ...agents.map((a) => `User-agent: ${a}`),
    signal,
    ...(allowed ? ['Allow: /', 'Allow: /api/listings', ...PRIVATE.map((d) => `Disallow: ${d}`)] : ['Disallow: /']),
    '',
  ];
  return [
    '# Content Signals (contentsignals.org): what this site’s content may be used for.',
    '# search: AI and web search results. ai-input: answering a question someone asked. ai-train: training models.',
    'User-agent: *',
    signal,
    'Allow: /',
    // The read-only listing search agents use (see /openapi.json); the rest of /api/ is the site's own.
    'Allow: /api/listings',
    ...PRIVATE.map((d) => `Disallow: ${d}`),
    '',
    '# AI search',
    ...group(AI_SEARCH_BOTS, p.search),
    '# Assistants fetching a page for a person',
    ...group(AI_USER_AGENTS, p.input),
    '# AI training',
    ...group(AI_TRAINING_BOTS, p.train),
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n');
}

/** Roughly how many tokens a text is, for the x-markdown-tokens header (about 4 characters each). */
export const tokenEstimate = (s: string) => Math.ceil(s.length / 4);
