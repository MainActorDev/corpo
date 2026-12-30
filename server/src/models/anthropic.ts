// The Anthropic format (Messages API). Read on platform.claude.com/docs: the pages Messages, Streaming, Handle tool calls,
// Stop reasons, Prompt caching, Errors, Versioning and Turn off thinking.
import { ProviderError, type Provider, type ProviderMessage, type ProviderTool, type Usage } from '@mainactordev/steward'
import { allowedFields, ask, CALL_MS, cutAnswer, keyHeaders, type CallOptions } from './http.ts'

/** Services that copy this format name this version in their documents. Nothing that Corpo sends or reads differs in the newer one. */
export const VERSION = '2023-06-01'

export interface AnthropicWays {
  promptCache: boolean
  /** Says that thinking is off. Left out only for a service that does not know the field. */
  thinkingField: boolean
}

/** At least the tokens of the text that a service adds by itself when there are tools. The largest number in Anthropic's price list is 804. */
export const HIDDEN_TOKENS = 1000

type Cache = { cache_control?: { type: 'ephemeral' } }
type Text = { type: 'text'; text: string } & Cache
interface Picture { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
type Block = Text | (Picture & Cache) | ({ type: 'tool_use'; id: string; name: string; input: object } & Cache) | ({ type: 'tool_result'; tool_use_id: string; content?: string } & Cache)
export interface Turn { role: 'user' | 'assistant'; content: Block[] }

const MARK = { cache_control: { type: 'ephemeral' } } as const

/** Ids that another service made can hold signs that are not allowed here. The same id gets the same new one everywhere in a request. */
function idsFor(messages: readonly ProviderMessage[]): (id: string) => string {
  const all = new Set(messages.flatMap(m => (m.tool_calls ?? []).map(c => c.id)))
  const taken = new Set([...all].filter(id => /^[\w-]+$/.test(id)))
  const names = new Map([...taken].map(id => [id, id]))
  return id => {
    let name = names.get(id)
    if (name) return name
    const clean = id.replace(/[^\w-]/g, '_') || 'call'
    name = clean
    for (let n = 2; taken.has(name); n++) name = `${clean}_${n}`
    taken.add(name)
    names.set(id, name)
    return name
  }
}

/** The arguments of a call as an object. What was not one was already answered with an error. */
function inputOf(json: string): object {
  try {
    const value: unknown = JSON.parse(json)
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {}
  } catch { return {} }
}

/** The saved history in this format: turns that alternate, with all results of one step together at the start of one user turn. */
export function turnsOf(messages: readonly ProviderMessage[]): Turn[] {
  const idOf = idsFor(messages)
  const turns: Turn[] = []
  const add = (role: Turn['role'], blocks: Block[]) => {
    if (blocks.length === 0) return
    const last = turns.at(-1)
    if (last?.role === role) last.content.push(...blocks)
    else turns.push({ role, content: blocks })
  }
  // A block without a visible sign is refused.
  const text = (content: string | null): Block[] => content?.trim() ? [{ type: 'text', text: content }] : []
  for (const m of messages) {
    // The pictures before the text that is about them, as the documents advise.
    if (m.role === 'user') add('user', [...(m.parts ?? []).map((p): Block => ({ type: 'image', source: { type: 'base64', media_type: p.mimeType, data: p.data } })), ...text(m.content)])
    else if (m.role === 'tool') add('user', [{ type: 'tool_result', tool_use_id: idOf(m.tool_call_id ?? ''), ...(m.content?.trim() ? { content: m.content } : {}) }])
    else if (m.role === 'assistant') {
      add('assistant', [...text(m.content), ...(m.tool_calls ?? []).map((c): Block => ({ type: 'tool_use', id: idOf(c.id), name: c.function.name, input: inputOf(c.function.arguments) }))])
    }
  }
  return turns
}

export const anthropicFields = ({ effort, extra }: Pick<CallOptions, 'effort' | 'extra'>) => ({ ...allowedFields(extra, ['thinking', ...(effort ? ['output_config'] : [])]), ...(effort ? { output_config: { effort } } : {}) })

/** Two marks of the four that are allowed: after the tools and the system text, which never change, and at the end, for the next step. */
export function bodyOf(messages: readonly ProviderMessage[], tools: readonly ProviderTool[], maxTokens: number, o: Pick<CallOptions, 'model' | 'effort' | 'extra'> & AnthropicWays) {
  const system = messages.filter(m => m.role === 'system').map(m => m.content ?? '').filter(t => t.trim()).join('\n\n')
  const turns = turnsOf(messages)
  if (o.promptCache) Object.assign(turns.at(-1)?.content.at(-1) ?? {}, MARK)
  return {
    ...anthropicFields(o),
    model: o.model, max_tokens: maxTokens, stream: true,
    ...(o.thinkingField ? { thinking: { type: 'disabled' } } : {}),
    ...(system ? { system: o.promptCache ? [{ type: 'text', text: system, ...MARK }] : system } : {}),
    messages: turns,
    ...(tools.length ? { tools: tools.map(({ function: f }) => ({ name: f.name, ...(f.description ? { description: f.description } : {}), input_schema: f.parameters ?? { type: 'object' } })) } : {}),
  }
}

/** With exactly one /v1, whether or not the owner typed it. */
export const messagesUrl = (address: string): string => `${address.replace(/\/+$/, '').replace(/\/v1$/, '')}/v1/messages`

interface Counts { input_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null; output_tokens?: number | null }
interface StreamEvent {
  type?: string; index?: number; error?: { type?: string }
  message?: { usage?: Counts }
  content_block?: { type?: string; text?: string; id?: string; name?: string; input?: unknown }
  delta?: { type?: string; text?: string; partial_json?: string; stop_reason?: string | null }
  usage?: Counts
}

const REASONS: Record<string, string> = {
  end_turn: 'stop', stop_sequence: 'stop', tool_use: 'tool_calls', max_tokens: 'length', refusal: 'sensitive', model_context_window_exceeded: 'model_context_window_exceeded',
}

/** Puts an answer together from its events. */
export class AnswerReader {
  /** Some models think although they were told not to. That is never saved or shown. */
  thought = false
  #blocks = new Map<number, { text: string } | { id: string; name: string; json: string; input: unknown }>()
  #counts: Counts = {}
  #counted = false
  #reason: string | null = null
  whole = false

