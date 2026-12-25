/**
 * Landing pages: the section library and its checks, draft and publish, the preview link, domains
 * (manual DNS check, wildcard subdomains, Cloudflare for SaaS), what the website reads for a domain,
 * and enquiries becoming routed leads with an email to the page's address.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { LandingDomainsService } from '../src/modules/landing/landing-domains.service.js';
import { fillFromProject, LANDING_TEMPLATES, landingChecklist, landingTemplate, PHONE_PATTERN, shortAed } from '@re/shared';
import type { Net } from '../src/modules/landing/domain-provider.js';
import { dbUp, NO_SUCH_ID, useApi } from './helpers.js';

const every = (id = (i: number) => `sec${i}aaa`) => [
  { id: id(1), type: 'hero', data: { heading: 'Marina Vista', subheading: 'Waterfront living', image: '/uploads/hero.jpg', buttonLabel: 'Register', buttonAction: 'enquiry' } },
  { id: id(2), type: 'highlights', data: { items: [{ value: 'AED 1.2M', label: 'From' }, { value: 'Q4 2028', label: 'Handover' }] } },
  { id: id(3), type: 'about', data: { heading: 'About', body: 'Two towers on the water.', imageSide: 'left' } },
  { id: id(4), type: 'gallery', data: { images: [{ url: '/uploads/a.jpg', caption: 'Lobby' }, { url: 'https://cdn.onea-demo.com/b.jpg' }] } },
  { id: id(5), type: 'video', data: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } },
  { id: id(6), type: 'payment_plan', data: { steps: [{ label: 'Booking', percent: 20 }, { label: 'Construction', percent: 50 }, { label: 'Handover', percent: 30 }] } },
  { id: id(7), type: 'amenities', data: { items: ['Pool', 'Gym'] } },
  { id: id(8), type: 'map', data: { latitude: 25.08, longitude: 55.14, zoom: 15, address: 'Dubai Marina', nearby: [{ place: 'Metro', time: '5 min' }] } },
  { id: id(9), type: 'faq', data: { items: [{ question: 'Handover?', answer: 'Q4 2028.' }] } },
  { id: id(10), type: 'enquiry', data: { heading: 'Talk to us', showCall: true, showWhatsapp: false } },
];

/** The builder's nine newer section types, each filled in. */
const builder = (id = (i: number) => `new${i}bbb`) => [
  { id: id(1), type: 'testimonials', data: { heading: 'Owners say', items: [{ quote: 'Handover was on time.', name: 'Aisha K.', detail: 'Owner, Tower A', photo: '/uploads/aisha.jpg' }] } },
  { id: id(2), type: 'cta', data: { heading: 'Book a viewing', text: 'Slots fill fast.', buttonLabel: 'Book now', buttonAction: 'whatsapp' } },
  { id: id(3), type: 'floor_plans', data: { heading: 'Floor plans', items: [{ name: '2 Bedroom', size: '1,250 sq ft', price: 'From AED 2.1M', image: '/uploads/2br.jpg', details: 'Sea view' }] } },
  { id: id(4), type: 'listings', data: { heading: 'Ready now', purpose: 'sale', areaSlug: 'dubai-marina', limit: 6 } },
  { id: id(5), type: 'brochure', data: { heading: 'Get the brochure', text: 'Prices and plans.', file: '/uploads/brochure.pdf', image: '/uploads/cover.jpg', buttonLabel: 'Download' } },
  { id: id(6), type: 'countdown', data: { heading: 'Launch ends in', endsAt: '2027-03-01T18:00:00+04:00', endedText: 'Launch offer closed' } },
  { id: id(7), type: 'text', data: { heading: 'Privacy', body: 'We keep your details safe.\n\nWe never sell them.' } },
  { id: id(8), type: 'logos', data: { heading: 'Partners', items: [{ image: '/uploads/emaar.png', name: 'Emaar', link: 'https://www.emaar.com' }] } },
  { id: id(9), type: 'team', data: { heading: 'Your advisors', agents: ['sara-khalil'] } },
];

const content = (extra: Record<string, unknown> = {}) => ({
  branding: { siteName: 'Marina Vista', primaryColor: '#0a2540', backgroundColor: '#ffffff', textColor: '#111111', font: 'playfair', phone: '+971501234567' },
  seo: { title: 'Marina Vista by ONEA', description: 'Waterfront homes from AED 1.2M' },
  enquiryEmail: 'sales@onea-demo.com',
  leads: { purpose: 'off_plan', areaSlug: 'dubai-marina' },
  sections: every(),
  ...extra,
});

/** A fake network: each host answers from this map (address, and what the check address returns). */
const hosts = new Map<string, { address: string; body?: string }>();
const fakeNet = (cf?: (url: string, init?: RequestInit) => Response): Net => ({
  lookup: async (host) => {
    const exact = hosts.get(host) ?? hosts.get(`*.${host.split('.').slice(1).join('.')}`);
    if (!exact) throw new Error('ENOTFOUND');
    return [{ address: exact.address }];
  },
  fetch: (async (url: string, init?: RequestInit) => {
    if (url.startsWith('https://api.cloudflare.test/')) return cf!(url, init);
    const host = new URL(url).host;
    const entry = hosts.get(host) ?? hosts.get(`*.${host.split('.').slice(1).join('.')}`);
    if (!entry?.body) return new Response('not found', { status: 404 });
    return new Response(entry.body, { status: 200 });
  }) as typeof fetch,
});

