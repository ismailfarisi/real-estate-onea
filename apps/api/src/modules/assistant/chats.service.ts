import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { type ChatAuthor, type ChatChannel, type ChatMessageState, type Lang, type LeadAttribution } from '@re/shared';
import { and, asc, count, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { page } from '../../common/util.js';
import { config } from '../../config.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { areas, conversationMessages, conversations, leads, listings, tenants, users } from '../../database/schema.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { TranslationsService } from '../translations/translations.service.js';
import { matchColumns, type Match } from './match.js';
import { reasonText } from './words.js';

export type Chat = typeof conversations.$inferSelect;
export type ChatMessage = typeof conversationMessages.$inferSelect;
export interface NewMessage {
  author: ChatAuthor;
  text: string;
  authorId?: string | null;
  state?: ChatMessageState;
  homes?: { id: string; price: string | null; why?: unknown[]; but?: unknown[] }[];
  choices?: string[];
  trace?: Record<string, unknown>;
  externalId?: string;
}

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
/** Whoever has the lead has the chat; before there is a lead, whoever it was handed to. */
const OWNER = sql<string | null>`coalesce(${leads.assignedAgentId}, ${conversations.assignedAgentId})`;

/** Stores chats and their messages, decides who may see them, and sends what is written on WhatsApp chats out. */
@Injectable()
export class ChatsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly outbox: OutboxService,
    private readonly translations: TranslationsService,
  ) {}

  /** Starts a chat. The token is the visitor's only key to it, and is given out once. */
  async open(o: { tenantId: string; channel: ChatChannel; language: Lang; listingId?: string | null; attribution?: LeadAttribution; externalId?: string; contact?: Chat['contact'] }) {
    const token = randomBytes(24).toString('base64url');
    const [chat] = await this.db
      .insert(conversations)
      .values({ tenantId: o.tenantId, channel: o.channel, language: o.language, listingId: o.listingId ?? null, attribution: o.attribution ?? {}, externalId: o.externalId ?? null, contact: o.contact ?? {}, tokenHash: hash(token) })
      .returning();
    return { chat, token };
  }

  async byToken(tenantId: string, token: string | undefined): Promise<Chat> {
    if (!token || !/^[A-Za-z0-9_-]{32}$/.test(token)) throw new NotFoundException('This chat has ended');
    const [chat] = await this.db.select().from(conversations).where(and(eq(conversations.tenantId, tenantId), eq(conversations.tokenHash, hash(token))));
    if (!chat) throw new NotFoundException('This chat has ended');
    return chat;
  }

  async byExternal(tenantId: string, channel: ChatChannel, externalId: string) {
    const [chat] = await this.db.select().from(conversations).where(and(eq(conversations.tenantId, tenantId), eq(conversations.channel, channel), eq(conversations.externalId, externalId)));
    return chat ?? null;
  }

  async load(tenantId: string, id: string, tx: DbOrTx = this.db): Promise<Chat> {
    const [chat] = await tx.select().from(conversations).where(and(eq(conversations.tenantId, tenantId), eq(conversations.id, id)));
    if (!chat) throw new NotFoundException('Chat not found');
    return chat;
  }

  async patch(id: string, set: Partial<typeof conversations.$inferInsert>, tx: DbOrTx = this.db): Promise<Chat> {
    const [chat] = await tx.update(conversations).set({ ...set, updatedAt: new Date() }).where(eq(conversations.id, id)).returning();
    return chat;
  }

  /** Writes a message. One that is sent on a WhatsApp chat also goes out there. Returns null for a repeat delivery. */
  async post(chat: Pick<Chat, 'id' | 'tenantId' | 'channel' | 'externalId' | 'leadId'>, m: NewMessage, tx: DbOrTx = this.db): Promise<ChatMessage | null> {
    const now = new Date();
    const state = m.state ?? 'sent';
    const [row] = await tx
      .insert(conversationMessages)
      .values({ tenantId: chat.tenantId, conversationId: chat.id, author: m.author, authorId: m.authorId ?? null, text: m.text, state, homes: m.homes ?? [], choices: m.choices ?? [], trace: m.trace ?? {}, externalId: m.externalId ?? null, sentAt: state === 'sent' ? now : null })
      .onConflictDoNothing()
      .returning();
    if (!row) return null;
    await tx.update(conversations).set({ lastMessageAt: now, updatedAt: now, ...(m.author === 'visitor' ? { lastVisitorAt: now } : {}) }).where(eq(conversations.id, chat.id));
    if (state === 'sent') await this.deliver(tx, chat, row);
    return row;
  }

  /** Sends a stored message out on the chat's own channel. The website shows it by itself. */
  async deliver(tx: DbOrTx, chat: Pick<Chat, 'id' | 'tenantId' | 'channel' | 'externalId' | 'leadId'>, m: ChatMessage) {
    if (chat.channel !== 'whatsapp' || !chat.externalId || !['assistant', 'staff'].includes(m.author)) return;
    const cards = m.homes.length ? await this.homes(chat.tenantId, m.homes, 'en') : [];
    const list = cards.map((h, i) => `${i + 1}. ${h.title}, ${h.reference}\n${config.siteUrl}/properties/${h.slug}`).join('\n');
    const choices = m.choices.map((c, i) => `${i + 1}. ${c}`).join('\n');
    await this.outbox.enqueue(tx, { tenantId: chat.tenantId, channel: 'whatsapp', dedupeKey: `whatsapp:${m.id}`, leadId: chat.leadId, payload: { to: chat.externalId, text: [m.text, list, choices].filter(Boolean).join('\n\n') } });
  }

  async messages(chatId: string, opts: { visitor?: boolean; after?: number; limit?: number } = {}): Promise<ChatMessage[]> {
    const rows = await this.db
      .select()
      .from(conversationMessages)
      .where(and(eq(conversationMessages.conversationId, chatId), opts.visitor ? and(eq(conversationMessages.state, 'sent'), inArray(conversationMessages.author, ['visitor', 'assistant', 'staff'])) : undefined, opts.after ? gt(conversationMessages.seq, opts.after) : undefined))
      .orderBy(desc(conversationMessages.seq))
      .limit(opts.limit ?? 200);
    return rows.reverse();
  }

  async visitorCount(chatId: string) {
    const [r] = await this.db.select({ n: count() }).from(conversationMessages).where(and(eq(conversationMessages.conversationId, chatId), eq(conversationMessages.author, 'visitor')));
    return r.n;
  }

  /** The homes on a message as they are now: today's price, or marked as gone from the website. */
  async homes(tenantId: string, wanted: { id: string; why?: unknown[]; but?: unknown[]; price?: string | null }[], lang: Lang) {
    if (!wanted.length) return [];
    const rows = await this.db.select({ ...matchColumns, images: listings.images, status: listings.status }).from(listings).leftJoin(areas, eq(listings.areaId, areas.id)).where(and(eq(listings.tenantId, tenantId), inArray(listings.id, wanted.map((w) => w.id))));
    const ts = lang === 'en' ? null : await this.translations.forRows(tenantId, lang, 'listing', rows);
    const names = lang === 'en' ? null : await this.translations.areaNames(tenantId, lang);
    return wanted.flatMap((w) => {
      const r = rows.find((x) => x.id === w.id);
      if (!r) return [];
      const live = r.status === 'published';
      const price = r.price === null ? null : Number(r.price);
      return [{
        id: r.id, slug: r.slug, reference: r.reference, title: ts?.get(r.id)?.fields.title ?? r.title, purpose: r.purpose, propertyType: r.propertyType, live,
        price: live ? r.price : null, rentFrequency: r.rentFrequency, bedrooms: r.bedrooms, bathrooms: r.bathrooms, sizeSqft: r.sizeSqft, areaName: names?.get(r.areaSlug ?? '') ?? r.areaName, image: r.images[0] ?? null,
        /** The price when the message was written, when it has changed since. */
        priceWas: live && w.price !== undefined && (w.price === null ? null : Number(w.price)) !== price ? (w.price ?? null) : undefined,
        why: ((w.why ?? []) as Match['why']).map((x) => reasonText(this.local(x, names, r.areaSlug), lang)), but: ((w.but ?? []) as Match['but']).map((x) => reasonText(this.local(x, names, r.areaSlug), lang)),
      }];
    });
  }

  /** An area's name inside a reason, in the reader's language. */
  private local<T extends { code: string }>(r: T, names: Map<string, string> | null, slug: string | null): T {
    const name = slug ? names?.get(slug) : undefined;
    return name && 'area' in r ? { ...r, area: name } : r;
  }

  /** What the visitor's own browser is shown. */
  async forVisitor(chat: Chat, after?: number) {
    const [rows, waiting] = await Promise.all([this.messages(chat.id, { visitor: true, after }), this.db.select({ n: count() }).from(conversationMessages).where(and(eq(conversationMessages.conversationId, chat.id), eq(conversationMessages.state, 'waiting')))]);
    const staff = [...new Set(rows.map((r) => r.authorId).filter((x): x is string => !!x))];
    const names = new Map(staff.length ? (await this.db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, staff))).map((u) => [u.id, u.name]) : []);
    const out = [];
    for (const m of rows) out.push({ n: m.seq, from: m.author, name: m.author === 'staff' ? (names.get(m.authorId ?? '') ?? null) : null, text: m.text, at: m.sentAt ?? m.createdAt, homes: await this.homes(chat.tenantId, m.homes, chat.language), choices: m.choices });
    return { state: chat.state, waiting: waiting[0].n > 0, lead: !!chat.leadId, messages: out };
  }

  // ─── The team's inbox ──────────────────────────────────────────────────

  private async scope(actor: Actor, permission: 'leads.read' | 'leads.update') {
    const f = await this.access.filter(actor, permission);
    if (f.kind === 'none') throw new ForbiddenException();
    return f.kind === 'all' ? undefined : sql`${OWNER} in ${f.ids.length ? f.ids : ['00000000-0000-0000-0000-000000000000']}`;
  }

  async inbox(actor: Actor, q: { view?: 'waiting' | 'staff' | 'all'; page?: number; pageSize?: number }) {
    const { limit, offset, page: p, pageSize } = page({ page: q.page, pageSize: q.pageSize ?? 30 });
    const waiting = sql<number>`(select count(*)::int from ${conversationMessages} w where w.conversation_id = ${conversations.id} and w.state = 'waiting')`;
    const where = and(eq(conversations.tenantId, actor.tenantId), await this.scope(actor, 'leads.read'), q.view === 'waiting' ? sql`${waiting} > 0` : q.view === 'staff' ? eq(conversations.state, 'staff') : undefined);
    const base = () => this.db.select({
      id: conversations.id, channel: conversations.channel, language: conversations.language, state: conversations.state, contact: conversations.contact, needs: conversations.needs, leadId: conversations.leadId, leadName: leads.name,
      agentName: sql<string | null>`(select u.name from ${users} u where u.id = ${OWNER})`, lastMessageAt: conversations.lastMessageAt, waiting: waiting.as('waiting'),
      lastText: sql<string | null>`(select left(m.text, 160) from ${conversationMessages} m where m.conversation_id = ${conversations.id} and m.author <> 'system' order by m.seq desc limit 1)`,
    }).from(conversations).leftJoin(leads, eq(conversations.leadId, leads.id)).where(where);
    const [items, [{ total }], [{ n }]] = await Promise.all([
      base().orderBy(desc(conversations.lastMessageAt)).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(conversations).leftJoin(leads, eq(conversations.leadId, leads.id)).where(where),
      this.db.select({ n: count() }).from(conversations).leftJoin(leads, eq(conversations.leadId, leads.id)).where(and(eq(conversations.tenantId, actor.tenantId), await this.scope(actor, 'leads.read'), sql`${waiting} > 0`)),
    ]);
    return { items, total, page: p, pageSize, waiting: n };
  }

  /** Loads a chat the person may see (or change). Anything outside their access is "not found". */
  async forStaff(actor: Actor, id: string, permission: 'leads.read' | 'leads.update' = 'leads.read'): Promise<Chat & { ownerId: string | null }> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('Chat not found');
    const [row] = await this.db.select({ c: conversations, ownerId: OWNER }).from(conversations).leftJoin(leads, eq(conversations.leadId, leads.id)).where(and(eq(conversations.tenantId, actor.tenantId), eq(conversations.id, id), await this.scope(actor, permission)));
    if (!row) throw new NotFoundException('Chat not found');
    return { ...row.c, ownerId: row.ownerId };
  }

  async view(actor: Actor, id: string) {
    const chat = await this.forStaff(actor, id);
    const [rows, owner] = await Promise.all([this.messages(id), chat.ownerId ? this.db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, chat.ownerId)) : Promise.resolve([])]);
    const staff = [...new Set(rows.map((r) => r.authorId).filter((x): x is string => !!x))];
    const names = new Map(staff.length ? (await this.db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, staff))).map((u) => [u.id, u.name]) : []);
    const messages = [];
    for (const m of rows) messages.push({ id: m.id, author: m.author, authorName: names.get(m.authorId ?? '') ?? null, text: m.text, state: m.state, homes: await this.homes(chat.tenantId, m.homes, 'en'), choices: m.choices, trace: m.trace, createdAt: m.createdAt });
    const { tokenHash: _t, attribution: _a, ownerId: _o, ...shown } = chat;
    return { ...shown, owner: owner[0] ?? null, messages };
  }

  async waiting(actor: Actor, chatId: string, messageId: string) {
    const chat = await this.forStaff(actor, chatId, 'leads.update');
    const [m] = /^[0-9a-f-]{36}$/i.test(messageId) ? await this.db.select().from(conversationMessages).where(and(eq(conversationMessages.id, messageId), eq(conversationMessages.conversationId, chatId))) : [];
    if (!m) throw new NotFoundException('Message not found');
    if (m.state !== 'waiting') throw new BadRequestException('Someone has already dealt with this reply');
    return { chat, message: m };
  }

  /** Lets a held reply go, as written or as edited. Only one person can. */
  async release(chat: Chat, m: ChatMessage, actorId: string, text: string) {
    return this.db.transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx
        .update(conversationMessages)
        .set({ state: 'sent', text, sentAt: now, trace: { ...m.trace, approvedBy: actorId, ...(text !== m.text ? { edited: true, before: m.text } : {}) } })
        .where(and(eq(conversationMessages.id, m.id), eq(conversationMessages.state, 'waiting')))
        .returning();
      if (!row) throw new BadRequestException('Someone has already dealt with this reply');
      await tx.update(conversations).set({ lastMessageAt: now }).where(eq(conversations.id, chat.id));
      await this.deliver(tx, chat, row);
      return row;
    });
  }

  async reject(m: ChatMessage, actorId: string) {
    await this.db.update(conversationMessages).set({ state: 'rejected', trace: { ...m.trace, rejectedBy: actorId } }).where(and(eq(conversationMessages.id, m.id), eq(conversationMessages.state, 'waiting')));
  }

  /** Drafts nobody approved are out of date once a person has answered or the visitor has moved on. */
  async dropWaiting(chatId: string, tx: DbOrTx = this.db) {
    await tx.update(conversationMessages).set({ state: 'rejected' }).where(and(eq(conversationMessages.conversationId, chatId), eq(conversationMessages.state, 'waiting')));
  }

  /**
   * A message we start ourselves, such as a viewing reminder: into the chat, and by email when they
   * gave an address. Someone who asked us to stop gets nothing but a viewing they booked.
   */
  async reach(tx: DbOrTx, o: { chat: Chat | null; tenantId: string; leadId: string | null; email: string | null; subject: string; text: string; key: string; essential: boolean }) {
    const sent: string[] = [];
    if (o.chat?.optedOut && !o.essential) return sent;
    // WhatsApp only takes free text within 24 hours of the person's last message.
    const open = !o.chat || o.chat.channel !== 'whatsapp' || (o.chat.lastVisitorAt && Date.now() - o.chat.lastVisitorAt.getTime() < 23 * 3_600_000);
    if (o.chat && o.chat.channel !== 'voice' && open) {
      await this.post(o.chat, { author: 'assistant', text: o.text, trace: { written: 'by rule', key: o.key }, externalId: `rule:${o.key}` }, tx);
      sent.push(o.chat.channel);
    }
    if (o.email && config.email.provider !== 'off') {
      const [t] = await tx.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, o.tenantId));
      await this.outbox.enqueue(tx, { tenantId: o.tenantId, channel: 'email', dedupeKey: `visitor:${o.key}`, leadId: o.leadId, payload: { to: o.email, subject: o.subject, text: `${o.text}\n\n${t?.name ?? ''}` } });
      sent.push('email');
    }
    return sent;
  }

  areaNames(tenantId: string, lang: Lang): Promise<Map<string, string>> {
    return this.db.select({ slug: areas.slug, name: areas.name }).from(areas).where(eq(areas.tenantId, tenantId)).orderBy(asc(areas.name)).then(async (rows) => {
      const names = lang === 'en' ? null : await this.translations.areaNames(tenantId, lang);
      return new Map(rows.map((r) => [r.slug, names?.get(r.slug) ?? r.name]));
    });
  }
}
