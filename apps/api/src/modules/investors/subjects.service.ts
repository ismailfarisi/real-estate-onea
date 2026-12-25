import { Injectable } from '@nestjs/common';
import { annualRent, daysSince, FIGURE_MAX_AGE_DAYS, type Lang, MARKET_MIN_SAMPLE, median, type Sourced, type Subject } from '@re/shared';
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { InjectDb, type Db } from '../../database/database.module.js';
import { areas, contentEntries, inventorySources, listings, marketEvents, marketFigures, units } from '../../database/schema.js';
import { TranslationsService } from '../translations/translations.service.js';

type FigureRow = typeof marketFigures.$inferSelect;
interface ProjectData { developer?: string; handover?: string; areaSlug?: string; startingPrice?: number; paymentPlan?: { label: string; percent: number; milestone?: string }[]; unitTypes?: { type: string; bedrooms?: number; sizeFrom?: number; priceFrom?: number }[] }

/** The day in Dubai, as 2027-05-03. */
export const dayOf = (at: Date | string) => new Date(new Date(at).getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
const plain = (v: string | null | undefined) => (v ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

const bedsText = (n: number | null, lang: Lang) => {
  if (n === null) return '';
  if (lang === 'ar') return n === 0 ? 'استوديو' : n === 1 ? 'غرفة نوم واحدة' : n === 2 ? 'غرفتا نوم' : `${n} غرف نوم`;
  return n === 0 ? 'studio' : `${n} bedroom`;
};

/**
 * Homes seen as investments, with every figure's source and date: live listings for sale and units in
 * approved, recent price lists. Rents and price levels come from the brokerage's own live listings, or
 * from figures the team typed in with their source. Nothing here is estimated by a model.
 */
@Injectable()
export class SubjectsService {
  constructor(@InjectDb() private readonly db: Db, private readonly translations: TranslationsService) {}

  /** `only` limits it to these ids; without it, everything that is for sale now. */
  async load(tenantId: string, o: { only?: { listings?: string[]; units?: string[]; projects?: string[] }; lang?: Lang; now?: Date } = {}): Promise<Subject[]> {
    const now = o.now ?? new Date();
    const lang = o.lang ?? 'en';
    const today = dayOf(now);
    const [live, unitRows, projectRows, areaRows, typed, events] = await Promise.all([
      this.db.select().from(listings).where(and(eq(listings.tenantId, tenantId), eq(listings.status, 'published'), isNotNull(listings.price))),
      this.db.select({ u: units, s: inventorySources }).from(units).innerJoin(inventorySources, eq(units.sourceId, inventorySources.id)).where(and(eq(units.tenantId, tenantId), eq(units.state, 'available'), isNotNull(units.price))),
      this.db.select().from(contentEntries).where(and(eq(contentEntries.tenantId, tenantId), eq(contentEntries.type, 'project'))),
      this.db.select({ id: areas.id, slug: areas.slug, name: areas.name }).from(areas).where(eq(areas.tenantId, tenantId)),
      this.db.select().from(marketFigures).where(eq(marketFigures.tenantId, tenantId)),
      this.db.select().from(marketEvents).where(and(eq(marketEvents.tenantId, tenantId), inArray(marketEvents.kind, ['unit_new', 'unit_price', 'listing_new', 'listing_price']))).orderBy(asc(marketEvents.at)).limit(20_000),
    ]);
    const names = lang === 'en' ? null : { areas: await this.translations.areaNames(tenantId, lang), listings: await this.translations.forRows(tenantId, lang, 'listing', live), projects: await this.translations.forRows(tenantId, lang, 'content', projectRows) };
    const area = (id: string | null) => areaRows.find((a) => a.id === id) ?? null;
    const areaName = (a: { slug: string; name: string } | null) => (a ? (names?.areas.get(a.slug) ?? a.name) : null);
    const project = (id: string | null) => projectRows.find((p) => p.id === id) ?? null;
    const projectTitle = (p: (typeof projectRows)[number]) => names?.projects.get(p.id)?.fields.title ?? p.title;
    const fromProject = (p: (typeof projectRows)[number] | null) => {
      const d = (p?.data ?? {}) as ProjectData;
      const from = p ? { source: `Project page: ${p.title}`, asOf: dayOf(p.updatedAt) } : null;
      return {
        handover: from && d.handover ? { text: d.handover, ...from } : null,
        paymentPlan: from && d.paymentPlan?.length ? { text: d.paymentPlan.map((s) => `${s.percent}%${s.milestone ? ` ${s.milestone.replace(/^(?:On|In|At|During|Every|Quarterly|Monthly)\b/, (w) => w.toLowerCase())}` : ''}`).join(', '), ...from } : null,
      };
    };
    const first = (key: 'unitId' | 'listingId', id: string): Sourced | null => {
      const e = events.find((x) => x[key] === id && (x.kind.endsWith('_new') ? x.after : x.before));
      if (!e) return null;
      const price = Number(e.kind.endsWith('_new') ? e.after : e.before);
      return price > 0 ? { value: price, source: e.source, asOf: dayOf(e.at) } : null;
    };

    const rentOf = (at: { areaId: string | null; projectId: string | null; building: string | null; type: string | null; bedrooms: number | null }): Sourced | null => {
      const near = pick(typed, 'rent', at, now);
      if (near && (near.projectId || near.building)) return sourced(near);
      if (at.areaId && at.type) {
        const same = live.filter((l) => l.purpose === 'rent' && l.areaId === at.areaId && l.propertyType === at.type && l.bedrooms === at.bedrooms).map((l) => annualRent(Number(l.price), l.rentFrequency));
        const mid = same.length >= MARKET_MIN_SAMPLE ? median(same) : null;
        if (mid !== null) return { value: Math.round(mid), source: `Middle asking rent of ${same.length} similar homes on our site`, asOf: today };
      }
      return near ? sourced(near) : null;
    };
    const areaPsfOf = (at: { areaId: string | null; projectId: string | null; building: string | null; type: string | null; bedrooms: number | null }, purpose: string, self?: string): Sourced | null => {
      const same = live.filter((l) => l.purpose === purpose && l.areaId === at.areaId && at.areaId && l.propertyType === at.type && l.id !== self && l.sizeSqft).map((l) => Number(l.price) / l.sizeSqft!);
      if (same.length >= MARKET_MIN_SAMPLE) return { value: Math.round(same.reduce((a, b) => a + b, 0) / same.length), source: `Average of ${same.length} similar homes for sale on our site`, asOf: today };
      const t = pick(typed, 'sale_psf', at, now);
      return t ? sourced(t) : null;
    };
    const serviceOf = (at: Parameters<typeof rentOf>[0]) => {
      const t = pick(typed, 'service_charge', at, now);
      return t ? sourced(t) : null;
    };

    const out: Subject[] = [];
    const owned = new Set<string>();
    for (const { u } of unitRows) if (u.listingId) owned.add(u.id);
    const want = o.only;
    for (const l of live) {
      if (l.purpose === 'rent' || (want && !want.listings?.includes(l.id))) continue;
      const a = area(l.areaId);
      const joined = unitRows.find((x) => x.u.listingId === l.id);
      const p = project(joined?.s.projectId ?? null);
      const at = { areaId: l.areaId, projectId: p?.id ?? null, building: l.building, type: l.propertyType, bedrooms: l.bedrooms };
      const page = fromProject(p);
      const asOf = dayOf(l.checkedAt ?? l.approvedAt ?? l.updatedAt);
      out.push({
        kind: 'listing', id: l.id, title: names?.listings.get(l.id)?.fields.title ?? l.title, reference: l.reference, path: `/properties/${l.slug}`, areaSlug: a?.slug ?? null, areaName: areaName(a), type: l.propertyType, bedrooms: l.bedrooms, sizeSqft: l.sizeSqft, offPlan: l.purpose === 'off_plan',
        price: { value: Number(l.price), source: `Our listing ${l.reference}`, asOf }, rent: rentOf(at), areaPsf: areaPsfOf(at, l.purpose, l.id), service: serviceOf(at),
        handover: l.handoverDate ? { text: l.handoverDate, source: `Our listing ${l.reference}`, asOf } : page.handover, paymentPlan: page.paymentPlan, firstPrice: first('listingId', l.id),
      });
    }
    for (const { u, s } of unitRows) {
      if (want ? !want.units?.includes(u.id) : owned.has(u.id)) continue;
      if (daysSince(u.confirmedAt, now) >= s.staleAfterDays) continue;
      const p = project(s.projectId);
      const slug = (p?.data as ProjectData | undefined)?.areaSlug;
      const a = area(s.areaId) ?? areaRows.find((x) => x.slug === slug) ?? null;
      const at = { areaId: a?.id ?? null, projectId: p?.id ?? null, building: u.building ?? s.name, type: u.type, bedrooms: u.bedrooms };
      const place = p ? projectTitle(p) : s.name;
      const floor = u.floor ? (lang === 'ar' ? `الطابق ${u.floor}` : `floor ${u.floor}`) : '';
      out.push({
        kind: 'unit', id: u.id, title: [place, bedsText(u.bedrooms, lang), floor].filter(Boolean).join(lang === 'ar' ? '، ' : ', '), reference: `${lang === 'ar' ? 'وحدة' : 'Unit'} ${u.code}`, path: p?.status === 'published' ? `/projects/${p.slug}` : null,
        areaSlug: a?.slug ?? null, areaName: areaName(a), type: u.type, bedrooms: u.bedrooms, sizeSqft: u.sizeSqft, offPlan: true,
        price: { value: Number(u.price), source: `From the developer, ${s.developer ?? s.name}`, asOf: dayOf(u.confirmedAt) }, rent: rentOf(at), areaPsf: areaPsfOf(at, 'off_plan'), service: serviceOf(at), ...fromProject(p), firstPrice: first('unitId', u.id),
      });
    }
    // A launch: one entry for each unit type on its page, or one for the project when it lists none.
    for (const p of want?.projects?.length ? projectRows : []) {
      if (!want!.projects!.includes(p.id) || p.status !== 'published') continue;
      const d = p.data as ProjectData;
      const a = areaRows.find((x) => x.slug === d.areaSlug) ?? null;
      const types = d.unitTypes?.filter((t) => t.priceFrom) ?? [];
      for (const t of types.length ? types : d.startingPrice ? [{ type: null, bedrooms: undefined, sizeFrom: undefined, priceFrom: d.startingPrice }] : []) {
        const at = { areaId: a?.id ?? null, projectId: p.id, building: p.title, type: t.type, bedrooms: t.bedrooms ?? null };
        out.push({
          kind: 'project', id: p.id, title: [projectTitle(p), bedsText(t.bedrooms ?? null, lang)].filter(Boolean).join(lang === 'ar' ? '، ' : ', '), reference: lang === 'ar' ? 'مشروع جديد' : 'New project', path: `/projects/${p.slug}`,
          areaSlug: a?.slug ?? null, areaName: areaName(a), type: t.type, bedrooms: t.bedrooms ?? null, sizeSqft: t.sizeFrom ?? null, offPlan: true,
          price: { value: t.priceFrom!, source: `Project page: ${p.title}`, asOf: dayOf(p.updatedAt) }, rent: rentOf(at), areaPsf: areaPsfOf(at, 'off_plan'), service: serviceOf(at), ...fromProject(p),
        });
      }
    }
    return out;
  }
}

const sourced = (f: FigureRow): Sourced => ({ value: Number(f.value), source: f.source, asOf: f.asOf });

/** The closest typed-in figure: this project or building first, then the area; the newest of those that match. */
function pick(all: FigureRow[], kind: FigureRow['kind'], at: { areaId: string | null; projectId: string | null; building: string | null; type: string | null; bedrooms: number | null }, now: Date): FigureRow | null {
  const fits = all.filter((f) => {
    if (f.kind !== kind || daysSince(`${f.asOf}T00:00:00Z`, now) > FIGURE_MAX_AGE_DAYS) return false;
    if (f.projectId ? f.projectId !== at.projectId : f.building ? plain(f.building) !== plain(at.building) || (f.areaId !== null && f.areaId !== at.areaId) : f.areaId !== at.areaId) return false;
    if (f.propertyType && f.propertyType !== at.type) return false;
    if (f.bedrooms !== null && f.bedrooms !== at.bedrooms) return false;
    // A rent for "any bedrooms" would be wrong for most of them.
    return !(kind === 'rent' && f.bedrooms === null && at.bedrooms !== null);
  });
  const rank = (f: FigureRow) => (f.projectId ? 4 : f.building ? 3 : 0) + (f.propertyType ? 1 : 0) + (f.bedrooms !== null ? 1 : 0);
  return fits.sort((a, b) => rank(b) - rank(a) || (a.asOf < b.asOf ? 1 : -1))[0] ?? null;
}
