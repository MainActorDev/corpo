// The real provider and runner against a stand-in for z.ai over real HTTP.
import type { ProviderMessage, ProviderTool } from '@mainactordev/steward'
import { afterEach, describe, expect, it } from 'vitest'
import { inputBound } from '../src/engine/limits.ts'
import { MODELS } from '../src/models/catalog.ts'
import { zaiProvider } from '../src/models/zai.ts'
import { openCompany, ZAI_KEY, type Company } from './support/company.ts'
import { closeFakes, fakeZai, type ModelRequest, type Reply } from './support/fakes.ts'
import { checkHistory } from './support/model.ts'
import { stateOf, until } from './support/setup.ts'

const open = new Set<Company>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})
const WRITE: Reply = { calls: [{ name: 'write_file', args: { path: 'docs/a.md', content: 'Text of the file, long enough to come in more than one piece. '.repeat(3) } }] }
const HAND_IN: Reply = { calls: [{ name: 'hand_in', args: {} }] }

async function company(answer: Reply[] | ((r: ModelRequest, n: number) => Reply | Promise<Reply>), options: Partial<Parameters<typeof openCompany>[0]> = {}) {
  const zai = await fakeZai((r, n) => {
    checkHistory(r.messages)
    return Array.isArray(answer) ? answer[n] ?? HAND_IN : answer(r, n)
  })
  const c = await openCompany({ zai, ...options })
  open.add(c)
  const task = c.give(c.manager, 'Write', 'Write it.')
  const reaches = (state: string) => until(`the task is ${state}`, () => stateOf(c.engine, task.taskId) === state)
  const spend = () => c.store.all<{ state: string; micros: number; reserved_micros: number; refused: number | null }>('select state, micros, reserved_micros, refused from spend order by id')
  return { ...c, zai, task, reaches, spend, start: () => c.engine.start() }
}
const kept = (s: { state: string; micros: number; reserved_micros: number }) => s.state === 'kept' && s.micros === s.reserved_micros && s.micros > 0

