// Providers and models as the owner enters them: where a key may go, what the test of a model says, work without a price, and data from before.
import { createServer } from 'node:http'
import { afterEach, describe, expect, it } from 'vitest'
import { serviceAddress } from '../src/address.ts'
import type { LimitsAnswer, ModelFields, ModelsAnswer, ProviderFields, SpendAnswer, TestModelAnswer, ThreadAnswer } from '../src/api-types.ts'
import { fakeAnthropic } from './support/anthropic.ts'
import { openCompany, type Company, type CompanyOptions } from './support/company.ts'
import { call, closeFakes, fakeOpenAI, lead, roleOf, type Kind, type Reply, type Script } from './support/fakes.ts'
import { anthropicAt, CLAUDE, openaiAt, PLAIN, ZAI_ADDRESS } from './support/models.ts'
import { checkHistory } from './support/model.ts'
import { oldFolder, OLD_ZAI_KEY } from './support/old.ts'
import { stateOf, until } from './support/setup.ts'
import type { Browser } from './support/web.ts'

const open = new Set<Company>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})
const KEY = 'planted-provider-key-1c9'
const WRITE = call('write_file', { path: 'a.md', content: 'x' })
const HAND_IN = call('hand_in')
const works: Script = r => {
  checkHistory(r.messages)
  return r.messages.some(m => m.role === 'tool') ? HAND_IN : WRITE
}
let n = 0
const post = (b: Browser, url: string, body: object = {}) => b.post(url, { requestId: `request-${n++}`, ...body })

async function company(provider: ProviderFields, model: ModelFields = PLAIN, key = KEY, options: Partial<CompanyOptions> = {}) {
  const c = await openCompany({ brain: { provider, key, model }, ...options })
  open.add(c)
  const b = await c.owner()
  return {
    ...c, b,
    test: async () => (await post(b, `/api/models/${c.first().model}/test`)).json() as TestModelAnswer,
    page: async () => (await b.get('/api/models')).json() as ModelsAnswer,
    /** One task of the manager, up to this state. */
    async work(state = 'done') {
      const t = c.give(c.manager, 'Write', 'Write it.')
      c.engine.start()
      await until(`the task is ${state}`, () => stateOf(c.engine, t.taskId) === state)
      return t
    },
  }
}

describe('an address', () => {
  it.each([
    ['https://api.example.com/v1', 'https://api.example.com/v1'], ['  https://API.example.com/v1/ ', 'https://api.example.com/v1'], ['http://localhost:11434/v1', 'http://localhost:11434/v1'],
    ['http://127.0.0.1:8080', 'http://127.0.0.1:8080'], ['http://[::1]:8080/v1', 'http://[::1]:8080/v1'], ['http://10.1.2.3/v1', 'http://10.1.2.3/v1'], ['http://192.168.1.5:1234', 'http://192.168.1.5:1234'],
    ['http://172.31.0.1', 'http://172.31.0.1'], ['http://ollama:11434/v1', 'http://ollama:11434/v1'],
  ])('%s is fine', (typed, address) => { expect(serviceAddress(typed, 'x')).toEqual({ address }) })

  it.each([
    'http://api.example.com/v1', 'http://172.32.0.1', 'http://8.8.8.8/v1', 'ftp://localhost', 'file:///etc/passwd', 'https://user:pass@api.example.com', 'https://user@api.example.com',
    'https://api.example.com/v1?key=x', 'https://api.example.com/v1#x', 'api.example.com', '', 'https://', `https://a.example/${'x'.repeat(500)}`,
  ])('%s is refused by the server, in plain words', async typed => {
    const c = await company(openaiAt('http://localhost:9/v1'))
    const before = await c.page()
    const res = await post(c.b, '/api/providers', { provider: openaiAt(typed), key: KEY })
    expect([res.statusCode, res.json().error]).toEqual([400, 'bad_input'])
    expect(res.json().message).toMatch(/address/)
    expect((await c.page()).providers).toEqual(before.providers)
  })

  it('loses the end that belongs to one call', async () => {
    const c = await company(openaiAt('http://localhost:9/v1/chat/completions'))
    c.store.write(() => c.models.addProvider(anthropicAt('http://localhost:9/v1/messages'), KEY))
    expect(c.models.providers().map(p => p.address)).toEqual(['http://localhost:9/v1', 'http://localhost:9/v1'])
  })
})

