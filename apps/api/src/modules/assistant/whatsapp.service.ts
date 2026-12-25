import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../../config.js';
import { CHAT_MAX_TEXT } from '@re/shared';
import { OutboxService, PermanentError, type OutboxRow } from '../outbox/outbox.service.js';
import { SecretsService } from '../settings/secrets.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { AssistantService } from './assistant.service.js';
import { ChatsService } from './chats.service.js';
import { plain } from './understand.js';

const same = (a: string, b: string) => { const x = Buffer.from(a); const y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

interface Incoming { entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; contacts?: { wa_id?: string; profile?: { name?: string } }[]; messages?: { id?: string; from?: string; type?: string; text?: { body?: string } }[] } }[] }[] }

/**
 * WhatsApp Business (Meta's Cloud API) as another way into the same assistant. It stays off until
 * the brokerage saves its keys and switches it on; the website chat works without it.
 */
@Injectable()
export class WhatsappService implements OnModuleInit {
  private readonly log = new Logger('WhatsApp');
  constructor(
    private readonly outbox: OutboxService,
    private readonly secrets: SecretsService,
    private readonly settings: SettingsService,
    private readonly assistant: AssistantService,
    private readonly chats: ChatsService,
  ) {}

  onModuleInit() {
    this.outbox.register('whatsapp', (row) => this.send(row));
  }

  async verify(tenantSlug: string, mode?: string, token?: string) {
    const t = await this.assistant.tenant(tenantSlug);
    const want = await this.secrets.get(t.id, 'whatsappVerifyToken');
    return mode === 'subscribe' && !!want && !!token && same(token, want);
  }

  /** Checks Meta's signature, then answers each message after Meta has had its 200. */
  async accept(tenantSlug: string, raw: Buffer | undefined, signature: string | undefined, body: unknown): Promise<{ ok: boolean; work: Promise<void> }> {
    const t = await this.assistant.tenant(tenantSlug);
    const [secret, s] = await Promise.all([this.secrets.get(t.id, 'whatsappAppSecret'), this.settings.get(t.id)]);
    if (!secret || !raw || !signature || !same(signature, `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`)) return { ok: false, work: Promise.resolve() };
    if (!s.whatsapp.enabled || !(await this.assistant.on(t.id)).chat) return { ok: true, work: Promise.resolve() };
    const messages = ((body as Incoming).entry ?? []).flatMap((e) => (e.changes ?? []).flatMap((c) => (c.value?.metadata?.phone_number_id === s.whatsapp.phoneNumberId ? (c.value?.messages ?? []).map((m) => ({ m, name: c.value?.contacts?.find((x) => x.wa_id === m.from)?.profile?.name })) : [])));
    const work = (async () => {
      for (const { m, name } of messages.slice(0, 50)) {
        if (m.type !== 'text' || !m.id || !m.text?.body || !/^\d{7,15}$/.test(m.from ?? '')) continue;
        try {
          const text = m.text.body.slice(0, CHAT_MAX_TEXT);
          // The number they write from is theirs, so it needs no asking.
          const chat = (await this.chats.byExternal(t.id, 'whatsapp', m.from!)) ?? (await this.assistant.start(t, { channel: 'whatsapp', lang: this.assistant.langFor(t, /[\u0600-\u06ff]/.test(plain(text)) ? 'ar' : 'en'), externalId: m.from!, contact: { phone: `+${m.from}`, ...(name && !/[<>]/.test(name) ? { name: name.slice(0, 80) } : {}) } })).chat;
          await this.assistant.receive(chat.id, t, text, { externalId: `whatsapp:${m.id}` });
        } catch (e) {
          this.log.error((e as Error).stack ?? String(e));
        }
      }
    })();
    return { ok: true, work };
  }

  private async send(row: OutboxRow) {
    const s = await this.settings.get(row.tenantId);
    const token = await this.secrets.get(row.tenantId, 'whatsappToken');
    if (!s.whatsapp.enabled || !s.whatsapp.phoneNumberId || !token) throw new PermanentError('WhatsApp is not connected');
    const p = row.payload as { to: string; text: string };
    const res = await fetch(`${process.env.WHATSAPP_API_URL ?? 'https://graph.facebook.com'}/${config.metaGraphVersion}/${s.whatsapp.phoneNumberId}/messages`, {
      method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: p.to, type: 'text', text: { body: p.text.slice(0, 4096), preview_url: false } }), signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return;
    const detail = (await res.text().catch(() => '')).slice(0, 200);
    if (res.status >= 400 && res.status < 500 && res.status !== 429) throw new PermanentError(`WhatsApp refused the message (${res.status}): ${detail}`);
    throw new Error(`WhatsApp answered ${res.status}: ${detail}`);
  }
}
