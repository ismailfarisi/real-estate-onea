/**
 * Demo data: one brokerage ("demo") with teams, areas, every role, listings in each state,
 * routed leads, a lead pool, deals and website content.
 *
 *   pnpm db:seed            # adds the demo brokerage if it isn't there
 *   pnpm db:seed --reset    # deletes and recreates it
 *   node dist/database/seed.js --slug sample --reset  # the same sample data under another brokerage
 *   node dist/database/seed.js --brand onea --reset   # under another name and look (see demo-brands.ts)
 *
 * Under any slug but "demo" the users get a random password (printed once, or --password <it>),
 * since that brokerage may be on a public server.
 *
 * Leads go through the real LeadsService so they are routed by the same rules as live traffic.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DEFAULT_STAGES, TRANSLATABLE_ENTITIES } from '@re/shared';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import type { Actor } from '../common/actor.js';
import type { InvestorsService as Investors } from '../modules/investors/investors.service.js';
import { slugify } from '../common/util.js';
import type { InventoryService as Inventory } from '../modules/inventory/inventory.service.js';
import { demoArabic } from './demo-arabic.js';
import { DEMO_BRANDS, type DemoBrandName } from './demo-brands.js';
import { DB, type Db } from './database.module.js';
import { runMigrations } from './migrate.js';
import { areas, contentEntries, leadStages, listings, teams, tenants, users } from './schema.js';

export const DEMO_PASSWORD = 'ChangeMe-2026!';

/** Sample photos in apps/web/public/demo (generated, no real properties). */
const photo = (name: string) => `/demo/${name}.jpg`;
const LISTING_PHOTOS: Record<number, string[]> = {
  1: ['marina-living', 'marina-bedroom', 'kitchen', 'bathroom'],
  2: ['marina-bedroom', 'marina-living', 'kitchen'],
  3: ['palm-villa', 'pool', 'kitchen', 'bathroom'],
  4: ['jbr-balcony', 'marina-living', 'marina-bedroom', 'bathroom'],
  5: ['downtown-living', 'kitchen', 'bathroom', 'pool'],
  6: ['office'],
  7: ['townhouse', 'kitchen', 'marina-bedroom', 'bathroom'],
  8: ['studio', 'pool', 'bathroom'],
  9: ['tower-render', 'pool', 'kitchen'],
  10: ['downtown-living', 'pool', 'kitchen', 'bathroom'],
  11: ['villas-render', 'kitchen', 'bathroom'],
  12: ['marina-living', 'kitchen', 'marina-bedroom', 'bathroom'],
  13: ['marina-living', 'jbr-balcony', 'marina-bedroom'],
  14: ['marina-bedroom', 'marina-living', 'kitchen'],
};