describe.skipIf(!dbUp)('landing pages', () => {
  const h = useApi();
  const domains = () => h.get(LandingDomainsService);

  afterEach(() => {
    delete process.env.CLOUDFLARE_API_TOKEN;
    delete process.env.CLOUDFLARE_ZONE_ID;
    delete process.env.CLOUDFLARE_API_URL;
    delete process.env.EMAIL_PROVIDER;
  });

  const newPage = async (name = 'Marina Vista') => {
    const r = await h.api('mkt', 'POST', '/landing-pages', { name });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { id: string; slug: string; draft: any; status: string };
  };
  const livePage = async (name: string) => {
    const p = await newPage(name);
    expect((await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content() })).status).toBe(200);
    expect((await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`)).status).toBe(200);
    return p;
  };
  const addDomain = async (hostname: string, landingPageId?: string) => {
    const r = await h.api('admin', 'POST', '/landing-domains', { hostname, landingPageId });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body as { id: string; hostname: string; status: string; primary: boolean; records: any[]; provider: string };
  };

  describe('pages', () => {
    it('starts a page with the usual sections, for marketing but not for agents', async () => {
      const p = await newPage('Starter page');
      expect(p.status).toBe('draft');
      expect(p.slug).toBe('starter-page');
      expect(p.draft.sections.map((s: any) => s.type)).toEqual(['hero', 'highlights', 'about', 'enquiry']);
      expect((await h.api('sara', 'POST', '/landing-pages', { name: 'Nope' })).status).toBe(403);
      expect((await h.api('sara', 'GET', '/landing-pages')).status).toBe(403);
      // A second page with the same name gets its own address name.
      expect((await newPage('Starter page')).slug).toBe('starter-page-2');
    });

    it('saves every one of the 10 section types, with branding, SEO and lead routing', async () => {
      const p = await newPage();
      const r = await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content() });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.draft.sections).toHaveLength(10);
      expect(r.body.draft.branding.font).toBe('playfair');
      expect(r.body.draft.leads).toEqual({ purpose: 'off_plan', areaSlug: 'dubai-marina' });
      expect(r.body.status).toBe('draft');
    });

    it('refuses bad sections, naming the section and field', async () => {
      const p = await newPage();
      const bad = async (sections: unknown[], extra: Record<string, unknown> = {}) => {
        const r = await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections, ...extra }) });
        expect(r.status).toBe(400);
        return r.body as { message: string; errors: { field: string; messages: string[] }[] };
      };
      // A plan that doesn't add up to 100%.
      let e = await bad([{ id: 'plan0001', type: 'payment_plan', data: { steps: [{ label: 'Booking', percent: 20 }, { label: 'Later', percent: 30 }] } }]);
      expect(e.errors[0].field).toBe('content.sections.0.data.steps');
      expect(e.message).toContain('Section 1');
      expect(e.message).toContain('50%');
      // Two sections with the same id.
      e = await bad([every()[0], { ...every()[2], id: every()[0].id }]);
      expect(e.errors.map((x) => x.field)).toContain('content.sections.1.id');
      // A field a section type doesn't have, an unknown type, a broken video link, a map off the globe.
      e = await bad([{ id: 'hero0001', type: 'hero', data: { heading: 'Hi', script: '<script>' } }]);
      expect(e.errors[0].field).toBe('content.sections.0.data.script');
      expect((await bad([{ id: 'xxxx0001', type: 'pricing_table', data: {} }])).errors[0].field).toBe('content.sections.0.type');
      expect((await bad([{ id: 'vid00001', type: 'video', data: { url: 'javascript:alert(1)' } }])).errors[0].field).toBe('content.sections.0.data.url');
      expect((await bad([{ id: 'map00001', type: 'map', data: { latitude: 120, longitude: 55 } }])).errors[0].field).toBe('content.sections.0.data.latitude');
      // A button link that isn't a web address.
      expect((await bad([{ id: 'hero0002', type: 'hero', data: { heading: 'Hi', buttonAction: 'link', buttonLink: 'javascript:alert(1)' } }])).errors[0].field).toBe('content.sections.0.data.buttonLink');
      // Branding colours are #rrggbb, fonts come from the list.
      e = await bad(every(), { branding: { primaryColor: 'red', font: 'comic-sans' } });
      expect(e.errors.map((x) => x.field).sort()).toEqual(['content.branding.font', 'content.branding.primaryColor']);
      expect((await bad(every(), { enquiryEmail: 'not-an-email' })).errors[0].field).toBe('content.enquiryEmail');
    });

    it('saves the first 19 section types with styles and layout variants', async () => {
      const p = await newPage();
      const styled = [
        { ...every()[0], navLabel: 'Home', style: { background: 'image', image: '/uploads/bg.jpg', spacing: 'roomy', align: 'center' }, data: { ...every()[0].data, layout: 'split', height: 'tall' } },
        ...every().slice(1).map((s) => (s.type === 'gallery' ? { ...s, data: { ...s.data, layout: 'grid' } } : s)),
        ...builder().map((s, i) => (i === 0 ? { ...s, navLabel: 'Reviews', style: { background: 'dark', spacing: 'compact' } } : s)),
      ];
      const branding = { ...content().branding, buttonShape: 'pill', headerButton: { label: 'Enquire', action: 'enquiry' } };
      const r = await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections: styled, branding }) });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const saved = r.body.draft;
      expect(saved.sections).toHaveLength(19);
      expect(saved.sections.map((s: any) => s.type).slice(10)).toEqual(['testimonials', 'cta', 'floor_plans', 'listings', 'brochure', 'countdown', 'text', 'logos', 'team']);
      expect(saved.sections[0]).toMatchObject({ navLabel: 'Home', style: { background: 'image', image: '/uploads/bg.jpg', spacing: 'roomy', align: 'center' }, data: { layout: 'split', height: 'tall' } });
      expect(saved.sections[3].data.layout).toBe('grid');
      expect(saved.sections[10]).toMatchObject({ navLabel: 'Reviews', style: { background: 'dark', spacing: 'compact' } });
      expect(saved.branding).toMatchObject({ buttonShape: 'pill', headerButton: { label: 'Enquire', action: 'enquiry' } });
      // A finished page with all of them publishes.
      expect((await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`)).status).toBe(200);
    });

    it('refuses bad styles and new-section fields', async () => {
      const p = await newPage();
      const field = async (sections: unknown[], extra: Record<string, unknown> = {}) => {
        const r = await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections, ...extra }) });
        expect(r.status, JSON.stringify(r.body)).toBe(400);
        return (r.body.errors as { field: string }[]).map((e) => e.field);
      };
      const [testimonials, cta, , listings, brochure, countdown, , logos] = builder();
      expect(await field([{ ...cta, style: { background: 'neon' } }])).toContain('content.sections.0.style.background');
      expect(await field([{ ...cta, style: { background: 'image' } }])).toContain('content.sections.0.style.image');
      expect(await field([{ ...cta, navLabel: 'x'.repeat(31) }])).toContain('content.sections.0.navLabel');
      expect(await field([{ ...countdown, data: { endsAt: 'soon' } }])).toContain('content.sections.0.data.endsAt');
      expect(await field([{ ...listings, data: { limit: 50 } }])).toContain('content.sections.0.data.limit');
      expect(await field([{ ...brochure, data: { file: 'javascript:alert(1)' } }])).toContain('content.sections.0.data.file');
      expect(await field([{ ...cta, data: { heading: 'Go', buttonAction: 'link', buttonLink: 'javascript:alert(1)' } }])).toContain('content.sections.0.data.buttonLink');
      expect(await field([{ ...logos, data: { items: [{ image: '/uploads/a.png', name: 'A', link: 'ftp://x' }] } }])).toContain('content.sections.0.data.items.0.link');
      expect(await field([{ ...testimonials, data: { items: [{ quote: '', name: 'A' }] } }])).toContain('content.sections.0.data.items.0.quote');
      expect(await field([every()[0]], { branding: { ...content().branding, buttonShape: 'blob', headerButton: { label: '', action: 'teleport' } } })).toEqual(
        expect.arrayContaining(['content.branding.buttonShape', 'content.branding.headerButton.label', 'content.branding.headerButton.action']),
      );
      // Unfinished new sections may be saved as drafts but not published.
      const unfinished = [
        { ...testimonials, data: { items: [] } }, { ...brochure, data: { file: '' } }, { ...countdown, data: { endsAt: '' } },
        { ...logos, data: { items: [] } }, { id: 'team0001', type: 'team', data: { agents: [] } }, { id: 'plans001', type: 'floor_plans', data: { items: [] } },
      ];
      expect((await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections: unfinished }) })).status).toBe(200);
      const refused = await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`);
      expect(refused.status).toBe(400);
      for (const name of ['Testimonials', 'Brochure', 'Countdown', 'Logos', 'Team', 'Floor plans']) expect(refused.body.message).toContain(name);
    });

    it('keeps pages from before the builder valid', async () => {
      const p = await newPage();
      const r = await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content() });
      expect(r.status).toBe(200);
      expect(r.body.draft).toEqual({ ...content(), sections: every() });
      expect((await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`)).status).toBe(200);
    });

    it('publishes only a finished page, and keeps visitors on the live version until the next publish', async () => {
      const p = await newPage();
      const unfinished = every().map((s) => (s.type === 'gallery' ? { ...s, data: { images: [] } } : s.type === 'video' ? { ...s, data: { url: '' } } : s));
      expect((await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections: unfinished }) })).status).toBe(200);
      const refused = await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`);
      expect(refused.status).toBe(400);
      expect(refused.body.message).toContain('Image gallery');
      expect(refused.body.message).toContain('Video');
      // Hiding the unfinished sections is enough.
      const hidden = unfinished.map((s) => (s.type === 'gallery' || s.type === 'video' ? { ...s, hidden: true } : s));
      await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections: hidden }) });
      const ok = await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`);
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
      expect(ok.body.status).toBe('published');
      expect(ok.body.unpublishedChanges).toBe(false);

      const edited = hidden.map((s) => (s.type === 'hero' ? { ...s, data: { ...s.data, heading: 'New headline' } } : s));
      const saved = await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections: edited }) });
      expect(saved.body.unpublishedChanges).toBe(true);
      expect(saved.body.published.sections[0].data.heading).toBe('Marina Vista');
      // Going back to the live version.
      const back = await h.api('mkt', 'POST', `/landing-pages/${p.id}/discard`);
      expect(back.body.draft.sections[0].data.heading).toBe('Marina Vista');
      expect(back.body.unpublishedChanges).toBe(false);
      // Taking it offline.
      expect((await h.api('mkt', 'POST', `/landing-pages/${p.id}/unpublish`)).body.status).toBe('draft');
      expect((await h.api('mkt', 'POST', `/landing-pages/${p.id}/unpublish`)).status).toBe(400);
    });

    it('starts a page from each template, and every template passes the content check', async () => {
      const ids = ['blank', 'off_plan_launch', 'property', 'lead_capture', 'event'];
      for (const template of ids) {
        const r = await h.api('mkt', 'POST', '/landing-pages', { name: `Template ${template}`, template });
        expect(r.status, `${template}: ${JSON.stringify(r.body)}`).toBe(201);
        // What the template made saves through the same check as the editor's work.
        const saved = await h.api('mkt', 'PATCH', `/landing-pages/${r.body.id}`, { content: r.body.draft });
        expect(saved.status, `${template}: ${JSON.stringify(saved.body)}`).toBe(200);
        if (template === 'blank') expect(r.body.draft.sections).toEqual([]);
        if (template === 'off_plan_launch') expect(r.body.draft.sections.map((s: any) => s.type)).toEqual(expect.arrayContaining(['hero', 'payment_plan', 'brochure', 'enquiry']));
      }
      // Each template's sections have their own ids.
      const two = await h.api('mkt', 'POST', '/landing-pages', { name: 'Template twice', template: 'event' });
      const first = await h.api('mkt', 'POST', '/landing-pages', { name: 'Template once', template: 'event' });
      expect(two.body.draft.sections[0].id).not.toBe(first.body.draft.sections[0].id);
      expect((await h.api('mkt', 'POST', '/landing-pages', { name: 'Nope', template: 'casino' })).status).toBe(400);
      // Without a template, the usual starter sections.
      expect((await newPage('No template')).draft.sections.map((s: any) => s.type)).toEqual(['hero', 'highlights', 'about', 'enquiry']);
    });

    it('keeps the advert details, language and new section types, also on an extra page', async () => {
      const p = await newPage('UAE advert');
      const legal = { permitNumber: '0123456789', permitQr: '/uploads/qr.png', developer: 'Emaar', projectNumber: '2045', escrowAccount: 'Example Bank 001', orn: '999', disclaimer: 'Images are for illustration.' };
      const sections = (n: string) => [
        { id: `hero${n}`, type: 'hero', data: { heading: 'Vista', layout: 'form', eyebrow: 'New launch', facts: [{ value: 'AED 1.2M', label: 'From' }], button2Label: 'Brochure', button2Action: 'brochure', formHeading: 'Get prices' } },
        { id: `unit${n}`, type: 'units', data: { items: [{ name: '1 Bedroom', size: '700 sq ft', price: 'AED 1.2M', note: 'Last 3' }] } },
        { id: `feat${n}`, type: 'features', style: { background: 'plain' }, data: { items: [{ title: 'Golden Visa', icon: 'visa', text: 'Ten years.' }] } },
        { id: `devl${n}`, type: 'developer', data: { name: 'Emaar', stats: [{ value: '80+', label: 'Projects' }] } },
        { id: `form${n}`, type: 'enquiry', data: { heading: 'Register', hideMessage: true, questions: [{ label: 'Budget', options: ['Under 1M', 'Over 1M'] }] } },
      ];
      const body = content({ sections: sections('home1'), legal, language: 'en', pages: [{ id: 'arabic01', path: 'ar', title: 'العربية', language: 'ar', sections: sections('arab1') }] });
      const r = await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: body });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.draft.legal).toEqual(legal);
      expect(r.body.draft.pages[0]).toMatchObject({ path: 'ar', language: 'ar' });
      expect(r.body.draft.pages[0].sections[4].data.questions[0].options).toEqual(['Under 1M', 'Over 1M']);
      expect((await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`)).status).toBe(200);
      const fields = async (extra: Record<string, unknown>) => (await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections: sections('home1'), ...extra }) })).body.errors.map((e: any) => e.field);
      expect(await fields({ legal: { permitQr: 'javascript:alert(1)' } })).toContain('content.legal.permitQr');
      expect(await fields({ language: 'xx' })).toContain('content.language');
      expect(await fields({ sections: [{ id: 'feature1', type: 'features', data: { items: [{ title: 'A', icon: 'skull' }] } }] })).toContain('content.sections.0.data.items.0.icon');
    });

    it('starts a page from an off-plan project, with nothing left of the template’s example figures', async () => {
      const all = await h.api('mkt', 'GET', '/cms/entries?type=project');
      const project = all.body.find((x: any) => x.slug === 'example-canal-residences');
      const r = await h.api('mkt', 'POST', '/landing-pages', { name: 'From a project', template: 'off_plan_luxury', projectId: project.id });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const c = r.body.draft;
      const of = (type: string) => c.sections.find((s: any) => s.type === type);
      expect(of('hero').data).toMatchObject({ heading: 'Canal Residences', image: '/demo/tower-render.jpg' });
      expect(of('hero').data.facts.map((f: any) => f.value)).toEqual(['AED 1.25M', 'Q2 2028', '60/40', '1–3 BR']);
      expect(of('units').data.items[1]).toEqual({ name: '2 Bedroom apartment', size: '1,100 – 1,300 sq ft', price: 'AED 1.89M' });
      expect(of('payment_plan').data.steps).toHaveLength(3);
      expect(of('map').data).toMatchObject({ latitude: 25.1861, nearby: [] });
      expect(c.leads).toEqual({ purpose: 'off_plan', areaSlug: 'business-bay' });
      expect(landingChecklist(c).filter((x) => /example text/.test(x.text))).toEqual([]);
      expect((await h.api('mkt', 'POST', `/landing-pages/${r.body.id}/publish`)).status).toBe(200);
      // Only a project will do, and only this brokerage's.
      const other = await h.api('mkt', 'GET', '/cms/entries?type=blog');
      expect((await h.api('mkt', 'POST', '/landing-pages', { name: 'Nope', projectId: other.body[0].id })).status).toBe(404);
    });

    it('lists what is worth fixing before publishing', () => {
      let n = 0;
      const c = landingTemplate('off_plan_launch')!.build(() => `section${n++}`);
      const texts = landingChecklist(c).map((x) => x.text).join('\n');
      for (const part of ['Trakheesi', 'escrow', 'Hero banner still has example', 'Payment plan still has example', 'photo to the hero', 'title and description']) expect(texts).toContain(part);
      const countdown = { ...c, sections: [{ id: 'count001', type: 'countdown' as const, data: { endsAt: '2020-01-01T00:00:00Z' } }] };
      expect(landingChecklist(countdown).map((x) => x.text).join()).toContain('already ended');
      // Every section type can be added and passes the checklist without an error.
      for (const t of LANDING_TEMPLATES) expect(() => landingChecklist(t.build(() => `section${n++}`))).not.toThrow();
    });

    it('drops what a sparse project doesn’t have instead of inventing it', () => {
      let n = 0;
      const c = fillFromProject(landingTemplate('off_plan_launch')!.build(() => `section${n++}`), { title: 'Bare Tower', data: {} });
      const types = c.sections.map((s) => s.type);
      for (const t of ['units', 'payment_plan', 'gallery', 'floor_plans', 'amenities', 'map', 'brochure', 'developer', 'about']) expect(types).not.toContain(t);
      expect(JSON.stringify(c)).not.toMatch(/AED 1\.2M|Q4 2028|60\/40/);
      expect(shortAed(850_000)).toBe('AED 850,000');
    });

    it('copies a page as a new draft', async () => {
      const src = await livePage('Copy source');
      const copy = await h.api('mkt', 'POST', '/landing-pages', { name: 'Copy of source', copyFrom: src.id });
      expect(copy.status).toBe(201);
      expect(copy.body.status).toBe('draft');
      expect(copy.body.draft.sections).toHaveLength(10);
      expect((await h.api('mkt', 'POST', '/landing-pages', { name: 'x2', copyFrom: NO_SUCH_ID })).status).toBe(404);
    });

    it('shows the draft through a 30-minute preview link that can’t be used to sign in', async () => {
      const p = await newPage('Preview me');
      const t = await h.api('mkt', 'POST', `/landing-pages/${p.id}/preview-token`);
      expect(t.status).toBe(200);
      const pv = await h.api('', 'GET', `/public/demo/landing/preview?token=${encodeURIComponent(t.body.token)}`);
      expect(pv.status).toBe(200);
      expect(pv.body.page.content.sections[0].type).toBe('hero');
      expect(pv.body.page.content.enquiryEmail).toBeUndefined();
      // The preview link is no sign-in, and a sign-in is no preview link.
      expect((await h.api('', 'GET', '/landing-pages', undefined, { authorization: `Bearer ${t.body.token}` })).status).toBe(401);
      expect((await h.api('', 'GET', `/public/demo/landing/preview?token=${h.tokens.mkt}`)).status).toBe(404);
    });
  });

  describe('domains', () => {
    it('lets owners and admins connect a domain and shows the DNS record to add', async () => {
      process.env.LANDING_CNAME_TARGET = 'landing.switeaz.com';
      const p = await newPage('Domain page');
      expect((await h.api('mkt', 'POST', '/landing-domains', { hostname: 'x.onea-demo.com' })).status).toBe(403);
      const d = await addDomain('https://Offers.ONEA-demo.com/some/path', p.id);
      expect(d.hostname).toBe('offers.onea-demo.com');
      expect(d.status).toBe('pending');
      expect(d.primary).toBe(true);
      expect(d.records).toEqual([{ type: 'CNAME', name: 'offers.onea-demo.com', value: 'landing.switeaz.com' }]);
      expect((d as any).checkToken).toBeUndefined();
      // The second domain on a page isn't the main one.
      expect((await addDomain('vista.onea-demo.com', p.id)).primary).toBe(false);
      // The same domain twice, and names that aren't public domains.
      expect((await h.api('admin', 'POST', '/landing-domains', { hostname: 'offers.onea-demo.com' })).status).toBe(409);
      for (const bad of ['localhost', '10.0.0.1', 'site.local', 'nodot', 'bad_name.com', '*.co.uk']) {
        const r = await h.api('admin', 'POST', '/landing-domains', { hostname: bad });
        expect(r.status, bad).toBe(400);
        expect(r.body.errors[0].field).toBe('hostname');
      }
      // Marketing can see the list and the setup.
      const list = await h.api('mkt', 'GET', '/landing-domains');
      expect(list.status).toBe(200);
      expect(list.body.setup).toMatchObject({ mode: 'manual', cnameTarget: 'landing.switeaz.com' });
      expect(list.body.domains.find((x: any) => x.hostname === 'offers.onea-demo.com').pageName).toBe('Domain page');
    });

    it('turns a domain live once it reaches this server with the right token', async () => {
      const d = await addDomain('live.onea-demo.com');
      domains().net = fakeNet();
      // No DNS record yet.
      let r = await h.api('mkt', 'POST', `/landing-domains/${d.id}/check`);
      expect(r.status).toBe(200);
      expect(r.body.status).toBe('pending');
      expect(r.body.lastError).toContain('no DNS record');
      // Pointing at a private address is refused.
      hosts.set('live.onea-demo.com', { address: '192.168.1.5' });
      r = await h.api('mkt', 'POST', `/landing-domains/${d.id}/check`);
      expect(r.body.lastError).toContain('private');
      // Another server answers.
      hosts.set('live.onea-demo.com', { address: '203.0.113.10', body: 'something else' });
      expect((await h.api('mkt', 'POST', `/landing-domains/${d.id}/check`)).body.status).toBe('pending');
      // The website hands out the token; the check compares it.
      const token = (await h.api('', 'GET', '/public/demo/landing/check/live.onea-demo.com')).body.token;
      expect(token).toMatch(/^[a-f0-9]{48}$/);
      hosts.set('live.onea-demo.com', { address: '203.0.113.10', body: token });
      r = await h.api('mkt', 'POST', `/landing-domains/${d.id}/check`);
      expect(r.body.status).toBe('active');
      expect(r.body.lastError).toBeNull();
    });

    it('connects every subdomain at once with a wildcard', async () => {
      domains().net = fakeNet();
      expect((await h.api('admin', 'POST', '/landing-domains', { hostname: '*.wild-demo.com', landingPageId: (await newPage('wp')).id })).status).toBe(400);
      const w = await addDomain('*.wild-demo.com');
      const page = await newPage('Sub page');
      // Added before the wildcard works: waits for it.
      const early = await addDomain('early.wild-demo.com', page.id);
      expect(early.provider).toBe('wildcard');
      expect(early.status).toBe('pending');
      // The wildcard is checked through a made-up subdomain, with the wildcard's own token.
      const token = (await h.api('', 'GET', '/public/demo/landing/check/anything.wild-demo.com')).body.token;
      hosts.set('*.wild-demo.com', { address: '203.0.113.10', body: token });
      expect((await h.api('mkt', 'POST', `/landing-domains/${w.id}/check`)).body.status).toBe('active');
      // Its subdomains go live with it, and new ones are live at once.
      const [row] = await h.q('select status from landing_domains where id = $1', [early.id]);
      expect(row.status).toBe('active');
      const later = await addDomain('later.wild-demo.com', page.id);
      expect(later.status).toBe('active');
      expect(later.records).toEqual([]);
      // A wildcard alone doesn't make a host a landing page; it needs its own row.
      expect((await h.api('', 'GET', '/public/demo/landing/hosts/unknown.wild-demo.com')).body.landing).toBe(false);
      expect((await h.api('', 'GET', '/public/demo/landing/hosts/later.wild-demo.com')).body.landing).toBe(true);
      // The HTTPS server may get certificates for added domains and their wildcard, nothing else.
      expect((await h.api('', 'GET', '/public/landing-ask?domain=unknown.wild-demo.com')).status).toBe(200);
      expect((await h.api('', 'GET', '/public/landing-ask?domain=later.wild-demo.com')).status).toBe(200);
      expect((await h.api('', 'GET', '/public/landing-ask?domain=evil-demo.com')).status).toBe(404);
      // Removing the wildcard leaves its subdomains needing their own record.
      expect((await h.api('admin', 'DELETE', `/landing-domains/${w.id}`)).status).toBe(200);
      const [after] = await h.q('select status, provider from landing_domains where id = $1', [later.id]);
      expect(after).toEqual({ status: 'pending', provider: 'manual' });
    });

    it('uses Cloudflare for SaaS when its keys are set', async () => {
      process.env.CLOUDFLARE_API_TOKEN = 'cf-test-token';
      process.env.CLOUDFLARE_ZONE_ID = 'zone123';
      process.env.CLOUDFLARE_API_URL = 'https://api.cloudflare.test/client/v4';
      const calls: { method: string; url: string; auth: string | null }[] = [];
      let state = { status: 'pending', ssl: { status: 'pending_validation' } };
      domains().net = fakeNet((url, init) => {
        calls.push({ method: init?.method ?? 'GET', url, auth: new Headers(init?.headers).get('authorization') });
        const result = { id: 'cf-host-1', ...state, ownership_verification: { type: 'txt', name: '_cf-custom-hostname.cf.onea-demo.com', value: 'abc-123' } };
        return Response.json({ success: true, result, errors: [] });
      });
      const page = await newPage('CF page');
      const d = await addDomain('cf.onea-demo.com', page.id);
      expect(d.provider).toBe('cloudflare');
      expect(d.status).toBe('pending');
      expect(d.records.map((r) => r.type)).toEqual(['CNAME', 'TXT']);
      expect(calls[0]).toEqual({ method: 'POST', url: 'https://api.cloudflare.test/client/v4/zones/zone123/custom_hostnames', auth: 'Bearer cf-test-token' });
      // Cloudflare reports it active once the owner's record is in.
      state = { status: 'active', ssl: { status: 'active' } };
      expect((await h.api('mkt', 'POST', `/landing-domains/${d.id}/check`)).body.status).toBe('active');
      expect(calls.at(-1)).toMatchObject({ method: 'GET', url: expect.stringContaining('/custom_hostnames/cf-host-1') });
      // Removing it removes it from Cloudflare too.
      expect((await h.api('admin', 'DELETE', `/landing-domains/${d.id}`)).status).toBe(200);
      expect(calls.at(-1)).toMatchObject({ method: 'DELETE', url: expect.stringContaining('/custom_hostnames/cf-host-1') });
      // A Cloudflare refusal is shown and nothing is saved.
      domains().net = fakeNet(() => Response.json({ success: false, errors: [{ code: 1409, message: 'Hostname is blocked' }] }, { status: 400 }));
      const refused = await h.api('admin', 'POST', '/landing-domains', { hostname: 'blocked.onea-demo.com' });
      expect(refused.status).toBe(502);
      expect(refused.body.message).toContain('Hostname is blocked');
      expect(await h.q(`select id from landing_domains where hostname = 'blocked.onea-demo.com'`)).toHaveLength(0);
    });

    it('connects an added domain that shows no page when it is added again from a page', async () => {
      const a = await newPage('Reuse A');
      const b = await newPage('Reuse B');
      const spare = await addDomain('spare.reuse-demo.com');
      // Added again from page A's editor: the spare domain now shows A, as its main address.
      const r = await h.api('admin', 'POST', '/landing-domains', { hostname: 'SPARE.reuse-demo.com', landingPageId: a.id });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ id: spare.id, landingPageId: a.id, primary: true, pageName: 'Reuse A' });
      // Once it shows a page, adding it to another page says which page has it.
      const taken = await h.api('admin', 'POST', '/landing-domains', { hostname: 'spare.reuse-demo.com', landingPageId: b.id });
      expect(taken.status).toBe(409);
      expect(taken.body.message).toContain('Reuse A');
      // Added again with no page, it is still a duplicate.
      expect((await h.api('admin', 'POST', '/landing-domains', { hostname: 'spare.reuse-demo.com' })).status).toBe(409);
    });

    it('moves a domain between pages and keeps one main address per page', async () => {
      const a = await newPage('Move A');
      const b = await newPage('Move B');
      const d1 = await addDomain('one.move-demo.com', a.id);
      const d2 = await addDomain('two.move-demo.com', a.id);
      const r = await h.api('admin', 'PATCH', `/landing-domains/${d2.id}`, { primary: true });
      expect(r.body.primary).toBe(true);
      expect((await h.q('select is_primary from landing_domains where id = $1', [d1.id]))[0].is_primary).toBe(false);
      // Moving the main address away makes the other domain the main one, and it becomes B's main address.
      const moved = await h.api('admin', 'PATCH', `/landing-domains/${d2.id}`, { landingPageId: b.id });
      expect(moved.body).toMatchObject({ landingPageId: b.id, primary: true, pageName: 'Move B' });
      expect((await h.q('select is_primary from landing_domains where id = $1', [d1.id]))[0].is_primary).toBe(true);
      expect((await h.api('admin', 'PATCH', `/landing-domains/${d1.id}`, { landingPageId: NO_SUCH_ID })).status).toBe(400);
    });
  });

  describe('the website', () => {
    it('shows the live page on its domains, sending other domains to the main one', async () => {
      const p = await livePage('Website page');
      await addDomain('site.web-demo.com', p.id);
      await addDomain('alias.web-demo.com', p.id);
      const r = await h.api('', 'GET', '/public/demo/landing/host/site.web-demo.com');
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ available: true, host: 'site.web-demo.com', primaryHost: null });
      expect(r.body.page.content.seo.title).toBe('Marina Vista by ONEA');
      // Where enquiries go stays on the server.
      expect(r.body.page.content.enquiryEmail).toBeUndefined();
      expect(r.body.page.content.leads).toBeUndefined();
      const alias = await h.api('', 'GET', '/public/demo/landing/host/ALIAS.web-demo.com');
      expect(alias.body.primaryHost).toBe('site.web-demo.com');
      // Hidden sections never reach the website.
      const sections = every().map((s) => (s.type === 'faq' ? { ...s, hidden: true } : s));
      await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections }) });
      await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`);
      const after = await h.api('', 'GET', '/public/demo/landing/host/site.web-demo.com');
      expect(after.body.page.content.sections.map((s: any) => s.type)).not.toContain('faq');
      // Offline pages and unknown domains.
      await h.api('mkt', 'POST', `/landing-pages/${p.id}/unpublish`);
      expect((await h.api('', 'GET', '/public/demo/landing/host/site.web-demo.com')).body.available).toBe(false);
      expect((await h.api('', 'GET', '/public/demo/landing/host/nobody.web-demo.com')).status).toBe(404);
      expect((await h.api('', 'GET', '/public/demo/landing/hosts/nobody.web-demo.com')).body.landing).toBe(false);
    });

    it('shows visitors the brokerage’s name and numbers where the page leaves them out', async () => {
      const [t] = await h.q(`select name, profile from tenants where slug = 'demo'`);
      expect(t.profile.phone).toBeTruthy();
      expect(t.profile.whatsapp).toBeTruthy();
      const p = await newPage('Internal name, not for visitors');
      const bare = { primaryColor: '#0a2540', backgroundColor: '#ffffff', textColor: '#111111', font: 'inter' };
      await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ branding: bare }) });
      await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`);
      await addDomain('fallback.web-demo.com', p.id);
      const live = await h.api('', 'GET', '/public/demo/landing/host/fallback.web-demo.com');
      expect(live.body.page.content.branding).toMatchObject({ siteName: t.name, phone: t.profile.phone, whatsapp: t.profile.whatsapp });
      // The preview shows the same, and what the page sets itself wins.
      await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ branding: { ...bare, siteName: 'Vista', phone: '+971501112233' } }) });
      const t2 = await h.api('mkt', 'POST', `/landing-pages/${p.id}/preview-token`);
      const pv = await h.api('', 'GET', `/public/demo/landing/preview?token=${encodeURIComponent(t2.body.token)}`);
      expect(pv.body.page.content.branding).toMatchObject({ siteName: 'Vista', phone: '+971501112233', whatsapp: t.profile.whatsapp });
      // Nothing is filled into the saved page itself.
      expect((await h.api('mkt', 'GET', `/landing-pages/${p.id}`)).body.published.branding.phone).toBeUndefined();
    });

    it('turns an enquiry into a routed lead and emails the page’s address', async () => {
      process.env.EMAIL_PROVIDER = 'log';
      const p = await livePage('Enquiry page');
      const r = await h.api('', 'POST', '/public/demo/landing/enquiries', { pageId: p.id, name: 'Layla Haddad', phone: '+971501112233', message: 'Two-bed please', host: 'offers.onea-demo.com' });
      expect(r.status, JSON.stringify(r.body)).toBe(202);
      const [lead] = await h.q(`select id, source, source_detail, tags, purpose, area_id from leads where phone = '+971501112233' order by created_at desc limit 1`);
      expect(lead).toMatchObject({ source: 'website', source_detail: 'Landing page: Enquiry page', purpose: 'off_plan' });
      expect(lead.tags).toContain('landing-page');
      const [area] = await h.q(`select id from areas where tenant_id = $1 and slug = 'dubai-marina'`, [h.tenantId]);
      expect(lead.area_id).toBe(area?.id ?? null);
      const [mail] = await h.q(`select payload from outbox where lead_id = $1 and channel = 'email' and payload->>'to' = 'sales@onea-demo.com'`, [lead.id]);
      expect(mail.payload.subject).toBe('New enquiry: Enquiry page');
      expect(mail.payload.text).toContain('Two-bed please');
      expect(mail.payload.text).toContain('offers.onea-demo.com');
    });

    it('adds extra pages with their own sections, and sends enquiries on to a thank-you page', async () => {
      const p = await newPage('Site with pages');
      const text = (id: string, body = 'Thanks, we’ll call you shortly.') => ({ id, type: 'text', data: { heading: 'Thank you', body } });
      const thanks = { id: 'pagethx1', path: 'thank-you', title: 'Thank you', seo: { noindex: true }, sections: [text('thxtext1'), { ...text('thxhide1'), hidden: true }] };
      const [, , , , brochure] = builder((i) => `sub${i}ccc`);
      const privacy = { id: 'pageprv1', path: 'privacy', title: 'Privacy policy', sections: [text('prvtext1', 'We keep your details safe.'), brochure] };
      const save = (extra: Record<string, unknown>) => h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content(extra) });
      const fields = async (extra: Record<string, unknown>) => {
        const r = await save(extra);
        expect(r.status, JSON.stringify(r.body)).toBe(400);
        return (r.body.errors as { field: string }[]).map((e) => e.field);
      };
      // Paths: one lower-case name each, unique, and none the website uses itself.
      for (const path of ['robots.txt', '../x', 'Thank You', '', 'lp-sitemap', 'index']) expect(await fields({ pages: [{ ...thanks, path }] }), path).toContain('content.pages.0.path');
      expect(await fields({ pages: [thanks, { ...privacy, path: 'thank-you' }] })).toContain('content.pages.1.path');
      expect(await fields({ pages: Array.from({ length: 11 }, (_, i) => ({ ...thanks, id: `pagemany${i}`, path: `p${i}`, sections: [] })) })).toContain('content.pages');
      // Section ids are unique across the whole site, and a page's sections are checked like the home page's.
      expect(await fields({ pages: [{ ...thanks, sections: [every()[0]] }] })).toContain('content.pages.0.sections.0.id');
      expect(await fields({ pages: [{ ...thanks, sections: [{ id: 'badmap01', type: 'map', data: { latitude: 120, longitude: 0 } }] }] })).toContain('content.pages.0.sections.0.data.latitude');
      expect(await fields({ afterEnquiry: { redirectPath: '/thank-you' } })).toContain('content.afterEnquiry.redirectPath');

      // Sending people to a page that doesn't exist is caught at publish.
      expect((await save({ pages: [thanks, privacy], afterEnquiry: { redirectPath: 'nowhere' } })).status).toBe(200);
      const refused = await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`);
      expect(refused.status).toBe(400);
      expect(refused.body.message).toContain('nowhere');
      // An unfinished section on an extra page is caught too, named by its page.
      expect((await save({ pages: [thanks, { ...privacy, sections: [{ ...brochure, data: { file: '' } }] }], afterEnquiry: { redirectPath: 'thank-you' } })).status).toBe(200);
      const unfinished = await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`);
      expect(unfinished.body.message).toContain('Privacy policy');

      expect((await save({ pages: [thanks, privacy], afterEnquiry: { redirectPath: 'thank-you' } })).status).toBe(200);
      expect((await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`)).status).toBe(200);
      await addDomain('pages.web-demo.com', p.id);
      const live = await h.api('', 'GET', '/public/demo/landing/host/pages.web-demo.com');
      const c = live.body.page.content;
      expect(c.afterEnquiry).toEqual({ redirectPath: 'thank-you' });
      expect(c.pages.map((x: any) => x.path)).toEqual(['thank-you', 'privacy']);
      expect(c.pages[0]).toMatchObject({ title: 'Thank you', seo: { noindex: true } });
      // Hidden sections and brochure files are kept back on extra pages too.
      expect(c.pages[0].sections.map((x: any) => x.id)).toEqual(['thxtext1']);
      expect(c.pages[1].sections[1].data.file).toBeUndefined();
      const r = await h.api('', 'POST', '/public/demo/landing/enquiries', { pageId: p.id, sectionId: brochure.id, name: 'Sub Page', phone: '+971501113399' });
      expect(r.body).toEqual({ ok: true, file: '/uploads/brochure.pdf' });
    });

    it('hides the brochure file until the visitor sends their details', async () => {
      const p = await newPage('Brochure page');
      const [, , , , brochure] = builder();
      await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ sections: [every()[0], brochure, every()[9]] }) });
      expect((await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`)).status).toBe(200);
      await addDomain('brochure.web-demo.com', p.id);
      const live = await h.api('', 'GET', '/public/demo/landing/host/brochure.web-demo.com');
      const shown = live.body.page.content.sections.find((s: any) => s.type === 'brochure');
      expect(shown.data.file).toBeUndefined();
      expect(shown.data.heading).toBe('Get the brochure');
      expect(JSON.stringify(live.body)).not.toContain('brochure.pdf');
      // Details refused: no file.
      const refused = await h.api('', 'POST', '/public/demo/landing/enquiries', { pageId: p.id, sectionId: brochure.id, name: 'Omar', phone: 'not a phone' });
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.body)).not.toContain('brochure.pdf');
      // Details sent: the file, and a lead that says it came from the brochure.
      const r = await h.api('', 'POST', '/public/demo/landing/enquiries', { pageId: p.id, sectionId: brochure.id, name: 'Omar Brochure', phone: '+971501113344' });
      expect(r.status, JSON.stringify(r.body)).toBe(202);
      expect(r.body).toEqual({ ok: true, file: '/uploads/brochure.pdf' });
      const [lead] = await h.q(`select tags, source_detail from leads where phone = '+971501113344'`);
      expect(lead.tags).toEqual(expect.arrayContaining(['landing-page', 'brochure']));
      expect(lead.source_detail).toBe('Landing page: Brochure page (brochure)');
      // The ordinary form's enquiry gets no file.
      const plain = await h.api('', 'POST', '/public/demo/landing/enquiries', { pageId: p.id, sectionId: every()[9].id, name: 'Plain Form', phone: '+971501113345' });
      expect(plain.body).toEqual({ ok: true });
    });

    it('gives landing domains the brokerage’s tracking unless the page turns it off', async () => {
      const tracking = { meta: { enabled: true, pixelId: '1234567890123', testEventCode: '' }, consentBanner: true };
      expect((await h.api('admin', 'PATCH', '/settings', { tracking })).status).toBe(200);
      try {
        const p = await livePage('Tracked page');
        await addDomain('tracked.web-demo.com', p.id);
        const on = await h.api('', 'GET', '/public/demo/landing/host/tracked.web-demo.com');
        expect(on.body.tracking).toMatchObject({ consentBanner: true, meta: { pixelId: '1234567890123' }, events: { lead: 'Lead' } });
        await h.api('mkt', 'PATCH', `/landing-pages/${p.id}`, { content: content({ tracking: { off: true } }) });
        await h.api('mkt', 'POST', `/landing-pages/${p.id}/publish`);
        expect((await h.api('', 'GET', '/public/demo/landing/host/tracked.web-demo.com')).body.tracking).toBeNull();
        // The preview never loads pixels.
        const t = await h.api('mkt', 'POST', `/landing-pages/${p.id}/preview-token`);
        expect((await h.api('', 'GET', `/public/demo/landing/preview?token=${encodeURIComponent(t.body.token)}`)).body.tracking).toBeNull();
      } finally {
        await h.api('admin', 'PATCH', '/settings', { tracking: { meta: { enabled: false, pixelId: '', testEventCode: '' } } });
      }
    });

    it('drops bots quietly and refuses enquiries without a way to reply or to a page that isn’t live', async () => {
      const p = await livePage('Guarded page');
      const before = (await h.q('select count(*)::int as n from leads'))[0].n;
      expect((await h.api('', 'POST', '/public/demo/landing/enquiries', { pageId: p.id, name: 'Bot', phone: '+971501110000', website: 'http://spam' })).status).toBe(202);
      expect((await h.q('select count(*)::int as n from leads'))[0].n).toBe(before);
      expect((await h.api('', 'POST', '/public/demo/landing/enquiries', { pageId: p.id, name: 'No contact' })).status).toBe(400);
      const draft = await newPage('Not live');
      expect((await h.api('', 'POST', '/public/demo/landing/enquiries', { pageId: draft.id, name: 'Sam', phone: '+971501110001' })).status).toBe(404);
    });

    it('deletes a page with its domains', async () => {
      const p = await newPage('Delete me');
      await addDomain('gone.web-demo.com', p.id);
      expect((await h.api('sara', 'DELETE', `/landing-pages/${p.id}`)).status).toBe(403);
      expect((await h.api('mkt', 'DELETE', `/landing-pages/${p.id}`)).status).toBe(200);
      expect(await h.q(`select id from landing_domains where hostname = 'gone.web-demo.com'`)).toHaveLength(0);
      expect((await h.api('mkt', 'GET', `/landing-pages/${p.id}`)).status).toBe(404);
    });
  });
});

// Loaded at run time, like the search filters' tests: the website is outside this project's rootDir.
const { withDialCode } = (await import(new URL('../../web/src/components/landing/dial-codes.ts', import.meta.url).href)) as {
  withDialCode: (phone: string | undefined, dial: string | undefined) => string | undefined;
};

describe('phone numbers', () => {
  it('has a pattern browsers accept (they compile it with the v flag)', () => {
    const p = new RegExp(`^(?:${PHONE_PATTERN})$`, 'v' as string);
    for (const ok of ['+971 50 123 4567', '(050) 123-4567', '501234567']) expect(p.test(ok), ok).toBe(true);
    expect(p.test('call me')).toBe(false);
  });
  it('puts the chosen country code in front, once', () => {
    expect(withDialCode('050 123 4567', '+971')).toBe('+971 50 123 4567');
    expect(withDialCode('50 123 4567', '+971')).toBe('+971 50 123 4567');
    expect(withDialCode('971 50 123 4567', '+971')).toBe('+971 50 123 4567');
    expect(withDialCode('+44 7911 123456', '+971')).toBe('+44 7911 123456');
    expect(withDialCode('0044 7911 123456', '+971')).toBe('+44 7911 123456');
    expect(withDialCode('02 1234 5678', '+39')).toBe('+39 02 1234 5678');
    expect(withDialCode(undefined, '+971')).toBeUndefined();
  });
});