describe('a key', () => {
  it('goes to the address it was entered for, and never to a changed one', async () => {
    const [first, second] = [await fakeOpenAI(works), await fakeOpenAI(works)]
    const c = await company(openaiAt(first.baseUrl))
    const change = (body: object) => post(c.b, `/api/providers/${c.first().provider}`, body)
    expect((await c.test()).result).toBe('works')
    expect(first.headers.at(-1)!.authorization).toBe(`Bearer ${KEY}`)

    const refused = await change({ provider: openaiAt(second.baseUrl) })
    expect([refused.statusCode, refused.json().message]).toEqual([400, expect.stringContaining('Type the key again')])
    expect((await change({ provider: { ...openaiAt(first.baseUrl), format: 'anthropic' } })).statusCode).toBe(400)
    // Also when somebody writes the new address into the database, the key does not open.
    c.store.write(() => c.store.run('update provider set address=?', second.baseUrl))
    await post(c.b, `/api/models/${c.first().model}/test`)
    expect(() => c.models.forAgent(c.manager, false)).toThrow()
    c.store.write(() => c.store.run(`update provider set address=?, format='anthropic'`, first.baseUrl))
    expect(() => c.models.forAgent(c.manager, false)).toThrow()
    c.store.write(() => c.store.run(`update provider set format='openai'`))
    expect(second.headers).toEqual([])

    // With the key typed again it goes there.
    expect((await change({ provider: openaiAt(second.baseUrl), key: 'another-key-77' })).statusCode).toBe(200)
    expect((await c.test()).result).toBe('works')
    expect(second.headers.at(-1)!.authorization).toBe('Bearer another-key-77')
    expect(JSON.stringify(second.headers)).not.toContain(KEY)
  })

  it('does not open for another provider', async () => {
    const c = await company(openaiAt('http://localhost:9/v1'))
    c.store.write(() => c.models.addProvider(openaiAt('http://localhost:9/v1', 'Second'), 'second-key-1', PLAIN))
    c.store.write(() => c.store.run('update provider set sealed=(select sealed from provider order by rowid limit 1)'))
    c.store.write(() => c.models.choose(null, c.models.models()[1]!.id))
    expect(() => c.models.forAgent(c.manager, false)).toThrow()
  })

  it.each(['openai', 'anthropic'] as const)('is not carried along by a redirect (%s)', async format => {
    const other = await fakeOpenAI(works)
    const move = { status: 307, location: `${other.baseUrl}/chat/completions` }
    const service = format === 'openai' ? await fakeOpenAI(works) : await fakeAnthropic(works)
    service.state.ping = move
    const c = await company(format === 'openai' ? openaiAt(service.baseUrl) : anthropicAt(service.baseUrl))
    expect(await c.test()).toMatchObject({ result: 'address', status: 307 })
    expect(other.all).toEqual([])
  })

  it('can be taken away, and then nothing is called, also not without a key', async () => {
    const service = await fakeOpenAI(works)
    const c = await company(openaiAt(service.baseUrl))
    expect((await post(c.b, `/api/providers/${c.first().provider}/key/remove`)).statusCode).toBe(200)
    await c.work('needs_you')
    expect(service.all).toEqual([])
    expect(c.engine.openQuestions()[0]!.text).toContain('The key of Model House was removed')
  })
})

