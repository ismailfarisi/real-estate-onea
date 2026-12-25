import { AiProviderError, type AiMessage, type AiProvider, type AiReply, type AiRequest } from './ai.types.js';

const RETRYABLE = new Set([408, 409, 425, 429]);

interface Completion {
  model?: string;
  error?: { message?: string; code?: number };
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  choices?: { finish_reason?: string; message?: { content?: string | null; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
}

const toWire = (m: AiMessage) =>
  m.role === 'tool' ? { role: 'tool', tool_call_id: m.toolCallId, content: m.content }
  : m.role === 'assistant' && m.toolCalls?.length
    ? { role: 'assistant', content: m.content || null, tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) } })) }
    : { role: m.role, content: m.content };

/**
 * OpenRouter's chat API, which most model services also speak. Asks OpenRouter to use only providers
 * that don't keep or train on what is sent, since chats hold visitors' names and phone numbers.
 */
export class OpenRouterProvider implements AiProvider {
  readonly name = 'openrouter' as const;
  constructor(private readonly o: { apiKey: string; baseUrl: string; timeoutMs: number }) {}

  async chat(req: AiRequest): Promise<AiReply> {
    try {
      return await this.once(req);
    } catch (e) {
      if (!(e instanceof AiProviderError) || !e.retryable) throw e;
      await new Promise((r) => setTimeout(r, 400));
      return this.once(req);
    }
  }

  private async once(req: AiRequest): Promise<AiReply> {
    const openRouter = this.o.baseUrl.includes('openrouter.ai');
    let res: Response;
    let body: Completion;
    try {
      res = await fetch(`${this.o.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${this.o.apiKey}` },
        body: JSON.stringify({
          model: req.model,
          messages: req.messages.map(toWire),
          max_tokens: req.maxTokens ?? 700,
          ...(req.tools?.length ? { tools: req.tools.map((t) => ({ type: 'function', function: t })), tool_choice: 'auto' } : {}),
          ...(openRouter ? { usage: { include: true }, provider: { data_collection: 'deny' } } : {}),
        }),
        signal: AbortSignal.timeout(this.o.timeoutMs),
      });
      body = (await res.json().catch(() => ({}))) as Completion;
    } catch (e) {
      throw new AiProviderError(`The AI service didn't answer: ${(e as Error).message}`, (e as Error).name !== 'TimeoutError');
    }
    // OpenRouter can answer 200 with an error inside when the model's own host fails.
    const status = res.ok ? body.error?.code : res.status;
    if (!res.ok || body.error) throw new AiProviderError(`The AI service answered ${status ?? 'an error'}`, !!status && (RETRYABLE.has(status) || status >= 500), status);
    const m = body.choices?.[0]?.message;
    if (!m) throw new AiProviderError('The AI service sent an empty answer', true);
    return {
      text: (m.content ?? '').trim(),
      toolCalls: (m.tool_calls ?? []).flatMap((c, i) => {
        if (!c.function?.name) return [];
        let args: unknown = {};
        try {
          args = JSON.parse(c.function.arguments || '{}');
        } catch {
          args = { _unreadable: true };
        }
        return [{ id: c.id ?? `call_${i}`, name: c.function.name, arguments: args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : {} }];
      }),
      usage: { inputTokens: body.usage?.prompt_tokens ?? 0, outputTokens: body.usage?.completion_tokens ?? 0, costUsd: typeof body.usage?.cost === 'number' ? body.usage.cost : null },
      model: body.model ?? req.model,
    };
  }
}
