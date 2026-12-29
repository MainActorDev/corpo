// The Anthropic format against a stand-in over real HTTP that is as strict as the documents of the Messages API.
import type { ProviderMessage } from '@mainactordev/steward'
import { afterEach, describe, expect, it } from 'vitest'
import { AnswerReader, bodyOf, messagesUrl, turnsOf } from '../src/models/anthropic.ts'
import { fakeAnthropic, wrongWith, type AnthropicBody, type AnthropicKind } from './support/anthropic.ts'
import { openCompany, type Company, type CompanyOptions } from './support/company.ts'
import { closeFakes, fakeOpenAI, listenTo, type ModelRequest, type Reply, type Script } from './support/fakes.ts'
import { anthropicAt, CLAUDE, openaiAt, PLAIN } from './support/models.ts'
import { checkHistory } from './support/model.ts'
import { stateOf, until } from './support/setup.ts'

const open = new Set<Company>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})
const KEY = 'planted-claude-key-5b1'
const WRITE: Reply = { text: 'I write it.', calls: [{ name: 'write_file', args: { path: 'docs/a.md', content: 'Text of the file, long enough to come in more than one piece. '.repeat(3) } }] }
const HAND_IN: Reply = { calls: [{ name: 'hand_in', args: {} }] }

async function company(answer: Reply[] | Script, { kind, ...options }: Partial<CompanyOptions> & { kind?: AnthropicKind } = {}) {
  const claude = await fakeAnthropic((r, n) => {
    checkHistory(r.messages)
    return Array.isArray(answer) ? answer[n] ?? HAND_IN : answer(r, n)
  }, kind)
  const c = await openCompany({ brain: { provider: anthropicAt(claude.baseUrl, kind?.keyHeader), key: KEY, model: CLAUDE }, ...options })
  open.add(c)
  const task = c.give(c.manager, 'Write', 'Write it.')
  const spend = () => c.store.all<{ state: string; micros: number; reserved_micros: number; refused: number | null; tokens: number }>('select state, micros, reserved_micros, refused, tokens from spend order by id')
  return { ...c, claude, task, spend, start: () => c.engine.start(), reaches: (state: string) => until(`the task is ${state}`, () => stateOf(c.engine, task.taskId) === state) }
}
const kept = (s: { state: string; micros: number; reserved_micros: number }) => s.state === 'kept' && s.micros === s.reserved_micros && s.micros > 0