  /** Returns new text. Events and blocks of a kind that is not known are skipped. */
  take(e: StreamEvent): string {
    // One service sends an error without a type.
    if (e.type === 'error' || (e.type === undefined && e.error)) throw new ProviderError('the model service failed in the middle of its answer', 'PROVIDER_UNAVAILABLE', undefined, true)
    const index = e.index ?? 0
    if (e.type === 'message_start') this.#count(e.message?.usage)
    else if (e.type === 'content_block_start') {
      const b = e.content_block
      if (b?.type === 'text') {
        this.#blocks.set(index, { text: b.text ?? '' })
        return b.text ?? ''
      }
      if (b?.type === 'tool_use') this.#blocks.set(index, { id: b.id ?? '', name: b.name ?? '', json: '', input: b.input })
      if (b?.type === 'thinking' || b?.type === 'redacted_thinking') this.thought = true
    } else if (e.type === 'content_block_delta') {
      const b = this.#blocks.get(index)
      if (b && 'text' in b && e.delta?.type === 'text_delta') {
        b.text += e.delta.text ?? ''
        return e.delta.text ?? ''
      }
      if (b && 'json' in b && e.delta?.type === 'input_json_delta') b.json += e.delta.partial_json ?? ''
    } else if (e.type === 'message_delta') {
      this.#reason = e.delta?.stop_reason ?? this.#reason
      this.#count(e.usage)
      // The number at the start is only the first token of the answer.
      if (typeof e.usage?.output_tokens === 'number') this.#counted = true
    } else if (e.type === 'message_stop') this.whole = true
    return ''
  }

  /** The numbers are totals so far, so a later one replaces an earlier one. */
  #count(usage: Counts | undefined): void {
    for (const [name, n] of Object.entries(usage ?? {})) if (typeof n === 'number') this.#counts[name as keyof Counts] = n
  }

