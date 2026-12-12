/**
 * Demo data: one brokerage ("demo") with teams, areas, every role, listings in each state,
 * routed leads, a lead pool, deals and website content.
 *
 *   pnpm db:seed            # adds the demo brokerage if it isn't there
 *   pnpm db:seed --reset    # deletes and recreates it
 *
 * Leads go through the real LeadsService so they are routed by the same rules as live traffic.
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DEFAULT_STAGES } from '@re/shared';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { fileURLToPath } from 'node:url';
import type { Actor } from '../common/actor.js';
import { slugify } from '../common/util.js';
import { DB, type Db } from './database.module.js';
import { runMigrations } from './migrate.js';
import { areas, contentEntries, leadStages, listings, teams, tenants, users } from './schema.js';

export const DEMO_PASSWORD = 'ChangeMe-2026!';

export async function seed({ reset = false, quiet = false } = {}) {
  process.env.JOBS_ENABLED = 'false';
  await runMigrations();
  const { AppModule } = await import('../app.module.js');
  const { LeadsService } = await import('../modules/leads/leads.service.js');
  const { DealsService } = await import('../modules/deals/deals.service.js');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: quiet ? false : ['error', 'warn'] });
  const db = app.get<Db>(DB);
  const log = (...a: unknown[]) => !quiet && console.log(...a);

  try {
    const [existing] = await db.select().from(tenants).where(eq(tenants.slug, 'demo'));
    if (existing && !reset) {
      log('Demo brokerage already exists (use --reset to recreate).');
      return;
    }
    if (existing) await db.delete(tenants).where(eq(tenants.id, existing.id));

    const [tenant] = await db
      .insert(tenants)
      .values({
        // ONEA's public name, lines and office address come from oneaproperties.com.
        // Phone, email, WhatsApp and the RERA ORN are placeholders until ONEA confirms them.
        name: 'ONEA Properties',
        slug: 'demo',
        profile: {
          tagline: 'The Art Of The Right Move.',
          descriptor: 'Dubai Real Estate Advisory',
          promise: 'Above Expectations, Beyond Transactions.',
          phone: '+971 4 000 0000',
          email: 'hello@example.com',
          address: 'Bay Square Building 1, Level 8, Office 804, Business Bay, Dubai',
          whatsapp: '+971 50 000 0000',
          reraOrn: '',
        },
      })
      .returning();
    const tenantId = tenant.id;

    await db.insert(leadStages).values(DEFAULT_STAGES.map((s, i) => ({ tenantId, name: s.name, category: s.category, position: i, isDefault: i === 0 || s.category !== 'open' })));

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const mk = (name: string, email: string, role: (typeof users.$inferInsert)['role'], extra: Partial<typeof users.$inferInsert> = {}) => ({
      tenantId, name, email, role, passwordHash, slug: slugify(name), phone: '+971 50 000 00' + String(Math.floor(Math.random() * 90) + 10), ...extra,
    });

    const [owner, admin, tlMarina, tlDowntown, coordinator, marketing] = await db
      .insert(users)
      .values([
        mk('Omar Haddad', 'owner@demo.test', 'owner'),
        mk('Aisha Rahman', 'admin@demo.test', 'admin'),
        mk('Daniel Costa', 'tl.marina@demo.test', 'team_leader', { brn: 'BRN-10021', publicProfile: true, languages: ['English', 'Portuguese'] }),
        mk('Priya Nair', 'tl.downtown@demo.test', 'team_leader', { brn: 'BRN-10022', publicProfile: true, languages: ['English', 'Hindi', 'Malayalam'] }),
        mk('Lena Fischer', 'listings@demo.test', 'listing_coordinator'),
        mk('Yousef Saleh', 'marketing@demo.test', 'marketing'),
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
        mk('Sara Khalil', 'sara@demo.test', 'agent', { teamId: marina.id, brn: 'BRN-20031', publicProfile: true, languages: ['English', 'Arabic'] }),
        mk('James Whitaker', 'james@demo.test', 'agent', { teamId: marina.id, brn: 'BRN-20032', publicProfile: true, languages: ['English'] }),
        mk('Mei Lin', 'mei@demo.test', 'agent', { teamId: marina.id, brn: 'BRN-20033', publicProfile: true, languages: ['English', 'Mandarin'] }),
        mk('Rahul Menon', 'rahul@demo.test', 'agent', { teamId: downtown.id, brn: 'BRN-20034', publicProfile: true, languages: ['English', 'Hindi'] }),
        mk('Fatima Zahra', 'fatima@demo.test', 'agent', { teamId: downtown.id, brn: 'BRN-20035', publicProfile: true, languages: ['English', 'Arabic', 'French'] }),
        mk('Ivan Petrov', 'ivan@demo.test', 'agent', { teamId: downtown.id, brn: 'BRN-20036', publicProfile: true, languages: ['English', 'Russian'] }),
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
        images: [0, 2, 4, 1].map((k) => `/placeholder/${((i + k) % 6) + 1}.svg`),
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
        L(6, 'Canal-facing office, fitted', 'rent', 'office', 190_000, 0, 1_400, 'business-bay', fatima.id, 'published'),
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
      { tenantId, type: 'banner', slug: 'home-hero', title: 'The Art Of The Right Move.', excerpt: 'Dubai real estate advisory for buying, selling, renting and off-plan.', status: 'published', publishedAt: now, data: { cta: 'Find a property', href: '/buy' } },
      {
        tenantId, type: 'page', slug: 'about', title: 'About ONEA', status: 'published', publishedAt: now,
        excerpt: 'Dubai real estate advisory: honest advice, the client first, full transparency, selective by design.',
        // ONEA's website doesn't publish its founding story, founders or figures. These lines stay
        // marked as placeholders until ONEA supplies the real text.
        body: '[Placeholder: ONEA to supply] When and why ONEA was founded, and by whom.\n\n## How we work\nWe advise first and sell second. Every move starts with a consultation, becomes a clear strategy, and is closed through to registration with the Dubai Land Department.\n\n## What we believe\nHonest advice. The client first. Full transparency. Selective by design.\n\n## Our team\n[Placeholder: ONEA to confirm] The number of advisors and the languages they speak.',
        data: { placeholders: ['founding', 'founders', 'figures'] },
      },
      { tenantId, type: 'blog', slug: 'buying-in-dubai-first-steps', title: 'Buying in Dubai: the first five steps', excerpt: 'From mortgage pre-approval to the transfer day, what happens and when.', body: '## 1. Get pre-approved\nKnow your budget before you view.\n\n## 2. Pick your areas\nCommute, schools and service charges matter more than the view.\n\n## 3. View and offer\nYour agent drafts the offer and the Form F.\n\n## 4. Deposit and NOC\nA 10% deposit is usual; the developer issues the NOC.\n\n## 5. Transfer\nAt the trustee office, with the DLD fee paid.', status: 'published', publishedAt: now, authorId: marketing.id },
      { tenantId, type: 'area_guide', slug: 'dubai-marina', title: 'Living in Dubai Marina', excerpt: 'Waterfront towers, the tram, and the beach a short walk away.', body: 'Dubai Marina suits people who want to walk to the water, cafés and the beach.\n\nExpect busier weekends and higher rents along the promenade.', status: 'published', publishedAt: now, data: { areaSlug: 'dubai-marina' } },
      { tenantId, type: 'area_guide', slug: 'dubai-hills-estate', title: 'Living in Dubai Hills Estate', excerpt: 'Parks, schools and family villas close to the city.', body: 'A green, planned community with a large park, a mall and well-rated schools.', status: 'published', publishedAt: now, data: { areaSlug: 'dubai-hills-estate' } },
      {
        tenantId, type: 'project', slug: 'example-canal-residences', title: 'Canal Residences', status: 'published', publishedAt: now, coverImage: '/placeholder/3.svg',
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
          images: ['/placeholder/3.svg', '/placeholder/5.svg', '/placeholder/1.svg'],
          floorPlans: ['/placeholder/floor-plan.svg'],
          amenities: ['Infinity pool', 'Gym', 'Kids’ play area', 'Canal walk'],
        },
      },
      {
        tenantId, type: 'project', slug: 'example-hills-villas', title: 'Hillside Villas', status: 'published', publishedAt: now, coverImage: '/placeholder/6.svg',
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
          images: ['/placeholder/6.svg', '/placeholder/2.svg'],
        },
      },
      { tenantId, type: 'testimonial', slug: 'chloe', title: 'Chloe M.', body: 'Sara found us a flat within a week and handled everything with the landlord.', status: 'published', publishedAt: now },
      { tenantId, type: 'faq', slug: 'fees', title: 'What fees should I expect when renting?', body: 'Usually a 5% agency fee, a security deposit of 5% (unfurnished) and Ejari registration.', status: 'published', publishedAt: now },
    ]);

    log('\nSeeded brokerage "demo". Sign in to the admin panel with brokerage "demo" and:');
    for (const u of [owner, admin, tlMarina, tlDowntown, coordinator, marketing, sara]) log(`  ${u.role.padEnd(20)} ${u.email}`);
    log(`  password for all:    ${DEMO_PASSWORD}\n`);
  } finally {
    await app.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed({ reset: process.argv.includes('--reset') }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