describe('a request in the Anthropic format', () => {
  it('is exactly this, for several tools in one step', async () => {
    const two: Reply = { text: 'Two at once.', calls: [{ id: 'toolu_a', name: 'list_files', args: {} }, { id: 'toolu_b', name: 'read_file', args: { path: 'none.md' } }, { id: 'toolu_c', name: 'write_file', args: { path: 'a.md', content: 'x' } }] }
    const c = await company([two, HAND_IN])
    c.start()
    await c.reaches('done')
    const [first, second] = c.claude.bodies
    const { system, tools, messages, ...rest } = first!
    expect(rest).toEqual({ model: 'claude-test', max_tokens: 32_000, stream: true, thinking: { type: 'disabled' } })
    expect(system).toEqual([{ type: 'text', text: expect.stringMatching(/^You are the Product Manager/), cache_control: { type: 'ephemeral' } }])
    expect(messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'Your task: Write\n\nWrite it.', cache_control: { type: 'ephemeral' } }] }])
    expect(tools!.map(t => t.name)).toEqual(['write_file', 'read_file', 'list_files', 'ask_owner', 'hand_in'])
    for (const t of tools!) expect(t).toEqual({ name: t.name, description: expect.any(String), input_schema: expect.objectContaining({ type: 'object' }) })
    // All results of the step are in one message, and the mark for the cache moved to the end.
    expect(second!.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'Your task: Write\n\nWrite it.' }] },
      { role: 'assistant', content: [
        { type: 'text', text: 'Two at once.' }, { type: 'tool_use', id: 'toolu_a', name: 'list_files', input: {} },
        { type: 'tool_use', id: 'toolu_b', name: 'read_file', input: { path: 'none.md' } }, { type: 'tool_use', id: 'toolu_c', name: 'write_file', input: { path: 'a.md', content: 'x' } },
      ] },
      { role: 'user', content: [
        { type: 'tool_result', tool_use_id: 'toolu_a', content: '{"given":[],"project":[]}' }, { type: 'tool_result', tool_use_id: 'toolu_b', content: expect.stringContaining('there is no such file') },
        { type: 'tool_result', tool_use_id: 'toolu_c', content: 'Saved "a.md" version 1.', cache_control: { type: 'ephemeral' } },
      ] },
    ])
    expect(second!.system).toEqual(system)
    expect(c.claude.wrong).toEqual([])
    expect(c.claude.headers[0]).toMatchObject({ 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' })
    expect(c.claude.headers[0]!.authorization).toBeUndefined()
  })

  it('carries the key as a bearer token when the owner picks that', async () => {
    const c = await company([WRITE, HAND_IN], { kind: { keyHeader: 'bearer' } })
    c.start()
    await c.reaches('done')
    expect([c.claude.headers[0]!.authorization, c.claude.headers[0]!['x-api-key']]).toEqual([`Bearer ${KEY}`, undefined])
  })

  it.each([['https://a.example', 'https://a.example/v1/messages'], ['https://a.example/v1', 'https://a.example/v1/messages'], ['https://a.example/v1/', 'https://a.example/v1/messages'],
    ['https://a.example/anthropic', 'https://a.example/anthropic/v1/messages'], ['http://localhost:11434', 'http://localhost:11434/v1/messages']])('goes from %s to %s', (address, url) => { expect(messagesUrl(address)).toBe(url) })

  const O = { model: 'm', effort: null, extra: {}, promptCache: false, thinkingField: true }
  it('has marks for the cache only when it is on, and never more than are allowed', () => {
    const messages: ProviderMessage[] = [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }]
    expect(JSON.stringify(bodyOf(messages, [], 10, O))).not.toContain('cache_control')
    expect(bodyOf(messages, [], 10, O).system).toBe('S')
    for (let i = 0; i < 30; i++) messages.push({ role: 'assistant', content: 'A' }, { role: 'user', content: 'B' })
    expect(JSON.stringify(bodyOf(messages, [], 10, { ...O, promptCache: true })).split('cache_control')).toHaveLength(3)
  })

  it('takes the effort and the extra fields, but nothing that Corpo sets itself', () => {
    const extra = { service_tier: 'standard_only', model: 'other', max_tokens: 9e9, messages: [], stream: false, tools: [], thinking: { type: 'adaptive' }, system: 'x', fallbacks: ['y'] }
    const { messages, ...rest } = bodyOf([{ role: 'user', content: 'U' }], [], 10, { ...O, effort: 'low', extra })
    expect(rest).toEqual({ model: 'm', max_tokens: 10, stream: true, thinking: { type: 'disabled' }, output_config: { effort: 'low' }, service_tier: 'standard_only' })
    expect(messages).toHaveLength(1)
  })
})

describe('a saved history in the Anthropic format', () => {
  const call = (id: string, args = '{}') => ({ id, type: 'function' as const, function: { name: 'f', arguments: args } })
  const valid = (messages: ProviderMessage[]) => wrongWith({ model: 'm', max_tokens: 1, stream: true, messages: turnsOf(messages) } as AnthropicBody)

  it('has turns that alternate, no empty text, and results before the words of the owner', () => {
    const history: ProviderMessage[] = [
      { role: 'system', content: 'S' }, { role: 'user', content: 'One' }, { role: 'user', content: 'Two' }, { role: 'user', content: '  ' },
      { role: 'assistant', content: '', tool_calls: [call('a'), call('b')] }, { role: 'tool', tool_call_id: 'a', content: 'A' }, { role: 'tool', tool_call_id: 'b', content: '' }, { role: 'user', content: 'Message from the owner' },
      { role: 'assistant', content: '(no answer)' }, { role: 'user', content: 'Go on' },
    ]
    expect(turnsOf(history)).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'One' }, { type: 'text', text: 'Two' }] },
      { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'f', input: {} }, { type: 'tool_use', id: 'b', name: 'f', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: 'A' }, { type: 'tool_result', tool_use_id: 'b' }, { type: 'text', text: 'Message from the owner' }] },
      { role: 'assistant', content: [{ type: 'text', text: '(no answer)' }] }, { role: 'user', content: [{ type: 'text', text: 'Go on' }] },
    ])
    expect(valid(history)).toBeUndefined()
  })

  it('gives ids that are not allowed here a new one, the same for call and result, and never one that is taken', () => {
    const ids = ['functions.f:0', 'functions_f_0', 'functions.f.0', 'ключ', 'ok-1']
    const history: ProviderMessage[] = [{ role: 'user', content: 'U' }, { role: 'assistant', content: null, tool_calls: ids.map(id => call(id)) }, ...ids.map((id): ProviderMessage => ({ role: 'tool', tool_call_id: id, content: id }))]
    const [, calls, results] = turnsOf(history)
    const made = calls!.content.map(b => 'id' in b ? b.id : '')
    expect(made).toEqual(['functions_f_0_2', 'functions_f_0', 'functions_f_0_3', '____', 'ok-1'])
    // Each result still belongs to its own call.
    expect(results!.content.map(b => 'tool_use_id' in b ? [b.tool_use_id, b.content] : [])).toEqual(ids.map((id, i) => [made[i], id]))
    expect(valid(history)).toBeUndefined()
  })

  it('sends arguments that are not an object as an empty one', () => {
    const inputs = ['{"a":1}', '{"a', '[1]', 'null', '"x"', ''].map((args, i) => call(`c${i}`, args))
    expect(turnsOf([{ role: 'assistant', content: null, tool_calls: inputs }])[0]!.content.map(b => 'input' in b ? b.input : 0)).toEqual([{ a: 1 }, {}, {}, {}, {}, {}])
  })
})