export async function seed({ reset = false, quiet = false, slug = 'demo', brand = 'larkmoor', password }: { reset?: boolean; quiet?: boolean; slug?: string; brand?: DemoBrandName; password?: string } = {}) {
  const look = DEMO_BRANDS[brand];
  if (!look) throw new Error(`--brand must be one of: ${Object.keys(DEMO_BRANDS).join(', ')}`);
  const mailDomain = `${slug}.test`;
  const userPassword = password ?? (slug === 'demo' ? DEMO_PASSWORD : randomBytes(15).toString('base64url'));
  process.env.JOBS_ENABLED = 'false';
  await runMigrations();
  const { AppModule } = await import('../app.module.js');
  const { LeadsService } = await import('../modules/leads/leads.service.js');
  const { InventoryService } = await import('../modules/inventory/inventory.service.js');
  const { InvestorsService } = await import('../modules/investors/investors.service.js');
  const { DealsService } = await import('../modules/deals/deals.service.js');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: quiet ? false : ['error', 'warn'] });
  const db = app.get<Db>(DB);
  const log = (...a: unknown[]) => !quiet && console.log(...a);

  try {
    const [existing] = await db.select().from(tenants).where(eq(tenants.slug, slug));
    if (existing && !reset) {
      log(`Brokerage "${slug}" already exists (use --reset to recreate).`);
      return;
    }
    if (existing) await db.delete(tenants).where(eq(tenants.id, existing.id));

    const [tenant] = await db
      .insert(tenants)
      .values({
        name: look.name,
        slug,
        profile: look.profile,
        branding: look.branding,
        ...('settings' in look ? { settings: look.settings } : {}),
      })
      .returning();
    const tenantId = tenant.id;

    await db.insert(leadStages).values(DEFAULT_STAGES.map((s, i) => ({ tenantId, name: s.name, category: s.category, position: i, isDefault: i === 0 || s.category !== 'open' })));

    const passwordHash = await bcrypt.hash(userPassword, 10);
    const mk = (name: string, email: string, role: (typeof users.$inferInsert)['role'], extra: Partial<typeof users.$inferInsert> = {}) => ({
      tenantId, name, email, role, passwordHash, slug: slugify(name), phone: '+971 50 000 00' + String(Math.floor(Math.random() * 90) + 10), ...extra,
    });

    const [owner, admin, tlMarina, tlDowntown, coordinator, marketing] = await db
      .insert(users)
      .values([
        mk('Omar Haddad', `owner@${mailDomain}`, 'owner'),
        mk('Aisha Rahman', `admin@${mailDomain}`, 'admin'),
        mk('Daniel Costa', `tl.marina@${mailDomain}`, 'team_leader', { brn: 'BRN-10021', publicProfile: true, languages: ['English', 'Portuguese'] }),
        mk('Priya Nair', `tl.downtown@${mailDomain}`, 'team_leader', { brn: 'BRN-10022', publicProfile: true, languages: ['English', 'Hindi', 'Malayalam'] }),
        mk('Lena Fischer', `listings@${mailDomain}`, 'listing_coordinator'),
        mk('Yousef Saleh', `marketing@${mailDomain}`, 'marketing'),
      ])
      .returning();

    const [marina, downtown] = await db
      .insert(teams)
      .values([
        { tenantId, name: 'Marina & Palm', leaderId: tlMarina.id },
        { tenantId, name: 'Downtown & Business Bay', leaderId: tlDowntown.id },
      ])
      .returning();
    await db.update(users).set({ teamId: marina.id }).where(eq(users.id, tlMarina.id));
    await db.update(users).set({ teamId: downtown.id }).where(eq(users.id, tlDowntown.id));

    const agentRows = await db
      .insert(users)
      .values([
        mk('Sara Khalil', `sara@${mailDomain}`, 'agent', { teamId: marina.id, brn: 'BRN-20031', publicProfile: true, languages: ['English', 'Arabic'] }),
        mk('James Whitaker', `james@${mailDomain}`, 'agent', { teamId: marina.id, brn: 'BRN-20032', publicProfile: true, languages: ['English'] }),
        mk('Mei Lin', `mei@${mailDomain}`, 'agent', { teamId: marina.id, brn: 'BRN-20033', publicProfile: true, languages: ['English', 'Mandarin'] }),
        mk('Rahul Menon', `rahul@${mailDomain}`, 'agent', { teamId: downtown.id, brn: 'BRN-20034', publicProfile: true, languages: ['English', 'Hindi'] }),
        mk('Fatima Zahra', `fatima@${mailDomain}`, 'agent', { teamId: downtown.id, brn: 'BRN-20035', publicProfile: true, languages: ['English', 'Arabic', 'French'] }),
        mk('Ivan Petrov', `ivan@${mailDomain}`, 'agent', { teamId: downtown.id, brn: 'BRN-20036', publicProfile: true, languages: ['English', 'Russian'] }),
      ])
      .returning();

    const areaRows = await db
      .insert(areas)
      .values([
        { tenantId, name: 'Dubai Marina', slug: 'dubai-marina', latitude: '25.0805', longitude: '55.1403', teamId: marina.id },
        { tenantId, name: 'Palm Jumeirah', slug: 'palm-jumeirah', latitude: '25.1124', longitude: '55.139', teamId: marina.id },
        { tenantId, name: 'JBR', slug: 'jbr', latitude: '25.078', longitude: '55.134', teamId: marina.id },
        { tenantId, name: 'Downtown Dubai', slug: 'downtown-dubai', latitude: '25.1972', longitude: '55.2744', teamId: downtown.id },
        { tenantId, name: 'Business Bay', slug: 'business-bay', latitude: '25.185', longitude: '55.265', teamId: downtown.id },
        { tenantId, name: 'Dubai Hills Estate', slug: 'dubai-hills-estate', latitude: '25.112', longitude: '55.245', teamId: null },
        { tenantId, name: 'Jumeirah Village Circle', slug: 'jumeirah-village-circle', latitude: '25.06', longitude: '55.21', teamId: null },
      ])
      .returning();
    const area = (slug: string) => areaRows.find((a) => a.slug === slug)!.id;

    // ─── Listings ──────────────────────────────────────────────
    const L = (
      i: number,
      title: string,
      purpose: 'sale' | 'rent' | 'off_plan',
      propertyType: string,
      price: number,
      bedrooms: number,
      sizeSqft: number,
      areaSlug: string,
      agentId: string,
      status: 'draft' | 'pending_approval' | 'published',
      extra: Partial<typeof listings.$inferInsert> = {},
    ): typeof listings.$inferInsert => {
      const reference = `DEMO-${purpose === 'rent' ? 'R' : purpose === 'off_plan' ? 'O' : 'S'}-2026-${String(i).padStart(5, '0')}`;
      return {
        tenantId, reference, slug: `${slugify(title)}-${reference.toLowerCase()}`, title, purpose, propertyType, price: String(price), bedrooms, bathrooms: Math.max(1, bedrooms),
        sizeSqft, areaId: area(areaSlug), community: areaRows.find((a) => a.slug === areaSlug)!.name, agentId, createdById: agentId, status,
        rentFrequency: purpose === 'rent' ? 'yearly' : null,
        description: `${title}. Bright, well kept and close to everything ${areaRows.find((a) => a.slug === areaSlug)!.name} has to offer. Viewings by appointment.`,
        images: (LISTING_PHOTOS[i] ?? ['marina-living']).map(photo),
        floorPlans: ['/placeholder/floor-plan.svg'],
        // Spread the pins a little around the area's centre.
        latitude: (Number(areaRows.find((a) => a.slug === areaSlug)!.latitude) + ((i % 5) - 2) * 0.0021).toFixed(6),
        longitude: (Number(areaRows.find((a) => a.slug === areaSlug)!.longitude) + ((i % 3) - 1) * 0.0024).toFixed(6),
        amenities: ['Balcony', 'Covered parking', 'Shared pool', 'Gym'].slice(0, (i % 4) + 1),
        permitNumber: status === 'published' ? `7${String(100000 + i)}` : null,
        contract: status === 'published' ? { type: purpose === 'rent' ? 'Landlord agreement' : 'Form A', exclusive: i % 2 === 0, ownerName: 'On file', expiresAt: '2027-06-30' } : {},
        portals: status === 'published' ? { propertyFinder: true, bayut: true, dubizzle: i % 2 === 0 } : {},
        featured: status === 'published' && i % 3 === 0,
        approvedAt: status === 'published' ? new Date(Date.now() - i * 86_400_000) : null,
        approvedById: status === 'published' ? admin.id : null,
        submittedAt: status === 'pending_approval' ? new Date() : null,
        views: status === 'published' ? 40 + i * 13 : 0,
        ...extra,
      };
    };
    const [sara, james, mei, rahul, fatima, ivan] = agentRows;
    const listingRows = await db
      .insert(listings)
      .values([
        L(1, 'Marina view 2 bedroom with study', 'sale', 'apartment', 2_450_000, 2, 1_380, 'dubai-marina', sara.id, 'published'),
        L(2, 'Furnished 1 bedroom near the tram', 'rent', 'apartment', 115_000, 1, 820, 'dubai-marina', james.id, 'published'),
        L(3, 'Signature villa on the fronds', 'sale', 'villa', 18_900_000, 5, 6_200, 'palm-jumeirah', tlMarina.id, 'published'),
        L(4, 'Beachfront 3 bedroom in JBR', 'rent', 'apartment', 260_000, 3, 1_950, 'jbr', mei.id, 'published'),
        L(5, 'Burj view 1 bedroom, high floor', 'sale', 'apartment', 1_850_000, 1, 860, 'downtown-dubai', rahul.id, 'published'),
        L(6, 'Canal-facing office, fitted', 'rent', 'office', 190_000, 0, 1_400, 'business-bay', fatima.id, 'published', { bedrooms: null }),
        L(7, 'Family townhouse beside the park', 'sale', 'townhouse', 3_600_000, 4, 2_900, 'dubai-hills-estate', ivan.id, 'published'),
        L(8, 'Studio with pool view', 'rent', 'apartment', 52_000, 0, 420, 'jumeirah-village-circle', ivan.id, 'published'),
        L(9, 'Off-plan 2 bedroom, handover 2028', 'off_plan', 'apartment', 1_650_000, 2, 1_150, 'business-bay', tlDowntown.id, 'published', { completionStatus: 'off_plan', developer: 'Example Developments', handoverDate: '2028-Q2' }),
        L(10, 'Penthouse with private terrace', 'sale', 'penthouse', 9_750_000, 4, 4_300, 'downtown-dubai', rahul.id, 'pending_approval'),
        L(11, 'Upgraded 3 bedroom villa', 'sale', 'villa', 5_200_000, 3, 3_400, 'dubai-hills-estate', sara.id, 'draft'),
        L(12, 'Large 2 bedroom on a low floor', 'rent', 'apartment', 140_000, 2, 1_250, 'jumeirah-village-circle', fatima.id, 'pending_approval'),
        // Two Marina rentals like listing 1, so its page can show an estimated rent and yield.
        L(13, 'Marina 2 bedroom with sea view', 'rent', 'apartment', 175_000, 2, 1_300, 'dubai-marina', james.id, 'published'),
        L(14, '2 bedroom by the Marina Walk', 'rent', 'apartment', 165_000, 2, 1_220, 'dubai-marina', sara.id, 'published'),
      ])
      .returning();
    await db.execute(`insert into listing_reference_counters (tenant_id, year, value) values ('${tenantId}', 2026, 14) on conflict do nothing` as never);

    // ─── Leads, routed by the real rules ───────────────────────
    const leadsService = app.get(LeadsService);
    const web = { actor: null, tenantId };
    const people = ['Ahmed Ali', 'Chloe Martin', 'Vikram Shah', 'Noura Al Mansoori', 'Tom Baker', 'Elena Rossi', 'Hassan Qureshi', 'Grace Okafor', 'Lucas Silva', 'Mariam Yusuf', 'Ben Carter', 'Anya Ivanova'];
    const sources = ['website', 'property_finder', 'bayut', 'meta_ads', 'google_ads', 'dubizzle'] as const;
    const created = [];
    for (let i = 0; i < people.length; i++) {
      const onListing = i % 3 !== 2;
      const lst = listingRows.filter((l) => l.status === 'published')[i % 9];
      created.push(
        await leadsService.create(web, {
          name: people[i],
          phone: `+97155${String(1000000 + i * 7919).slice(0, 7)}`,
          email: `${slugify(people[i]).replace(/-/g, '.')}@example.com`,
          source: sources[i % sources.length],
          purpose: lst.purpose,
          listingId: onListing ? lst.id : undefined,
          areaId: !onListing && i % 2 === 0 ? area('downtown-dubai') : undefined,
          message: onListing ? `Is ${lst.title.toLowerCase()} still available? I'd like a viewing this week.` : 'Looking for something in the area, budget flexible.',
        }),
      );
    }
    // A repeat enquiry from the first person goes to whoever already has them.
    await leadsService.create(web, { name: people[0], phone: '+971 55 100 0000'.replace(/\s/g, ''), email: `${slugify(people[0]).replace(/-/g, '.')}@example.com`, source: 'website', message: 'Following up on my earlier enquiry.' });

    // Bulk-imported leads sit in the pool for agents to claim.
    const adminActor: Actor = { id: admin.id, tenantId, role: 'admin', teamId: null, name: admin.name };
    await leadsService.import(adminActor, {
      sourceDetail: 'Expo 2026 visitor list',
      rows: Array.from({ length: 40 }, (_, i) => ({ name: `Pool Contact ${i + 1}`, phone: `+97150${String(2000000 + i * 37)}`, purpose: (['sale', 'rent', 'off_plan'] as const)[i % 3] })),
    });

    // Move a few leads along the pipeline.
    const stages = await leadsService.stages(tenantId);
    const stage = (name: string) => stages.find((s) => s.name === name)!.id;
    for (const [i, lead] of created.entries()) {
      if (!lead.assignedAgentId) continue;
      const agentActor: Actor = { id: lead.assignedAgentId, tenantId, role: 'agent', teamId: null, name: '' };
      if (i % 4 === 0) continue; // leave some uncontacted
      await leadsService.addActivity(agentActor, lead.id, 'call', 'Spoke to them, sending options on WhatsApp.');
      if (i % 3 === 0) await leadsService.changeStage(agentActor, lead.id, stage('Viewing'), 'Viewing booked');
      if (i % 5 === 0) await leadsService.changeStage(agentActor, lead.id, stage('Offer'), 'Offer at asking');
    }

    // ─── Deals ─────────────────────────────────────────────────
    const deals = app.get(DealsService);
    const ownerActor: Actor = { id: owner.id, tenantId, role: 'owner', teamId: null, name: owner.name };
    const withAgent = created.filter((l) => l.assignedAgentId);
    const d1 = await deals.create(ownerActor, { leadId: withAgent[1].id, listingId: withAgent[1].listingId ?? undefined, purpose: 'rent', value: 115_000 });
    await deals.update(ownerActor, d1.id, { status: 'completed' });
    await deals.create(ownerActor, {
      leadId: withAgent[2].id,
      purpose: 'sale',
      value: 2_450_000,
      splits: [
        { agentId: withAgent[2].assignedAgentId!, sharePercent: 70 },
        { agentId: sara.id === withAgent[2].assignedAgentId ? james.id : sara.id, sharePercent: 30, note: 'Brought the buyer' },
      ],
    });

    // ─── Website content ───────────────────────────────────────
    const now = new Date();
    await db.insert(contentEntries).values([
      { tenantId, type: 'banner', slug: 'home-hero', coverImage: photo('hero'), title: look.hero.title, excerpt: look.hero.excerpt, status: 'published', publishedAt: now, data: { cta: 'Find a property', href: '/buy' } },
      {
        tenantId, type: 'page', slug: 'about', title: look.about.title, status: 'published', publishedAt: now, coverImage: photo('hero'),
        excerpt: look.about.excerpt, body: look.about.body, data: 'data' in look.about ? look.about.data : {},
      },
      { tenantId, type: 'blog', slug: 'buying-in-dubai-first-steps', title: 'Buying in Dubai: the first five steps', excerpt: 'From mortgage pre-approval to the transfer day, what happens and when.', body: '## 1. Get pre-approved\nKnow your budget before you view.\n\n## 2. Pick your areas\nCommute, schools and service charges matter more than the view.\n\n## 3. View and offer\nYour agent drafts the offer and the Form F.\n\n## 4. Deposit and NOC\nA 10% deposit is usual; the developer issues the NOC.\n\n## 5. Transfer\nAt the trustee office, with the DLD fee paid.', status: 'published', publishedAt: now, authorId: marketing.id },
      { tenantId, type: 'area_guide', slug: 'dubai-marina', coverImage: photo('jbr-balcony'), title: 'Living in Dubai Marina', excerpt: 'Waterfront towers, the tram, and the beach a short walk away.', body: 'Dubai Marina suits people who want to walk to the water, cafés and the beach.\n\nExpect busier weekends and higher rents along the promenade.', status: 'published', publishedAt: now, data: { areaSlug: 'dubai-marina' } },
      { tenantId, type: 'area_guide', slug: 'dubai-hills-estate', coverImage: photo('townhouse'), title: 'Living in Dubai Hills Estate', excerpt: 'Parks, schools and family villas close to the city.', body: 'A green, planned community with a large park, a mall and well-rated schools.', status: 'published', publishedAt: now, data: { areaSlug: 'dubai-hills-estate' } },
      {
        tenantId, type: 'project', slug: 'example-canal-residences', title: 'Canal Residences', status: 'published', publishedAt: now, coverImage: photo('tower-render'),
        excerpt: 'Off-plan one to three bedroom homes on the canal, handover 2028.',
        body: 'A sample project to show how project pages look. Replace it with a real launch.\n\n## The location\nOn the water in Business Bay, a short drive from Downtown.',
        data: {
          developer: 'Example Developments', handover: 'Q2 2028', startingPrice: 1_250_000, areaSlug: 'business-bay', location: 'Business Bay, Dubai', latitude: 25.1861, longitude: 55.2611,
          paymentPlan: [
            { label: 'Down payment', percent: 20, milestone: 'On booking' },
            { label: 'During construction', percent: 40, milestone: 'In eight instalments' },
            { label: 'On handover', percent: 40, milestone: 'Q2 2028' },
          ],
          unitTypes: [
            { type: 'apartment', bedrooms: 1, sizeFrom: 720, sizeTo: 860, priceFrom: 1_250_000 },
            { type: 'apartment', bedrooms: 2, sizeFrom: 1_100, sizeTo: 1_300, priceFrom: 1_890_000 },
            { type: 'apartment', bedrooms: 3, sizeFrom: 1_650, sizeTo: 1_900, priceFrom: 2_750_000 },
          ],
          brochureUrl: '/placeholder/brochure.pdf',
          images: ['tower-render', 'pool', 'kitchen'].map(photo),
          floorPlans: ['/placeholder/floor-plan.svg'],
          amenities: ['Infinity pool', 'Gym', 'Kids’ play area', 'Canal walk'],
        },
      },
      {
        tenantId, type: 'project', slug: 'example-hills-villas', title: 'Hillside Villas', status: 'published', publishedAt: now, coverImage: photo('villas-render'),
        excerpt: 'Sample off-plan four and five bedroom villas by the park, handover 2029.',
        body: 'A second sample project. Replace it with a real launch.',
        data: {
          developer: 'Example Developments', handover: 'Q1 2029', startingPrice: 5_400_000, areaSlug: 'dubai-hills-estate', location: 'Dubai Hills Estate, Dubai', latitude: 25.1105, longitude: 55.2478,
          paymentPlan: [
            { label: 'Down payment', percent: 10, milestone: 'On booking' },
            { label: 'During construction', percent: 50, milestone: 'Quarterly' },
            { label: 'On handover', percent: 40, milestone: 'Q1 2029' },
          ],
          unitTypes: [
            { type: 'villa', bedrooms: 4, sizeFrom: 3_900, sizeTo: 4_300, priceFrom: 5_400_000 },
            { type: 'villa', bedrooms: 5, sizeFrom: 5_200, sizeTo: 5_800, priceFrom: 7_300_000 },
          ],
          brochureUrl: '/placeholder/brochure.pdf',
          images: ['villas-render', 'townhouse', 'kitchen'].map(photo),
        },
      },
      { tenantId, type: 'testimonial', slug: 'chloe', title: 'Chloe M.', body: 'Sara found us a flat within a week and handled everything with the landlord.', status: 'published', publishedAt: now },
      { tenantId, type: 'faq', slug: 'fees', title: 'What fees should I expect when renting?', body: 'Usually a 5% agency fee, a security deposit of 5% (unfurnished) and Ejari registration.', status: 'published', publishedAt: now },
    ]);

    // ─── Units from a developer's price lists ──────────────────
    if (brand === 'larkmoor') await demoUnits(app.get(InventoryService), db, { id: admin.id, tenantId, role: 'admin', teamId: null, name: admin.name }, now);
    if (brand === 'larkmoor') await demoInvestors(app.get(InvestorsService), db, { id: admin.id, tenantId, role: 'admin', teamId: null, name: admin.name }, withAgent.slice(3, 5).map((l) => l.id), now);

    // ─── Arabic, for a brand that shows its website in it ──────
    if ('languages' in look.branding && look.branding.languages.includes('ar')) {
      const { TranslationsService } = await import('../modules/translations/translations.service.js');
      const texts = app.get(TranslationsService);
      for (const entity of TRANSLATABLE_ENTITIES) await texts.fillDemo(tenantId, 'ar', entity, (english) => demoArabic(entity, english));
    }

    log(`\nSeeded brokerage "${slug}". Sign in to the admin panel with brokerage "${slug}" and:`);
    for (const u of [owner, admin, tlMarina, tlDowntown, coordinator, marketing, sara]) log(`  ${u.role.padEnd(20)} ${u.email}`);
    log(`  password for all:    ${userPassword}${password || slug === 'demo' ? '' : '  (shown once)'}\n`);
  } finally {
    await app.close();
  }
}

