import { BadRequestException, ConflictException, HttpException, Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { CALL_BLOCK_WORDS, callBlocks, type CallEnd, type ConsentWay, heardToText, type Lang, sayNumber, toSpeech, uaeNumber, VOICE_WORDS, yesOrNo } from '@re/shared';
import { and, count, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { callConsents, calls, conversations, listings, tenants, users } from '../../database/schema.js';
import { AiService } from '../ai/ai.service.js';
import { AssistantService } from '../assistant/assistant.service.js';
import { ChatsService } from '../assistant/chats.service.js';
import { nameIn } from '../assistant/words.js';
import { LeadsService } from '../leads/leads.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { StepsService, type StepRow } from '../steps/steps.service.js';
import { LiveKitLine, type Line } from './livekit.js';

type Call = typeof calls.$inferSelect;
export interface Say { say: string; end: CallEnd | null }

/** Calls from the website going on at the same time, for one brokerage. */
const MAX_AT_ONCE = 5;

/**
 * Voice calls. The agent (apps/voice) only listens and speaks: every word it says comes from here, from
 * the same assistant, rules and live listings as the website's chat. A call from the website needs no
 * phone number. Phoning someone needs everything callBlocks asks for.
 */
@Injectable()
export class VoiceService implements OnModuleInit {
  private readonly log = new Logger('Voice');
  /** Tests put a pretend line here. */
  line: Line = new LiveKitLine();

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly ai: AiService,
    private readonly assistant: AssistantService,
    private readonly audit: AuditService,
    private readonly chats: ChatsService,
    private readonly leads: LeadsService,
    private readonly settings: SettingsService,
    private readonly steps: StepsService,
  ) {}

  onModuleInit() {
    // A call whose agent went away without a word still ends, so it stops counting against the day.
    this.steps.register('call.close', async (s: StepRow) => {
      const c = await this.find(s.entityId).catch(() => null);
      if (!c || !['starting', 'live'].includes(c.state)) return 'skipped: already over';
      await this.finish(c, 'error');
      return 'closed';
    });
  }

  /** Whether the website shows the call button now. */
  async webOn(tenantId: string): Promise<boolean> {
    if (!config.voice) return false;
    const s = await this.settings.get(tenantId);
    return s.voice.enabled && s.assistant.enabled && this.ai.available;
  }

  private async usedToday(tenantId: string, now: Date) {
    const day = new Date(Math.floor((now.getTime() + 4 * 3_600_000) / 86_400_000) * 86_400_000 - 4 * 3_600_000);
    const [r] = await this.db
      // A call still going counts for all it may use, so the limit can't be passed by several at once.
      .select({ seconds: sql<number>`coalesce(sum(case when ${calls.state} in ('starting', 'live') then ${calls.maxSeconds} else ${calls.seconds} end), 0)::int`, open: sql<number>`count(*) filter (where ${calls.state} in ('starting', 'live'))::int` })
      .from(calls).where(and(eq(calls.tenantId, tenantId), gte(calls.createdAt, day)));
    return r;
  }

  /** A visitor pressed the call button. */
  async startWeb(slug: string, o: { lang?: Lang; listing?: string }, now = new Date()) {
    const t = await this.assistant.tenant(slug);
    if (!(await this.webOn(t.id))) throw new NotFoundException('Calls are switched off');
    const s = await this.settings.get(t.id);
    const used = await this.usedToday(t.id, now);
    const left = s.voice.dailyMinutes * 60 - used.seconds;
    if (used.open >= MAX_AT_ONCE || left < 60) throw new HttpException('All lines are busy. Write to the assistant instead', 429);
    const lang = this.assistant.langFor(t, o.lang);
    const [home] = o.listing ? await this.db.select({ id: listings.id }).from(listings).where(and(eq(listings.tenantId, t.id), eq(listings.slug, o.listing), eq(listings.status, 'published'))) : [];
    const id = randomUUID();
    const { chat } = await this.chats.open({ tenantId: t.id, channel: 'voice', language: lang, listingId: home?.id, externalId: `call:${id}` });
    const [call] = await this.db.insert(calls).values({ id, tenantId: t.id, direction: 'web', conversationId: chat.id, room: `call-${id}`, language: lang, maxSeconds: Math.min(s.voice.maxMinutes * 60, left), createdAt: now }).returning();
    const token = await this.line.webToken({ room: call.room, callId: id, seconds: call.maxSeconds });
    await this.closeLater(call, now);
    return { id, url: config.voice!.publicUrl, token, maxSeconds: call.maxSeconds };
  }

  private async closeLater(c: Call, now: Date) {
    await this.steps.add(this.db, { tenantId: c.tenantId, kind: 'call.close', entity: 'call', entityId: c.id, key: `call:${c.id}:close`, runAt: new Date(now.getTime() + (c.maxSeconds + 120) * 1000) });
    await this.steps.wake('call', c.id);
  }

  // ─── What the agent asks ────────────────────────────────────────────────

  private async find(id: string): Promise<Call> {
    const [c] = await this.db.select().from(calls).where(eq(calls.id, id));
    if (!c) throw new NotFoundException('Call not found');
    return c;
  }

  private async names(c: Call) {
    const [t] = await this.db.select().from(tenants).where(eq(tenants.id, c.tenantId));
    const s = await this.settings.get(c.tenantId);
    return { t, s, name: nameIn(s.assistant.name, c.language) };
  }

  /** The agent is in the room: what to say first and the limits. */
  async open(id: string, now = new Date()) {
    const c = await this.find(id);
    if (c.state !== 'starting') throw new ConflictException('This call has already started or is over');
    const { t, s, name } = await this.names(c);
    const w = VOICE_WORDS[c.language];
    const hello = c.direction === 'phone' ? w.phoneHello(name, t.name, c.about ?? '') : s.assistant.mode === 'approve' ? w.messageHello(name, t.name) : w.hello(name, t.name);
    const [live] = await this.db.update(calls).set({ state: 'live', startedAt: now }).where(and(eq(calls.id, id), eq(calls.state, 'starting'))).returning();
    if (!live) throw new ConflictException('This call has already started');
    await this.chats.post(await this.chats.load(c.tenantId, c.conversationId!), { author: 'assistant', text: hello, trace: { written: 'by rule' } });
    return { say: hello, language: c.language, maxSeconds: c.maxSeconds, stillThere: w.stillThere, goodbye: w.goodbye, timeUp: w.time, trouble: w.trouble };
  }

  /** Something was said: the reply to speak, and whether the call ends after it. */
  async heard(id: string, o: { text: string; turn: string }): Promise<Say> {
    const c = await this.find(id);
    if (c.state !== 'live' || !c.conversationId) throw new ConflictException('This call is over');
    const w = VOICE_WORDS[c.language];
    const text = heardToText(o.text).slice(0, 1500);
    if (!text) return { say: '', end: null };
    if (c.direction === 'phone' && !c.agreed) return this.mayGoOn(c, text, o.turn);
    const { t } = await this.names(c);
    const before = await this.chats.load(c.tenantId, c.conversationId);
    const reply = await this.assistant.receive(c.conversationId, t, text, { externalId: `turn:${id}:${o.turn}` });
    // The same words delivered twice, or a chat closed meanwhile.
    if (!reply) return { say: '', end: null };
    const after = await this.chats.load(c.tenantId, c.conversationId);
    if (after.leadId && after.leadId !== c.leadId) await this.db.update(calls).set({ leadId: after.leadId }).where(eq(calls.id, id));
    const parts = [reply.text];
    // On the page these are buttons; here a few are read out.
    if ((reply.trace as { offered?: unknown }).offered && reply.choices.length) parts.push(w.options(reply.choices.slice(0, 3)));
    if (after.contact.phone && after.contact.phone !== before.contact.phone) parts.push(w.readBack(sayNumber(after.contact.phone)));
    if (after.optedOut && !before.optedOut) {
      await this.stopCalling(c, after.leadId);
      if (c.direction === 'phone') return { say: w.refused, end: 'opted_out' };
    }
    return { say: toSpeech(parts.join(' '), c.language), end: null };
  }

  /** Someone we phoned is asked first whether to go on. Anything but a yes ends it. */
  private async mayGoOn(c: Call, text: string, turn: string): Promise<Say> {
    const w = VOICE_WORDS[c.language];
    const chat = await this.chats.load(c.tenantId, c.conversationId!);
    if (!(await this.chats.post(chat, { author: 'visitor', text, externalId: `turn:${c.id}:${turn}` }))) return { say: '', end: null };
    const say = async (line: string, end: CallEnd | null) => {
      await this.chats.post(chat, { author: 'assistant', text: line, trace: { written: 'by rule' } });
      return { say: line, end };
    };
    const answer = yesOrNo(text);
    if (answer === 'yes') {
      await this.db.update(calls).set({ agreed: true }).where(eq(calls.id, c.id));
      const { s, t, name } = await this.names(c);
      // Their yes is to hearing us out, so the next line gets to the point.
      return say(s.assistant.mode === 'approve' ? w.askMessage : w.hello(name, t.name).split(/(?<=[.؟?])\s+/).at(-1)!, null);
    }
    if (answer === 'no' || c.asked >= 1) {
      if (answer === 'no') await this.stopCalling(c, c.leadId);
      return say(answer === 'no' ? w.refused : w.goodbye, answer === 'no' ? 'refused' : 'silence');
    }
    await this.db.update(calls).set({ asked: c.asked + 1 }).where(eq(calls.id, c.id));
    return say(w.askAgain, null);
  }

  private async stopCalling(c: Call, leadId: string | null) {
    if (leadId) await this.db.update(callConsents).set({ revokedAt: new Date() }).where(and(eq(callConsents.leadId, leadId), isNull(callConsents.revokedAt)));
  }

  async ended(id: string, end: CallEnd) {
    await this.finish(await this.find(id), end);
    return { ok: true };
  }

  private async finish(c: Call, end: CallEnd, now = new Date()) {
    const seconds = c.startedAt ? Math.min(Math.max(0, Math.round((now.getTime() - c.startedAt.getTime()) / 1000)), c.maxSeconds + 120) : 0;
    const state = !c.startedAt || end === 'no_answer' ? (c.direction === 'phone' ? 'missed' : 'failed') : 'ended';
    const [done] = await this.db.update(calls).set({ state, end, endedAt: now, seconds }).where(and(eq(calls.id, c.id), inArray(calls.state, ['starting', 'live']))).returning();
    if (!done) return;
    await this.steps.cancel(this.db, 'call', c.id);
    if (c.conversationId && state === 'ended') {
      const chat = await this.chats.load(c.tenantId, c.conversationId);
      await this.chats.post(chat, { author: 'system', text: `Call ended after ${seconds < 90 ? `${seconds} seconds` : `${Math.round(seconds / 60)} minutes`}` });
      if (chat.state === 'assistant') await this.chats.patch(chat.id, { state: 'closed' });
    }
    if (config.voice) await this.line.hangUp(c.room).catch((e: Error) => this.log.warn(`Room not closed: ${e.message}`));
  }

  // ─── Phoning people ─────────────────────────────────────────────────────

  private async lead(actor: Actor, leadId: string, permission: 'leads.read' | 'leads.update') {
    const lead = await this.leads.load(this.db, actor.tenantId, leadId);
    await this.access.assertOwner(actor, permission, lead.assignedAgentId);
    return lead;
  }

  private async standing(tenantId: string, leadId: string, phone: string | null, now: Date) {
    const s = await this.settings.get(tenantId);
    const v = config.voice;
    const [[consent], earlier, [out]] = await Promise.all([
      this.db.select().from(callConsents).where(eq(callConsents.leadId, leadId)).orderBy(desc(callConsents.createdAt)).limit(1),
      this.db.select().from(calls).where(and(eq(calls.tenantId, tenantId), eq(calls.leadId, leadId), eq(calls.direction, 'phone'))).orderBy(desc(calls.createdAt)).limit(20),
      this.db.select({ n: count() }).from(conversations).where(and(eq(conversations.leadId, leadId), eq(conversations.optedOut, true))),
    ]);
    // A yes is for the number it was given for.
    const valid = consent && phone && consent.phone === uaeNumber(phone) ? consent : null;
    const blocks = callBlocks({
      now, on: s.voice.phone.enabled && s.assistant.enabled && this.ai.available, approval: s.voice.phone.approval, number: s.voice.phone.number, from: s.voice.phone.from, to: s.voice.phone.to, line: !!v?.sipTrunk, recording: !!v?.recordingBucket && !!config.s3Recording,
      phone, consent: valid ? { at: valid.givenAt, revokedAt: valid.revokedAt } : null, dncrCheckedAt: valid?.dncrCheckedAt ?? null, optedOut: out.n > 0,
      earlier: earlier.map((e) => ({ at: e.createdAt, state: e.state, end: e.end })),
    });
    return { consent: consent ?? null, earlier, blocks, s };
  }

  async forLead(actor: Actor, leadId: string, now = new Date()) {
    // A lead in the pool belongs to nobody yet, so there is nobody to phone them. Whoever may open the
    // lead gets that answer rather than a refusal, which would take the whole lead page down with it.
    if ((await this.leads.load(this.db, actor.tenantId, leadId)).inPool) return { offered: false, consent: null, blocks: [], calls: [] };
    const lead = await this.lead(actor, leadId, 'leads.read');
    const { consent, earlier, blocks, s } = await this.standing(actor.tenantId, leadId, lead.phone, now);
    return { offered: s.voice.phone.enabled, consent: consent && { way: consent.way, words: consent.words, phone: consent.phone, givenAt: consent.givenAt, dncrCheckedAt: consent.dncrCheckedAt, revokedAt: consent.revokedAt }, blocks: blocks.map((b) => ({ code: b, text: CALL_BLOCK_WORDS[b] })), calls: earlier.map((c) => ({ id: c.id, state: c.state, end: c.end, about: c.about, at: c.createdAt, seconds: c.seconds, conversationId: c.conversationId })) };
  }

  async addConsent(actor: Actor, leadId: string, d: { way: ConsentWay; words: string; givenAt: Date }) {
    const lead = await this.lead(actor, leadId, 'leads.update');
    const phone = uaeNumber(lead.phone);
    if (!phone) throw new BadRequestException('The lead needs a UAE phone number first');
    if (d.givenAt > new Date()) throw new BadRequestException('The date can\'t be in the future');
    await this.db.insert(callConsents).values({ tenantId: actor.tenantId, leadId, phone, way: d.way, words: d.words, givenAt: d.givenAt, recordedById: actor.id });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'call.consent_recorded', entity: 'lead', entityId: leadId, data: { way: d.way } });
    return this.forLead(actor, leadId);
  }

  async changeConsent(actor: Actor, leadId: string, d: { revoke?: boolean; dncrClear?: boolean }) {
    await this.lead(actor, leadId, 'leads.update');
    const now = new Date();
    const set = d.revoke ? { revokedAt: now } : { dncrCheckedAt: now, dncrCheckedById: actor.id };
    const rows = await this.db.update(callConsents).set(set).where(and(eq(callConsents.leadId, leadId), isNull(callConsents.revokedAt))).returning({ id: callConsents.id });
    if (!rows.length) throw new BadRequestException('Write down their consent first');
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: d.revoke ? 'call.consent_withdrawn' : 'call.registry_checked', entity: 'lead', entityId: leadId });
    return this.forLead(actor, leadId);
  }

  /** Phones a lead. Every rule is checked here, whatever the screen showed. */
  async dial(actor: Actor, leadId: string, d: { about: string; language?: Lang }, now = new Date()) {
    const lead = await this.lead(actor, leadId, 'leads.update');
    const id = randomUUID();
    const call = await this.db.transaction(async (tx) => {
      // Two people pressing at once make one call.
      await this.leads.load(tx, actor.tenantId, leadId, true);
      const { blocks, s } = await this.standing(actor.tenantId, leadId, lead.phone, now);
      if (blocks.length) throw new BadRequestException({ message: blocks.map((b) => CALL_BLOCK_WORDS[b]).join('. '), blocks });
      const used = await this.usedToday(actor.tenantId, now);
      if (used.seconds + s.voice.maxMinutes * 60 > s.voice.dailyMinutes * 60) throw new BadRequestException('Today\'s call minutes are used up');
      const lang = d.language ?? 'en';
      const { chat } = await this.chats.open({ tenantId: actor.tenantId, channel: 'voice', language: lang, externalId: `call:${id}`, contact: { name: lead.name, phone: lead.phone ?? undefined, email: lead.email ?? undefined } });
      await tx.update(conversations).set({ leadId }).where(eq(conversations.id, chat.id));
      const [row] = await tx.insert(calls).values({ id, tenantId: actor.tenantId, direction: 'phone', conversationId: chat.id, leadId, room: `call-${id}`, language: lang, about: d.about, startedById: actor.id, maxSeconds: s.voice.maxMinutes * 60, createdAt: now }).returning();
      return { ...row, number: s.voice.phone.number };
    });
    await this.closeLater(call, now);
    try {
      const recordingId = await this.line.dial({ room: call.room, callId: id, to: uaeNumber(lead.phone)!, from: uaeNumber(call.number)!, seconds: call.maxSeconds });
      await this.db.update(calls).set({ recordingId }).where(eq(calls.id, id));
    } catch (e) {
      this.log.warn(`Call not placed: ${(e as Error).message}`);
      await this.finish(await this.find(id), 'error');
      throw new BadRequestException('The call couldn\'t be placed');
    }
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'call.placed', entity: 'lead', entityId: leadId, data: { callId: id } });
    return { id };
  }

  /** The register of calls the regulations ask for, and the use of the minutes. */
  async list(actor: Actor, now = new Date()) {
    const s = await this.settings.get(actor.tenantId);
    const f = await this.access.filter(actor, 'leads.read');
    const rows = await this.db.select({ c: calls, by: users.name }).from(calls).leftJoin(users, eq(calls.startedById, users.id)).where(eq(calls.tenantId, actor.tenantId)).orderBy(desc(calls.createdAt)).limit(200);
    const used = await this.usedToday(actor.tenantId, now);
    return {
      ready: !!config.voice, web: await this.webOn(actor.tenantId), usedMinutes: Math.ceil(used.seconds / 60), dailyMinutes: s.voice.dailyMinutes,
      // A website call with nobody attached yet belongs to the managers, like a chat.
      calls: f.kind === 'all' ? rows.map(({ c, by }) => ({ id: c.id, direction: c.direction, state: c.state, end: c.end, about: c.about, language: c.language, at: c.createdAt, seconds: c.seconds, leadId: c.leadId, conversationId: c.conversationId, by, recorded: !!c.recordingId })) : [],
    };
  }
}