describe('the kinds of service', () => {
  it.each([
    ['openai', 'max_completion_tokens', true, true], ['zai', 'max_tokens', true, true], ['noStreamOptions', 'max_tokens', false, true], ['noUsage', 'max_tokens', true, false], ['local', 'max_tokens', true, true],
  ] as [Kind, string, boolean, boolean][])('%s: the test finds out how it wants to be asked, and the work goes that way', async (kind, answerLimit, usageAsked, reportsUsage) => {
    const service = await fakeOpenAI(works, kind)
    const c = await company(openaiAt(service.baseUrl), PLAIN, kind === 'local' ? '' : KEY)
    expect(await c.test()).toMatchObject({ result: 'works', status: null })
    expect((await c.page()).models[0]).toMatchObject({ found: { answerLimit, usageAsked, reportsUsage }, lastTest: { result: 'works' } })
    const tries = service.all.length
    await c.work()
    // Nothing was tried a second time, because the way was saved.
    expect(service.all.slice(tries)).toHaveLength(2)
    const body = service.requests[0]!
    expect([body[answerLimit], 'stream_options' in body, 'max_tokens' in body && 'max_completion_tokens' in body]).toEqual([32_000, usageAsked, false])
    // Without numbers the whole reservation stays.
    const spend = c.store.all<{ state: string; micros: number; reserved_micros: number }>('select state, micros, reserved_micros from spend')
    for (const s of spend) expect(s.state === 'kept' && s.micros === s.reserved_micros).toBe(!reportsUsage)
    for (const h of service.headers) expect(h.authorization).toBe(kind === 'local' ? undefined : `Bearer ${KEY}`)
  })

  it.each(['openai', 'anthropic'] as const)('without tools (%s): it answers, but cannot be an agent', async format => {
    const service = format === 'openai' ? await fakeOpenAI(works, 'noTools') : await fakeAnthropic(works, { noTools: true })
    const c = await company(format === 'openai' ? openaiAt(service.baseUrl) : anthropicAt(service.baseUrl))
    expect((await c.test()).result).toBe('no_tools')
    await c.work('needs_you')
    expect(service.requests).toEqual([])
    expect(c.engine.openQuestions()[0]!.text).toContain('Plain 1 cannot use tools, so it cannot be an agent')
    expect((await post(c.b, '/api/models/choose', { agentId: c.manager, modelId: c.first().model })).json().message).toContain('cannot use tools')
  })

  it('that copies the Anthropic format but does not know "thinking" is asked without it', async () => {
    const service = await fakeAnthropic(works, { noThinkingField: true, keyHeader: 'bearer' })
    const c = await company(anthropicAt(service.baseUrl, 'bearer'), CLAUDE)
    expect((await c.test()).result).toBe('works')
    await c.work()
    expect(service.bodies.at(-1)).not.toHaveProperty('thinking')
    expect(service.wrong).toEqual([])
  })
})

