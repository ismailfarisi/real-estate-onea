import { Injectable, OnModuleInit } from '@nestjs/common';
import { wantsAlert, type ActivityType, type NotificationKind, type NotificationPrefs } from '@re/shared';
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { config } from '../../config.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { leads, notifications, users } from '../../database/schema.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { sendEmail, type Email } from './email.js';

/** The alerts whose words are written from the lead itself; the others come with their own. */
type LeadAlert = 'lead_assigned' | 'lead_escalated_to_you' | 'lead_escalated_away' | 'lead_returned_to_pool' | 'follow_up_due';
type Recipient = { userId: string; kind: LeadAlert };
type Lead = { id: string; name: string; source: string; message: string | null; followUpAt?: Date | null; followUpNote?: string | null };

const SOURCE_WORDS: Record<string, string> = {
  website: 'the website', property_finder: 'Property Finder', bayut: 'Bayut', dubizzle: 'Dubizzle', meta_ads: 'a Meta ad', tiktok_ads: 'a TikTok ad',
  google_ads: 'a Google ad', snapchat_ads: 'a Snapchat ad', referral: 'a referral', valuation: 'a valuation request', walk_in: 'a walk-in', import: 'an import', other: 'another source',
};

/**
 * Alerts to agents and team leaders about their leads: in the admin panel always, and by email when
 * the brokerage and the person allow it. Emails go through the outbox, so a slow email service never
 * holds up lead routing. WhatsApp is a channel waiting for a provider: the preferences already exist.
 */