describe('a call to z.ai', () => {
  it('sends exactly the agreed request', async () => {
    const c = await company([WRITE, HAND_IN])
    c.start()
    await c.reaches('done')
    const [first, second] = c.zai.requests
    const { messages, tools, ...rest } = first!
    expect(rest).toEqual({
      model: 'glm-5.4', stream: true, stream_options: { include_usage: true }, tool_choice: 'auto', max_tokens: 32_000,
      reasoning_effort: 'high', thinking: { type: 'enabled', clear_thinking: true },
    })
    expect(messages.map(m => m.role)).toEqual(['system', 'user'])
    expect(messages[0]!.content).toMatch(/^You are the Product Manager/)
    expect(tools!.map(t => t.function.name)).toEqual(['write_file', 'read_file', 'list_files', 'ask_owner', 'hand_in'])
    expect(c.zai.headers[0]!.authorization).toBe(`Bearer ${ZAI_KEY}`)
    // The thinking is neither kept nor sent back.
    expect(second!.messages.slice(2)).toEqual([
      { role: 'assistant', content: null, tool_calls: [{ id: 'call_0', type: 'function', function: { name: 'write_file', arguments: JSON.stringify((WRITE as { calls: { args: object }[] }).calls[0]!.args) } }] },
      { role: 'tool', tool_call_id: 'call_0', content: 'Saved "docs/a.md" version 1.' },
    ])
    expect(JSON.stringify(c.zai.requests)).not.toContain('I think about it')
  })

  it('goes only to the pay-as-you-go address', () => {
    expect(MODELS.map(m => [m.id, m.baseUrl])).toEqual([['glm-5.4', 'https://api.z.ai/api/paas/v4']])
    expect(JSON.stringify(MODELS)).not.toContain('coding')
  })

  it('costs what the price list says, to the micro-dollar', async () => {
    const c = await company([{ ...WRITE, usage: { in: 12_345, cached: 10_001, out: 777 } }, { ...HAND_IN, usage: { in: 1, out: 1 } }])
    c.start()
    await c.reaches('done')
    // 2,344 at 1.40, 10,001 at 0.26 and 777 at 4.40 are 9,300.66. Then 5.8. Both rounded up.
    expect(c.spend().map(s => [s.state, s.micros])).toEqual([['settled', 9301], ['settled', 6]])
    expect(c.store.get('select tokens_in, tokens_cached, tokens_out from spend')).toEqual({ tokens_in: 12_345, tokens_cached: 10_001, tokens_out: 777 })
  })

  it('keeps the whole reservation when the numbers are missing', async () => {
    const c = await company([{ ...WRITE, usage: null }, HAND_IN])
    c.start()
    await c.reaches('done')
    expect(c.spend().map(kept)).toEqual([true, false])
  })

  it.each([
    ['a wrong key', { status: 401 }, 'key', 'Settings, Secrets', 1],
    ['a forbidden key', { status: 403 }, 'key', 'Settings, Secrets', 1],
    ['no credit', { status: 402 }, 'credit', 'Settings, Secrets', 1],
    ['no credit, as z.ai says it', { status: 429, code: '1113' }, 'credit', 'Settings, Secrets', 1],
    ['too many requests', { status: 429, code: '1302' }, 'busy', 'too many requests', 3],
    ['a bad request', { status: 400 }, 'provider', 'code 400', 1],
    ['content it will not take', { status: 400, code: '1301' }, 'sensitive', 'sensitive', 1],
    ['a history that is too long', { status: 400, code: '1261' }, 'context', 'longer than the model can read', 1],
  ] as const)('costs nothing and asks in plain words after %s', async (_name, refusal, reason, words, calls) => {
    let refused = true
    const c = await company((_r, n) => refused ? refusal : n === calls ? WRITE : HAND_IN)
    c.start()
    await c.reaches('needs_you')
    expect(c.zai.requests).toHaveLength(calls)
    expect(c.spend()).toEqual(Array.from({ length: calls }, () => ({ state: 'settled', micros: 0, reserved_micros: expect.any(Number), refused: refusal.status })))
    const [q] = c.engine.openQuestions()
    expect(q).toMatchObject({ reason, choices: [{ id: 'more', label: 'Try again' }, { id: 'stop' }] })
    expect(q!.text).toContain(words)
    // The step says so, and so does the next try after the cause is gone.
    const b = await c.owner()
    expect((await b.get(`/api/threads/${c.task.threadId}`)).json().steps[0]).toMatchObject({ kind: 'model', state: 'failed', usage: { costMicros: 0, reserved: false }, detail: { error: expect.stringContaining(`code ${refusal.status}`) } })
    refused = false
    c.engine.answerQuestion(q!.id, 'more')
    await c.reaches('done')
  })

  it('waits after "too many requests" as long as the service says, then goes on', async () => {
    const c = await company([{ status: 429, code: '1302', retryAfter: 1 }, WRITE, HAND_IN])
    const at: number[] = []
    c.engine.subscribe(e => { if (e.type === 'spend.reserved') at.push(performance.now()) })
    c.start()
    await c.reaches('done')
    expect(at[1]! - at[0]!).toBeGreaterThan(990)
    expect(c.spend().map(s => [s.state, s.micros > 0])).toEqual([['settled', false], ['settled', true], ['settled', true]])
  })

  it.each([
    ['an error of the service', { status: 500 }],
    ['a timeout status', { status: 408 }],
    ['a stream that breaks', { ...WRITE, cut: 'hard' }],
    ['a stream that just ends', { ...WRITE, cut: 'clean' }],
    ['a network error inside', { ...WRITE, finish: 'network_error' }],
  ] as [string, Reply][])('counts the whole reservation as spent after %s, runs nothing from it and tries again', async (_name, failure) => {
    const c = await company([failure, WRITE, HAND_IN])
    c.start()
    await c.reaches('done')
    expect(c.zai.requests).toHaveLength(3)
    expect(c.spend().map(kept)).toEqual([true, false, false])
    expect(c.store.all('select version from file_version')).toEqual([{ version: 1 }])
  })

  it.each(['hard', 'clean'] as const)('does not use an answer that was cut (%s), also when it looks complete', async cut => {
    const c = await company([{ calls: [{ name: 'write_file', args: { path: 'cut.md', content: 'x' } }], cut }, WRITE, HAND_IN])
    c.start()
    await c.reaches('done')
    expect(c.store.all('select path from file')).toEqual([{ path: 'docs/a.md' }])
    // Nothing of it is in the history either.
    expect(JSON.stringify(c.zai.requests)).not.toContain('cut.md')
  })

  it('ends a call that takes too long', async () => {
    const zai = await fakeZai(() => new Promise(() => {}))
    const slow = zaiProvider({ model: 'glm-5.4', baseUrl: zai.baseUrl, key: 'k', effort: 'high', timeoutMs: 50 })
    await expect(slow.complete([{ role: 'user', content: 'x' }], [], { remainingMs: 60_000 })).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT', retryable: true, status: undefined })
  })

  it('does not follow a redirect, which would take the key along', async () => {
    const zai = await fakeZai(() => ({ text: 'never' }))
    const real = await fakeZai(() => ({ status: 307, location: `${zai.baseUrl}/chat/completions` }))
    const p = zaiProvider({ model: 'm', baseUrl: real.baseUrl, key: 'k', effort: 'low' })
    await expect(p.complete([{ role: 'user', content: 'x' }], [], { remainingMs: 5000 })).rejects.toThrow()
    expect([real.requests.length, zai.requests.length]).toEqual([1, 0])
  })

  it('sends arguments that were not JSON back as an empty object', async () => {
    const c = await company([{ calls: [{ name: 'write_file', args: '{"path": "a' }] }, WRITE, HAND_IN])
    c.start()
    await c.reaches('done')
    expect(c.zai.requests[1]!.messages[2]!.tool_calls![0]!.function.arguments).toBe('{}')
    expect(c.zai.requests[1]!.messages[3]!.content).toContain('not valid JSON')
  })
})