describe('the test of a model', () => {
  const RESULTS: [string, Reply, string, number | null][] = [
    ['a tool call', { calls: [{ name: 'ping', args: {} }] }, 'works', null],
    ['only text', { text: 'Hello!' }, 'no_tools', null],
    ['a wrong key', { status: 401 }, 'key', 401], ['no credit', { status: 402 }, 'credit', 402],
    ['a model it does not know', { status: 404, type: 'not_found_error', code: 'model_not_found', text: 'model: x does not exist' }, 'model', 404],
    ['nothing at the address', { status: 404, html: '<h1>Not found</h1>' }, 'address', 404],
    ['too many requests', { status: 429, type: 'rate_limit_error' }, 'busy', 429], ['a failure', { status: 500 }, 'failing', 500],
    ['a refusal of the request', { status: 400 }, 'other', 400], ['an answer that is cut by its length', { text: 'x', finish: 'length' }, 'too_long', null],
  ]
  it.each((['openai', 'anthropic'] as const).flatMap(f => RESULTS.map(r => [f, ...r] as const)))('%s, %s', async (format, _name, ping, result, status) => {
    const service = format === 'openai' ? await fakeOpenAI(works) : await fakeAnthropic(works)
    service.state.ping = ping
    const c = await company(format === 'openai' ? openaiAt(service.baseUrl) : anthropicAt(service.baseUrl))
    const res = await c.test()
    expect(res).toMatchObject({ result, status })
    expect((await c.page()).models[0]!.lastTest).toMatchObject({ result, status })
    expect(JSON.stringify([res, await c.page()])).not.toContain('planted')
    // It was a real call with one tool.
    expect(service.pings[0]!.tools!.map(t => t.function.name)).toEqual(['ping'])
  })

  it('of a model that cannot work without thinking says so', async () => {
    const service = await fakeAnthropic(works, { alwaysThinks: true })
    const c = await company(anthropicAt(service.baseUrl), CLAUDE)
    expect((await c.test()).result).toBe('always_thinks')
    await c.work('needs_you')
    expect(c.engine.openQuestions()[0]!.text).toContain('cannot work without thinking')
  })

  it('says when nobody is there, and when something else is', async () => {
    const c = await company(openaiAt('http://127.0.0.1:9/v1'))
    expect((await c.test()).result).toBe('unreachable')
    const page = createServer((_q, r) => { r.writeHead(200, { 'content-type': 'text/html' }).end('<h1>Hello</h1>') })
    await new Promise<void>(done => { page.listen(0, '127.0.0.1', done) })
    try {
      const { port } = page.address() as { port: number }
      c.store.write(() => c.models.changeProvider(c.first().provider, openaiAt(`http://127.0.0.1:${port}/v1`), KEY))
      expect((await c.test()).result).toBe('other')
    } finally { await new Promise(done => { page.close(done); page.closeAllConnections() }) }
  })

  it('never says "works" because a list of models can be read', async () => {
    // The account can read everything, but every call is refused.
    const service = await fakeOpenAI(works)
    service.state.ping = { status: 429, code: '1113' }
    lead(ZAI_ADDRESS, service.baseUrl)
    const c = await company(openaiAt(ZAI_ADDRESS, 'z.ai'))
    expect((await c.test()).result).toBe('credit')
    expect(service.pings).toHaveLength(1)
  })

  it('does not count when the provider was changed meanwhile', async () => {
    const service = await fakeOpenAI(works)
    const c = await company(openaiAt(service.baseUrl))
    const finish = await c.models.test(c.first().model)
    c.saveKey('another-key-88')
    c.store.write(() => finish())
    expect((await c.page()).models[0]).toMatchObject({ lastTest: null, found: null })
  })
})

describe('what the owner enters for a model', () => {
  it.each([
    ['model', '{"model":"x"}'], ['messages', '{"messages":[]}'], ['tools', '{"tools":[]}'], ['stream', '{"stream":false}'], ['max_tokens', '{"max_tokens":1}'], ['max_completion_tokens', '{"max_completion_tokens":1}'],
    ['JSON', '{"a":'], ['object', '[1]'], ['object', 'null'],
  ])('cannot hold %s in the extra fields: %s', async (word, extra) => {
    const c = await company(openaiAt('http://localhost:9/v1'))
    const res = await post(c.b, '/api/models', { providerId: c.first().provider, model: { ...PLAIN, extra } })
    expect([res.statusCode, res.json().message]).toEqual([400, expect.stringContaining(word)])
  })

  it('never replaces a field of Corpo, also when it is in the database', async () => {
    const service = await fakeOpenAI(works)
    const c = await company(openaiAt(service.baseUrl))
    c.store.write(() => c.store.run('update model set extra=?', JSON.stringify({ model: 'dear', messages: [], tools: [], stream: false, max_tokens: 9e9, max_completion_tokens: 9e9, n: 5, top_p: 0.5 })))
    await c.work()
    const body = service.requests[0]!
    expect(body).toMatchObject({ model: 'plain-1', stream: true, max_tokens: 32_000, top_p: 0.5 })
    expect([body.messages.length, body.tools!.length, 'n' in body, 'max_completion_tokens' in body]).toEqual([2, 5, false, false])
  })

  it('must say what a call costs, or that there is no price', async () => {
    const c = await company(openaiAt('http://localhost:9/v1'))
    const add = async (model: object) => (await post(c.b, '/api/models', { providerId: c.first().provider, model })).statusCode
    const { price: _price, ...unsaid } = PLAIN
    expect(await add(unsaid)).toBe(400)
    expect(await add({ ...PLAIN, price: { input: 0, cachedInput: 0, cacheWrite: null, output: 0 } })).toBe(400)
    expect(await add({ ...PLAIN, price: { input: 1, output: 1 } })).toBe(400)
    expect(await add({ ...PLAIN, price: null })).toBe(200)
  })
})