describe('an answer in the Anthropic format', () => {
  it('comes together from its pieces, without thinking and without what nobody knows', async () => {
    const c = await company([{ ...WRITE, thinking: 'planted-thought' }, HAND_IN])
    c.start()
    await c.reaches('done')
    const { args } = (WRITE as { calls: { args: object }[] }).calls[0]!
    expect(JSON.parse(c.store.get<{ body: string }>('select body from message where seq=2')!.body)).toEqual({
      role: 'assistant', content: 'I write it.', tool_calls: [{ id: expect.stringMatching(/^toolu_/), type: 'function', function: { name: 'write_file', arguments: JSON.stringify(args) } }],
    })
    const b = await c.owner()
    const all = JSON.stringify([c.store.all('select * from message'), (await b.get(`/api/threads/${c.task.threadId}`)).json(), c.claude.bodies])
    for (const secret of ['planted-thought', 'secret-signature', 'never shown']) expect(all).not.toContain(secret)
  })

  it('counts all of its input, and costs what the price list says, to the micro-dollar', async () => {
    const c = await company([{ ...WRITE, usage: { in: 12_345, cached: 10_001, written: 1_111, out: 777 } }, { ...HAND_IN, usage: { in: 1, out: 1 } }])
    c.start()
    await c.reaches('done')
    // 1,233 at 2.00, 10,001 at 0.10, 1,111 at 2.50 and 777 at 10.00 are 14,013.6. Then 12.
    expect(c.spend().map(s => [s.state, s.micros, s.tokens])).toEqual([['settled', 14_014, 13_122], ['settled', 12, 2]])
    expect(c.store.get('select tokens_in, tokens_cached, tokens_out from spend')).toEqual({ tokens_in: 12_345, tokens_cached: 10_001, tokens_out: 777 })
  })

  it('without the numbers at its end keeps the whole reservation', async () => {
    const c = await company([{ ...WRITE, usage: null }, HAND_IN])
    c.start()
    await c.reaches('done')
    expect(c.spend().map(kept)).toEqual([true, false])
    // All of the input counts at its highest price, which is that for writing the cache.
    const [held] = c.spend()
    expect(held!.micros).toBe(Math.ceil((held!.tokens - 32_000) * 2.5 + 32_000 * 10))
  })

  it.each([
    ['breaks', { ...WRITE, cut: 'hard' }], ['ends without message_stop, though everything else is there', { ...WRITE, cut: 'clean' }], ['holds an error in the middle', { ...WRITE, cut: 'error' }], ['has no reason', { ...WRITE, finish: null }],
  ] as [string, Reply][])('that %s is not used, is held as spent and is asked for again', async (_name, failure) => {
    const c = await company([{ ...failure, text: 'half-of-it' } as Reply, WRITE, HAND_IN])
    c.start()
    await c.reaches('done')
    expect(c.claude.requests).toHaveLength(3)
    expect(c.spend().map(kept)).toEqual([true, false, false])
    expect(c.store.all('select version from file_version')).toEqual([{ version: 1 }])
    expect(JSON.stringify(c.claude.bodies)).not.toContain('half-of-it')
  })

  it.each([
    ['end_turn', 'stop'], ['stop_sequence', 'stop'], ['tool_use', 'tool_calls'], ['max_tokens', 'length'], ['refusal', 'sensitive'], ['model_context_window_exceeded', 'model_context_window_exceeded'],
    ['pause_turn', 'unknown'], ['schema_enforcement_failed', 'unknown'], ['something_new', 'unknown'],
  ])('that ends with %s is for the runner %s', (reason, finish) => {
    const r = new AnswerReader()
    r.take({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'x' } })
    r.take({ type: 'message_delta', delta: { stop_reason: reason } })
    r.take({ type: 'message_stop' })
    expect(r.end()).toMatchObject({ finishReason: finish, usage: null })
  })

  it('runs a call only after "tool_use"', () => {
    const r = new AnswerReader()
    r.take({ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'a', name: 'f', input: { given: 'whole' } } })
    r.take({ type: 'message_delta', delta: { stop_reason: 'end_turn' } })
    r.take({ type: 'message_stop' })
    // Some send the arguments at once and not in pieces.
    expect(r.end()).toMatchObject({ finishReason: 'unknown', message: { tool_calls: [{ function: { arguments: '{"given":"whole"}' } }] } })
  })

  it.each([['refusal', 'sensitive', 'Claude House refused because'], ['model_context_window_exceeded', 'context', 'longer than the model can read'], ['pause_turn', 'provider', 'Claude House ended the answer for a reason that Corpo does not know']])(
    'asks the owner after %s, does nothing of it and pays for the call', async (finish, reason, words) => {
      const c = await company([{ ...WRITE, finish }])
      c.start()
      await c.reaches('needs_you')
      expect(c.engine.openQuestions()[0]).toMatchObject({ reason, text: expect.stringContaining(words) })
      expect(c.store.all('select * from file')).toEqual([])
      expect(c.spend()).toMatchObject([{ state: 'settled', micros: 3000 }])
    })

  it('that is too long is not run, and the agent is told', async () => {
    const c = await company([{ ...WRITE, finish: 'length' }, WRITE, HAND_IN])
    c.start()
    await c.reaches('done')
    expect(c.claude.bodies[1]!.messages.at(-1)!.content.at(-1)!.text).toContain('Work in smaller parts')
    expect(c.store.all('select version from file_version')).toEqual([{ version: 1 }])
  })

  it('is read as events with several lines, other line ends and comments', async () => {
    const port = await listenTo((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write(': keep-alive\r\n\r\nevent: message_start\r\ndata: {"type":"message_start",\r\ndata: "message":{"usage":{"input_tokens":5}}}\r\n\r\n')
      res.write('data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\r\n\r\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"漢"}}\r\n\r\ndata: not json\r\n\r\n')
      res.end('data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":7}}\r\n\r\ndata: {"type":"message_stop"}')
    })
    const c = await company([])
    const { provider } = c.models.forAgent(c.manager, false) as { provider: { complete: Function } }
    expect(provider).toBeDefined()
    c.store.write(() => c.models.changeProvider(c.first().provider, anthropicAt(`http://127.0.0.1:${port}`), KEY))
    const now = c.models.forAgent(c.manager, false) as unknown as { provider: import('@mainactordev/steward').Provider }
    expect(await now.provider.complete([{ role: 'user', content: 'x' }], [], { remainingMs: 5000, params: { max_tokens: 10 } })).toEqual({ message: { role: 'assistant', content: '漢' }, finishReason: 'stop', usage: { promptTokens: 5, completionTokens: 7, cacheReadTokens: 0, cacheWriteTokens: 0 } })
  })
})

