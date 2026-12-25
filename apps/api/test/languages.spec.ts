/**
 * The website in other languages: addresses, the site's own words, translated content with its
 * "checked by a speaker" mark, and what happens when the English changes.
 */
import { brandingProblems, localePath, resolveBranding, SITE_VOICES, splitLocale } from '@re/shared';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { dbUp, useApi } from './helpers.js';

/** The website's own code, loaded at run time because it's compiled with the website and not with the API. */
const web = async (path: string) => import(new URL(`../../web/src/lib/${path}`, import.meta.url).href);
type Words = Record<string, string | Record<string, string>>;
interface I18n { t: (text: string, vars?: object) => string; tn: (n: number, one: string, many: string) => string }
const { makeI18n, EN } = (await web('i18n/core.ts')) as { makeI18n: (lang: string, dict: Words) => I18n; EN: I18n };
const { ar } = (await web('i18n/ar.ts')) as { ar: { pages: Words; interactive: Words } };
const { beds, date, listedOn, price, typeText } = (await web('format.ts')) as Record<'beds' | 'date' | 'listedOn' | 'price' | 'typeText', (...a: unknown[]) => string>;
const { bedsText, chips, parseFilters } = (await web('filters.ts')) as { bedsText: (...a: unknown[]) => string; parseFilters: (...a: unknown[]) => object; chips: (...a: unknown[]) => { label: string; href: string }[] };
const { searchHeading } = (await web('seo.ts')) as { searchHeading: (k: object, area?: string, i?: I18n) => string };

const AR = makeI18n('ar', { ...ar.pages, ...ar.interactive });
const WEB = fileURLToPath(new URL('../../web/src', import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));
}
/** Every English text the site's code passes to t(), tn() and h(): the literals in their first argument (both forms for tn). */
function textsIn(source: string): string[] {
  const out: string[] = [];
  const literal = /'((?:[^'\\\n]|\\.)*)'/g;
  const calls = /(?<![\w$])(?:t|tr|h|tn)\(/g;
  for (let m = calls.exec(source); m; m = calls.exec(source)) {
    const plural = m[0].startsWith('tn');
    let depth = 0;
    let quote = '';
    let args = 0;
    let end = m.index + m[0].length;
    const start = end;
    let from = start;
    for (; end < source.length; end++) {
      const c = source[end];
      if (quote) { if (c === '\\') end++; else if (c === quote) quote = ''; continue; }
      if (c === "'" || c === '`' || c === '"') quote = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth-- === 0) break; }
      else if (c === ',' && depth === 0) { args++; if (!plural || args === 3) break; from = end + 1; }
    }
    // tn(n, one, many): the entry is keyed by the last of the two texts.
    const part = source.slice(plural ? from : start, end);
    for (const x of part.matchAll(literal)) out.push(x[1].replace(/\\'/g, "'"));
  }
  return out;
}

describe('addresses by language', () => {
  it('leaves English as it was and puts other languages under their code', () => {
    expect(localePath('en', '/buy/villas')).toBe('/buy/villas');
    expect(localePath('ar', '/buy/villas?page=2')).toBe('/ar/buy/villas?page=2');
    expect(localePath('ar', '/')).toBe('/ar');
    expect(localePath('ar', 'https://wa.me/1')).toBe('https://wa.me/1');
    expect(localePath('ar', '#enquire')).toBe('#enquire');
    expect(splitLocale('/ar/buy')).toEqual({ lang: 'ar', path: '/buy' });
    expect(splitLocale('/ar')).toEqual({ lang: 'ar', path: '/' });
    expect(splitLocale('/areas')).toEqual({ lang: 'en', path: '/areas' });
    expect(splitLocale('/zz/buy')).toEqual({ lang: 'en', path: '/zz/buy' });
  });

  it('is English only until a brokerage switches a language on', () => {
    expect(resolveBranding({}).languages).toEqual([]);
    expect(resolveBranding({ languages: ['ar'] }).languages).toEqual(['ar']);
    expect(brandingProblems({ languages: ['fr' as never] })).toHaveProperty('languages');
    expect(brandingProblems({ languages: ['en'] })).toHaveProperty('languages');
    expect(brandingProblems({ languages: ['ar'] })).toEqual({});
  });
});