@Injectable()
export class NotificationsService implements OnModuleInit {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly outbox: OutboxService,
    private readonly settings: SettingsService,
  ) {}

  onModuleInit() {
    this.outbox.register('email', (row) => sendEmail(row.payload as unknown as Email));
  }

  /** Called for every lead activity; works out who should hear about it. */
  async onActivity(tx: DbOrTx, a: { tenantId: string; leadId: string; actorId: string | null; type: ActivityType; data: Record<string, unknown> }) {
    const to = a.data.to as string | null | undefined;
    const from = a.data.from as string | null | undefined;
    const list: Recipient[] = [];
    if (a.type === 'assigned' && a.data.agentId) list.push({ userId: a.data.agentId as string, kind: 'lead_assigned' });
    if (a.type === 'reassigned' && to) list.push({ userId: to, kind: 'lead_assigned' });
    if (a.type === 'escalated') {
      if (to) list.push({ userId: to, kind: 'lead_escalated_to_you' });
      if (from && from !== to) list.push({ userId: from, kind: 'lead_escalated_away' });
    }
    if (a.type === 'returned_to_pool' && from) list.push({ userId: from, kind: 'lead_returned_to_pool' });
    // Nobody needs telling about what they did themselves.
    const recipients = list.filter((r) => r.userId !== a.actorId);
    if (!recipients.length) return;
    const [lead] = await tx.select({ id: leads.id, name: leads.name, source: leads.source, message: leads.message }).from(leads).where(eq(leads.id, a.leadId));
    if (!lead) return;
    for (const r of recipients) await this.notify(tx, a.tenantId, r, lead, a.data);
  }

  /**
   * Tells one person something the assistant or the viewing diary needs them to know. link is the
   * admin page it opens. Returns false when the same alert was already sent.
   */
  async tell(tx: DbOrTx, a: { tenantId: string; userId: string; kind: NotificationKind; title: string; body: string; link: string; leadId?: string | null; dedupeKey?: string }) {
    return this.save(tx, a);
  }

  /** The owner and admins, for something that belongs to nobody yet. */
  async managers(tx: DbOrTx, tenantId: string) {
    const rows = await tx.select({ id: users.id }).from(users).where(and(eq(users.tenantId, tenantId), inArray(users.role, ['owner', 'admin']), eq(users.status, 'active')));
    return rows.map((r) => r.id);
  }

  private text(kind: LeadAlert, lead: Lead, data: Record<string, unknown>): { title: string; body: string } {
    const name = lead.name.slice(0, 120);
    const minutes = Number(data.after) || null;
    switch (kind) {
      case 'lead_assigned':
        return { title: `New lead: ${name}`, body: `From ${SOURCE_WORDS[lead.source] ?? lead.source}.${lead.message ? ` "${lead.message.slice(0, 200)}"` : ''}` };
      case 'lead_escalated_to_you':
        return { title: `Lead passed to you: ${name}`, body: `The agent before you didn't log a first contact${minutes ? ` within ${minutes} minutes` : ' in time'}.` };
      case 'lead_escalated_away':
        return { title: `Lead moved on: ${name}`, body: `No first contact was logged${minutes ? ` within ${minutes} minutes` : ' in time'}, so it went to someone else.` };
      case 'lead_returned_to_pool':
        return { title: `Lead back in the pool: ${name}`, body: data.reason === 'not_worked' ? `It had no activity for ${Number(data.hours) || 'too many'} hours, so it went back to the pool for others to claim.` : 'It was moved back to the pool.' };
      case 'follow_up_due': {
        const at = lead.followUpAt ? lead.followUpAt.toLocaleTimeString('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit' }) : '';
        return { title: `Follow up with ${name}${at ? ` at ${at}` : ''}`, body: lead.followUpNote?.slice(0, 300) || 'Your follow-up reminder is due.' };
      }
    }
  }

  /** Saves one alert and queues its email. Returns false when the same alert was already sent. */
  private async notify(tx: DbOrTx, tenantId: string, r: Recipient, lead: Lead, data: Record<string, unknown>, dedupeKey?: string) {
    return this.save(tx, { tenantId, userId: r.userId, kind: r.kind, ...this.text(r.kind, lead, data), leadId: lead.id, dedupeKey });
  }

  private async save(tx: DbOrTx, a: { tenantId: string; userId: string; kind: NotificationKind; title: string; body: string; link?: string; leadId?: string | null; dedupeKey?: string }) {
    const [user] = await tx
      .select({ id: users.id, email: users.email, status: users.status, prefs: users.notificationPrefs })
      .from(users)
      .where(and(eq(users.id, a.userId), eq(users.tenantId, a.tenantId)));
    if (!user || user.status === 'terminated') return false;
    const title = a.title.slice(0, 200);
    const body = a.body.slice(0, 500);
    const [row] = await tx.insert(notifications).values({ tenantId: a.tenantId, userId: user.id, kind: a.kind, title, body, leadId: a.leadId ?? null, link: a.link ?? null, dedupeKey: a.dedupeKey ?? null }).onConflictDoNothing().returning({ id: notifications.id });
    if (!row) return false;
    const open = a.link ? `Open it: ${config.adminUrl}${a.link}` : `Open the lead: ${config.adminUrl}/leads/${a.leadId}`;
    for (const channel of await this.channelsFor(tx, a.tenantId, user.prefs, a.kind)) {
      if (channel === 'email') {
        await this.outbox.enqueue(tx, {
          tenantId: a.tenantId, channel: 'email', dedupeKey: `email:${row.id}`, leadId: a.leadId ?? null,
          payload: { to: user.email, subject: title, text: `${body}\n\n${open}\n\nYou can choose which alerts you get by email on the Alerts page.` },
        });
      }
      // A WhatsApp channel slots in here once a provider is connected: queue a 'whatsapp' message
      // and register its sender with the outbox.
    }
    return true;
  }

  private async channelsFor(tx: DbOrTx, tenantId: string, prefs: NotificationPrefs, kind: NotificationKind) {
    const s = await this.settings.get(tenantId, tx);
    const out: ('email' | 'whatsapp')[] = [];
    if (s.notifications.email && config.email.provider !== 'off' && wantsAlert(prefs, 'email', kind)) out.push('email');
    return out;
  }

  /** Reminds agents of follow-ups coming up in the next few minutes (and ones just missed). Once each. */
  async remindFollowUps(tenantId: string, now = new Date()) {
    const s = await this.settings.get(tenantId);
    const until = new Date(now.getTime() + s.notifications.followUpLeadMinutes * 60_000);
    const since = new Date(now.getTime() - 60 * 60_000);
    const due = await this.db
      .select({ id: leads.id, name: leads.name, source: leads.source, message: leads.message, followUpAt: leads.followUpAt, followUpNote: leads.followUpNote, agentId: leads.assignedAgentId })
      .from(leads)
      .where(and(eq(leads.tenantId, tenantId), eq(leads.inPool, false), isNotNull(leads.assignedAgentId), gte(leads.followUpAt, since), lte(leads.followUpAt, until)))
      .limit(500);
    let sent = 0;
    for (const lead of due) {
      await this.db.transaction(async (tx) => {
        if (await this.notify(tx, tenantId, { userId: lead.agentId!, kind: 'follow_up_due' }, lead, {}, `follow_up:${lead.id}:${lead.followUpAt!.toISOString()}`)) sent++;
      });
    }
    return sent;
  }

  // ─── The person's own alerts ───────────────────────────────────────────

  async list(userId: string, q: { unread?: string; page?: number; pageSize?: number }) {
    const pageSize = Math.min(Math.max(Number(q.pageSize ?? 30), 1), 100);
    const p = Math.max(Number(q.page ?? 1), 1);
    const where = and(eq(notifications.userId, userId), q.unread === 'true' ? isNull(notifications.readAt) : undefined);
    const [rows, [{ total }], unread] = await Promise.all([
      this.db.select().from(notifications).where(where).orderBy(desc(notifications.createdAt)).limit(pageSize).offset((p - 1) * pageSize),
      this.db.select({ total: count() }).from(notifications).where(where),
      this.unreadCount(userId),
    ]);
    return { data: rows, total, page: p, pageSize, unread };
  }

  async unreadCount(userId: string) {
    const [{ n }] = await this.db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return n;
  }

  async markRead(userId: string, ids: string[] | 'all') {
    const res = await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), ids === 'all' ? undefined : inArray(notifications.id, ids)))
      .returning({ id: notifications.id });
    return { marked: res.length };
  }

  async preferences(userId: string, tenantId: string) {
    const [u] = await this.db.select({ prefs: users.notificationPrefs }).from(users).where(eq(users.id, userId));
    const s = await this.settings.get(tenantId);
    return { prefs: u?.prefs ?? {}, emailAvailable: s.notifications.email && config.email.provider !== 'off', whatsappAvailable: false };
  }

  async setPreferences(userId: string, tenantId: string, prefs: NotificationPrefs) {
    await this.db.transaction(async (tx) => {
      const [u] = await tx.select({ prefs: users.notificationPrefs }).from(users).where(eq(users.id, userId)).for('update');
      const next: NotificationPrefs = { ...(u?.prefs ?? {}) };
      for (const [channel, kinds] of Object.entries(prefs) as [keyof NotificationPrefs, Record<string, boolean>][]) next[channel] = { ...next[channel], ...kinds };
      await tx.update(users).set({ notificationPrefs: next }).where(eq(users.id, userId));
    });
    return this.preferences(userId, tenantId);
  }
}