describe('a refusal in the Anthropic format', () => {
  it.each([
    ['401', { status: 401, type: 'authentication_error' }, 'key', 'Claude House did not accept the key', 1, true],
    ['403', { status: 403, type: 'permission_error' }, 'key', 'Claude House did not accept the key', 1, true],
    ['400', { status: 400, type: 'invalid_request_error' }, 'provider', 'Claude House refused the request (code 400)', 1, true],
    ['402', { status: 402, type: 'billing_error' }, 'credit', 'The account at Claude House has no credit left', 1, true],
    ['404', { status: 404, type: 'not_found_error' }, 'provider', 'does not know the address or the model (code 404)', 1, true],
    ['413', { status: 413, type: 'request_too_large' }, 'context', 'longer than the model can read', 1, true],
    ['429', { status: 429, type: 'rate_limit_error' }, 'busy', 'Claude House gets too many requests', 3, true],
    ['429 for a spend cap', { status: 429, type: 'rate_limit_error', code: 'enforced_spend_limit_reached' }, 'credit', 'no credit left', 1, true],
    ['500', { status: 500, type: 'api_error' }, 'provider', 'Claude House failed 3 times', 3, false],
    ['529', { status: 529, type: 'overloaded_error' }, 'busy', 'Claude House gets too many requests', 3, false],
    ['a redirect', { status: 307, location: 'https://elsewhere.example/v1/messages' }, 'provider', 'sent the call on to another address (code 307)', 1, false],
  ] as const)('%s is told in our own words', async (_name, refusal, reason, words, calls, free) => {
    const c = await company(() => ({ ...refusal, text: 'foreign words' }))
    c.start()
    await c.reaches('needs_you')
    const [q] = c.engine.openQuestions()
    expect(q).toMatchObject({ reason, text: expect.stringContaining(words) })
    expect(q!.text).not.toMatch(/foreign|planted/)
    expect(c.claude.requests).toHaveLength(calls)
    for (const s of c.spend()) expect(free ? s.micros === 0 && s.refused === refusal.status : kept(s)).toBe(true)
  })

  it.each([429, 529])('%i waits as long as the service says, then goes on', async status => {
    const c = await company([{ status, retryAfter: 1 }, WRITE, HAND_IN])
    const at: number[] = []
    c.engine.subscribe(e => { if (e.type === 'spend.reserved') at.push(performance.now()) })
    c.start()
    await c.reaches('done')
    expect(at[1]! - at[0]!).toBeGreaterThan(990)
  })

  it('that never comes ends at the time limit', async () => {
    const c = await company(() => new Promise(() => {}), { callMs: 50 })
    c.start()
    await c.reaches('needs_you')
    expect(c.engine.openQuestions()[0]!.text).toContain('Claude House failed 3 times')
    expect(c.spend().map(kept)).toEqual([true, true, true])
  })
})

