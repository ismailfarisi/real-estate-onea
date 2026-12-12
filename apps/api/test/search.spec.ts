/**
 * Website search: keyword matching and the indexes behind it. These break if a search stops
 * finding homes by area or building, if a visitor's "%" turns into "match everything", or if
 * the published-listing indexes are dropped.
 */
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { contains, escapeLike, wordPatterns } from '../src/common/search.js';
import { dbUp, dbUrl, useApi } from './helpers.js';

describe('keyword patterns', () => {
  it('treats % and _ as plain characters', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
    expect(contains(' 100% ')).toBe('%100\\%%');
  });

  it('splits a query into at most six lower-case words', () => {
    expect(wordPatterns('  JBR   Tower 2 ')).toEqual(['%jbr%', '%tower%', '%2%']);
    expect(wordPatterns('a b c d e f g h')).toHaveLength(6);
    expect(wordPatterns('   ')).toEqual([]);
  });
});

describe.skipIf(!dbUp)('website keyword search', () => {
  const h = useApi();
  const search = (q: string) => h.api('', 'GET', `/public/demo/listings?pageSize=48&q=${encodeURIComponent(q)}`);

  it('finds homes by any word in the title, community or building, in any order', async () => {
    const [home] = await h.q(
      `select slug, title, community, building from listings where status = 'published' and community is not null order by slug limit 1`,
    );
    expect(home).toBeTruthy();
    // A word from the community first, then one from the title: order shouldn't matter.
    const words = `${home.community.split(' ')[0]} ${home.title.split(' ').at(-1)}`;
    const r = await search(words.toUpperCase());
    expect(r.status).toBe(200);
    expect(r.body.items.map((l: any) => l.slug)).toContain(home.slug);
    const found = await h.q(`select title, community, building from listings where slug = any($1)`, [r.body.items.map((l: any) => l.slug)]);
    for (const l of found) {
      const text = `${l.title} ${l.community ?? ''} ${l.building ?? ''}`.toLowerCase();
      for (const w of words.toLowerCase().split(' ')) expect(text).toContain(w);
    }
  });

  it('does not treat % or _ as "match everything"', async () => {
    expect((await search('%')).body.total).toBe(0);
    expect((await search('_')).body.total).toBe(0);
  });

  it('never shows drafts or listings waiting for approval', async () => {
    const [draft] = await h.q(`select title from listings where status <> 'published' limit 1`);
    expect(draft).toBeTruthy();
    const r = await search(draft.title);
    for (const l of r.body.items) expect(l.title).not.toBe(draft.title);
  });

  it('can answer website searches from the published-listing indexes', async () => {
    const c = new pg.Client({ connectionString: dbUrl });
    await c.connect();
    try {
      // The demo data is tiny, so the planner would pick any index; hide the others to check this one is usable.
      const plan = async (sql: string, keep: string) => {
        await c.query('begin');
        await c.query('set local enable_seqscan = off');
        // For the newest-first index: read it in order rather than sort, as it would on a big table.
        if (keep === 'listings_public_newest') await c.query('set local enable_sort = off; set local enable_bitmapscan = off');
        for (const i of ['listings_public_newest', 'listings_public_price', 'listings_public_area', 'listings_public_text', 'listings_tenant_status'])
          if (i !== keep) await c.query(`drop index ${i}`);
        const rows = await c.query(`explain ${sql}`);
        await c.query('rollback');
        return rows.rows.map((r: any) => r['QUERY PLAN']).join('\n');
      };
      const text = `lower(coalesce(title, '') || ' ' || coalesce(community, '') || ' ' || coalesce(building, ''))`;
      expect(await plan(`select id from listings where status = 'published' and ${text} like '%marina%'`, 'listings_public_text')).toContain('listings_public_text');
      expect(
        await plan(`select id from listings where tenant_id = '${h.tenantId}' and status = 'published' and purpose = 'sale' order by approved_at desc limit 12`, 'listings_public_newest'),
      ).toContain('listings_public_newest');
    } finally {
      await c.end();
    }
  });
});
