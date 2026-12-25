import { createHash } from 'node:crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DEFAULT_LANG, LANGS, resolveBranding, TRANSLATABLE, type Branding, type Lang, type TranslatableEntity, type TranslationStatus } from '@re/shared';
import { and, asc, desc, eq, inArray, type SQL } from 'drizzle-orm';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { areas, contentEntries, listings, tenants, translations, users } from '../../database/schema.js';

type Fields = Record<string, string>;
export interface TranslatedText {
  /** Only the fields whose English hasn't changed since. */
  fields: Fields;
  status: TranslationStatus;
}

/** A short fingerprint of the English a field was translated from. */
export const fingerprint = (text: string) => createHash('sha1').update(text.trim()).digest('hex').slice(0, 16);

/** The English text of one item, keyed the way TRANSLATABLE names its fields. Empty fields are left out. */
export function englishOf(entity: TranslatableEntity, row: Record<string, unknown>): Fields {
  const from = (o: unknown, k: string) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined);
  const raw: Record<string, unknown> =
    entity === 'tenant' ? { ...(row.profile as object), name: row.name, notice: from(row.branding, 'notice') }
    : entity === 'content' ? { ...row, seoTitle: from(row.seo, 'title'), seoDescription: from(row.seo, 'description'), developer: from(row.data, 'developer'), location: from(row.data, 'location'), handover: from(row.data, 'handover') }
    : row;
  const out: Fields = {};
  for (const k of Object.keys(TRANSLATABLE[entity].fields)) if (typeof raw[k] === 'string' && (raw[k] as string).trim()) out[k] = raw[k] as string;
  return out;
}

/** The translated fields that still match their English. */
export function current(t: { fields: Fields; source: Fields }, english: Fields): Fields {
  return Object.fromEntries(Object.entries(t.fields).filter(([k, v]) => v && english[k] !== undefined && t.source[k] === fingerprint(english[k])));
}

export type TranslationState = 'missing' | 'machine' | 'checked' | 'outdated';