describe('a task that changes its service in the middle', () => {
  const steps = (r: ModelRequest) => r.messages.filter(m => m.role === 'assistant').length
  it.each(['from the OpenAI format to the Anthropic format', 'from the Anthropic format to the OpenAI format'])('goes on %s with the same history', async way => {
    let change = () => {}
    const script: Script = r => {
      checkHistory(r.messages)
      // The ids are of a kind that only one of the two formats takes.
      if (steps(r) === 0) return { text: 'First', calls: [{ id: 'functions.list_files:0', name: 'list_files', args: {} }, { id: 'functions.read_file:1', name: 'read_file', args: '{"path": "a' }] }
      if (steps(r) === 1) { change(); return WRITE }
      return HAND_IN
    }
    const claude = await fakeAnthropic(script)
    const other = await fakeOpenAI(script, 'noUsage')
    const places = [{ provider: openaiAt(other.baseUrl), key: 'planted-other-key', model: PLAIN }, { provider: anthropicAt(claude.baseUrl), key: KEY, model: CLAUDE }]
    if (way.startsWith('from the Anthropic')) places.reverse()
    const c = await openCompany({ brain: places[0]! })
    open.add(c)
    const { modelId } = c.store.write(() => c.models.addProvider(places[1]!.provider, places[1]!.key, places[1]!.model))
    change = () => c.store.write(() => c.models.choose(null, modelId))
    const t = c.give(c.manager, 'Write', 'Write it.')
    c.engine.start()
    await until('it is done', () => stateOf(c.engine, t.taskId) === 'done')
    const count = [other.requests.length, claude.requests.length]
    expect(way.startsWith('from the Anthropic') ? count.reverse() : count).toEqual([2, 1])
    expect(claude.wrong).toEqual([])
    const last = (way.startsWith('from the Anthropic') ? other : claude).requests.at(-1)!
    expect(last.messages.map(m => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'tool', 'assistant', 'tool'])
    expect(last.messages.at(-1)!.content).toBe('Saved "docs/a.md" version 1.')
    // Each call has the name of the model that it went to.
    expect(c.store.all<{ model: string }>('select model from spend order by id').map(s => s.model)).toEqual(way.startsWith('from the Anthropic') ? ['claude-test', 'claude-test', 'plain-1'] : ['plain-1', 'plain-1', 'claude-test'])
  })
})