  /** Here the input leaves out what came from the cache or went into it. For Corpo the input is all of it. */
  #usage(): Usage | null {
    const { input_tokens: fresh, cache_read_input_tokens: read, cache_creation_input_tokens: written, output_tokens: out } = this.#counts
    if (!this.#counted || typeof fresh !== 'number' || typeof out !== 'number') return null
    return { promptTokens: fresh + (read ?? 0) + (written ?? 0), completionTokens: out, cacheReadTokens: read ?? 0, cacheWriteTokens: written ?? 0 }
  }

  end(): Awaited<ReturnType<Provider['complete']>> {
    if (!this.whole || !this.#reason) throw cutAnswer()
    const blocks = [...this.#blocks.entries()].sort(([a], [b]) => a - b).map(([, b]) => b)
    const text = blocks.map(b => 'text' in b ? b.text : '').join('')
    const calls = blocks.flatMap(b => 'json' in b ? [{ id: b.id, type: 'function' as const, function: { name: b.name, arguments: b.json || JSON.stringify(b.input ?? {}) } }] : [])
    // The documents say to run a call only after this one reason.
    const known = calls.length && this.#reason !== 'tool_use' && REASONS[this.#reason] === 'stop' ? undefined : REASONS[this.#reason]
    return { message: { role: 'assistant', content: text || null, ...(calls.length ? { tool_calls: calls } : {}) }, finishReason: known ?? 'unknown', usage: this.#usage() }
  }
}

/** The data of each event. An event ends with an empty line, and its data can take several lines. */
async function* eventsOf(body: AsyncIterable<Uint8Array>): AsyncGenerator<StreamEvent> {
  const decoder = new TextDecoder()
  let rest = ''
  let data: string[] = []
  const event = (): StreamEvent | undefined => {
    const text = data.join('\n')
    data = []
    try { return text ? Object(JSON.parse(text)) as StreamEvent : undefined } catch { return undefined }
  }
  for await (const bytes of body) {
    const lines = (rest + decoder.decode(bytes, { stream: true })).split('\n')
    rest = lines.pop()!
    for (const line of lines.map(l => l.replace(/\r$/, ''))) {
      if (line.startsWith('data:')) data.push(line.slice(5).trimStart())
      else if (line === '') { const e = event(); if (e) yield e }
    }
  }
  if (rest.startsWith('data:')) data.push(rest.slice(5).trimStart())
  const last = event()
  if (last) yield last
}

/** The one sure sign for an empty account besides 402: the spend cap, which is a 429 that waiting does not help. */
const SPENT = new Set(['enforced_spend_limit_reached', 'contract_spend_limit_reached'])

export function anthropicProvider({ timeoutMs = CALL_MS, onThought, ...o }: CallOptions & AnthropicWays & { onThought?: (() => void) | undefined }): Provider {
  return {
    model: o.model,
    async complete(messages, tools, opts) {
      const limit = Math.min(timeoutMs, Math.max(1, opts.remainingMs))
      const timer = AbortSignal.timeout(limit)
      try {
        const res = await ask(messagesUrl(o.address), {
          method: 'POST', signal: AbortSignal.any([timer, ...(opts.signal ? [opts.signal] : [])]),
          headers: { 'content-type': 'application/json', 'anthropic-version': VERSION, ...keyHeaders(o) },
          body: JSON.stringify(bodyOf(messages, tools, Number(opts.params?.max_tokens), o)),
        }, (error, status) => status === 429 && SPENT.has(String(error.details?.error_code)) ? 'credit' : undefined)
        const reader = new AnswerReader()
        for await (const e of eventsOf(res.body ?? new ReadableStream())) {
          const text = reader.take(e)
          if (text) opts.onDelta?.(text)
          if (reader.whole) break
        }
        if (reader.thought) onThought?.()
        return reader.end()
      } catch (e) {
        if (e instanceof ProviderError) throw e
        if (timer.aborted) throw new ProviderError(`no answer after ${limit} ms`, 'PROVIDER_TIMEOUT', undefined, true)
        throw new ProviderError('the connection to the model service broke', 'PROVIDER_UNAVAILABLE', undefined, true)
      }
    },
  }
}