describe('an answer that ends too early', () => {
  const LONG: Reply = { text: 'I write', calls: [{ name: 'write_file', args: { path: 'half.md', content: 'half' } }], finish: 'length', usage: { in: 1000, out: 32_000 } }

  it('runs nothing from an answer that is too long, and says so to the agent once', async () => {
    const c = await company([LONG, WRITE, LONG, HAND_IN])
    c.start()
    await c.reaches('done')
    expect(c.zai.requests[1]!.messages.at(-1)!.content).toContain('Work in smaller parts')
    expect(c.zai.requests[1]!.messages.at(-2)).toMatchObject({ role: 'assistant', content: '(This answer was too long and was cut.) I write' })
    expect(c.store.all('select path from file')).toEqual([{ path: 'docs/a.md' }])
    // Two that are not in a row do not need the owner. The tokens were real, so they are paid.
    expect(c.store.all('select * from question')).toEqual([])
    expect(c.spend().map(s => s.micros)).toEqual([142_200, 1840, 142_200, 1840])
  })

  it.each([['with a call in it', LONG], ['that was all thinking', { finish: 'length', usage: { in: 1000, out: 32_000 } }]] as [string, Reply][])('asks the owner the second time in a row, %s', async (_name, long) => {
    const c = await company([long, long, WRITE, HAND_IN])
    c.start()
    await c.reaches('needs_you')
    expect(c.zai.requests).toHaveLength(2)
    const [q] = c.engine.openQuestions()
    expect(q).toMatchObject({ reason: 'too_long' })
    expect(c.store.all('select * from file')).toEqual([])
    c.engine.answerQuestion(q!.id, 'more')
    await c.reaches('done')
  })

  it.each([['sensitive', 'sensitive'], ['model_context_window_exceeded', 'context']])('asks the owner after %s, and pays for the call', async (finish, reason) => {
    const c = await company([{ ...WRITE, finish }])
    c.start()
    await c.reaches('needs_you')
    expect(c.engine.openQuestions()[0]!.reason).toBe(reason)
    expect(c.store.all('select * from file')).toEqual([])
    expect(c.spend()).toMatchObject([{ state: 'settled', micros: 1840 }])
  })
})

