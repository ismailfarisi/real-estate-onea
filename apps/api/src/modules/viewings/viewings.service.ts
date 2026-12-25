import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { type Lang, VIEWING_OPEN, type ViewingState } from '@re/shared';
import { and, asc, eq, gt, gte, inArray, lt, ne } from 'drizzle-orm';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { conversations, leads, listings, users, viewings } from '../../database/schema.js';
import { ChatsService } from '../assistant/chats.service.js';
import { say, timeLabel } from '../assistant/words.js';
import { LeadsService } from '../leads/leads.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { StepsService, type StepRow } from '../steps/steps.service.js';
import { freeSlots } from './times.js';

export type Viewing = typeof viewings.$inferSelect;
/** Nudge the agent about a request nobody has answered after this long. */
const NUDGE_MS = 2 * 3_600_000;

/**
 * The viewing diary. A viewing asked for in a chat waits for its agent unless the brokerage lets free
 * times confirm at once. Reminders are steps tied to the viewing's version, so moving or cancelling
 * one drops the old reminders.
 */
@Injectable()
export class ViewingsService implements OnModuleInit {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly leads: LeadsService,
    private readonly notifications: NotificationsService,
    private readonly steps: StepsService,
    private readonly chats: ChatsService,
  ) {}

  onModuleInit() {
    this.steps.register('viewing.reminder', (s) => this.remind(s));
    this.steps.register('viewing.nudge', (s) => this.nudge(s));
  }

  // ─── Free times ────────────────────────────────────────────────────────

  async free(tenantId: string, agentId: string, now = new Date(), opts: { from?: Date; days?: number; except?: string } = {}, tx: DbOrTx = this.db): Promise<Date[]> {
    const s = await this.settings.get(tenantId, tx);
    const [agent] = await tx.select({ status: users.status, from: users.leaveStartsAt, to: users.leaveEndsAt }).from(users).where(and(eq(users.id, agentId), eq(users.tenantId, tenantId)));
    if (!agent || agent.status === 'terminated') return [];
    const busy = await tx.select({ startsAt: viewings.startsAt, endsAt: viewings.endsAt }).from(viewings).where(and(eq(viewings.agentId, agentId), inArray(viewings.state, [...VIEWING_OPEN]), gt(viewings.endsAt, now), opts.except ? ne(viewings.id, opts.except) : undefined));
    // Leave blocks the diary: known dates, or no end date while they are away.
    if (agent.from || agent.status === 'on_leave') busy.push({ startsAt: agent.from ?? now, endsAt: agent.to ?? new Date(now.getTime() + 60 * 86_400_000) });
    return freeSlots(s.viewings, busy, now, opts);
  }

  // ─── Changes ───────────────────────────────────────────────────────────

  private async home(tx: DbOrTx, tenantId: string, listingId: string) {
    const [l] = await tx.select({ id: listings.id, title: listings.title, reference: listings.reference, status: listings.status, agentId: listings.agentId }).from(listings).where(and(eq(listings.id, listingId), eq(listings.tenantId, tenantId)));
    if (!l) throw new NotFoundException('Listing not found');
    return l;
  }

  /** Asks for a viewing. From a chat the time has to be a free one; staff can pick any time ahead. */
  async request(o: { tenantId: string; leadId: string; listingId: string; startsAt: Date; conversationId?: string | null; actor?: Actor; confirm?: boolean; note?: string; now?: Date }): Promise<Viewing> {
    const now = o.now ?? new Date();
    const s = await this.settings.get(o.tenantId);
    const row = await this.db.transaction(async (tx) => {
      const lead = await this.leads.load(tx, o.tenantId, o.leadId, true);
      const home = await this.home(tx, o.tenantId, o.listingId);
      if (home.status !== 'published' && !o.actor) throw new BadRequestException('That home is no longer on the website');
      const agentId = lead.assignedAgentId ?? home.agentId;
      if (o.actor) await this.access.assertOwner(o.actor, 'leads.update', lead.assignedAgentId);
      await this.assertFree(tx, o.tenantId, agentId, o.startsAt, now, !!o.actor);
      const state: ViewingState = o.confirm ? 'confirmed' : 'requested';
      const row = await this.insert(tx, { tenantId: o.tenantId, leadId: o.leadId, listingId: o.listingId, agentId, conversationId: o.conversationId ?? null, startsAt: o.startsAt, endsAt: new Date(o.startsAt.getTime() + s.viewings.slotMinutes * 60_000), state, note: o.note ?? null, createdById: o.actor?.id ?? null });
      const at = timeLabel(o.startsAt, 'en');
      await this.leads.activity(tx, o.leadId, o.tenantId, o.actor?.id ?? null, 'note', `Viewing ${state === 'confirmed' ? 'booked' : 'asked for'}: ${home.title} (${home.reference}), ${at}`, { viewingId: row.id });
      await this.schedule(tx, row, now);
      if (agentId !== o.actor?.id) {
        await this.notifications.tell(tx, { tenantId: o.tenantId, userId: agentId, kind: 'viewing_requested', title: `${state === 'confirmed' ? 'Viewing booked' : 'Confirm a viewing'}: ${lead.name}, ${at}`, body: `${home.title} (${home.reference}).${state === 'requested' ? ' The visitor is waiting to hear if the time works.' : ''}`, link: '/viewings', leadId: o.leadId, dedupeKey: `viewing:${row.id}:v1` });
      }
      return row;
    });
    await this.steps.wake('viewing', row.id);
    return row;
  }

  private async insert(tx: DbOrTx, v: typeof viewings.$inferInsert) {
    // Two people asking for one time at the same moment: the unique index lets one in.
    const [row] = await tx.insert(viewings).values(v).onConflictDoNothing().returning();
    if (!row) throw new ConflictException('That time has just been taken');
    return row;
  }

  private async assertFree(tx: DbOrTx, tenantId: string, agentId: string, at: Date, now: Date, staff: boolean, except?: string) {
    if (Number.isNaN(at.getTime()) || at <= now) throw new BadRequestException('Pick a time that is still to come');
    if (at.getTime() > now.getTime() + 90 * 86_400_000) throw new BadRequestException('Pick a time in the next three months');
    if (!staff) {
      const free = await this.free(tenantId, agentId, now, { from: at, days: 1, except }, tx);
      if (!free.some((f) => f.getTime() === at.getTime())) throw new ConflictException('That time isn\'t free');
      return;
    }
    const s = await this.settings.get(tenantId, tx);
    const end = new Date(at.getTime() + s.viewings.slotMinutes * 60_000);
    const [clash] = await tx.select({ id: viewings.id }).from(viewings).where(and(eq(viewings.agentId, agentId), inArray(viewings.state, [...VIEWING_OPEN]), lt(viewings.startsAt, end), gt(viewings.endsAt, at), except ? ne(viewings.id, except) : undefined)).limit(1);
    if (clash) throw new ConflictException('The agent already has a viewing at that time');
  }

  /** Reminders for a confirmed viewing, or a nudge for one still waiting. Always replaces the old ones. */
  private async schedule(tx: DbOrTx, v: Viewing, now: Date) {
    await this.steps.cancel(tx, 'viewing', v.id);
    const base = { tenantId: v.tenantId, entity: 'viewing', entityId: v.id, payload: { version: v.version } };
    if (v.state === 'requested') {
      const at = new Date(Math.min(now.getTime() + NUDGE_MS, v.startsAt.getTime() - 30 * 60_000));
      if (at > now) await this.steps.add(tx, { ...base, kind: 'viewing.nudge', key: `viewing:${v.id}:v${v.version}:nudge`, runAt: at });
    }
    if (v.state === 'confirmed') {
      const s = await this.settings.get(v.tenantId, tx);
      for (const h of new Set(s.viewings.reminderHours)) {
        const runAt = new Date(v.startsAt.getTime() - h * 3_600_000);
        if (runAt > now) await this.steps.add(tx, { ...base, kind: 'viewing.reminder', key: `viewing:${v.id}:v${v.version}:${h}h`, runAt });
      }
    }
  }

  /** The one way a viewing changes. by is a member of staff, or null for the visitor in their own chat. */
  private async change(tenantId: string, id: string, by: Actor | null, to: { state?: ViewingState; startsAt?: Date; reason?: string }, now: Date) {
    const row = await this.db.transaction(async (tx) => {
      const [v] = await tx.select().from(viewings).where(and(eq(viewings.id, id), eq(viewings.tenantId, tenantId))).for('update');
      if (!v) throw new NotFoundException('Viewing not found');
      if (by) await this.access.assertOwner(by, 'leads.update', v.agentId);
      const closing = to.state === 'completed' || to.state === 'no_show';
      if (!VIEWING_OPEN.includes(v.state)) throw new BadRequestException(`This viewing is already ${v.state.replace('_', ' ')}`);
      if (closing && v.startsAt > now) throw new BadRequestException('This viewing hasn\'t happened yet');
      if (to.startsAt) await this.assertFree(tx, tenantId, v.agentId, to.startsAt, now, !!by, v.id);
      const length = v.endsAt.getTime() - v.startsAt.getTime();
      const [next] = await tx
        .update(viewings)
        .set({ state: to.state ?? v.state, version: v.version + 1, updatedAt: now, ...(to.startsAt ? { startsAt: to.startsAt, endsAt: new Date(to.startsAt.getTime() + length) } : {}) })
        .where(eq(viewings.id, id))
        .returning();
      const home = await this.home(tx, tenantId, v.listingId);
      const lead = await this.leads.load(tx, tenantId, v.leadId);
      const [agent] = await tx.select({ name: users.name }).from(users).where(eq(users.id, v.agentId));
      const [chat = null] = v.conversationId ? await tx.select().from(conversations).where(eq(conversations.id, v.conversationId)) : [];
      await this.schedule(tx, next, now);
      const at = timeLabel(next.startsAt, 'en');
      const word = to.startsAt ? `moved to ${at}` : to.state === 'no_show' ? 'missed by the visitor' : `${next.state}`;
      await this.leads.activity(tx, v.leadId, tenantId, by?.id ?? null, to.state === 'completed' ? 'viewing' : 'note', `Viewing ${word}: ${home.title} (${home.reference})${to.reason ? `. ${to.reason}` : ''}`, { viewingId: id });
      if (v.agentId !== by?.id) await this.notifications.tell(tx, { tenantId, userId: v.agentId, kind: 'viewing_changed', title: `Viewing ${word}: ${lead.name}`, body: `${home.title} (${home.reference}).${next.state === 'requested' ? ' Please confirm the time.' : ''}`, link: '/viewings', leadId: v.leadId, dedupeKey: `viewing:${id}:v${next.version}` });
      // Staff changed it: tell the visitor. When the visitor changed it, the chat itself answers.
      if (by && !closing) {
        const lang: Lang = chat?.language ?? lead.language ?? 'en';
        const p = say(lang);
        const when = timeLabel(next.startsAt, lang);
        const text = next.state === 'cancelled' ? p.cancelled(home.title) : to.startsAt ? p.moved(home.title, when, next.state === 'confirmed') : p.confirmed(home.title, when, agent?.name ?? '');
        await this.chats.reach(tx, { chat, tenantId, leadId: v.leadId, email: lead.email, subject: text.slice(0, 150), text, key: `viewing:${id}:v${next.version}`, essential: true });
      }
      if (by) await this.audit.record({ tenantId, actorId: by.id, action: `viewing.${to.startsAt ? 'moved' : next.state}`, entity: 'viewing', entityId: id, data: { startsAt: next.startsAt.toISOString() } }, tx);
      return next;
    });
    await this.steps.wake('viewing', id);
    return row;
  }

  confirm(actor: Actor, id: string, now = new Date()) { return this.change(actor.tenantId, id, actor, { state: 'confirmed' }, now); }
  cancel(actor: Actor, id: string, reason?: string, now = new Date()) { return this.change(actor.tenantId, id, actor, { state: 'cancelled', reason }, now); }
  finish(actor: Actor, id: string, state: 'completed' | 'no_show', now = new Date()) { return this.change(actor.tenantId, id, actor, { state }, now); }
  move(actor: Actor, id: string, startsAt: Date, now = new Date()) { return this.change(actor.tenantId, id, actor, { startsAt, state: 'confirmed' }, now); }

  /** The visitor's own changes, from the chat the viewing was booked in. */
  async forChat(conversationId: string, now = new Date()) {
    return this.db.select({ v: viewings, title: listings.title, reference: listings.reference }).from(viewings).innerJoin(listings, eq(viewings.listingId, listings.id)).where(and(eq(viewings.conversationId, conversationId), inArray(viewings.state, [...VIEWING_OPEN]), gt(viewings.startsAt, now))).orderBy(asc(viewings.startsAt));
  }
  private async own(tenantId: string, conversationId: string, id: string) {
    const [v] = /^[0-9a-f-]{36}$/i.test(id) ? await this.db.select().from(viewings).where(and(eq(viewings.id, id), eq(viewings.tenantId, tenantId), eq(viewings.conversationId, conversationId))) : [];
    if (!v) throw new NotFoundException('Viewing not found');
    return v;
  }
  async visitorCancel(tenantId: string, conversationId: string, id: string, now = new Date()) {
    await this.own(tenantId, conversationId, id);
    return this.change(tenantId, id, null, { state: 'cancelled', reason: 'The visitor cancelled it in the chat' }, now);
  }
  async visitorMove(tenantId: string, conversationId: string, id: string, startsAt: Date, instant: boolean, now = new Date()) {
    await this.own(tenantId, conversationId, id);
    return this.change(tenantId, id, null, { startsAt, state: instant ? 'confirmed' : 'requested' }, now);
  }

  // ─── The diary ─────────────────────────────────────────────────────────

  async list(actor: Actor, q: { from: Date; to: Date; agentId?: string }) {
    const f = await this.access.filter(actor, 'leads.read');
    return this.db
      .select({ id: viewings.id, startsAt: viewings.startsAt, endsAt: viewings.endsAt, state: viewings.state, note: viewings.note, leadId: viewings.leadId, leadName: leads.name, leadPhone: leads.phone, conversationId: viewings.conversationId, agentId: viewings.agentId, agentName: users.name, listingId: viewings.listingId, title: listings.title, reference: listings.reference, community: listings.community, building: listings.building })
      .from(viewings)
      .innerJoin(leads, eq(viewings.leadId, leads.id))
      .innerJoin(listings, eq(viewings.listingId, listings.id))
      .innerJoin(users, eq(viewings.agentId, users.id))
      .where(and(eq(viewings.tenantId, actor.tenantId), gte(viewings.startsAt, q.from), lt(viewings.startsAt, q.to), q.agentId ? eq(viewings.agentId, q.agentId) : undefined, this.access.where(f, viewings.agentId)))
      .orderBy(asc(viewings.startsAt));
  }

  // ─── Timed steps ───────────────────────────────────────────────────────

  private async current(step: StepRow) {
    const [r] = await this.db.select({ v: viewings, lead: leads, title: listings.title, reference: listings.reference, agentName: users.name, chat: conversations }).from(viewings).innerJoin(leads, eq(viewings.leadId, leads.id)).innerJoin(listings, eq(viewings.listingId, listings.id)).innerJoin(users, eq(viewings.agentId, users.id)).leftJoin(conversations, eq(viewings.conversationId, conversations.id)).where(eq(viewings.id, step.entityId));
    return r && r.v.version === step.payload.version ? r : null;
  }

  private async remind(step: StepRow) {
    const r = await this.current(step);
    if (!r || r.v.state !== 'confirmed') return 'skipped: the viewing changed';
    const lang: Lang = r.chat?.language ?? r.lead.language ?? 'en';
    const text = say(lang).reminder(r.title, timeLabel(r.v.startsAt, lang), r.agentName);
    return this.db.transaction(async (tx) => {
      const sent = await this.chats.reach(tx, { chat: r.chat, tenantId: r.v.tenantId, leadId: r.v.leadId, email: r.lead.email, subject: text.slice(0, 150), text, key: step.dedupeKey, essential: true });
      await this.notifications.tell(tx, { tenantId: r.v.tenantId, userId: r.v.agentId, kind: 'viewing_soon', title: `Viewing ${timeLabel(r.v.startsAt, 'en')}: ${r.lead.name}`, body: `${r.title} (${r.reference}).${sent.length ? ' The visitor has been reminded.' : ' The visitor could not be reminded, so a call would help.'}`, link: '/viewings', leadId: r.v.leadId, dedupeKey: step.dedupeKey });
      return `reminded: ${['agent', ...sent].join(', ')}`;
    });
  }

  private async nudge(step: StepRow) {
    const r = await this.current(step);
    if (!r || r.v.state !== 'requested') return 'skipped: already answered';
    await this.notifications.tell(this.db, { tenantId: r.v.tenantId, userId: r.v.agentId, kind: 'viewing_requested', title: `Still waiting for you: ${r.lead.name}, ${timeLabel(r.v.startsAt, 'en')}`, body: `Please confirm or move the viewing of ${r.title} (${r.reference}).`, link: '/viewings', leadId: r.v.leadId, dedupeKey: step.dedupeKey });
    return 'agent nudged';
  }
}
