import { Controller, Get, Header, NotFoundException, Param } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { Public } from '../../common/decorators.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { areas, listings, tenants, users } from '../../database/schema.js';

type Portal = 'property-finder' | 'bayut' | 'dubizzle';
const PORTAL_FLAG: Record<Portal, 'propertyFinder' | 'bayut' | 'dubizzle'> = { 'property-finder': 'propertyFinder', bayut: 'bayut', dubizzle: 'dubizzle' };

/**
 * XML feeds the portals pull on a schedule. Only approved (published) listings that are
 * switched on for that portal go out. The field layout follows each portal's common XML
 * structure; check it against the brokerage's current portal spec before going live.
 */
@Controller('feeds')
export class SyndicationController {
  constructor(@InjectDb() private readonly db: Db) {}

  @Public()
  @Get(':tenant/:portal.xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=900')
  async feed(@Param('tenant') tenantSlug: string, @Param('portal') portal: Portal) {
    const flag = PORTAL_FLAG[portal];
    if (!flag) throw new NotFoundException('Unknown portal');
    const [tenant] = await this.db.select().from(tenants).where(eq(tenants.slug, tenantSlug));
    if (!tenant) throw new NotFoundException();
    const rows = await this.db
      .select({ l: listings, agent: { name: users.name, email: users.email, phone: users.phone, brn: users.brn, photoUrl: users.photoUrl }, area: areas.name })
      .from(listings)
      .innerJoin(users, eq(listings.agentId, users.id))
      .leftJoin(areas, eq(listings.areaId, areas.id))
      .where(and(eq(listings.tenantId, tenant.id), eq(listings.status, 'published'), sql`(${listings.portals} ->> ${flag})::boolean is true`));
    return portal === 'property-finder' ? propertyFinderXml(rows) : bayutDubizzleXml(rows, portal);
  }
}

type Row = { l: typeof listings.$inferSelect; agent: { name: string; email: string; phone: string | null; brn: string | null; photoUrl: string | null }; area: string | null };

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
const tag = (name: string, v: unknown) => (v === null || v === undefined || v === '' ? '' : `<${name}>${esc(v)}</${name}>`);
const cdata = (name: string, v: unknown) => (v ? `<${name}><![CDATA[${String(v).replace(/]]>/g, ']]]]><![CDATA[>')}]]></${name}>` : '');

export function propertyFinderXml(rows: Row[]) {
  const items = rows
    .map(({ l, agent, area }) =>
      [
        `<property last_update="${esc(l.updatedAt.toISOString())}">`,
        tag('reference_number', l.reference),
        tag('permit_number', l.permitNumber),
        tag('offering_type', l.purpose === 'rent' ? 'RR' : 'RS'),
        tag('property_type', l.propertyType),
        tag('price', l.price),
        l.purpose === 'rent' ? tag('rental_period', l.rentFrequency ?? 'yearly') : '',
        tag('city', 'Dubai'),
        tag('community', area ?? l.community),
        tag('sub_community', l.community),
        tag('property_name', l.building),
        cdata('title_en', l.title),
        cdata('description_en', l.description),
        tag('size', l.sizeSqft),
        tag('bedroom', l.bedrooms === 0 ? 'studio' : l.bedrooms),
        tag('bathroom', l.bathrooms),
        tag('furnished', l.furnished),
        tag('completion_status', l.completionStatus === 'off_plan' || l.purpose === 'off_plan' ? 'off_plan' : 'completed'),
        tag('developer', l.developer),
        l.amenities.length ? tag('private_amenities', l.amenities.join(',')) : '',
        l.images.length ? `<photo>${l.images.map((u) => `<url>${esc(u)}</url>`).join('')}</photo>` : '',
        tag('video_tour_url', l.videoUrl),
        tag('view360', l.tourUrl),
        '<agent>',
        tag('name', agent.name),
        tag('email', agent.email),
        tag('phone', agent.phone),
        tag('license_no', agent.brn),
        tag('photo', agent.photoUrl),
        '</agent>',
        '</property>',
      ].join(''),
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<list last_update="${new Date().toISOString()}" listing_count="${rows.length}">\n${items}\n</list>\n`;
}

export function bayutDubizzleXml(rows: Row[], portal: string) {
  const items = rows
    .map(({ l, agent, area }) =>
      [
        '<Property>',
        tag('Property_Ref_No', l.reference),
        tag('Permit_Number', l.permitNumber),
        tag('Property_Status', 'live'),
        tag('Property_purpose', l.purpose === 'rent' ? 'Rent' : 'Buy'),
        tag('Property_Type', l.propertyType),
        tag('Price', l.price),
        l.purpose === 'rent' ? tag('Rent_Frequency', l.rentFrequency ?? 'Yearly') : '',
        tag('City', 'Dubai'),
        tag('Locality', area ?? l.community),
        tag('Sub_Locality', l.community),
        tag('Tower_Name', l.building),
        cdata('Property_Title', l.title),
        cdata('Property_Description', l.description),
        tag('Property_Size', l.sizeSqft),
        tag('Property_Size_Unit', 'SQFT'),
        tag('Bedrooms', l.bedrooms === 0 ? -1 : l.bedrooms),
        tag('Bathrooms', l.bathrooms),
        tag('Off_plan', l.purpose === 'off_plan' ? 'Yes' : 'No'),
        tag('Furnished', l.furnished),
        l.images.length ? `<Images>${l.images.map((u) => `<Image>${esc(u)}</Image>`).join('')}</Images>` : '',
        tag('Listing_Agent', agent.name),
        tag('Listing_Agent_Email', agent.email),
        tag('Listing_Agent_Phone', agent.phone),
        tag('Last_Updated', l.updatedAt.toISOString()),
        portal === 'dubizzle' ? tag('Portals', 'dubizzle') : tag('Portals', 'Bayut'),
        '</Property>',
      ].join(''),
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Properties>\n${items}\n</Properties>\n`;
}