/** Three price lists for the sample canal project: last month's and last week's, approved, and today's, which waits. */
async function demoUnits(inventory: Inventory, db: Db, admin: Actor, now: Date) {
  const [project] = await db.select({ id: contentEntries.id }).from(contentEntries).where(and(eq(contentEntries.tenantId, admin.tenantId), eq(contentEntries.slug, 'example-canal-residences')));
  const [bay] = await db.select({ id: areas.id }).from(areas).where(and(eq(areas.tenantId, admin.tenantId), eq(areas.slug, 'business-bay')));
  const source = await inventory.saveSource(admin, { name: 'Canal Residences', developer: 'Example Developments', projectId: project.id, areaId: bay?.id, showOnSite: true, staleAfterDays: 90 });
  const kinds = [{ beds: '1', size: 740, rate: 1_690 }, { beds: '2', size: 1_140, rate: 1_660 }, { beds: '3', size: 1_690, rate: 1_640 }];
  const all = [4, 7, 11, 16, 21].flatMap((floor) => kinds.map((k, i) => ({ code: `${floor}0${i + 1}`, floor, beds: k.beds, size: k.size + floor * 2, price: Math.round(((k.size + floor * 2) * (k.rate + floor * 6)) / 1_000) * 1_000, view: i === 0 ? 'City' : 'Canal' })));
  const sheet = (price: (u: (typeof all)[number], i: number) => number, state: (i: number) => string) => [['Unit No.', 'Type', 'Bedrooms', 'Total Area (sq.ft)', 'Selling Price (AED)', 'Status', 'Floor', 'View'], ...all.map((u, i) => [u.code, 'Apartment', u.beds, String(u.size), price(u, i).toLocaleString('en-US'), state(i), String(u.floor), u.view])];
  const day = (n: number) => new Date(now.getTime() - n * 86_400_000);
  const lists: [Date, string[][]][] = [
    [day(38), sheet((u) => u.price, (i) => (i === 3 ? 'Reserved' : 'Available'))],
    [day(6), sheet((u, i) => (i % 3 === 1 ? Math.round((u.price * 0.97) / 1_000) * 1_000 : u.price), (i) => (i === 3 ? 'Sold' : i === 8 ? 'Reserved' : 'Available'))],
    [now, sheet((u, i) => (i % 3 === 1 ? Math.round((u.price * 0.97) / 1_000) * 1_000 : i === 14 ? Math.round((u.price * 1.21) / 1_000) * 1_000 : i === 12 ? u.price + 25_000 : u.price), (i) => (i === 3 || i === 8 ? 'Sold' : i === 5 ? 'Reserved' : 'Available'))],
  ];
  for (const [i, [at, table]] of lists.entries()) {
    const b = await inventory.receive(admin.tenantId, source.id, table, { fileName: `Canal Residences ${at.toISOString().slice(0, 10)}.xlsx`, by: admin.id, now: at });
    if (i < lists.length - 1) await inventory.decide(admin, b.id, { approve: true }, at);
  }
}