describe('the key', () => {
  it('that is missing ends the run with a question, and a new one works at once', async () => {
    const c = await company([WRITE, HAND_IN], { saveKeys: false })
    c.start()
    await c.reaches('needs_you')
    const [q] = c.engine.openQuestions()
    expect(q).toMatchObject({ reason: 'no_model', text: expect.stringContaining('Settings, Secrets') })
    expect(c.zai.requests).toHaveLength(0)
    c.store.write(() => c.keys.save('zai', 'first-key-1'))
    c.engine.answerQuestion(q!.id, 'more')
    await c.reaches('done')
    expect(c.zai.headers[0]!.authorization).toBe('Bearer first-key-1')
  })

  it('that changes during a run is used from the next call on', async () => {
    const c = await company((_r, n) => {
      if (n === 0) c.store.write(() => c.keys.save('zai', 'second-key'))
      if (n === 1) c.store.write(() => c.keys.remove('zai'))
      return n === 0 ? WRITE : { calls: [{ name: 'list_files', args: {} }] }
    })
    c.start()
    await c.reaches('needs_you')
    expect(c.zai.headers.map(h => h.authorization)).toEqual([`Bearer ${ZAI_KEY}`, 'Bearer second-key'])
    expect(c.engine.openQuestions()[0]!.reason).toBe('no_model')
    // The call that was not made has no reservation.
    expect(c.spend()).toHaveLength(2)
  })
})

