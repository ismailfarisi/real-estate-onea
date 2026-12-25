import { BadRequestException, ForbiddenException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { daysSince, diffUnits, duplicateListings, formatDay, MAX_UNIT_ROWS, readPriceList, scopeFor, unitKey, type KnownUnit, type PropertyType, type UnitRow, type UnitState } from '@re/shared';
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { decryptSecret, encryptSecret } from '../../common/secrets.js';
import { contains } from '../../common/search.js';
import { page } from '../../common/util.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { areas, contentEntries, inventoryBatches, inventoryChanges, inventorySources, listings, marketEvents, units, users } from '../../database/schema.js';
import { ListingsService } from '../listings/listings.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { StepsService, type StepRow } from '../steps/steps.service.js';
import type { SourceDto, UnitQuery } from './inventory.dto.js';
import { net, providerOf } from './providers.js';

type Source = typeof inventorySources.$inferSelect;
type Unit = typeof units.$inferSelect;
type Batch = typeof inventoryBatches.$inferSelect;
type Change = typeof inventoryChanges.$inferSelect;

const HOUR = 3_600_000;
const NUDGE_AFTER = 24 * HOUR;
/** Prices nobody looked at for a week are too old to approve; the developer's next list is asked for instead. */
export const EXPIRES_AFTER = 7 * 24 * HOUR;

export const toRow = (u: Unit): KnownUnit => ({
  id: u.id, code: u.code, state: u.state,
  ...(u.building ? { building: u.building } : {}), ...(u.type ? { type: u.type as PropertyType } : {}), ...(u.bedrooms !== null ? { bedrooms: u.bedrooms } : {}),
  ...(u.sizeSqft !== null ? { sizeSqft: u.sizeSqft } : {}), ...(u.price !== null ? { price: Number(u.price) } : {}), ...(u.floor ? { floor: u.floor } : {}), ...(u.view ? { view: u.view } : {}),
});

/**
 * Developers' units. A price list, uploaded or read from a feed, is compared with the units on record;
 * the differences wait for a person who may approve listings, and only then change anything.
 */
@Injectable()
export class InventoryService implements OnModuleInit {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly steps: StepsService,
    private readonly listingsService: ListingsService,
  ) {}

  onModuleInit() {
    this.steps.register('import.nudge', (s) => this.nudge(s));
    this.steps.register('import.expire', (s, now) => this.expire(s, now));
    this.steps.register('inventory.fetch', (s, now) => this.fetchStep(s, now));
    this.steps.register('listing.stale', (s, now) => this.staleStep(s, now));
  }

  /** Uploading and reviewing covers every agent's units, so it needs the whole brokerage's listings. */
  assertKeeper(actor: Actor) {
    if (scopeFor(actor.role, 'listings.update') !== 'all') throw new ForbiddenException('Price lists are handled by the listings team');
  }

  // ─── Sources ────────────────────────────────────────────────────────────

  async sources(actor: Actor) {
    const [rows, stats, waiting] = await Promise.all([
      this.db
        .select({ s: inventorySources, project: contentEntries.title, projectSlug: contentEntries.slug, area: areas.name })
        .from(inventorySources).leftJoin(contentEntries, eq(inventorySources.projectId, contentEntries.id)).leftJoin(areas, eq(inventorySources.areaId, areas.id))
        .where(eq(inventorySources.tenantId, actor.tenantId)).orderBy(asc(inventorySources.name)),
      this.db
        .select({ sourceId: units.sourceId, state: units.state, n: count(), from: sql<string | null>`min(${units.price})`, confirmedAt: sql<string | null>`min(${units.confirmedAt})` })
        .from(units).where(eq(units.tenantId, actor.tenantId)).groupBy(units.sourceId, units.state),
      this.db.select({ sourceId: inventoryBatches.sourceId, id: inventoryBatches.id }).from(inventoryBatches).where(and(eq(inventoryBatches.tenantId, actor.tenantId), eq(inventoryBatches.state, 'waiting'))),
    ]);
    return rows.map(({ s, project, projectSlug, area }) => {
      const mine = stats.filter((x) => x.sourceId === s.id);
      const open = mine.find((x) => x.state === 'available');
      return {
        ...this.sourceView(s), project, projectSlug, area,
        units: Object.fromEntries(mine.map((x) => [x.state, x.n])), priceFrom: open?.from ? Number(open.from) : null, oldestCheck: open?.confirmedAt ?? null,
        waitingBatchId: waiting.find((w) => w.sourceId === s.id)?.id ?? null,
      };
    });
  }

  projects(actor: Actor) {
    return this.db.select({ id: contentEntries.id, slug: contentEntries.slug, title: contentEntries.title }).from(contentEntries).where(and(eq(contentEntries.tenantId, actor.tenantId), eq(contentEntries.type, 'project'))).orderBy(asc(contentEntries.title));
  }

  private sourceView({ feedToken, ...s }: Source) {
    return { ...s, hasToken: !!feedToken };
  }

  async saveSource(actor: Actor, dto: SourceDto, id?: string) {
    const old = id ? await this.source(this.db, actor.tenantId, id) : undefined;
    if (dto.projectId) {
      const [p] = await this.db.select({ id: contentEntries.id }).from(contentEntries).where(and(eq(contentEntries.id, dto.projectId), eq(contentEntries.tenantId, actor.tenantId), eq(contentEntries.type, 'project')));
      if (!p) throw new BadRequestException('Pick one of your project pages');
    }
    if (dto.areaId) {
      const [a] = await this.db.select({ id: areas.id }).from(areas).where(and(eq(areas.id, dto.areaId), eq(areas.tenantId, actor.tenantId)));
      if (!a) throw new BadRequestException('Pick one of your areas');
    }
    const { feedToken, ...rest } = dto;
    const provider = dto.provider ?? old?.provider ?? 'upload';
    const feedUrl = dto.feedUrl ?? old?.feedUrl;
    if (provider !== 'upload' && !feedUrl) throw new BadRequestException('A feed needs its address');
    if (!old && !dto.name) throw new BadRequestException('Give it a name');
    const values = {
      ...rest,
      // A key belongs to the address it was given for, so a new address needs it again.
      ...(feedToken ? { feedToken: encryptSecret(feedToken) } : old && dto.feedUrl && dto.feedUrl !== old.feedUrl ? { feedToken: null } : {}),
      updatedAt: new Date(),
    };
    const row = await this.db.transaction(async (tx) => {
      const [s] = old
        ? await tx.update(inventorySources).set(values).where(eq(inventorySources.id, old.id)).returning()
        : await tx.insert(inventorySources).values({ ...values, name: dto.name!, tenantId: actor.tenantId }).returning();
      await this.schedule(tx, s, new Date(Date.now() + (old ? s.everyHours * HOUR : 0)));
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: old ? 'inventory.source_updated' : 'inventory.source_created', entity: 'inventory_source', entityId: s.id, data: { name: s.name, fields: Object.keys(dto).filter((k) => k !== 'feedToken') } }, tx);
      return s;
    });
    await this.steps.wake('inventory_source', row.id);
    return this.sourceView(row);
  }

  private async source(db: DbOrTx, tenantId: string, id: string, lock = false): Promise<Source> {
    const q = db.select().from(inventorySources).where(and(eq(inventorySources.id, id), eq(inventorySources.tenantId, tenantId)));
    const [s] = await (lock ? q.for('update') : q);
    if (!s) throw new NotFoundException('Price list source not found');
    return s;
  }

  // ─── Price lists ────────────────────────────────────────────────────────

  /** Reads a list and puts what it would change up for approval. */
  async upload(actor: Actor, sourceId: string, list: { table: string[][]; fileName?: string }) {
    this.assertKeeper(actor);
    return this.receive(actor.tenantId, sourceId, list.table, { fileName: list.fileName, by: actor.id });
  }

  /** Reads the feed now, for someone who asks. */
  async check(actor: Actor, sourceId: string) {
    this.assertKeeper(actor);
    const s = await this.source(this.db, actor.tenantId, sourceId);
    if (s.provider === 'upload') throw new BadRequestException('This source has no feed. Upload its price list instead');
    return this.readFeed(s, actor.id);
  }

  private async readFeed(s: Source, by: string | null, now = new Date()) {
    const provider = providerOf(s.provider);
    if (!provider || !s.feedUrl) throw new BadRequestException('This feed isn’t set up');
    try {
      const table = await provider.fetchTable({ feedUrl: s.feedUrl, token: decryptSecret(s.feedToken) }, net.current);
      return await this.receive(s.tenantId, s.id, table, { by, now });
    } catch (e) {
      const message = e instanceof BadRequestException ? e.message : 'The feed couldn’t be read';
      await this.db.update(inventorySources).set({ lastError: message.slice(0, 300) }).where(eq(inventorySources.id, s.id));
      throw e;
    }
  }

  async receive(tenantId: string, sourceId: string, table: string[][], o: { fileName?: string; by: string | null; now?: Date }) {
    const now = o.now ?? new Date();
    const clean = table.map((r) => r.slice(0, 60).map((c) => String(c ?? '').slice(0, 500)));
    const list = readPriceList(clean);
    if (!list.rows.length) throw new BadRequestException(list.problems[0]?.text ?? 'No units found in that list');
    if (list.rows.length > MAX_UNIT_ROWS) throw new BadRequestException(`That list has ${list.rows.length} units. The most is ${MAX_UNIT_ROWS}`);
    const batch = await this.db.transaction(async (tx) => {
      const s = await this.source(tx, tenantId, sourceId, true);
      const known = (await tx.select().from(units).where(eq(units.sourceId, s.id))).map(toRow);
      // Rows we couldn't read may be units still for sale, so nothing is taken off the market on such a list's silence about them.
      const unread = new Set(list.problems.flatMap((p) => /Unit ([^:]+?)(?::| is in)/.exec(p.text)?.[1] ?? []).map((c) => unitKey(c)));
      const diff = diffUnits(known, list.rows, s.fullList);
      const changes = diff.changes.filter((c) => c.kind !== 'missing' || !unread.has(unitKey(c.code)));
      const fingerprint = createHash('sha256').update(JSON.stringify(changes)).digest('hex');
      const [last] = await tx.select().from(inventoryBatches).where(eq(inventoryBatches.sourceId, s.id)).orderBy(desc(inventoryBatches.createdAt)).limit(1);
      await tx.update(inventorySources).set({ checkedAt: now, lastError: null }).where(eq(inventorySources.id, s.id));
      // Units the list repeats exactly as we have them need no decision: they are simply confirmed again.
      await this.confirm(tx, diff.same, now);
      // A feed says the same thing every time it's read: don't ask twice while it waits or after a no.
      if (!o.by && last && last.fingerprint === fingerprint && (last.state === 'waiting' || last.state === 'rejected')) return last;
      const waiting = await tx.update(inventoryBatches).set({ state: 'replaced', decidedAt: now }).where(and(eq(inventoryBatches.sourceId, s.id), eq(inventoryBatches.state, 'waiting'))).returning({ id: inventoryBatches.id });
      for (const w of waiting) await this.steps.cancel(tx, 'inventory_batch', w.id);
      const changed = new Set(changes.map((c) => c.unitId));
      const [b] = await tx.insert(inventoryBatches).values({
        tenantId, sourceId: s.id, state: changes.length ? 'waiting' : 'unchanged', fileName: o.fileName?.slice(0, 200) ?? null, rowCount: list.rows.length, problems: list.problems.slice(0, 200), columns: list.columns,
        seenUnits: changes.filter((c) => c.unitId && c.kind !== 'missing' && changed.has(c.unitId)).map((c) => c.unitId!), fingerprint, createdById: o.by, createdAt: now,
      }).returning();
      for (let i = 0; i < changes.length; i += 500) {
        await tx.insert(inventoryChanges).values(changes.slice(i, i + 500).map((c) => ({ batchId: b.id, unitId: c.unitId ?? null, kind: c.kind, code: c.code, building: c.building ?? null, before: c.before ?? null, after: c.after, warning: c.warning?.slice(0, 300) ?? null })));
      }
      if (changes.length) {
        const warnings = changes.filter((c) => c.warning).length;
        await this.tellApprovers(tx, tenantId, o.by, { title: `Approve the ${s.name} price list`, body: `${changes.length === 1 ? '1 change' : `${changes.length} changes`}${warnings ? `, ${warnings} to look at twice` : ''}. Nothing changes until someone approves it.`, link: `/inventory/lists/${b.id}`, key: `import:${b.id}:new` });
        await this.steps.add(tx, { tenantId, kind: 'import.nudge', entity: 'inventory_batch', entityId: b.id, key: `import:${b.id}:nudge`, runAt: new Date(now.getTime() + NUDGE_AFTER) });
        await this.steps.add(tx, { tenantId, kind: 'import.expire', entity: 'inventory_batch', entityId: b.id, key: `import:${b.id}:expire`, runAt: new Date(now.getTime() + EXPIRES_AFTER) });
      }
      await this.audit.record({ tenantId, actorId: o.by, action: 'inventory.list_read', entity: 'inventory_batch', entityId: b.id, data: { source: s.name, units: list.rows.length, changes: changes.length, problems: list.problems.length } }, tx);
      return b;
    });
    await this.steps.wake('inventory_batch', batch.id);
    return { id: batch.id, state: batch.state, units: list.rows.length, confirmed: true, problems: list.problems.length };
  }

  private async confirm(tx: DbOrTx, ids: string[], at: Date) {
    for (let i = 0; i < ids.length; i += 1000) {
      const some = ids.slice(i, i + 1000);
      const rows = await tx.update(units).set({ confirmedAt: sql`greatest(${units.confirmedAt}, ${at.toISOString()}::timestamptz)` }).where(inArray(units.id, some)).returning({ listingId: units.listingId, state: units.state });
      const live = rows.filter((r) => r.listingId && r.state === 'available').map((r) => r.listingId!);
      if (live.length) await tx.update(listings).set({ checkedAt: at }).where(inArray(listings.id, live));
    }
  }

  private async tellApprovers(tx: DbOrTx, tenantId: string, except: string | null, m: { title: string; body: string; link: string; key: string }) {
    const people = await this.notifications.managers(tx, tenantId);
    // The person who uploaded it knows, unless they are the only one who can approve.
    const to = people.length > 1 ? people.filter((id) => id !== except) : people;
    for (const userId of to) await this.notifications.tell(tx, { tenantId, userId, kind: 'import_waiting', title: m.title, body: m.body, link: m.link, dedupeKey: `${m.key}:${userId}` });
  }

  async batches(actor: Actor, q: { sourceId?: string }) {
    this.assertKeeper(actor);
    const rows = await this.db
      .select({ b: inventoryBatches, source: inventorySources.name, by: users.name, changes: sql<number>`(select count(*)::int from ${inventoryChanges} where ${inventoryChanges.batchId} = ${inventoryBatches.id})`, applied: sql<number>`(select count(*)::int from ${inventoryChanges} where ${inventoryChanges.batchId} = ${inventoryBatches.id} and ${inventoryChanges.state} = 'applied')` })
      .from(inventoryBatches).innerJoin(inventorySources, eq(inventoryBatches.sourceId, inventorySources.id)).leftJoin(users, eq(inventoryBatches.createdById, users.id))
      .where(and(eq(inventoryBatches.tenantId, actor.tenantId), q.sourceId ? eq(inventoryBatches.sourceId, q.sourceId) : undefined))
      .orderBy(desc(inventoryBatches.createdAt)).limit(50);
    return rows.map(({ b, ...r }) => ({ id: b.id, state: b.state, fileName: b.fileName, rowCount: b.rowCount, problems: b.problems.length, createdAt: b.createdAt, decidedAt: b.decidedAt, sourceId: b.sourceId, ...r }));
  }

  async batch(actor: Actor, id: string) {
    this.assertKeeper(actor);
    const b = await this.loadBatch(this.db, actor.tenantId, id);
    const [s, changes, people] = await Promise.all([
      this.source(this.db, actor.tenantId, b.sourceId),
      this.db.select({ c: inventoryChanges, listingId: units.listingId, unit: units }).from(inventoryChanges).leftJoin(units, eq(inventoryChanges.unitId, units.id)).where(eq(inventoryChanges.batchId, id)).orderBy(sql`${inventoryChanges.warning} is null`, asc(inventoryChanges.kind), asc(inventoryChanges.code)),
      this.db.select({ id: users.id, name: users.name }).from(users).where(and(eq(users.tenantId, actor.tenantId), inArray(users.id, [b.createdById, b.decidedById].filter((x): x is string => !!x).concat('00000000-0000-0000-0000-000000000000')))),
    ]);
    const name = (x: string | null) => people.find((p) => p.id === x)?.name ?? null;
    const { seenUnits: _s, fingerprint: _f, ...rest } = b;
    return { ...rest, source: this.sourceView(s), createdBy: name(b.createdById), decidedBy: name(b.decidedById), expiresAt: new Date(b.createdAt.getTime() + EXPIRES_AFTER), changes: changes.map(({ c, listingId, unit }) => ({ ...c, listingId, unit: unit ? { type: unit.type, bedrooms: unit.bedrooms, sizeSqft: unit.sizeSqft } : null })) };
  }

  private async loadBatch(db: DbOrTx, tenantId: string, id: string, lock = false): Promise<Batch> {
    const q = db.select().from(inventoryBatches).where(and(eq(inventoryBatches.id, id), eq(inventoryBatches.tenantId, tenantId)));
    const [b] = await (lock ? q.for('update') : q);
    if (!b) throw new NotFoundException('Price list not found');
    return b;
  }

  /** A person's yes, to everything or to the lines they ticked, or their no. */
  async decide(actor: Actor, id: string, d: { approve: boolean; changes?: string[] }, now = new Date()) {
    const out = await this.db.transaction(async (tx) => {
      const b = await this.loadBatch(tx, actor.tenantId, id, true);
      if (b.state !== 'waiting') throw new BadRequestException(b.state === 'replaced' ? 'A newer price list has come in since. Look at that one instead' : b.state === 'expired' ? 'These prices waited too long. Upload the developer’s latest list' : 'Someone has already decided this one');
      await this.steps.cancel(tx, 'inventory_batch', id);
      const s = await this.source(tx, actor.tenantId, b.sourceId, true);
      const changes = await tx.select().from(inventoryChanges).where(eq(inventoryChanges.batchId, id)).orderBy(asc(inventoryChanges.code));
      if (!d.approve) {
        await tx.update(inventoryChanges).set({ state: 'skipped' }).where(eq(inventoryChanges.batchId, id));
        await tx.update(inventoryBatches).set({ state: 'rejected', decidedById: actor.id, decidedAt: now }).where(eq(inventoryBatches.id, id));
        await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'inventory.list_rejected', entity: 'inventory_batch', entityId: id, data: { source: s.name } }, tx);
        return { applied: 0, skipped: changes.length, conflicts: 0 };
      }
      const wanted = d.changes ? new Set(d.changes) : null;
      if (wanted && ![...wanted].every((x) => changes.some((c) => c.id === x))) throw new BadRequestException('One of those lines isn’t in this price list');
      const chosen = changes.filter((c) => !wanted || wanted.has(c.id));
      if (!chosen.length) throw new BadRequestException('Tick at least one change, or turn the list down');
      const by = new Map<string, Unit>();
      if (chosen.some((c) => c.unitId)) for (const u of await tx.select().from(units).where(eq(units.sourceId, s.id)).for('update')) by.set(u.id, u);
      const label = `${s.developer ?? s.name} price list, ${formatDay(b.createdAt)}`.slice(0, 200);
      let conflicts = 0;
      const done: string[] = [];
      for (const c of chosen) {
        const ok = c.kind === 'new' ? await this.addUnit(tx, s, c, b.createdAt, label) : await this.changeUnit(tx, actor, s, by.get(c.unitId!), c, label, now);
        if (ok) done.push(c.id);
        else conflicts++;
        if (!ok) await tx.update(inventoryChanges).set({ state: 'conflict' }).where(eq(inventoryChanges.id, c.id));
      }
      if (done.length) await tx.update(inventoryChanges).set({ state: 'applied' }).where(inArray(inventoryChanges.id, done));
      await tx.update(inventoryChanges).set({ state: 'skipped' }).where(and(eq(inventoryChanges.batchId, id), eq(inventoryChanges.state, 'waiting')));
      // A unit is confirmed by the list only when everything the list said about it was taken.
      const left = new Set(changes.filter((c) => !done.includes(c.id)).map((c) => c.unitId));
      await this.confirm(tx, b.seenUnits.filter((u) => !left.has(u)), b.createdAt);
      await tx.update(inventoryBatches).set({ state: 'applied', decidedById: actor.id, decidedAt: now }).where(eq(inventoryBatches.id, id));
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'inventory.list_approved', entity: 'inventory_batch', entityId: id, data: { source: s.name, applied: done.length, skipped: changes.length - done.length - conflicts, conflicts } }, tx);
      return { applied: done.length, skipped: changes.length - done.length - conflicts, conflicts };
    });
    await this.steps.wake('inventory_batch', id);
    return out;
  }

  private async addUnit(tx: DbOrTx, s: Source, c: Change, at: Date, label: string) {
    const a = c.after as UnitRow;
    const [u] = await tx.insert(units).values({
      tenantId: s.tenantId, sourceId: s.id, code: a.code, key: unitKey(a.code, a.building), building: a.building, type: a.type, bedrooms: a.bedrooms, sizeSqft: a.sizeSqft, price: a.price?.toString(), floor: a.floor, view: a.view, state: a.state, confirmedAt: at,
    }).onConflictDoNothing({ target: [units.sourceId, units.key] }).returning();
    if (!u) return false;
    if (a.state === 'available') await tx.insert(marketEvents).values({ tenantId: s.tenantId, kind: 'unit_new', unitId: u.id, projectId: s.projectId, after: a.price?.toString() ?? null, source: label, at });
    return true;
  }

  /** Makes one change, unless the unit has moved on since the list was read. */
  private async changeUnit(tx: DbOrTx, actor: Actor, s: Source, u: Unit | undefined, c: Change, label: string, now: Date) {
    if (!u) return false;
    const row = toRow(u) as unknown as Record<string, unknown>;
    const before = (c.before ?? {}) as Record<string, unknown>;
    if (Object.keys(c.after).some((k) => (row[k] ?? null) !== (before[k] ?? null))) return false;
    const a = c.after;
    const { price, ...rest } = a;
    const [next] = await tx.update(units).set({ ...rest, ...(price !== undefined ? { price: price.toString() } : {}), updatedAt: now }).where(eq(units.id, u.id)).returning();
    Object.assign(u, next);
    await this.follow(tx, actor, next, a, label, s.projectId, { price: before.price as number | undefined, state: before.state as UnitState | undefined }, now);
    return true;
  }

  /** The history of a unit, and our own listing of it, follow its price and state. */
  private async follow(tx: DbOrTx, actor: Actor, u: Unit, a: Partial<UnitRow>, label: string, projectId: string | null, before: { price?: number; state?: UnitState }, now: Date) {
    if (a.price !== undefined) await tx.insert(marketEvents).values({ tenantId: u.tenantId, kind: 'unit_price', unitId: u.id, projectId, before: before.price?.toString() ?? null, after: a.price.toString(), source: label, at: now });
    if (a.state !== undefined) await tx.insert(marketEvents).values({ tenantId: u.tenantId, kind: 'unit_state', unitId: u.id, projectId, before: before.state ?? null, after: a.state, source: label, at: now });
    if (!u.listingId) return;
    const [l] = await tx.select({ id: listings.id, status: listings.status, price: listings.price }).from(listings).where(eq(listings.id, u.listingId));
    if (!l) return;
    if (a.price !== undefined && Number(l.price) !== a.price) {
      await tx.update(listings).set({ price: a.price.toString(), updatedAt: now }).where(eq(listings.id, l.id));
      await this.audit.record({ tenantId: u.tenantId, actorId: actor.id, action: 'listing.updated', entity: 'listing', entityId: l.id, data: { fields: ['price'], from: `unit ${u.code}` } }, tx);
    }
    if (a.state !== undefined && a.state !== 'available' && l.status === 'published') {
      await tx.update(listings).set({ status: 'archived', updatedAt: now }).where(eq(listings.id, l.id));
      await this.audit.record({ tenantId: u.tenantId, actorId: actor.id, action: 'listing.archived', entity: 'listing', entityId: l.id, data: { from: 'published', reason: `unit ${u.code} is ${a.state.replace('_', ' ')}` } }, tx);
    }
  }

  // ─── Units ──────────────────────────────────────────────────────────────

  async units(actor: Actor, q: UnitQuery) {
    const { limit, offset, page: p, pageSize } = page(q);
    const where: (SQL | undefined)[] = [
      eq(units.tenantId, actor.tenantId), q.sourceId ? eq(units.sourceId, q.sourceId) : undefined, q.state ? eq(units.state, q.state) : undefined,
      q.bedrooms !== undefined ? eq(units.bedrooms, q.bedrooms) : undefined, q.priceMax ? sql`${units.price} <= ${q.priceMax}` : undefined,
      q.q ? or(ilike(units.code, contains(q.q)), ilike(units.building, contains(q.q)), ilike(units.view, contains(q.q))) : undefined,
    ];
    const [rows, [{ total }]] = await Promise.all([
      this.db.select({ u: units, source: inventorySources.name, staleAfterDays: inventorySources.staleAfterDays }).from(units).innerJoin(inventorySources, eq(units.sourceId, inventorySources.id)).where(and(...where)).orderBy(asc(inventorySources.name), asc(units.building), asc(units.code)).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(units).where(and(...where)),
    ]);
    const now = new Date();
    return { items: rows.map(({ u, source, staleAfterDays }) => ({ ...this.unitView(u), source, stale: daysSince(u.confirmedAt, now) >= staleAfterDays })), total, page: p, pageSize };
  }

  private unitView({ key: _k, tenantId: _t, ...u }: Unit) {
    return { ...u, price: u.price === null ? null : Number(u.price) };
  }

  async unit(actor: Actor, id: string) {
    const u = await this.loadUnit(this.db, actor.tenantId, id);
    const [s, history] = await Promise.all([
      this.source(this.db, actor.tenantId, u.sourceId),
      this.db.select({ kind: marketEvents.kind, before: marketEvents.before, after: marketEvents.after, source: marketEvents.source, at: marketEvents.at }).from(marketEvents).where(eq(marketEvents.unitId, id)).orderBy(desc(marketEvents.at)).limit(50),
    ]);
    return { ...this.unitView(u), source: this.sourceView(s), stale: daysSince(u.confirmedAt) >= s.staleAfterDays, history };
  }

  private async loadUnit(db: DbOrTx, tenantId: string, id: string, lock = false) {
    const q = db.select().from(units).where(and(eq(units.id, id), eq(units.tenantId, tenantId)));
    const [u] = await (lock ? q.for('update') : q);
    if (!u) throw new NotFoundException('Unit not found');
    return u;
  }

  /** A price or state someone has from the developer directly, between two lists. */
  async setUnit(actor: Actor, id: string, dto: { price?: number; state?: UnitState }, now = new Date()) {
    await this.db.transaction(async (tx) => {
      const u = await this.loadUnit(tx, actor.tenantId, id, true);
      const s = await this.source(tx, actor.tenantId, u.sourceId);
      const a: Partial<UnitRow> = { ...(dto.price !== undefined && dto.price !== Number(u.price) ? { price: dto.price } : {}), ...(dto.state && dto.state !== u.state ? { state: dto.state } : {}) };
      const [next] = await tx.update(units).set({ ...(a.state ? { state: a.state } : {}), ...(a.price !== undefined ? { price: a.price.toString() } : {}), confirmedAt: now, updatedAt: now }).where(eq(units.id, id)).returning();
      if (next.state === 'available' && next.price === null) throw new BadRequestException('A unit for sale needs a price');
      await this.follow(tx, actor, next, a, `Checked with the developer by ${actor.name ?? 'our team'}, ${formatDay(now)}`, s.projectId, { price: u.price === null ? undefined : Number(u.price), state: u.state }, now);
      if (next.listingId && next.state === 'available') await tx.update(listings).set({ checkedAt: now }).where(eq(listings.id, next.listingId));
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'inventory.unit_updated', entity: 'unit', entityId: id, data: { unit: u.code, ...a } }, tx);
    });
    return this.unit(actor, id);
  }

  /** A draft listing with the unit's details, joined to it. It still goes through the usual approval. */
  async listUnit(actor: Actor, id: string, agentId?: string) {
    const u = await this.loadUnit(this.db, actor.tenantId, id);
    if (u.listingId) throw new BadRequestException('This unit already has a listing');
    if (u.state !== 'available' || u.price === null) throw new BadRequestException('Only a unit that is for sale, with a price, can be listed');
    const s = await this.source(this.db, actor.tenantId, u.sourceId);
    const [p] = s.projectId ? await this.db.select({ title: contentEntries.title, data: contentEntries.data }).from(contentEntries).where(eq(contentEntries.id, s.projectId)) : [];
    const d = (p?.data ?? {}) as { handover?: string; location?: string; amenities?: string[]; floorPlans?: string[] };
    const where = p?.title ?? s.name;
    const beds = u.bedrooms === null ? '' : u.bedrooms === 0 ? 'Studio ' : `${u.bedrooms} bedroom `;
    const title = `${beds}${u.type ?? 'apartment'} at ${where}`;
    const row = await this.listingsService.create(actor, {
      title: title[0].toUpperCase() + title.slice(1), purpose: 'off_plan', propertyType: (u.type ?? 'apartment') as PropertyType, price: Number(u.price), agentId,
      ...(u.bedrooms !== null ? { bedrooms: u.bedrooms } : {}), ...(u.sizeSqft !== null ? { sizeSqft: u.sizeSqft } : {}), ...(s.areaId ? { areaId: s.areaId } : {}), ...(u.building ? { building: u.building } : {}),
      community: where.slice(0, 160), completionStatus: 'off_plan', ...(s.developer ? { developer: s.developer } : {}), ...(d.handover ? { handoverDate: d.handover } : {}), ...(d.amenities?.length ? { amenities: d.amenities } : {}), ...(d.floorPlans?.length ? { floorPlans: d.floorPlans } : {}),
    } as never);
    const [joined] = await this.db.update(units).set({ listingId: row.id }).where(and(eq(units.id, id), sql`${units.listingId} is null`)).returning({ id: units.id });
    if (!joined) throw new BadRequestException('Someone listed this unit a moment ago');
    return { id: row.id, reference: row.reference };
  }

  /** What the website and the assistant may say is available: shown sources, for sale, and confirmed recently enough. */
  async publicUnits(tenantId: string, projectIds: string[], now = new Date()) {
    if (!projectIds.length) return [];
    return this.db
      .select({ projectId: inventorySources.projectId, id: units.id, type: units.type, bedrooms: units.bedrooms, sizeSqft: units.sizeSqft, price: units.price, floor: units.floor, view: units.view, building: units.building, confirmedAt: units.confirmedAt })
      .from(units).innerJoin(inventorySources, eq(units.sourceId, inventorySources.id))
      .where(and(eq(units.tenantId, tenantId), inArray(inventorySources.projectId, projectIds), eq(inventorySources.showOnSite, true), eq(units.state, 'available'), isNotNull(units.price), sql`${units.confirmedAt} > ${now.toISOString()}::timestamptz - make_interval(days => ${inventorySources.staleAfterDays})`))
      .orderBy(asc(units.price), asc(units.id)).limit(2000);
  }

  // ─── Listing checks ─────────────────────────────────────────────────────

  async checks(actor: Actor, now = new Date()) {
    const filter = await this.access.filter(actor, 'listings.update');
    const [live, settings] = await Promise.all([
      this.db
        .select({ id: listings.id, reference: listings.reference, title: listings.title, purpose: listings.purpose, propertyType: listings.propertyType, price: listings.price, bedrooms: listings.bedrooms, sizeSqft: listings.sizeSqft, areaId: listings.areaId, building: listings.building, community: listings.community, permitNumber: listings.permitNumber, images: listings.images, status: listings.status, agentId: listings.agentId, agentName: users.name, checkedAt: sql<string>`coalesce(${listings.checkedAt}, ${listings.approvedAt}, ${listings.updatedAt})` })
        .from(listings).leftJoin(users, eq(listings.agentId, users.id))
        .where(and(eq(listings.tenantId, actor.tenantId), inArray(listings.status, ['published', 'pending_approval', 'draft']), this.access.where(filter, listings.agentId)))
        .orderBy(asc(sql`coalesce(${listings.checkedAt}, ${listings.approvedAt}, ${listings.updatedAt})`)).limit(5000),
      this.settings.get(actor.tenantId),
    ]);
    const view = (l: (typeof live)[number]) => ({ id: l.id, reference: l.reference, title: l.title, status: l.status, price: l.price === null ? null : Number(l.price), agentName: l.agentName, checkedAt: l.checkedAt, days: daysSince(l.checkedAt, now) });
    const by = new Map(live.map((l) => [l.id, l]));
    const { staleAfterDays, hideAfterDays } = settings.listings;
    const old = staleAfterDays ? live.filter((l) => l.status === 'published' && daysSince(l.checkedAt, now) >= staleAfterDays) : [];
    return {
      staleAfterDays, hideAfterDays,
      stale: old.map(view),
      duplicates: duplicateListings(live.map((l) => ({ ...l, price: l.price === null ? null : Number(l.price) }))).slice(0, 200).map((d) => ({ reasons: d.reasons, a: view(by.get(d.a)!), b: view(by.get(d.b)!) })),
    };
  }

  // ─── Timed work ─────────────────────────────────────────────────────────

  /** The next reading of a feed. Replaces any that was planned. */
  private async schedule(tx: DbOrTx, s: Source, at: Date) {
    await this.steps.cancel(tx, 'inventory_source', s.id, ['inventory.fetch']);
    if (s.active && s.provider !== 'upload') await this.steps.add(tx, { tenantId: s.tenantId, kind: 'inventory.fetch', entity: 'inventory_source', entityId: s.id, key: `fetch:${s.id}:${at.toISOString()}`, runAt: at });
  }

  private async fetchStep(step: StepRow, now: Date) {
    const [s] = await this.db.select().from(inventorySources).where(eq(inventorySources.id, step.entityId));
    if (!s || !s.active || s.provider === 'upload') return 'skipped: the feed is off';
    let said: string;
    try {
      const r = await this.readFeed(s, null, now);
      said = `${r.units} units, ${r.state}`;
    } catch (e) {
      // One bad reading isn't the end of the feed: what went wrong shows on the source, and it's read again next time.
      said = `not read: ${(e as Error).message}`;
      if (!s.lastError) await this.tellApprovers(this.db, s.tenantId, null, { title: `The ${s.name} feed can’t be read`, body: `${(e as Error).message.slice(0, 200)}. It is tried again every ${s.everyHours} hours; units nobody confirms stop showing as available.`, link: '/inventory', key: `feed:${s.id}:${now.toISOString().slice(0, 10)}` });
    }
    await this.db.transaction((tx) => this.schedule(tx, s, new Date(now.getTime() + s.everyHours * HOUR)));
    return said;
  }

  private async nudge(step: StepRow) {
    const [b] = await this.db.select({ state: inventoryBatches.state, name: inventorySources.name }).from(inventoryBatches).innerJoin(inventorySources, eq(inventoryBatches.sourceId, inventorySources.id)).where(eq(inventoryBatches.id, step.entityId));
    if (b?.state !== 'waiting') return `skipped: ${b?.state ?? 'gone'}`;
    await this.tellApprovers(this.db, step.tenantId, null, { title: `The ${b.name} price list still waits`, body: 'It came in a day ago. After a week its prices are too old to approve.', link: `/inventory/lists/${step.entityId}`, key: step.dedupeKey });
    return 'told the approvers';
  }

  private async expire(step: StepRow, now: Date) {
    const [b] = await this.db.update(inventoryBatches).set({ state: 'expired', decidedAt: now }).where(and(eq(inventoryBatches.id, step.entityId), eq(inventoryBatches.state, 'waiting'))).returning({ id: inventoryBatches.id });
    return b ? 'expired' : 'skipped: already decided';
  }

  /** Plans today's look at listings nobody has confirmed for a while, for brokerages that want it. Safe to call every minute. */
  async planDaily(tenantId: string, now = new Date()) {
    const { listings: l } = await this.settings.get(tenantId);
    if (!l.staleAfterDays) return;
    const day = new Date(now.getTime() + 4 * HOUR).toISOString().slice(0, 10);
    const added = await this.steps.add(this.db, { tenantId, kind: 'listing.stale', entity: 'tenant', entityId: tenantId, key: `stale:${day}`, runAt: new Date(`${day}T09:00:00+04:00`) });
    if (added) await this.steps.wake('tenant', tenantId);
  }

  private async staleStep(step: StepRow, now: Date) {
    const { listings: l } = await this.settings.get(step.tenantId);
    if (!l.staleAfterDays) return 'skipped: turned off';
    const seen = sql`coalesce(${listings.checkedAt}, ${listings.approvedAt}, ${listings.updatedAt})`;
    const rows = await this.db.select({ id: listings.id, reference: listings.reference, agentId: listings.agentId, at: sql<string>`${seen}` }).from(listings).where(and(eq(listings.tenantId, step.tenantId), eq(listings.status, 'published'), sql`${seen} <= ${new Date(now.getTime() - l.staleAfterDays * 24 * HOUR).toISOString()}::timestamptz`)).orderBy(asc(listings.reference));
    const hide = l.hideAfterDays ? rows.filter((r) => daysSince(r.at, now) >= l.staleAfterDays + l.hideAfterDays) : [];
    const day = step.dedupeKey.slice('stale:'.length);
    const week = Math.floor((Date.parse(day) / 86_400_000 + 3) / 7);
    await this.db.transaction(async (tx) => {
      for (const r of hide) {
        const [gone] = await tx.update(listings).set({ status: 'archived', updatedAt: now }).where(and(eq(listings.id, r.id), eq(listings.status, 'published'))).returning({ id: listings.id });
        if (gone) await this.audit.record({ tenantId: step.tenantId, actorId: null, action: 'listing.archived', entity: 'listing', entityId: r.id, data: { from: 'published', reason: 'nobody confirmed it was still available' } }, tx);
      }
      const agents = [...new Set(rows.map((r) => r.agentId))];
      for (const userId of agents) {
        const off = hide.filter((r) => r.agentId === userId);
        const ask = rows.filter((r) => r.agentId === userId && !off.includes(r));
        const some = (x: typeof rows) => `${x.slice(0, 5).map((r) => r.reference).join(', ')}${x.length > 5 ? ` and ${x.length - 5} more` : ''}`;
        if (off.length) await this.notifications.tell(tx, { tenantId: step.tenantId, userId, kind: 'listing_stale', title: off.length === 1 ? 'A listing came off the website' : `${off.length} listings came off the website`, body: `Nobody confirmed they were still available: ${some(off)}. Restore them as drafts if they are.`, link: '/inventory/checks', dedupeKey: `stale-off:${userId}:${day}` });
        // Once a week at most, however long the list is.
        if (ask.length) await this.notifications.tell(tx, { tenantId: step.tenantId, userId, kind: 'listing_stale', title: ask.length === 1 ? 'Is this listing still available?' : `Are these ${ask.length} listings still available?`, body: `Nobody has confirmed them for ${l.staleAfterDays} days: ${some(ask)}.`, link: '/inventory/checks', dedupeKey: `stale:${userId}:${week}` });
      }
    });
    return `${rows.length} to check, ${hide.length} taken off`;
  }
}
