import { type FitReason, handoverYear, type Needs } from '@re/shared';
import { and, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../database/database.module.js';
import { areas, listings } from '../../database/schema.js';

/** How far over budget a home can be and still be shown, marked as over. */
const STRETCH = 0.1;
/** Most homes scored for one request. */
const POOL = 400;

export interface Match {
  id: string; slug: string; reference: string; title: string; purpose: string; propertyType: string; price: number | null; rentFrequency: string | null;
  bedrooms: number | null; bathrooms: number | null; sizeSqft: number | null; areaName: string | null; areaSlug: string | null; community: string | null; building: string | null;
  completionStatus: string | null; handoverDate: string | null; amenities: string[]; agentId: string;
  /** Meets everything asked for. */
  exact: boolean;
  why: FitReason[];
  but: FitReason[];
}

/** The price as a year's cost for rents, so budgets compare like with like. */
const YEARLY = sql<string>`case when ${listings.purpose} = 'rent' then ${listings.price} * (case ${listings.rentFrequency} when 'monthly' then 12 when 'weekly' then 52 when 'daily' then 365 else 1 end) else ${listings.price} end`;

/** A budget from here up is for buying when they haven't said, and a year's rent below it. Dubai's rents and prices barely overlap. */
const BUYING_FROM = 400_000;

/**
 * Whether a budget is for buying or for a year's rent, when they haven't said. A home's rent is never
 * held against a price to buy, or every rent would look like a bargain. Null when they said, or gave no budget.
 */
export function budgetSide(n: Needs): 'buy' | 'rent' | null {
  const budget = n.budgetMax ?? n.budgetMin;
  if (n.purpose || !budget) return null;
  return budget >= BUYING_FROM || n.finance || n.use === 'invest' || n.readyBy ? 'buy' : 'rent';
}

export const matchColumns = {
  id: listings.id, slug: listings.slug, reference: listings.reference, title: listings.title, purpose: listings.purpose, propertyType: listings.propertyType, price: listings.price, rentFrequency: listings.rentFrequency,
  bedrooms: listings.bedrooms, bathrooms: listings.bathrooms, sizeSqft: listings.sizeSqft, areaName: areas.name, areaSlug: areas.slug, community: listings.community, building: listings.building,
  completionStatus: listings.completionStatus, handoverDate: listings.handoverDate, amenities: listings.amenities, agentId: listings.agentId, yearly: YEARLY.as('yearly'),
};

/**
 * Homes on the website right now that fit, best first, each with the reasons it does and what is
 * different. Worked out by code from the listings, so an AI model never decides what matches.
 * Homes that miss one wish (a little over budget, one bedroom fewer, another area) come after the
 * ones that meet them all, and say so. `assumed` says which side a budget was taken for when they
 * didn't say, so the reply can say it too.
 */
export async function matchHomes(db: Db, tenantId: string, n: Needs, opts: { limit?: number; exclude?: string[] } = {}): Promise<{ homes: Match[]; exactTotal: number; assumed: 'buy' | 'rent' | null }> {
  const guess = budgetSide(n);
  const first = await matchSide(db, tenantId, n, opts, guess);
  // Some rents are higher than that and some prices lower, so the other side is looked at when this one has nothing.
  if (!guess || first.homes.length || n.finance || n.use === 'invest' || n.readyBy) return { ...first, assumed: guess };
  const other = guess === 'buy' ? 'rent' : 'buy';
  const second = await matchSide(db, tenantId, n, opts, other);
  return second.homes.length ? { ...second, assumed: other } : { ...first, assumed: guess };
}

async function matchSide(db: Db, tenantId: string, n: Needs, opts: { limit?: number; exclude?: string[] }, side: 'buy' | 'rent' | null): Promise<{ homes: Match[]; exactTotal: number }> {
  const where: (SQL | undefined)[] = [eq(listings.tenantId, tenantId), eq(listings.status, 'published')];
  // Someone buying a home that is ready in a later year is looking at off-plan homes too.
  if (n.purpose) where.push(n.purpose === 'sale' && n.readyBy ? inArray(listings.purpose, ['sale', 'off_plan']) : eq(listings.purpose, n.purpose));
  else if (side === 'rent') where.push(eq(listings.purpose, 'rent'));
  else if (side === 'buy' || n.readyBy) where.push(ne(listings.purpose, 'rent'));
  if (n.types?.length) where.push(inArray(listings.propertyType, n.types));
  if (n.budgetMax) where.push(sql`${YEARLY} <= ${n.budgetMax * (1 + STRETCH)}`);
  if (n.budgetMin) where.push(sql`${YEARLY} >= ${n.budgetMin}`);
  if (n.minBeds !== undefined) where.push(sql`${listings.bedrooms} >= ${Math.max(0, n.minBeds - 1)}`);
  if (n.maxBeds !== undefined) where.push(sql`${listings.bedrooms} <= ${n.maxBeds + 1}`);
  const inArea = n.areas?.length ? sql`case when ${inArray(areas.slug, n.areas)} then 0 else 1 end,` : sql``;
  const rows = await db
    .select(matchColumns)
    .from(listings)
    .leftJoin(areas, eq(listings.areaId, areas.id))
    .where(and(...where))
    .orderBy(sql`${inArea} ${listings.featured} desc, ${listings.approvedAt} desc nulls last, ${listings.id}`)
    .limit(POOL);

  const scored = rows.filter((r) => !opts.exclude?.includes(r.id)).map((r) => {
    const why: FitReason[] = [];
    const but: FitReason[] = [];
    const cost = r.yearly === null ? null : Number(r.yearly);
    if (n.areas?.length) (r.areaSlug && n.areas.includes(r.areaSlug) ? why : but).push(r.areaSlug && n.areas.includes(r.areaSlug) ? { code: 'area', area: r.areaName! } : { code: 'other_area', area: r.areaName ?? r.community });
    if (n.minBeds !== undefined || n.maxBeds !== undefined) {
      const ok = r.bedrooms !== null && r.bedrooms >= (n.minBeds ?? 0) && r.bedrooms <= (n.maxBeds ?? 99);
      if (ok) why.push({ code: 'beds', beds: r.bedrooms! });
      else but.push({ code: 'other_beds', beds: r.bedrooms });
    }
    if (n.budgetMax && cost !== null) {
      if (cost <= n.budgetMax) why.push({ code: 'in_budget', under: Math.round(n.budgetMax - cost) });
      else but.push({ code: 'over_budget', over: Math.round(cost - n.budgetMax), percent: Math.round(((cost - n.budgetMax) / n.budgetMax) * 100) });
    }
    if (n.mustHave?.length) {
      const own = new Set(r.amenities.map((a) => a.toLowerCase().trim()));
      const got = n.mustHave.filter((a) => own.has(a.toLowerCase()));
      const not = n.mustHave.filter((a) => !own.has(a.toLowerCase()));
      if (got.length) why.push({ code: 'amenities', amenities: got });
      if (not.length) but.push({ code: 'missing_amenities', amenities: not });
    }
    const built = r.purpose !== 'off_plan' && r.completionStatus !== 'off_plan';
    if (built && (n.timing === 'now' || n.readyBy)) why.push({ code: 'ready' });
    else if (n.readyBy) {
      const year = handoverYear(r.handoverDate);
      if (!year) but.push({ code: 'no_handover' });
      else (year <= n.readyBy ? why : but).push({ code: year <= n.readyBy ? 'handover' : 'later_handover', handover: r.handoverDate! });
    }
    const cents = but.reduce((s, b) => s + (b.code === 'other_area' ? 3 : b.code === 'other_beds' || b.code === 'later_handover' ? 3 : b.code === 'over_budget' ? 1 + b.percent / 10 : 1), 0);
    const { yearly: _y, price, ...home } = r;
    return { ...home, price: price === null ? null : Number(price), exact: but.length === 0, why, but, misses: cents };
  });
  // A home that misses two big wishes (another area and another size) isn't worth showing.
  const near = scored.filter((s) => s.misses < 5).sort((a, b) => a.misses - b.misses);
  return { homes: near.slice(0, opts.limit ?? 3).map(({ misses: _m, ...m }) => m), exactTotal: scored.filter((s) => s.exact).length };
}