describe('the highest price of a call', () => {
  /** A cheap repeatable source of chance. */
  const chance = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return seed / 2_147_483_648
  }
  const TOOLS: ProviderTool[] = [{ type: 'function', function: { name: 'write_file', description: 'x', parameters: { type: 'object' } } }]
  const text = (m: ProviderMessage) => `${m.content ?? ''}${(m.tool_calls ?? []).map(c => c.function.name + c.function.arguments).join('')}`
  /** The worst service there can be: every byte of the text is a token, and there are marks around each message, call and tool. */
  const worst = (messages: ProviderMessage[], tools: ProviderTool[]) =>
    20 + Buffer.byteLength(JSON.stringify(tools)) + messages.reduce((n, m) => n + Buffer.byteLength(text(m)) + 6 + 6 * (m.tool_calls?.length ?? 0), 0)

  async function bench() {
    const c = await company([])
    const taskId = c.task.taskId
    const { runId } = { runId: c.store.get<{ id: string }>('select id from run')!.id }
    const params = { max_tokens: 100, reasoning_effort: 'high' }
    const bound = (messages: ProviderMessage[], tools = TOOLS, model = 'm', p: object = params) => inputBound(c.store, taskId, model, messages, tools, p)
    const settled = (b: { hash: string; count: number }, tokensIn: number, state = 'settled', refused: number | null = null) => c.store.write(() => c.store.run(
      `insert into spend(run_id,task_id,model,day,state,micros,tokens,reserved_micros,tokens_in,refused,created_at,start_hash,start_count) values(?,?,'m','d',?,0,0,0,?,?,0,?,?)`, runId, taskId, state, tokensIn, refused, b.hash, b.count))
    return { bound, settled, clear: () => c.store.write(() => c.store.run('delete from spend')) }
  }

  it('is never below the real number of tokens, for any history that grows, breaks or changes', async () => {
    const { bound, settled, clear } = await bench()
    const signs = ['a', 'é', '漢', '👩‍👧', '"', '\\', '\n', '{', ' ', '\u0001']
    let closer = 0
    for (let seed = 1; seed <= 60; seed++) {
      clear()
      const r = chance(seed)
      const some = (max: number) => Array.from({ length: Math.floor(r() * max) }, () => signs[Math.floor(r() * signs.length)]).join('')
      // The part of all bytes that this service counts, from everything to a quarter.
      const share = [1, 0.5, 0.25][seed % 3]!
      let messages: ProviderMessage[] = [{ role: 'system', content: some(200) }, { role: 'user', content: some(200) }]
      let tools = TOOLS
      for (let step = 0; step < 12; step++) {
        const b = bound(messages, tools)
        const real = Math.ceil(worst(messages, tools) * share)
        expect(b.tokens, `seed ${seed}, step ${step}`).toBeGreaterThanOrEqual(real)
        if (b.tokens < worst(messages, tools)) closer++
        const luck = r()
        if (luck < 0.7) settled(b, real)
        else if (luck < 0.8) settled(b, 0, 'settled', 429)
        else settled(b, 1, 'kept')
        const id = `c${step}`
        messages = [...messages, { role: 'assistant', content: some(80) || null, tool_calls: [{ id, type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ content: some(300) }) } }] }, { role: 'tool', tool_call_id: id, content: some(300) }]
        const change = r()
        // Something earlier grows, a message goes away, or the tools change.
        if (change < 0.1) messages = messages.map((m, i) => i === 1 ? { ...m, content: `${m.content}${some(3000)}` } : m)
        else if (change < 0.15) messages = [messages[0]!, ...messages.slice(3)]
        else if (change < 0.2) tools = [...tools, { type: 'function', function: { name: `t${step}`, description: some(3000) } }]
      }
    }
    // And it is worth it: most of the time it is far below the bytes.
    expect(closer).toBeGreaterThan(200)
  })

  it('uses the last call only while everything before is the same', async () => {
    const { bound, settled } = await bench()
    const start: ProviderMessage[] = [{ role: 'system', content: 'S'.repeat(4000) }, { role: 'user', content: 'U'.repeat(4000) }]
    settled(bound(start), 2000)
    const added: ProviderMessage[] = [{ role: 'assistant', content: 'A' }, { role: 'user', content: 'B' }]
    const next = [...start, ...added]
    const bytes = added.reduce((n, m) => n + JSON.stringify(m).length + 1, 0)
    expect(bound(next).tokens).toBe(2000 + bytes)
    for (const [what, b] of Object.entries({
      model: bound(next, TOOLS, 'other'), tools: bound(next, []), effort: bound(next, TOOLS, 'm', { max_tokens: 100, reasoning_effort: 'low' }),
      prompt: bound([{ role: 'system', content: 'T'.repeat(4000) }, ...next.slice(1)]), message: bound([start[0]!, { role: 'user', content: 'V'.repeat(4000) }, ...added]),
      shorter: bound(start.slice(0, 1).concat({ role: 'user', content: 'x' })),
    })) expect(b.tokens, what).toBeGreaterThan(what === 'shorter' ? 4000 : 8000)
  })

  it('is much closer in a real run', async () => {
    const big = { calls: [{ name: 'write_file', args: { path: 'a.md', content: 'word '.repeat(4000) } }], usage: { in: 1200, out: 5000 } }
    const c = await company([big, { calls: [{ name: 'list_files', args: {} }], usage: { in: 6400, out: 100 } }, HAND_IN])
    c.start()
    await c.reaches('done')
    const reserved = c.store.all<{ reserved_micros: number }>('select reserved_micros from spend order by id').map(s => s.reserved_micros - 32_000 * 4.4)
    // The third call holds more than 20 KB. In bytes that would be at least 28,000 micro-dollars.
    expect(reserved[1]).toBeGreaterThan(28_000)
    expect(reserved[2]).toBeLessThan(10_000)
    expect(reserved[2]).toBeGreaterThan(6400 * 1.4)
  })
})
