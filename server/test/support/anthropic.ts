// A stand-in for a service in the Anthropic format, over real HTTP. It turns down what the documents of the Messages API
// say is refused, and gives every request to the script in the shape that the scripts know.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ProviderMessage } from '@mainactordev/steward'
import { bodyOf, half, hasParts, isColour, isPing, jsonOf, listenTo, pieces, pong, refuse, type ModelRequest, type Refused, type Reply, type Say, type Script } from './fakes.ts'

interface Block { type: string; text?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: string; cache_control?: object; source?: { type: string; media_type: string; data: string } }
export interface AnthropicBody {
  model: string; max_tokens: number; stream: boolean; system?: string | Block[]; messages: { role: 'user' | 'assistant'; content: Block[] }[]
  tools?: { name: string; description?: string; input_schema: Record<string, unknown> }[]; thinking?: { type: string }; [field: string]: unknown
}

/** Why the real service would answer 400, or nothing. */
export function wrongWith(b: AnthropicBody): string | undefined {
  if (!Number.isInteger(b.max_tokens) || b.max_tokens < 1) return 'max_tokens: Field required'
  if (b.messages[0]?.role !== 'user') return 'messages: first message must use the "user" role'
  if (b.messages.at(-1)?.role !== 'user') return 'the conversation must end with a user message'
  for (const f of ['stream_options', 'max_completion_tokens', 'reasoning_effort', 'tool_calls', 'temperature']) if (f in b) return `${f}: Extra inputs are not permitted`
  if (JSON.stringify(b).split('"cache_control"').length - 1 > 4) return 'A maximum of 4 blocks with cache_control may be provided'
  let open: string[] = []
  const seen = new Set<string>()
  for (const [i, m] of b.messages.entries()) {
    if (i && m.role === b.messages[i - 1]!.role) return 'roles must alternate'
    if (m.content.length === 0) return 'content must not be empty'
    const results = m.content.filter(c => c.type === 'tool_result')
    if (m.content.slice(0, results.length).some(c => c.type !== 'tool_result')) return 'tool_result blocks must come first'
    const given = results.map(r => r.tool_use_id!)
    if (open.some(id => !given.includes(id))) return '`tool_use` ids were found without `tool_result` blocks immediately after'
    if (given.some(id => !open.includes(id)) || new Set(given).size !== given.length) return 'unexpected `tool_use_id` found in `tool_result` blocks'
    open = []
    for (const c of m.content) {
      if (c.type === 'image' && (m.role !== 'user' || c.source?.type !== 'base64' || c.source.media_type !== 'image/png' || !c.source.data.startsWith('iVBORw0KGgo'))) return 'image: not a picture in base64'
      if (c.type === 'text' && !c.text?.trim()) return 'text content blocks must contain non-whitespace text'
      if (c.type !== 'tool_use') continue
      if (!/^[a-zA-Z0-9_-]+$/.test(c.id!)) return "tool_use.id: String should match pattern '^[a-zA-Z0-9_-]+$'"
      if (seen.has(c.id!)) return '`tool_use` ids must be unique'
      if (typeof c.input !== 'object' || c.input === null || Array.isArray(c.input)) return 'tool_use.input: Input should be a valid dictionary'
      seen.add(c.id!)
      open.push(c.id!)
    }
  }
  return undefined
}

const neutral = (b: AnthropicBody): ModelRequest => ({
  model: b.model, max_tokens: b.max_tokens,
  ...(b.tools ? { tools: b.tools.map(t => ({ type: 'function' as const, function: { name: t.name, description: t.description ?? '', parameters: t.input_schema } })) } : {}),
  messages: [
    { role: 'system', content: typeof b.system === 'string' ? b.system : b.system?.map(s => s.text).join('') ?? '' },
    ...b.messages.flatMap((m): ProviderMessage[] => m.role === 'assistant'
      ? [{ role: 'assistant', content: m.content.filter(c => c.type === 'text').map(c => c.text).join('') || null,
          ...(m.content.some(c => c.type === 'tool_use') ? { tool_calls: m.content.filter(c => c.type === 'tool_use').map(c => ({ id: c.id!, type: 'function' as const, function: { name: c.name!, arguments: JSON.stringify(c.input) } })) } : {}) }]
      : m.content.flatMap((c, i): ProviderMessage[] => {
        // The pictures of a message come before its text.
        if (c.type === 'image') return []
        if (c.type === 'tool_result') return [{ role: 'tool', tool_call_id: c.tool_use_id!, content: c.content ?? '' }]
        const before = m.content.slice(0, i)
        const pictures = before.slice(before.findLastIndex(b => b.type !== 'image') + 1)
        return [{ role: 'user', content: c.text!, ...(pictures.length ? { parts: pictures.map(p => ({ type: 'image' as const, mimeType: p.source!.media_type, data: p.source!.data })) } : {}) }]
      })),
  ],
})

const STOPS: Record<string, string> = { stop: 'end_turn', tool_calls: 'tool_use', length: 'max_tokens', sensitive: 'refusal' }
let made = 0

