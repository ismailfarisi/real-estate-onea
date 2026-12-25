import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Actor } from '../../common/actor.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { LeadsService } from '../leads/leads.service.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { StepsService } from '../steps/steps.service.js';
import { AssistantService } from './assistant.service.js';
import { type Chat, type ChatMessage, ChatsService } from './chats.service.js';

/** Someone who hasn't written for this long has probably closed the page, so the answer is emailed too. */
const GONE_MS = 3 * 60_000;

/** What the team does with chats: approve or change a reply, answer themselves, hand back, close. */
@Injectable()
export class InboxService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly chats: ChatsService,
    private readonly assistant: AssistantService,
    private readonly leads: LeadsService,
    private readonly outbox: OutboxService,
    private readonly steps: StepsService,
  ) {}

  /** Sends a held reply, as written or edited. One whose prices are out of date has to be changed first. */
  async approve(actor: Actor, chatId: string, messageId: string, edited?: string) {
    const { chat, message } = await this.chats.waiting(actor, chatId, messageId);
    const text = edited?.trim() || message.text;
    if (text === message.text) {
      const old = await this.assistant.stale(message);
      if (old.length) throw new ConflictException(`${old.join('. ')}. Change the reply before sending it.`);
    }
    if ((message.trace as { followUp?: boolean }).followUp && chat.optedOut) throw new BadRequestException('They have asked not to be messaged again');
    const sent = await this.chats.release(chat, message, actor.id, text);
    await this.also(actor, chat, sent);
    return { ok: true };
  }

  async reject(actor: Actor, chatId: string, messageId: string) {
    const { message } = await this.chats.waiting(actor, chatId, messageId);
    await this.chats.reject(message, actor.id);
    return { ok: true };
  }

  /** A person's own reply. The chat is theirs from then on, and held drafts are dropped. */
  async reply(actor: Actor, chatId: string, text: string) {
    const chat = await this.chats.forStaff(actor, chatId, 'leads.update');
    if (chat.channel === 'voice') throw new BadRequestException('This was a call, so they can\'t read a reply here. Phone or email them instead');
    await this.take(actor, chatId, chat);
    const m = await this.chats.post(chat, { author: 'staff', authorId: actor.id, text: text.trim() });
    await this.also(actor, chat, m!);
    return { ok: true };
  }

  async take(actor: Actor, chatId: string, known?: Chat) {
    const chat = known ?? (await this.chats.forStaff(actor, chatId, 'leads.update'));
    await this.chats.dropWaiting(chat.id);
    await this.steps.cancel(this.db, 'chat', chat.id);
    if (chat.state !== 'staff') {
      await this.chats.patch(chat.id, { state: 'staff', assignedAgentId: chat.assignedAgentId ?? actor.id });
      await this.chats.post(chat, { author: 'system', text: `${actor.name} took over` });
    }
    return { ok: true };
  }

  async handBack(actor: Actor, chatId: string) {
    const chat = await this.chats.forStaff(actor, chatId, 'leads.update');
    if (!(await this.assistant.on(actor.tenantId)).chat) throw new BadRequestException('The assistant is switched off');
    await this.chats.patch(chat.id, { state: 'assistant', handoverReason: null });
    await this.chats.post(chat, { author: 'system', text: `${actor.name} gave the chat back to the assistant` });
    return { ok: true };
  }

  async close(actor: Actor, chatId: string) {
    const chat = await this.chats.forStaff(actor, chatId, 'leads.update');
    await this.chats.dropWaiting(chat.id);
    await this.steps.cancel(this.db, 'chat', chat.id);
    await this.chats.patch(chat.id, { state: 'closed' });
    return { ok: true };
  }

  /** What follows a person's message: the lead counts as contacted, and a visitor who left gets it by email. */
  private async also(actor: Actor, chat: Chat, m: ChatMessage) {
    if (chat.leadId) await this.leads.addActivity(actor, chat.leadId, chat.channel === 'whatsapp' ? 'whatsapp' : 'chat', m.text.slice(0, 1000)).catch(() => undefined);
    const gone = !chat.lastVisitorAt || Date.now() - chat.lastVisitorAt.getTime() > GONE_MS;
    if (chat.channel === 'website' && gone && chat.contact.email && config.email.provider !== 'off') {
      await this.outbox.enqueue(this.db, { tenantId: chat.tenantId, channel: 'email', dedupeKey: `chat:${m.id}`, leadId: chat.leadId, payload: { to: chat.contact.email, subject: chat.language === 'ar' ? 'رد على رسالتك' : 'A reply to your message', text: m.text } });
    }
  }
}