describe('a model without a price', () => {
  const FREE = { ...PLAIN, price: null }
  const forever: Script = (_r, i) => call('write_file', { path: `a${i}.md`, content: String(i) })

  it('shows no amount anywhere, and says that it is not measured', async () => {
    const service = await fakeOpenAI(works)
    const c = await company(openaiAt(service.baseUrl), FREE)
    const t = await c.work()
    const thread = (await c.b.get(`/api/threads/${t.threadId}`)).json() as ThreadAnswer
    const [spend, limits] = [(await c.b.get('/api/spend')).json() as SpendAnswer, (await c.b.get('/api/limits')).json() as LimitsAnswer]
    expect(thread.task!.used).toMatchObject({ costMicros: 0, measured: 'none', tokens: 2200 })
    for (const s of thread.steps.filter(x => x.kind === 'model')) expect(s.usage!.measured).toBe('none')
    expect([spend.days.at(-1)!.measured, spend.agents[0]!.measured, spend.models[0]!.measured, limits.today.measured]).toEqual(['none', 'none', 'none', 'none'])
  })

  it('still stops at the token limit', async () => {
    const service = await fakeOpenAI(forever)
    const c = await company(openaiAt(service.baseUrl), FREE)
    await post(c.b, '/api/limits', { limits: { taskTokens: 100_000 } })
    await c.work('needs_you')
    expect(c.engine.openQuestions()[0]!.reason).toBe('tokens')
    expect(c.store.get<{ n: number }>('select sum(tokens) n from spend')!.n).toBeLessThanOrEqual(100_000)
  })

  it('still stops at the time limit', async () => {
    const service = await fakeOpenAI(() => new Promise(() => {}))
    const c = await company(openaiAt(service.baseUrl), FREE)
    const t = c.give(c.manager, 'Write', 'Write it.')
    c.store.write(() => c.store.run('update task set limit_ms=300 where id=?', t.taskId))
    c.engine.start()
    await until('it asks', () => stateOf(c.engine, t.taskId) === 'needs_you')
    expect(c.engine.openQuestions()[0]!.reason).toBe('time')
  })

  it('next to one with a price, the sum says that a part is missing', async () => {
    const service = await fakeOpenAI(works)
    const c = await company(openaiAt(service.baseUrl))
    const id = c.store.write(() => c.models.addModel(c.first().provider, { ...FREE, model: 'free-1', name: 'Free 1' }))
    await c.work()
    c.store.write(() => c.models.choose(null, id))
    await c.work()
    const spend = (await c.b.get('/api/spend')).json() as SpendAnswer
    expect(spend.days.at(-1)!.measured).toBe('some')
    expect(spend.models.map(m => [m.model, m.measured])).toEqual([['plain-1', 'all'], ['free-1', 'none']])
  })
})

