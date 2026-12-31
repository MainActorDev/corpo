// From a saved model to something that can be called.
import type { Provider } from '@mainactordev/steward'
import type { Effort, KeyHeader, ProviderFormat } from '../api-types.ts'
import type { Price } from '../engine/limits.ts'
import { anthropicFields, anthropicProvider, HIDDEN_TOKENS } from './anthropic.ts'
import type { CallOptions } from './http.ts'
import { openaiFields, openaiProvider, type OpenAIWays } from './openai.ts'

export interface ProviderRow {
  id: string; name: string; format: ProviderFormat; address: string; key_header: KeyHeader; sealed: string | null
  key_added_at: number | null; key_used_at: number | null; key_removed: number; rev: number; created_at: number
}
export interface ModelRow {
  id: string; provider_id: string; model: string; name: string; context_tokens: number; max_output_tokens: number
  price_in: number | null; price_cached: number | null; price_write: number | null; price_out: number | null
  effort: Effort | null; extra: string; prompt_cache: number
  answer_limit: OpenAIWays['answerLimit']; usage_asked: number; thinking_field: number; reports_usage: number | null
  /** Whether it reads pictures. Null: not known. */
  images: number | null
  /** How the last test of that went, as JSON. */
  images_test: string | null
  /** Set after a failure, as JSON. */
  rest: string | null
  tested_at: number | null; test_result: string | null; test_status: number | null; rev: number; created_at: number
}

/** A model that can be called now. It is asked for again before every call, so that every change counts at once. */
export interface ModelInUse {
  /** Of the saved model. Null for one that is not in the database. */
  id: string | null
  /** The id at the service, saved with what a call costs. */
  model: string
  /** The provider, by the name that the owner gave it. */
  who: string
  /** Null: there is no price for each call. */
  price: Price | null
  maxOutputTokens: number
  /** What it can read at once, with its answer. */
  contextTokens: number
  /** Of the key, the address and the model that this call uses, see revOf. */
  rev: string
  /** What a request has besides messages and tools, for the highest number of its tokens. */
  fields(maxTokens: number): object
  /** Whether it reads pictures. Null: not known, so the first picture finds it out. */
  images: boolean | null
  /** Tokens that the service adds by itself. */
  hiddenTokens: number
  provider: Provider
}
/** Or in plain words why no model can be called. `noKey`: only because its key was removed. */
export type ModelAnswer = ModelInUse | { none: string; noKey?: true }

export interface ConnectOptions { timeoutMs?: number | undefined; onThought?: (() => void) | undefined }

export const priceOf = (m: ModelRow): Price | null =>
  m.price_in === null ? null : { input: m.price_in, cachedInput: m.price_cached!, cacheWrite: m.price_write, output: m.price_out! }

/** The coordinator only decides who works, so little thinking is enough for it. */
export const effortFor = (m: ModelRow, routing: boolean): Effort | null => m.effort && routing && m.effort !== 'minimal' ? 'low' : m.effort

export function connect(p: ProviderRow, m: ModelRow, key: string | null, effort: Effort | null, { timeoutMs, onThought }: ConnectOptions = {}): ModelInUse {
  const o: CallOptions = { model: m.model, address: p.address, key, keyHeader: p.key_header, effort, extra: JSON.parse(m.extra) as Record<string, unknown>, timeoutMs }
  const isAnthropic = p.format === 'anthropic'
  return {
    id: m.id, model: m.model, who: p.name, price: priceOf(m),
    // Of a small context the answer never takes more than half.
    maxOutputTokens: Math.min(m.max_output_tokens, Math.floor(m.context_tokens / 2)), contextTokens: m.context_tokens, rev: `${p.rev}.${m.rev}`,
    fields: max => isAnthropic ? { max_tokens: max, ...anthropicFields(o) } : { [m.answer_limit]: max, ...openaiFields(o) },
    images: m.images === null ? null : m.images === 1,
    hiddenTokens: isAnthropic ? HIDDEN_TOKENS : 0,
    provider: isAnthropic
      ? anthropicProvider({ ...o, promptCache: m.prompt_cache === 1, thinkingField: m.thinking_field === 1, onThought })
      : openaiProvider({ ...o, answerLimit: m.answer_limit, usageAsked: m.usage_asked === 1 }),
  }
}