describe('the site’s own words in Arabic', () => {
  const known = { ...ar.pages, ...ar.interactive };

  it('has a translation for every text in the code', () => {
    const missing = new Set<string>();
    const seen = new Set<string>();
    for (const f of files(WEB)) {
      if (/[/\\](landing|\(landing\)|i18n|md|api)[/\\]/.test(f)) continue;
      for (const text of textsIn(readFileSync(f, 'utf8'))) if (seen.add(text) && /[A-Za-z]{2}/.test(text) && !/^[a-z_-]+$/.test(text) && !(text in known)) missing.add(text);
    }
    const voices = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(voices) : []);
    for (const text of voices(SITE_VOICES)) if (!(text in known) && !(`(headline) ${text}` in known)) missing.add(text);
    expect(seen.size).toBeGreaterThan(330); // the reader above still finds the texts
    expect([...missing]).toEqual([]);
  });

  it('keeps what the page fills in, and never sends the browser a text it doesn’t have', () => {
    const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    for (const [en, a] of Object.entries(known)) {
      for (const form of typeof a === 'string' ? [a] : Object.entries(a).filter(([k]) => !['zero', 'one', 'two'].includes(k)).map(([, v]) => v)) {
        expect(`${en}: ${holes(form)}`).toBe(`${en}: ${en === 'Remove them' || en === 'properties' ? holes(form) : holes(en)}`);
      }
    }
    // Interactive parts only get the "interactive" words.
    const missing = files(WEB).filter((f) => !/[/\\](landing|\(landing\)|i18n)[/\\]/.test(f))
      .map((f) => [f, readFileSync(f, 'utf8')] as const)
      .filter(([, s]) => s.startsWith("'use client'") && s.includes('useI18n'))
      .flatMap(([f, s]) => textsIn(s).filter((t) => /[A-Za-z]{2}/.test(t) && !/^[a-z_-]+$/.test(t) && !(t in ar.interactive)).map((t) => `${f.split('/').pop()}: ${t}`));
    expect(missing).toEqual([]);
  });

  it('counts the way Arabic does', () => {
    expect([1, 2, 3, 11, 100].map((n) => beds(n, AR))).toEqual(['غرفة نوم واحدة', 'غرفتا نوم', '3 غرف نوم', '11 غرفة نوم', '100 غرفة نوم']);
    expect(beds(0, AR)).toBe('استوديو');
    expect(beds(2)).toBe('2 beds');
    expect(price('120000', 'rent', 'yearly', AR)).toBe('120,000 درهم سنويًا');
    expect(price('120000', 'rent', 'yearly')).toBe('AED 120,000 / year');
    expect(price(null, 'sale', null, AR)).toBe('السعر عند الطلب');
    expect(typeText('off_plan', AR)).toBe('على الخارطة');
    expect(date('2026-12-25T08:00:00Z', AR)).toMatch(/^25 ديسمبر 2026$/);
    expect(listedOn(new Date().toISOString(), AR)).toBe('أُدرج اليوم');
    expect(bedsText(1, 3, AR)).toBe('من 1 إلى 3 غرف نوم');
  });

  it('writes search headings and filter chips in Arabic, with the same addresses', () => {
    expect(searchHeading({ purpose: 'sale', type: 'apartment' }, 'دبي مارينا', AR)).toBe('شقق للبيع في دبي مارينا');
    expect(searchHeading({ purpose: 'off_plan' }, undefined, AR)).toBe('عقارات على الخارطة في دبي');
    expect(searchHeading({ purpose: 'off_plan', type: 'villa' }, 'Palm Jumeirah')).toBe('Off-Plan Villas in Palm Jumeirah');
    const f = parseFilters({ minPrice: '1000000', furnished: 'furnished' }, { purpose: 'sale', type: 'villa' });
    const a = chips('sale', f, (s: string) => s, {}, AR);
    const e = chips('sale', f, (s: string) => s);
    expect(a.map((c) => c.label)).toEqual(['فلل', 'من 1,000,000 درهم', 'مفروش']);
    expect(a.map((c) => c.href)).toEqual(e.map((c) => c.href));
  });

  it('shows English where a word is missing', () => {
    expect(makeI18n('ar', {}).t('Page {page} of {pages}', { page: 1, pages: 2 })).toBe('Page 1 of 2');
    expect(EN.tn(1, '{n} photo', '{n} photos')).toBe('1 photo');
  });
});

