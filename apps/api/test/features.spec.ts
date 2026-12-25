/**
 * The website features added after the competitor comparison: media uploads (local and
 * S3-compatible), listing video and floor plans, map data on search results, search landing
 * page counts, valuation requests and project brochures that become routed leads, and the
 * strict shape of an off-plan project's details.
 */
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from "vitest";
import { dbUp, NO_SUCH_ID, useApi, type Res } from './helpers.js';

process.env.STORAGE_DRIVER = 'local';
process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), 're-uploads-'));

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]), Buffer.alloc(64, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML = Buffer.from('<!doctype html><html><body>hello</body></html>');

const fields = (r: Res) => (r.body?.errors ?? []).map((e: { field: string }) => e.field);
const rejects = (r: Res, field: string) => {
  expect(r.status, JSON.stringify(r.body)).toBe(400);
  expect(fields(r), JSON.stringify(r.body)).toContain(field);
};

describe.skipIf(!dbUp)('website features', () => {
  const h = useApi();
  let ip = 0;
  const visitor = () => ({ 'x-forwarded-for': `198.19.${Math.floor(++ip / 250)}.${(ip % 250) + 1}` });

  const upload = async (who: string, bytes: Buffer | null, type: string, kind?: string) => {
    const form = new FormData();
    if (bytes) form.append('file', new Blob([new Uint8Array(bytes)], { type }), 'photo.bin');
    if (kind) form.append('kind', kind);
    const res = await fetch(`${h.base}/media`, { method: 'POST', body: form, headers: { ...(who ? { authorization: `Bearer ${h.tokens[who]}` } : {}), ...visitor() } });
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers } as Res;
  };

  describe('media uploads', () => {
    it('stores a photo under a random name and serves it back with safe headers', async () => {
      const r = await upload('sara', JPEG, 'image/jpeg');
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ kind: 'image', contentType: 'image/jpeg', bytes: JPEG.length });
      const path = new URL(r.body.url).pathname;
      expect(path).toMatch(new RegExp(`^/media/${h.tenantId}/\\d{4}/\\d{2}/[0-9a-f-]{36}\\.jpg$`));
      expect(path).not.toContain('photo');
      const got = await fetch(h.base + path);
      expect(got.status).toBe(200);
      expect(got.headers.get('content-type')).toBe('image/jpeg');
      expect(got.headers.get('x-content-type-options')).toBe('nosniff');
      // A landing page on its own domain shows these files, so a browser mustn't refuse them there.
      expect(got.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
      expect(Buffer.from(await got.arrayBuffer()).equals(JPEG)).toBe(true);
      // Safari plays a video only when the server answers with the part it asks for.
      const part = async (range: string) => {
        const p = await fetch(h.base + path, { headers: { range } });
        return [p.status, p.headers.get('content-range'), Buffer.from(await p.arrayBuffer())] as const;
      };
      const n = JPEG.length;
      expect(await part('bytes=0-1')).toEqual([206, `bytes 0-1/${n}`, JPEG.subarray(0, 2)]);
      expect(await part('bytes=2-')).toEqual([206, `bytes 2-${n - 1}/${n}`, JPEG.subarray(2)]);
      expect(await part('bytes=-3')).toEqual([206, `bytes ${n - 3}-${n - 1}/${n}`, JPEG.subarray(n - 3)]);
      expect((await part(`bytes=${n}-`)).slice(0, 2)).toEqual([416, `bytes */${n}`]);
      expect((await part('bytes=5-2'))[0]).toBe(200);
      const audit = await h.q(`select action from audit_logs where tenant_id = $1 and action = 'media.uploaded'`, [h.tenantId]);
      expect(audit.length).toBeGreaterThan(0);
    });

    it('accepts PNG photos and PDF brochures, and checks the kind a form asks for', async () => {
      expect((await upload('mkt', PNG, 'image/png', 'image')).status).toBe(201);
      expect((await upload('mkt', PDF, 'application/pdf', 'document')).body.kind).toBe('document');
      rejects(await upload('mkt', PDF, 'application/pdf', 'image'), 'file');
      rejects(await upload('mkt', PNG, 'image/png', 'spreadsheet'), 'kind');
    });

    it('refuses SVG, HTML and files whose bytes don’t match their claimed type', async () => {
      rejects(await upload('sara', SVG, 'image/svg+xml'), 'file');
      rejects(await upload('sara', HTML, 'image/jpeg'), 'file');
      rejects(await upload('sara', PNG, 'image/jpeg'), 'file');
      rejects(await upload('sara', null, 'image/jpeg'), 'file');
    });

    it('refuses a photo over the 10 MB limit', async () => {
      const big = Buffer.concat([JPEG, Buffer.alloc(10 * 1024 * 1024 + 1)]);
      rejects(await upload('sara', big, 'image/jpeg'), 'file');
    });

    it('needs a sign-in to upload, and serves nothing outside the upload folder', async () => {
      expect((await upload('', JPEG, 'image/jpeg')).status).toBe(401);
      for (const p of [`/media/${h.tenantId}/2026/01/${NO_SUCH_ID}.jpg`, '/media/..%2F..%2Fetc/passwd/x/y', `/media/${h.tenantId}/2026/01/evil.html`]) {
        expect((await fetch(h.base + p)).status, p).toBe(404);
      }
    });
  });

  describe('S3-compatible storage', () => {
    it('signs requests exactly as AWS’s published Signature Version 4 test vector', async () => {
      const { signV4 } = await import('../src/modules/media/storage.js');
      const { signature } = signV4({
        method: 'GET',
        url: new URL('https://example.amazonaws.com/'),
        headers: {},
        body: '',
        region: 'us-east-1',
        service: 'service',
        accessKeyId: 'AKIDEXAMPLE',
        secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY',
        now: new Date('2015-08-30T12:36:00Z'),
      });
      expect(signature).toBe('5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31');
    });

    it('PUTs the file to bucket/key with a signed request and returns its public address', async () => {
      const seen: { method?: string; url?: string; auth?: string; sha?: string; type?: string; body?: Buffer } = {};
      const server = createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          Object.assign(seen, { method: req.method, url: req.url, auth: req.headers.authorization, sha: req.headers['x-amz-content-sha256'], type: req.headers['content-type'], body: Buffer.concat(chunks) });
          res.writeHead(200).end();
        });
      });
      await new Promise<void>((r) => server.listen(0, r));
      const port = (server.address() as { port: number }).port;
      try {
        const { S3Storage } = await import('../src/modules/media/storage.js');
        const s3 = new S3Storage({ endpoint: `http://127.0.0.1:${port}`, region: 'me-central-1', bucket: 'onea-media', accessKeyId: 'AKIATEST', secretAccessKey: 'secret', publicUrl: 'https://cdn.example.com' });
        const url = await s3.put('t/2026/12/abc.jpg', JPEG, 'image/jpeg');
        expect(url).toBe('https://cdn.example.com/t/2026/12/abc.jpg');
        expect(seen).toMatchObject({ method: 'PUT', url: '/onea-media/t/2026/12/abc.jpg', type: 'image/jpeg' });
        expect(seen.auth).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIATEST\/\d{8}\/me-central-1\/s3\/aws4_request, SignedHeaders=cache-control;content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
        expect(seen.sha).toMatch(/^[0-9a-f]{64}$/);
        expect(seen.body!.equals(JPEG)).toBe(true);
      } finally {
        server.close();
      }
    });
  });

  describe('listing media', () => {
    const draft = (extra: Record<string, unknown>) => h.api('sara', 'POST', '/listings', { title: 'Media test flat', purpose: 'sale', propertyType: 'apartment', ...extra });

    it('takes a YouTube or Vimeo video, a tour link and floor plans', async () => {
      const r = await draft({ videoUrl: 'https://www.youtube.com/watch?v=abc123', tourUrl: 'https://my.matterport.com/show/?m=abc', floorPlans: ['/placeholder/floor-plan.svg'] });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ videoUrl: 'https://www.youtube.com/watch?v=abc123', floorPlans: ['/placeholder/floor-plan.svg'] });
    });

    it('refuses videos from other sites, unsafe links and too many floor plans', async () => {
      rejects(await draft({ videoUrl: 'https://evil.example.com/clip' }), 'videoUrl');
      rejects(await draft({ videoUrl: 'javascript:alert(1)' }), 'videoUrl');
      rejects(await draft({ tourUrl: 'ftp://files.example.com/tour' }), 'tourUrl');
      rejects(await draft({ floorPlans: ['not a link'] }), 'floorPlans');
      rejects(await draft({ floorPlans: Array(21).fill('/a.png') }), 'floorPlans');
    });

    it('takes a published listing offline when an agent changes its video', async () => {
      const [l] = await h.q(`select l.id from listings l join users u on u.id = l.agent_id where u.email = 'sara@demo.test' and l.status = 'published' limit 1`);
      const r = await h.api('sara', 'PATCH', `/listings/${l.id}`, { videoUrl: 'https://vimeo.com/123456' });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.status).toBe('pending_approval');
      await h.q(`update listings set status = 'published', video_url = null where id = $1`, [l.id]);
    });

    it('sends the website map pins, floor plans and video, never the contract', async () => {
      const list = await h.api('', 'GET', '/public/demo/listings?pageSize=48');
      expect(list.status).toBe(200);
      for (const c of list.body.items) {
        expect(Number(c.latitude ?? c.areaLatitude)).toBeGreaterThan(24);
        expect(Number(c.longitude ?? c.areaLongitude)).toBeGreaterThan(54);
        expect(c).not.toHaveProperty('contract');
      }
      const one = await h.api('', 'GET', `/public/demo/listings/${list.body.items[0].slug}`);
      expect(one.body.floorPlans.length).toBeGreaterThan(0);
      expect(one.body).toHaveProperty('videoUrl');
      expect(one.body.areaSlug).toBeTruthy();
      expect(one.body).not.toHaveProperty('contract');
    });
  });

  describe('search landing pages', () => {
    it('counts live listings by purpose, type and area, leaving drafts out', async () => {
      const f = await h.api('', 'GET', '/public/demo/facets');
      expect(f.status).toBe(200);
      const [{ n }] = await h.q(`select count(*)::int n from listings where tenant_id = $1 and status = 'published'`, [h.tenantId]);
      expect(f.body.byType.reduce((s: number, r: { count: number }) => s + r.count, 0)).toBe(n);
      expect(f.body.listings).toHaveLength(n);
      const marinaSale = f.body.byArea.find((r: { purpose: string; area: string; type: string }) => r.purpose === 'sale' && r.area === 'dubai-marina' && r.type === 'apartment');
      expect(marinaSale.count).toBeGreaterThan(0);
      expect(f.body.projects.map((p: { slug: string }) => p.slug)).toContain('example-canal-residences');
      expect((await h.api('', 'GET', '/public/nope/facets')).status).toBe(404);
    });
  });

  describe('valuation requests', () => {
    const value = (body: Record<string, unknown>, headers = visitor()) => h.api('', 'POST', '/public/demo/valuations', body, headers);
    const good = { name: 'Owner Olivia', phone: '+971 50 765 4321', purpose: 'sale', propertyType: 'apartment', area: 'dubai-marina', location: 'Marina Gate 1', bedrooms: 2, sizeSqft: 1400, condition: 'upgraded', expectedPrice: 2900000, timeline: '3_months' };

    it('becomes a valuation lead routed to the team that covers the area, with the details in its notes', async () => {
      const r = await value(good);
      expect(r.status, JSON.stringify(r.body)).toBe(202);
      expect(r.body).toEqual({ ok: true });
      const [lead] = await h.q(
        `select l.source, l.purpose, l.message, l.tags, l.assignment_reason, t.name team from leads l left join users u on u.id = l.assigned_agent_id left join teams t on t.id = u.team_id where l.name = 'Owner Olivia'`,
      );
      expect(lead).toMatchObject({ source: 'valuation', purpose: 'sale', assignment_reason: 'area_team', team: 'Marina & Palm', tags: ['valuation'] });
      expect(lead.message).toContain('Wants to sell: apartment in Marina Gate 1');
      expect(lead.message).toContain('AED 2,900,000');
    });

    it('checks every field strictly', async () => {
      rejects(await value({ ...good, phone: undefined }), 'contact');
      rejects(await value({ ...good, purpose: 'off_plan' }), 'purpose');
      rejects(await value({ ...good, propertyType: 'castle' }), 'propertyType');
      rejects(await value({ ...good, location: '' }), 'location');
      rejects(await value({ ...good, bedrooms: -1 }), 'bedrooms');
      rejects(await value({ ...good, expectedPrice: '2m' }), 'expectedPrice');
      rejects(await value({ ...good, timeline: 'someday' }), 'timeline');
      rejects(await value({ ...good, assignToAgentId: NO_SUCH_ID }), 'assignToAgentId');
    });

    it('quietly drops bots and limits how fast one visitor can send', async () => {
      expect((await value({ ...good, name: 'Bot Valuation', website: 'spam.example' })).status).toBe(202);
      expect(await h.q(`select 1 from leads where name = 'Bot Valuation'`)).toHaveLength(0);
      const same = { 'x-forwarded-for': '203.0.113.77' };
      const statuses = [];
      for (let i = 0; i < 6; i++) statuses.push((await value({ ...good, name: `Valuation Flood ${i}`, phone: `+971 50 765 44${i}0` }, same)).status);
      expect(statuses.slice(0, 5).every((s) => s === 202)).toBe(true);
      expect(statuses.at(-1)).toBe(429);
    });
  });

  describe('off-plan projects', () => {
    const save = (data: unknown, extra: Record<string, unknown> = {}) => h.api('mkt', 'POST', '/cms/entries', { type: 'project', title: 'Strict Project', data, ...extra });

    it('gives the brochure for a name and contact, and routes the lead to the project’s area team', async () => {
      const r = await h.api('', 'POST', '/public/demo/projects/example-canal-residences/brochure', { name: 'Brochure Ben', email: 'ben@example.com' }, visitor());
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.brochureUrl).toBe('/placeholder/brochure.pdf');
      const [lead] = await h.q(`select l.purpose, l.source_detail, l.tags, t.name team from leads l left join users u on u.id = l.assigned_agent_id left join teams t on t.id = u.team_id where l.name = 'Brochure Ben'`);
      expect(lead).toMatchObject({ purpose: 'off_plan', source_detail: 'Brochure: Canal Residences', tags: ['brochure'], team: 'Downtown & Business Bay' });
    });

    it('refuses bad details and unknown projects', async () => {
      rejects(await h.api('', 'POST', '/public/demo/projects/example-canal-residences/brochure', { name: 'No Contact' }, visitor()), 'contact');
      rejects(await h.api('', 'POST', '/public/demo/projects/example-canal-residences/brochure', { name: 'Bad Mail', email: 'nope' }, visitor()), 'email');
      expect((await h.api('', 'POST', '/public/demo/projects/no-such-project/brochure', { name: 'Lost', email: 'l@example.com' }, visitor())).status).toBe(404);
    });

    it('keeps a project’s payment plan, unit types and media in a fixed, checked shape', async () => {
      const ok = await save({ developer: 'Test Dev', paymentPlan: [{ label: 'Booking', percent: 30 }, { label: 'Handover', percent: 70 }], unitTypes: [{ type: 'apartment', bedrooms: 1, sizeFrom: 700, sizeTo: 800, priceFrom: 900000 }], brochureUrl: '/b.pdf' });
      expect(ok.status, JSON.stringify(ok.body)).toBe(201);
      rejects(await save({ paymentPlan: [{ label: 'Booking', percent: 30 }, { label: 'Handover', percent: 60 }] }), 'data.paymentPlan');
      rejects(await save({ paymentPlan: [{ label: '', percent: 100 }] }), 'data.paymentPlan.0.label');
      rejects(await save({ unitTypes: [{ type: 'apartment', sizeFrom: 900, sizeTo: 800 }] }), 'data.unitTypes.0.sizeTo');
      rejects(await save({ unitTypes: [{ type: 'castle' }] }), 'data.unitTypes.0.type');
      rejects(await save({ brochureUrl: 'javascript:alert(1)' }), 'data.brochureUrl');
      rejects(await save({ videoUrl: 'https://evil.example.com/v' }), 'data.videoUrl');
      rejects(await save({ secret: 1 }), 'data.secret');
      // Editing an existing project is checked too.
      rejects(await h.api('mkt', 'PATCH', `/cms/entries/${ok.body.id}`, { data: { startingPrice: -5 } }), 'data.startingPrice');
      // Other content types keep free-form extra fields.
      expect((await h.api('mkt', 'POST', '/cms/entries', { type: 'banner', title: 'Free Banner', data: { cta: 'Go', anything: true } })).status).toBe(201);
    });
  });

});
