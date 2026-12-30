// The OpenAI format (chat completions): Steward's adapter, plus what it does not know about the many services that speak it.
import { OpenAICompatProvider, type Provider, type ProviderMessage, type Usage } from '@mainactordev/steward'
import { allowedFields, ask, CALL_MS, cutAnswer, keyHeaders, type CallOptions } from './http.ts'
import type { RefusalKind } from './refusal.ts'

/** Where services differ. The test of a model finds it out. */
export interface OpenAIWays { answerLimit: 'max_tokens' | 'max_completion_tokens'; usageAsked: boolean }

/** What z.ai's own error codes mean (docs.z.ai, "Errors"). It answers 429 for an empty account too. */
function zaiKind(code: number): RefusalKind | undefined {
  if (code === 1113 || (code >= 1308 && code <= 1321)) return 'credit'
  return code === 1301 ? 'sensitive' : code === 1261 ? 'context' : undefined
}
const isZai = (address: string): boolean => new URL(address).hostname === 'api.z.ai'

const REASONS: Record<string, string> = { function_call: 'tool_calls', content_filter: 'sensitive' }

/** What the adapter does not report: whether the stream came to its end, and the numbers of an answer without any text. */
class StreamEnd {
  whole = false
  failed = false
  finish: string | null = null
  usage: Usage | null = null

  watch(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
    const decoder = new TextDecoder()
    let rest = ''
    const line = (text: string) => {
      if (!text.startsWith('data:')) return
      interface Chunk {
        error?: unknown; choices?: { finish_reason?: string | null }[]
        usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } | null } | null
      }
      let chunk: Chunk
      try { chunk = Object(JSON.parse(text.slice(5))) as Chunk } catch { return }
      if (chunk.error) this.failed = true
      this.finish = chunk.choices?.[0]?.finish_reason || this.finish
      const u = chunk.usage
      if (u && u.prompt_tokens !== undefined && u.completion_tokens !== undefined) {
        this.usage = {
          promptTokens: u.prompt_tokens, completionTokens: u.completion_tokens,
          cacheReadTokens: u.prompt_tokens_details?.cached_tokens ?? 0, cacheWriteTokens: u.prompt_tokens_details?.cache_write_tokens ?? 0,
        }
      }
    }
    return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform: (bytes, out) => {
        const lines = (rest + decoder.decode(bytes, { stream: true })).split('\n')
        rest = lines.pop()!
        for (const l of lines) line(l.trim())
        out.enqueue(bytes)
      },
      flush: () => {
        line(rest.trim())
        this.whole = true
      },
    }))
  }
}

/** Arguments that are not JSON were already answered with an error. Sent back as they are, the service may refuse the whole history. */
function readable(messages: ProviderMessage[]): ProviderMessage[] {
  const ok = (json: string) => { try { JSON.parse(json); return true } catch { return false } }
  return messages.map(m => m.tool_calls?.some(c => !ok(c.function.arguments))
    ? { ...m, tool_calls: m.tool_calls.map(c => ok(c.function.arguments) ? c : { ...c, function: { ...c.function, arguments: '{}' } }) } : m)
}

/** The fields that a model has of its own. Those of the owner come first, so they never replace one of Corpo's. */
export const openaiFields = ({ effort, extra }: Pick<CallOptions, 'effort' | 'extra'>) => ({ ...(effort ? { reasoning_effort: effort } : {}), ...allowedFields(extra, effort ? ['reasoning_effort'] : []) })

export function openaiProvider({ answerLimit, usageAsked, timeoutMs = CALL_MS, ...o }: CallOptions & OpenAIWays): Provider {
  return {
    model: o.model,
    async complete(messages, tools, opts) {
      const end = new StreamEnd()
      const adapter = new OpenAICompatProvider({ baseUrl: o.address, apiKey: '', model: o.model, timeoutMs }, {
        // Every repeat needs its own reservation, so the runner repeats and nobody else.
        retry: { maxRetries: 0, initialDelayMs: 0, maxDelayMs: 0 },
        fetchImpl: async (url, init) => {
          const { stream_options, max_tokens, ...body } = JSON.parse(String(init!.body)) as Record<string, unknown>
          const all = { ...openaiFields(o), ...body, ...(usageAsked ? { stream_options } : {}), [answerLimit]: max_tokens }
          const res = await ask(String(url), { ...init, headers: { 'content-type': 'application/json', ...keyHeaders(o) }, body: JSON.stringify(all) },
            error => isZai(o.address) ? zaiKind(Number(error.code)) : undefined)
          return res.body ? new Response(end.watch(res.body), { status: res.status, headers: res.headers }) : res
        },
      })
      let answer
      try {
        answer = await adapter.complete(readable(messages), tools, { ...opts, onDelta: opts.onDelta ?? (() => {}) })
      } catch (e) {
        // The adapter calls an answer without text a failure. When all of it was thinking, the reason and the numbers are still there.
        if (!end.whole || !end.finish) throw end.whole ? cutAnswer() : e
        answer = { message: { role: 'assistant' as const, content: null }, finishReason: end.finish, usage: end.usage }
      }
      if (end.failed || !end.finish || end.finish === 'network_error') throw cutAnswer()
      return { ...answer, finishReason: REASONS[end.finish] ?? end.finish, usage: end.usage }
    },
  }
}