async function stream(res: ServerResponse, s: Say): Promise<void> {
  res.writeHead(200, { 'content-type': 'text/event-stream' })
  const send = async (type: string, rest: object = {}) => {
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...rest })}\n\n`)
    await new Promise(r => setImmediate(r))
  }
  const u = s.usage === undefined ? { in: 1000, cached: 0, out: 100 } : s.usage
  const input = u ? { input_tokens: u.in - (u.cached ?? 0) - (('written' in u ? u.written : 0) ?? 0), cache_read_input_tokens: u.cached ?? 0, cache_creation_input_tokens: ('written' in u ? u.written : 0) ?? 0 } : {}
  await send('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', content: [], stop_reason: null, usage: { ...input, output_tokens: 1 } } })
  await send('ping')
  let index = 0
  const block = async (start: object, deltas: object[]) => {
    await send('content_block_start', { index, content_block: start })
    for (const delta of deltas) await send('content_block_delta', { index, delta })
    await send('content_block_stop', { index: index++ })
  }
  if (s.thinking) await block({ type: 'thinking', thinking: '', signature: '' }, [...pieces(s.thinking).map(thinking => ({ type: 'thinking_delta', thinking })), { type: 'signature_delta', signature: 'secret-signature' }])
  // Kinds that nobody knows yet.
  await send('something_new', { index: 99, content_block: { type: 'text', text: 'never shown' } })
  await block({ type: 'new_block', text: 'never shown' }, [{ type: 'new_delta', text: 'never shown' }])
  if (s.text) await block({ type: 'text', text: '' }, half(s, pieces(s.text)).map(text => ({ type: 'text_delta', text })))
  for (const c of s.calls ?? []) {
    await block({ type: 'tool_use', id: c.id ?? `toolu_${++made}`, name: c.name, input: {} }, half(s, pieces(jsonOf(c.args))).map(partial_json => ({ type: 'input_json_delta', partial_json })))
  }
  if (s.cut === 'hard') { res.destroy(); return }
  if (s.cut === 'error') { await send('error', { error: { type: 'overloaded_error', message: 'Overloaded' } }); res.end(); return }
  const finish = s.finish === undefined ? s.calls?.length ? 'tool_calls' : 'stop' : s.finish
  await send('message_delta', { delta: { stop_reason: finish === null ? null : STOPS[finish] ?? finish, stop_sequence: null }, ...(u ? { usage: { output_tokens: u.out } } : {}) })
  // Everything is there but the last event, so only its absence tells.
  if (s.cut === 'clean') { res.end(); return }
  await send('message_stop')
  res.end()
}

export interface AnthropicKind {
  keyHeader?: 'x-api-key' | 'bearer'
  /** Like the newest models: thinking cannot be switched off. */
  alwaysThinks?: true
  /** A service that copies the format and does not know the field "thinking". */
  noThinkingField?: true
  noTools?: true
}

export async function fakeAnthropic(answer: Script, kind: AnthropicKind = {}) {
  const requests: ModelRequest[] = []
  const bodies: AnthropicBody[] = []
  const headers: IncomingMessage['headers'][] = []
  const state = { ping: pong as Reply, colour: { text: 'Yellow, blue, red.' } as Reply, /** The same question without the picture. */ colourless: { text: 'I see no picture.' } as Reply, noPictures: 0 }
  const pings: ModelRequest[] = []
  /** What was wrong with a request. Tests expect this to stay empty. */
  const wrong: string[] = []
  const port = await listenTo(async (req, res) => {
    const no = (reply: Refused) => refuse(req, res, reply)
    if (req.method !== 'POST' || req.url !== '/v1/messages') return no({ status: 404, type: 'not_found_error', text: 'Not found' })
    const body = JSON.parse(await bodyOf(req)) as AnthropicBody
    headers.push(req.headers)
    bodies.push(body)
    if (!/^\d{4}-\d\d-\d\d$/.test(String(req.headers['anthropic-version']))) return no({ status: 400, type: 'invalid_request_error', text: 'anthropic-version: header is required' })
    if (kind.alwaysThinks && body.thinking?.type === 'disabled') return no({ status: 400, type: 'invalid_request_error', text: '"thinking.type.disabled" is not supported for this model. Use "thinking.type.adaptive".' })
    if (kind.noThinkingField && body.thinking) return no({ status: 400, type: 'invalid_request_error', text: 'unknown field: thinking' })
    if (kind.noTools && body.tools) return no({ status: 400, type: 'invalid_request_error', text: 'tools are not supported' })
    const why = wrongWith(body)
    if (why) {
      wrong.push(why)
      return no({ status: 400, type: 'invalid_request_error', text: why })
    }
    const request = neutral(body)
    if (state.noPictures && hasParts(request)) return no({ status: state.noPictures, type: 'invalid_request_error', text: 'image input is not supported' })
    const test = isPing(request)
    const colour = isColour(request)
    if (!colour) (test ? pings : requests).push(request)
    const reply = colour ? hasParts(request) ? state.colour : state.colourless : test ? !request.tools && 'calls' in state.ping ? { text: 'pong' } : state.ping : await answer(request, requests.length - 1)
    if ('status' in reply) return no(reply)
    await stream(res, reply)
  })
  return { baseUrl: `http://127.0.0.1:${port}`, requests, pings, bodies, headers, wrong, state }
}
export type FakeAnthropic = Awaited<ReturnType<typeof fakeAnthropic>>
