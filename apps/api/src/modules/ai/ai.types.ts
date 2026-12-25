import type { Lang, Needs } from '@re/shared';

/** A step in a conversation with a model. Tool results answer the call with the same id. */
export type AiMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: AiToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface AiToolCall { id: string; name: string; arguments: Record<string, unknown> }

export interface AiTool {
  name: string;
  description: string;
  /** JSON Schema of the arguments. */
  parameters: Record<string, unknown>;
}

/** What the built-in assistant needs to know, which a model reads from its instructions instead. */
export interface GuidedContext {
  lang: Lang;
  needs: Needs;
  contact: { name?: string; phone?: string; email?: string };
  /** Homes already shown in this chat, oldest first. */
  shown: { reference: string; title: string }[];
  /** How many of those came with the last answer that had any. */
  lastShown: number;
  assistantName: string;
  /** The home whose page the visitor is on. */
  current?: { reference: string; title: string };
  viewings: { id: string; reference: string; label: string }[];
  /** Viewing times offered with the last message, and what they are for. */
  offered: { labels: string[]; reference: string; viewingId?: string } | null;
  /** A viewing they picked before leaving their details. */
  wanted: { reference: string; time: string; viewingId?: string } | null;
  now: Date;
  voice: boolean;
  /** Investment figures can be given. */
  investors: boolean;
  vocabulary: Vocabulary;
}

/** The names a search can use: this brokerage's areas (in every language) and amenities. */
export interface Vocabulary {
  areas: { slug: string; names: string[] }[];
  amenities: string[];
}

export interface AiRequest {
  messages: AiMessage[];
  tools?: AiTool[];
  model: string;
  maxTokens?: number;
  guided?: GuidedContext;
}

export interface AiUsage { inputTokens: number; outputTokens: number; costUsd: number | null }

export interface AiReply { text: string; toolCalls: AiToolCall[]; usage: AiUsage; model: string; /** Short answers to offer as buttons. */ choices?: string[] }

export interface AiProvider {
  readonly name: 'guided' | 'openrouter';
  chat(req: AiRequest): Promise<AiReply>;
}

/** The model service failed. retryable: the request was fine, the service wasn't. */
export class AiProviderError extends Error {
  constructor(message: string, readonly retryable: boolean, readonly status?: number) {
    super(message);
  }
}
