import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { DUBAI_OFFSET_MINUTES } from '@re/shared';
import { and, count, eq, gte, sql, sum } from 'drizzle-orm';
import { alerts } from '../../common/alerts.js';
import { config } from '../../config.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { aiUsage } from '../../database/schema.js';
import { scrub } from '../outbox/outbox.service.js';
import { SecretsService } from '../settings/secrets.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { AiProviderError, type AiProvider, type AiReply, type AiRequest } from './ai.types.js';
import { GuidedProvider } from './guided.provider.js';
import { OpenRouterProvider } from './openrouter.provider.js';

/** US dollars per million tokens, used only when the provider doesn't say what a call cost. High on purpose. */
const CAUTIOUS_PRICE = { input: 5, output: 25 };

/** First moment of the calendar month in Dubai. */
export function monthStart(now = new Date()) {
  const local = new Date(now.getTime() + DUBAI_OFFSET_MINUTES * 60_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - DUBAI_OFFSET_MINUTES * 60_000);
}

export type AiPurpose = 'chat' | 'search' | 'follow_up' | 'voice' | 'investor';
export interface AiCall { tenantId: string; purpose: AiPurpose; conversationId?: string }

/**
 * Every call to a model goes through here: it picks the provider and model for the brokerage, stops
 * at the month's budget, falls back to the built-in assistant when the model can't be used, and logs
 * what each call cost. The log never holds what was said.
 */
@Injectable()
export class AiService {
  private readonly log = new Logger('AI');
  private readonly guided = new GuidedProvider();
  /** Tests put a scripted model here. */
  override: AiProvider | null = null;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly settings: SettingsService,
    private readonly secrets: SecretsService,
  ) {}

  /** Whether the assistant can run at all on this server. */
  get available() {
    return config.ai.provider !== 'off' || !!this.override;
  }

  async spent(tenantId: string, now = new Date()) {
    const [r] = await this.db.select({ usd: sum(aiUsage.costUsd) }).from(aiUsage).where(and(eq(aiUsage.tenantId, tenantId), gte(aiUsage.createdAt, monthStart(now))));
    return Number(r?.usd ?? 0);
  }

  /** The provider and model a brokerage uses, or why it is on the built-in assistant. */
  async choose(tenantId: string): Promise<{ provider: AiProvider; model: string; reason?: 'no_key' | 'no_model' | 'budget' | 'guided' }> {
    if (this.override) return { provider: this.override, model: 'test/model' };
    const guided = (reason: 'no_key' | 'no_model' | 'budget' | 'guided') => ({ provider: this.guided as AiProvider, model: 'guided', reason });
    if (config.ai.provider !== 'openrouter') return guided('guided');
    const s = (await this.settings.get(tenantId)).assistant;
    const apiKey = (await this.secrets.get(tenantId, 'aiKey')) || config.ai.apiKey;
    if (!apiKey) return guided('no_key');
    const model = s.model || config.ai.model;
    if (!model) return guided('no_model');
    if ((await this.spent(tenantId)) >= s.monthlyBudgetUsd) return guided('budget');
    return { provider: new OpenRouterProvider({ apiKey, baseUrl: config.ai.baseUrl, timeoutMs: config.ai.timeoutMs }), model };
  }

  /**
   * One call. When the budget is spent or no key is set, the built-in assistant answers. When the model
   * fails it throws AiProviderError, and the caller finishes with guidedChat.
   */
  async chat(call: AiCall, req: Omit<AiRequest, 'model'>): Promise<AiReply & { provider: AiProvider['name'] }> {
    const { provider, model, reason } = await this.choose(call.tenantId);
    if (reason === 'budget') void alerts().notify(`ai-budget:${call.tenantId}`, 'The month\'s AI budget is used up, so the assistant is on its built-in replies.');
    if (provider.name === 'guided') return { ...(await provider.chat({ ...req, model })), provider: 'guided' };
    const start = Date.now();
    try {
      const r = await provider.chat({ ...req, model });
      const estimate = (r.usage.inputTokens * CAUTIOUS_PRICE.input + r.usage.outputTokens * CAUTIOUS_PRICE.output) / 1e6;
      await this.record(call, { model: r.model, inputTokens: r.usage.inputTokens, outputTokens: r.usage.outputTokens, costUsd: (r.usage.costUsd ?? estimate).toFixed(6), estimated: r.usage.costUsd === null, ms: Date.now() - start });
      return { ...r, provider: provider.name };
    } catch (e) {
      const message = scrub((e as Error).message);
      await this.record(call, { model, ok: false, error: message.slice(0, 300), ms: Date.now() - start });
      this.log.warn(`${call.purpose}: ${message}`);
      void alerts().notify('ai', `The AI model could not be used (${message}). The built-in assistant is answering.`);
      throw e instanceof AiProviderError ? e : new AiProviderError(message, false);
    }
  }

  /** The built-in assistant, whatever is set up. Used to finish a reply after a model failed. */
  async guidedChat(req: Omit<AiRequest, 'model'>): Promise<AiReply & { provider: 'guided' }> {
    return { ...(await this.guided.chat({ ...req, model: 'guided' })), provider: 'guided' };
  }

  private async record(call: AiCall, v: Partial<typeof aiUsage.$inferInsert> & { model: string }) {
    await this.db.insert(aiUsage).values({ tenantId: call.tenantId, purpose: call.purpose, conversationId: call.conversationId ?? null, ...v }).catch((e: Error) => this.log.error(`Usage not logged: ${e.message}`));
  }

  /** For the admin panel: this month's use by purpose, and how the assistant is set up. */
  async report(tenantId: string) {
    const [rows, choice, s] = await Promise.all([
      this.db
        .select({ purpose: aiUsage.purpose, calls: count(), failed: sql<number>`count(*) filter (where not ${aiUsage.ok})::int`, usd: sum(aiUsage.costUsd), inputTokens: sum(aiUsage.inputTokens), outputTokens: sum(aiUsage.outputTokens) })
        .from(aiUsage)
        .where(and(eq(aiUsage.tenantId, tenantId), gte(aiUsage.createdAt, monthStart())))
        .groupBy(aiUsage.purpose),
      this.choose(tenantId),
      this.settings.get(tenantId),
    ]);
    return {
      available: this.available, provider: choice.provider.name, model: choice.model, reason: choice.reason ?? null,
      budgetUsd: s.assistant.monthlyBudgetUsd, spentUsd: rows.reduce((n, r) => n + Number(r.usd ?? 0), 0),
      byPurpose: rows.map((r) => ({ purpose: r.purpose, calls: r.calls, failed: r.failed, usd: Number(r.usd ?? 0), inputTokens: Number(r.inputTokens ?? 0), outputTokens: Number(r.outputTokens ?? 0) })),
    };
  }
}

@Global()
@Module({ providers: [AiService], exports: [AiService] })
export class AiModule {}