describe.skipIf(!dbUp)('translated content', () => {
  const h = useApi();
  const site = (path: string) => h.api('', 'GET', `/public/demo${path}`);
  const listing = async () => (await h.q(`select id, slug, title from listings where status = 'published' and title ilike '%studio with pool view'`))[0] as { id: string; slug: string; title: string };

  it('answers in Arabic only when asked, and only for a brokerage that has it on', async () => {
    const l = await listing();
    const en = (await site(`/listings/${l.slug}`)).body;
    expect(en.title).toBe('Studio with pool view');
    expect(en).not.toHaveProperty('translation');
    const a = (await site(`/listings/${l.slug}?lang=ar`)).body;
    expect(a).toMatchObject({ title: 'استوديو بإطلالة على المسبح', areaName: 'قرية جميرا الدائرية', translation: 'machine', descriptionTranslated: true, price: en.price, reference: en.reference });
    expect((await site('/site?lang=ar')).body).toMatchObject({ name: 'لاركمور للعقارات' });
    expect((await site('/listings?lang=fr')).status).toBe(400);

    await h.api('mkt', 'PUT', '/cms/branding', { branding: { theme: 'harbour' } });
    expect((await site(`/listings/${l.slug}?lang=ar`)).body.title).toBe('Studio with pool view');
    await h.api('mkt', 'PUT', '/cms/branding', { branding: { theme: 'harbour', languages: ['ar'] } });
    expect((await site(`/listings/${l.slug}?lang=ar`)).body.title).toBe('استوديو بإطلالة على المسبح');
  });

  it('finds homes by an Arabic word on the Arabic site', async () => {
    const q = encodeURIComponent('المارينا');
    expect((await site(`/listings?lang=ar&purpose=sale&q=${q}`)).body.total).toBeGreaterThan(0);
    expect((await site(`/listings?purpose=sale&q=${q}`)).body.total).toBe(0);
    // English words still work there, and an Arabic area name finds its homes.
    expect((await site('/listings?lang=ar&q=studio')).body.total).toBe(1);
    expect((await site(`/listings?lang=ar&q=${encodeURIComponent('نخلة')}`)).body.total).toBeGreaterThan(0);
  });

  it('goes back to English when the English changes, until the Arabic is brought up to date', async () => {
    const l = await listing();
    const path = `/translations/ar/listing/${l.id}`;
    await h.q(`update listings set title = 'Bright studio with pool view' where id = $1`, [l.id]);
    const shown = (await site(`/listings/${l.slug}?lang=ar`)).body;
    expect(shown.title).toBe('Bright studio with pool view');
    expect(shown.descriptionTranslated).toBe(true); // its English didn't change
    const item = (await h.api('mkt', 'GET', path)).body;
    expect(item).toMatchObject({ state: 'outdated', outdated: ['title'] });

    const saved = await h.api('mkt', 'PUT', path, { fields: { ...item.fields, title: 'استوديو مضيء بإطلالة على المسبح' }, checked: true });
    expect(saved.body).toMatchObject({ state: 'checked', outdated: [], checkedBy: 'Yousef Saleh' });
    expect((await site(`/listings/${l.slug}?lang=ar`)).body).toMatchObject({ title: 'استوديو مضيء بإطلالة على المسبح', translation: 'checked' });
    // Saved again without the tick: it needs a check again.
    expect((await h.api('mkt', 'PUT', path, { fields: { title: 'استوديو' } })).body.state).toBe('machine');
  });

  it('refuses unknown fields, text with no English behind it, and other brokerages’ items', async () => {
    const l = await listing();
    const path = `/translations/ar/listing/${l.id}`;
    expect((await h.api('mkt', 'PUT', path, { fields: { price: '1' } })).status).toBe(400);
    expect((await h.api('mkt', 'PUT', path, { fields: { building: 'برج' } })).status).toBe(400);
    expect((await h.api('mkt', 'PUT', path, { fields: { title: 'ا'.repeat(221) } })).status).toBe(400);
    expect((await h.api('mkt', 'PUT', path, { fields: {} })).status).toBe(400);
    expect((await h.api('mkt', 'GET', `/translations/fr/listing/${l.id}`)).status).toBe(400);
    expect((await h.api('mkt', 'PUT', `/translations/ar/tenant/${l.id}`, { fields: { name: 'س' } })).status).toBe(404);
  });

  it('lists what still needs a speaker', async () => {
    const list = (await h.api('mkt', 'GET', '/translations/ar/area?state=machine')).body;
    expect(list.counts).toMatchObject({ machine: 7, missing: 0 });
    expect(list.items).toHaveLength(7);
  });

  it('records the language someone enquired in', async () => {
    const res = await h.api('', 'POST', '/public/demo/enquiries', { name: 'Noor', phone: '+971501112233', message: 'مرحبا', lang: 'ar' });
    expect(res.status).toBe(202);
    expect((await h.q(`select language from leads where name = 'Noor'`))[0].language).toBe('ar');
    expect((await h.api('', 'POST', '/public/demo/enquiries', { name: 'Noor', phone: '+971501112233', lang: 'xx' })).status).toBe(400);
  });

  it('removes a listing’s translations with the listing', async () => {
    const [d] = await h.q(`select id from listings where status = 'draft' limit 1`);
    await h.api('mkt', 'PUT', `/translations/ar/listing/${d.id}`, { fields: { title: 'مسودة' } });
    expect((await h.api('admin', 'DELETE', `/listings/${d.id}`)).status).toBe(200);
    expect(await h.q(`select 1 from translations where entity_id = $1`, [d.id])).toHaveLength(0);
  });
});