describe('who uses what', () => {
  it('each agent has its own choice, and nothing changes by itself', async () => {
    const [one, two] = [await fakeOpenAI(works), await fakeAnthropic(works)]
    const c = await company(openaiAt(one.baseUrl))
    const added = (await post(c.b, '/api/providers', { provider: anthropicAt(two.baseUrl), key: 'claude-key-1', model: CLAUDE })).json() as { providerId: string; modelId: string }
    expect(c.models.defaultId()).toBe(c.first().model)
    await post(c.b, '/api/models/choose', { agentId: c.researcher, modelId: added.modelId })
    const tasks = [c.give(c.researcher, 'A', 'A'), c.give(c.manager, 'B', 'B')]
    c.engine.start()
    await until('both are done', () => tasks.every(t => stateOf(c.engine, t.taskId) === 'done'))
    expect([[...new Set(one.requests.map(roleOf))], [...new Set(two.requests.map(roleOf))]]).toEqual([['manager'], ['researcher']])

    // In use, neither the model nor its provider can go.
    for (const url of [`/api/models/${added.modelId}/remove`, `/api/providers/${added.providerId}/remove`, `/api/models/${c.first().model}/remove`, `/api/providers/${c.first().provider}/remove`]) {
      const res = await post(c.b, url)
      expect([res.statusCode, res.json().error], url).toEqual([409, 'in_use'])
    }
    expect((await post(c.b, `/api/models/${added.modelId}/remove`)).json().message).toContain('Researcher')
    await post(c.b, '/api/models/choose', { agentId: c.researcher, modelId: null })
    expect((await post(c.b, `/api/providers/${added.providerId}/remove`)).statusCode).toBe(200)
    expect((await c.page()).models).toHaveLength(1)
    // What it cost before is still there, under its name.
    expect(((await c.b.get('/api/spend')).json() as SpendAnswer).models.map(m => m.model).sort()).toEqual(['claude-test', 'plain-1'])
  })

  it('a service that fails is never replaced by the other one', async () => {
    const [one, two] = [await fakeOpenAI(() => ({ status: 402 })), await fakeOpenAI(works)]
    const c = await company(openaiAt(one.baseUrl))
    c.store.write(() => c.models.addProvider(openaiAt(two.baseUrl, 'Second'), 'second-key-1', { ...PLAIN, model: 'second-1' }))
    await c.work('needs_you')
    expect(two.all).toEqual([])
    expect(c.engine.openQuestions()[0]!.text).toContain('The account at Model House has no credit left')
  })
})

describe('a folder from before', () => {
  it.each([3, 4] as const)('of layout %i goes on with its key, its model and its work', async layout => {
    const zai = await fakeOpenAI(r => { checkHistory(r.messages); return r.messages.filter(m => m.role === 'assistant').length > 1 ? HAND_IN : WRITE })
    const { dataDir } = oldFolder({ layout })
    const c = await openCompany({ dir: dataDir, zai, saveKeys: false })
    open.add(c)
    c.engine.start()
    await until('the old work is done', () => stateOf(c.engine, 't') === 'done')
    // Two calls: the step from before was not asked for again.
    expect(zai.requests).toHaveLength(2)
    expect(zai.requests[0]).toMatchObject({ model: 'glm-5.4', reasoning_effort: 'high', thinking: { type: 'enabled', clear_thinking: true } })
    expect(zai.requests[0]!.messages.slice(1, 4).map(m => m.role)).toEqual(['user', 'assistant', 'tool'])
    expect(zai.headers.every(h => h.authorization === `Bearer ${OLD_ZAI_KEY}`)).toBe(true)
    expect(c.models.providers()).toMatchObject([{ name: 'z.ai', format: 'openai', address: ZAI_ADDRESS, key: 'saved', keyAddedAt: 3 }])
    expect(c.models.models()).toMatchObject([{ model: 'glm-5.4', price: { input: 1_400_000, cachedInput: 260_000, output: 4_400_000 }, lastTest: null }])
    expect(c.store.all(`select name from secret where name='zai'`)).toEqual([])
    expect(c.store.all('select distinct model from spend')).toEqual([{ model: 'glm-5.4' }])
    expect(c.store.get('select micros, priced from spend order by id')).toEqual({ micros: 1840, priced: 1 })
  })

  it('without a key has no provider, and asks for one', async () => {
    const { dataDir } = oldFolder({ key: false })
    const c = await openCompany({ dir: dataDir, saveKeys: false })
    open.add(c)
    expect([c.models.providers(), c.models.defaultId()]).toEqual([[], null])
    c.engine.start()
    await until('it asks', () => stateOf(c.engine, 't') === 'needs_you')
    expect(c.engine.openQuestions()[0]).toMatchObject({ reason: 'no_model', text: expect.stringContaining('Add an AI provider') })
  })
})