/** Two investor profiles, sample service charges, and one comparison waiting to be read. */
async function demoInvestors(investors: Investors, db: Db, admin: Actor, leadIds: string[], now: Date) {
  const day = new Date(now.getTime() - 60 * 86_400_000).toISOString().slice(0, 10);
  const places = await db.select({ id: areas.id, slug: areas.slug }).from(areas).where(eq(areas.tenantId, admin.tenantId));
  for (const [slug, value] of [['dubai-marina', 17.5], ['business-bay', 16], ['downtown-dubai', 24], ['jumeirah-village-circle', 13]] as const) {
    const area = places.find((a) => a.slug === slug);
    if (area) await investors.addFigure(admin, { kind: 'service_charge', areaId: area.id, value, source: 'Sample figure, not a real one', asOf: day }, now);
  }
  const bay = places.find((a) => a.slug === 'business-bay');
  if (bay) for (const [bedrooms, value] of [[1, 95_000], [2, 140_000], [3, 205_000]]) await investors.addFigure(admin, { kind: 'rent', areaId: bay.id, propertyType: 'apartment', bedrooms, value, source: 'Sample figure, not a real one', asOf: day }, now);
  const profiles = [{ budgetMin: 1_000_000, budgetMax: 2_600_000, targetYield: 6, holdYears: 5, minBeds: 1, maxBeds: 2, alertsOk: true }, { budgetMax: 9_000_000, holdYears: 10, stage: 'off_plan' as const, areas: ['business-bay'] }];
  for (const [i, leadId] of leadIds.entries()) {
    const p = await investors.create(admin, leadId, profiles[i]);
    const homes = (await investors.get(admin, p.id)).matches.slice(0, 3);
    if (i === 0 && homes.length) await investors.report(admin, p.id, { listings: homes.filter((h) => h.kind === 'listing').map((h) => h.id), units: homes.filter((h) => h.kind === 'unit').map((h) => h.id) });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { reset: { type: 'boolean' }, slug: { type: 'string' }, brand: { type: 'string' }, password: { type: 'string' } } });
  seed({ reset: values.reset, slug: values.slug, brand: values.brand as DemoBrandName | undefined, password: values.password }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