/** Text in the website's other languages: what the admin panel edits and the website reads. */
@Injectable()
export class TranslationsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  // ─── The website ──────────────────────────────────────────────────────────

  /** Translations of these rows of one kind, by id. Nothing for English. */
  async forRows(tenantId: string, lang: Lang | undefined, entity: TranslatableEntity, rows: (Record<string, unknown> & { id: string })[]): Promise<Map<string, TranslatedText>> {
    const out = new Map<string, TranslatedText>();
    if (!lang || lang === DEFAULT_LANG || !rows.length) return out;
    const found = await this.db
      .select()
      .from(translations)
      .where(and(eq(translations.tenantId, tenantId), eq(translations.entity, entity), eq(translations.lang, lang), inArray(translations.entityId, rows.map((r) => r.id))));
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const t of found) {
      const fields = current(t, englishOf(entity, byId.get(t.entityId)!));
      if (Object.keys(fields).length) out.set(t.entityId, { fields, status: t.status });
    }
    return out;
  }

  /** Area names in this language, by the area's address. */
  async areaNames(tenantId: string, lang: Lang | undefined): Promise<Map<string, string>> {
    if (!lang || lang === DEFAULT_LANG) return new Map();
    const rows = await this.db.select({ id: areas.id, name: areas.name, slug: areas.slug }).from(areas).where(eq(areas.tenantId, tenantId));
    const t = await this.forRows(tenantId, lang, 'area', rows);
    return new Map(rows.flatMap((r) => (t.get(r.id)?.fields.name ? [[r.slug, t.get(r.id)!.fields.name] as const] : [])));
  }

  // ─── The admin panel ──────────────────────────────────────────────────────

  /** The items of one kind with how far each is translated, newest first. Only what visitors can see. */
  async list(tenantId: string, lang: Lang, entity: TranslatableEntity, state: TranslationState | undefined, page: { limit: number; offset: number }) {
    const all = await this.rows(tenantId, entity);
    const ts = new Map((await this.db.select().from(translations).where(and(eq(translations.tenantId, tenantId), eq(translations.entity, entity), eq(translations.lang, lang)))).map((t) => [t.entityId, t]));
    const items = all.map((r) => {
      const english = englishOf(entity, r);
      return { id: r.id, type: (r.type as string | undefined) ?? null, title: english.title ?? english.name ?? '', state: stateOf(ts.get(r.id), english) };
    });
    const counts: Record<TranslationState, number> = { missing: 0, machine: 0, checked: 0, outdated: 0 };
    for (const i of items) counts[i.state]++;
    const wanted = state ? items.filter((i) => i.state === state) : items;
    return { items: wanted.slice(page.offset, page.offset + page.limit), total: wanted.length, counts };
  }

  async get(tenantId: string, lang: Lang, entity: TranslatableEntity, id: string) {
    const row = await this.row(tenantId, entity, id);
    const english = englishOf(entity, row);
    const [t] = await this.db
      .select({ fields: translations.fields, source: translations.source, status: translations.status, checkedAt: translations.checkedAt, updatedAt: translations.updatedAt, checkedBy: users.name })
      .from(translations)
      .leftJoin(users, eq(translations.checkedById, users.id))
      .where(this.key(tenantId, lang, entity, id));
    return {
      entity, id, lang, english,
      fields: t?.fields ?? {},
      /** Fields whose English changed after they were translated. */
      outdated: t ? Object.keys(t.fields).filter((k) => english[k] !== undefined && t.source[k] !== fingerprint(english[k])) : [],
      state: stateOf(t, english),
      checkedAt: t?.checkedAt ?? null,
      checkedBy: t?.checkedBy ?? null,
      updatedAt: t?.updatedAt ?? null,
    };
  }

  /** Saves an item's text in a language. checked: the person saving speaks it and has read it. */
  async save(actor: Actor, lang: Lang, entity: TranslatableEntity, id: string, fields: Fields, checked: boolean) {
    const row = await this.row(actor.tenantId, entity, id);
    await this.write(this.db, actor.tenantId, lang, entity, id, englishOf(entity, row), fields, checked ? { byId: actor.id } : null);
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: checked ? 'translation.checked' : 'translation.saved', entity, entityId: id, data: { lang } });
    return this.get(actor.tenantId, lang, entity, id);
  }

  async remove(actor: Actor, lang: Lang, entity: TranslatableEntity, id: string) {
    const gone = await this.db.delete(translations).where(this.key(actor.tenantId, lang, entity, id)).returning({ id: translations.id });
    if (!gone.length) throw new NotFoundException();
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'translation.deleted', entity, entityId: id, data: { lang } });
    return { ok: true };
  }

  /** Writes a translation, dropping empty fields. */
  private async write(db: DbOrTx, tenantId: string, lang: Lang, entity: TranslatableEntity, id: string, english: Fields, given: Fields, checked: { byId: string } | null) {
    const limits = TRANSLATABLE[entity].fields as Record<string, number>;
    const problems: { field: string; messages: string[] }[] = [];
    const fields: Fields = {};
    for (const [k, v] of Object.entries(given)) {
      if (!(k in limits)) problems.push({ field: k, messages: [`${k} can't be translated here`] });
      else if (typeof v !== 'string') problems.push({ field: k, messages: [`${k} must be text`] });
      else if (v.length > limits[k]) problems.push({ field: k, messages: [`Keep this under ${limits[k].toLocaleString('en-US')} characters`] });
      else if (v.trim() && english[k] === undefined) problems.push({ field: k, messages: ['There is no English text here to translate. Add that first'] });
      else if (v.trim()) fields[k] = v.trim();
    }
    if (problems.length) throw new BadRequestException({ message: problems.flatMap((p) => p.messages), errors: problems });
    if (!Object.keys(fields).length) throw new BadRequestException(`Write the ${LANGS[lang].name} for at least one field`);
    const values = {
      fields,
      source: Object.fromEntries(Object.keys(fields).map((k) => [k, fingerprint(english[k])])),
      status: (checked ? 'checked' : 'machine') as TranslationStatus,
      checkedById: checked?.byId ?? null,
      checkedAt: checked ? new Date() : null,
    };
    await db
      .insert(translations)
      .values({ tenantId, entity, entityId: id, lang, ...values })
      .onConflictDoUpdate({ target: [translations.tenantId, translations.entity, translations.entityId, translations.lang], set: { ...values, updatedAt: new Date() } });
  }

  /** Writes a translation, not checked by anyone, for every item of one kind. Used by the demo data. */
  async fillDemo(tenantId: string, lang: Lang, entity: TranslatableEntity, translate: (english: Fields) => Fields) {
    for (const row of await this.rows(tenantId, entity)) {
      const english = englishOf(entity, row);
      const fields = translate(english);
      if (Object.keys(fields).length) await this.write(this.db, tenantId, lang, entity, row.id, english, fields, null);
    }
  }

  /** The languages this brokerage's website is shown in, besides English. */
  async languages(tenantId: string): Promise<Lang[]> {
    const [t] = await this.db.select({ branding: tenants.branding }).from(tenants).where(eq(tenants.id, tenantId));
    return resolveBranding(t?.branding as Branding).languages;
  }

  private key(tenantId: string, lang: Lang, entity: TranslatableEntity, id: string): SQL {
    return and(eq(translations.tenantId, tenantId), eq(translations.entity, entity), eq(translations.entityId, id), eq(translations.lang, lang))!;
  }

  private async row(tenantId: string, entity: TranslatableEntity, id: string) {
    const [r] = await this.rows(tenantId, entity, id);
    if (!r) throw new NotFoundException();
    return r;
  }

  private async rows(tenantId: string, entity: TranslatableEntity, id?: string): Promise<(Record<string, unknown> & { id: string })[]> {
    if (entity === 'tenant') return this.db.select({ id: tenants.id, name: tenants.name, profile: tenants.profile, branding: tenants.branding }).from(tenants).where(and(eq(tenants.id, tenantId), id ? eq(tenants.id, id) : undefined));
    if (entity === 'area') return this.db.select({ id: areas.id, name: areas.name }).from(areas).where(and(eq(areas.tenantId, tenantId), id ? eq(areas.id, id) : undefined)).orderBy(asc(areas.name));
    if (entity === 'agent') {
      return this.db.select({ id: users.id, name: users.name, bio: users.bio }).from(users)
        .where(and(eq(users.tenantId, tenantId), eq(users.publicProfile, true), eq(users.status, 'active'), id ? eq(users.id, id) : undefined)).orderBy(asc(users.name));
    }
    if (entity === 'listing') {
      return this.db.select({ id: listings.id, title: listings.title, description: listings.description, community: listings.community, building: listings.building }).from(listings)
        .where(and(eq(listings.tenantId, tenantId), id ? eq(listings.id, id) : eq(listings.status, 'published'))).orderBy(desc(listings.approvedAt), asc(listings.id));
    }
    return this.db.select({ id: contentEntries.id, type: contentEntries.type, title: contentEntries.title, excerpt: contentEntries.excerpt, body: contentEntries.body, seo: contentEntries.seo, data: contentEntries.data }).from(contentEntries)
      .where(and(eq(contentEntries.tenantId, tenantId), id ? eq(contentEntries.id, id) : eq(contentEntries.status, 'published'))).orderBy(asc(contentEntries.type), asc(contentEntries.position), asc(contentEntries.title));
  }
}

function stateOf(t: { fields: Fields; source: Fields; status: TranslationStatus } | undefined, english: Fields): TranslationState {
  if (!t || !Object.keys(t.fields).length) return 'missing';
  const kept = Object.keys(current(t, english)).length;
  const lost = Object.keys(t.fields).some((k) => english[k] !== undefined && t.source[k] !== fingerprint(english[k]));
  return !kept || lost ? 'outdated' : t.status;
}

/** Removes an item's translations along with it. */
export const dropTranslations = (db: DbOrTx, tenantId: string, entity: TranslatableEntity, id: string) =>
  db.delete(translations).where(and(eq(translations.tenantId, tenantId), eq(translations.entity, entity), eq(translations.entityId, id)));
