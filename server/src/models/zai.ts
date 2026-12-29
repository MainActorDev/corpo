// GLM through z.ai's pay-as-you-go API: Steward's OpenAI adapter, plus what z.ai needs and the adapter does not know.
import { OpenAICompatProvider, ProviderError, type Provider, type ProviderMessage, type Usage } from '@mainactordev/steward'
import type { Effort } from './catalog.ts'
import { kindOfStatus, ModelRefusal, neverConnected, NotReached, type RefusalKind } from './refusal.ts'

export const CALL_MS = 10 * 60_000
const MAX_RETRY_AFTER_MS = 30_000
const MAX_ERROR_BYTES = 64 * 1024

/** Sent with every call. Thinking cannot be switched off. "clear_thinking" says that earlier thinking is not sent back. */
export const thinkingFields = (effort: Effort) => ({ reasoning_effort: effort, thinking: { type: 'enabled', clear_thinking: true } })

/** z.ai answers 429 for an empty account too. Its own code tells the two apart (docs.z.ai, "Errors"). */
function kindOf(status: number, code: number): RefusalKind {
  if (code === 1113 || (code >= 1308 && code <= 1321)) return 'credit'
  if (code === 1301) return 'sensitive'
  if (code === 1261) return 'context'
  return kindOfStatus(status)
}

async function refusalOf(res: Response): Promise<Error> {
  let code = 0
  try {
    const chunks: Uint8Array[] = []
    let size = 0
    for await (const chunk of res.body ?? []) {
      chunks.push(chunk)
      if ((size += chunk.length) > MAX_ERROR_BYTES) break
    }
    code = Number((JSON.parse(Buffer.concat(chunks).toString('utf8')) as { error?: { code?: unknown } }).error?.code) || 0
  } catch { /* the status is enough */ }
  if (res.status >= 400 && res.status < 500 && res.status !== 408) {
    const after = Number(res.headers.get('retry-after')) * 1000
    return new ModelRefusal(kindOf(res.status, code), res.status, after > 0 ? Math.min(after, MAX_RETRY_AFTER_MS) : 0)
  }
  return new ProviderError('the model service failed', 'PROVIDER_UNAVAILABLE', res.status, true)
}

/** What the adapter does not report: whether the stream came to its end, and the numbers of an answer without any text. */
class StreamEnd {
  whole = false
  finish: string | null = null
  usage: Usage | null = null

  watch(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
    const decoder = new TextDecoder()
    let rest = ''
    const line = (text: string) => {
      if (!text.startsWith('data:')) return
      let chunk: { choices?: { finish_reason?: string | null }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null } | null }
      try { chunk = Object(JSON.parse(text.slice(5))) as typeof chunk } catch { return }
      this.finish = chunk.choices?.[0]?.finish_reason || this.finish
      const u = chunk.usage
      if (u && u.prompt_tokens !== undefined && u.completion_tokens !== undefined) {
        this.usage = { promptTokens: u.prompt_tokens, completionTokens: u.completion_tokens, cacheReadTokens: u.prompt_tokens_details?.cached_tokens ?? 0 }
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

export function zaiProvider({ model, baseUrl, key, effort, timeoutMs = CALL_MS }: { model: string; baseUrl: string; key: string; effort: Effort; timeoutMs?: number }): Provider {
  return {
    model,
    async complete(messages, tools, opts) {
      const end = new StreamEnd()
      const adapter = new OpenAICompatProvider({ baseUrl, apiKey: key, model, timeoutMs }, {
        // Every repeat needs its own reservation, so the runner repeats and nobody else.
        retry: { maxRetries: 0, initialDelayMs: 0, maxDelayMs: 0 },
        fetchImpl: async (url, init) => {
          const body = { ...JSON.parse(String(init!.body)) as object, ...thinkingFields(effort) }
          // A redirect would carry the key to another address.
          const res = await fetch(url, { ...init, body: JSON.stringify(body), redirect: 'error' }).catch(e => { throw neverConnected(e) ? new NotReached() : e })
          if (!res.ok) throw await refusalOf(res)
          return res.body ? new Response(end.watch(res.body), { status: res.status, headers: res.headers }) : res
        },
      })
      let answer
      try {
        answer = await adapter.complete(readable(messages), tools, { ...opts, onDelta: opts.onDelta ?? (() => {}) })
      } catch (e) {
        // The adapter calls an answer without text a failure. When all of it was thinking, the reason and the numbers are still there.
        if (!end.whole || !end.finish) throw e
        answer = { message: { role: 'assistant' as const, content: null }, finishReason: end.finish, usage: end.usage }
      }
      // Without a reason at its end the stream was cut, and half an answer must not be used.
      if (!end.finish || end.finish === 'network_error') throw new ProviderError('the answer was cut', 'PROVIDER_UNAVAILABLE', undefined, true)
      return { ...answer, finishReason: end.finish, usage: end.usage }
    },
  }
}
