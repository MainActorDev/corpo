// Keys, limits, spend, models and projects over the API, and that a key is found nowhere.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeFirstAgents } from '../src/agents/first.ts'
import type { KeysAnswer, LimitsAnswer, ModelsAnswer, SpendAnswer } from '../src/api-types.ts'
import { openAccountVault } from '../src/accounts/account.ts'
import { hasKeys } from '../src/keys.ts'
import { openCompany, TAVILY_KEY, ZAI_KEY, type Company, type CompanyOptions } from './support/company.ts'
import { call, closeFakes, fakeTavily, fakeWeb, fakeZai, page, plays, type ModelRequest, type Reply } from './support/fakes.ts'
import { GLM, ZAI } from './support/models.ts'
import { stateOf, until } from './support/setup.ts'
import type { Browser } from './support/web.ts'

const open = new Set<Company>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
  vi.restoreAllMocks()
})
const WORK: Reply[] = [call('write_file', { path: 'a.md', content: 'x' }), call('hand_in')]

async function company(answer: (r: ModelRequest, n: number) => Reply | Promise<Reply> = plays({ researcher: WORK, manager: WORK }), options: Partial<CompanyOptions> = {}) {
  const zai = await fakeZai(answer)
  const tavily = options.tavily ?? await fakeTavily()
  const c = await openCompany({ zai, tavily, ...options })
  open.add(c)
  return { ...c, zai, tavily, b: await c.owner() }
}
let n = 0
const post = async (b: Browser, url: string, body: object = {}) => b.post(url, { requestId: `request-${n++}`, ...body })
const keysOf = async (b: Browser) => ((await b.get('/api/keys')).json() as KeysAnswer).keys

describe('keys', () => {
  it('are saved, tested, replaced and removed, and never shown', async () => {
    const c = await company(undefined, { saveKeys: false })
    expect(await keysOf(c.b)).toEqual([{ name: 'tavily', usedFor: expect.any(String), testNote: expect.stringContaining('no credit'), saved: false, addedAt: null, lastUsedAt: null, lastTest: null }])
    expect((await post(c.b, '/api/keys/tavily/test')).statusCode).toBe(404)
    // The keys of AI providers are not here any more.
    expect((await post(c.b, '/api/keys/zai', { key: ZAI_KEY })).statusCode).toBe(400)

    const saved = await post(c.b, '/api/keys/tavily', { key: `  ${TAVILY_KEY}\n` })
    expect(saved.json()).toEqual({ saved: true, asOf: expect.any(String) })
    for (const [status, result] of [[200, 'works'], [401, 'refused'], [403, 'refused'], [500, 'unclear'], [200, 'works']] as const) {
      c.tavily.state.usageStatus = status
      expect((await post(c.b, '/api/keys/tavily/test')).json()).toMatchObject({ result })
      expect((await keysOf(c.b))[0]).toMatchObject({ saved: true, addedAt: expect.any(Number), lastTest: { at: expect.any(Number), result } })
    }
    expect(c.tavily.requests).toEqual([])

    await post(c.b, '/api/keys/tavily', { key: 'another-key-1' })
    expect((await keysOf(c.b))[0]).toMatchObject({ saved: true, lastTest: null })
    expect(c.keys.use('tavily')).toBe('another-key-1')
    expect((await keysOf(c.b))[0]!.lastUsedAt).toEqual(expect.any(Number))
    expect((await post(c.b, '/api/keys/tavily/remove')).json()).toMatchObject({ removed: true })
    expect((await post(c.b, '/api/keys/tavily/remove')).json()).toMatchObject({ removed: false })
    expect((await keysOf(c.b)).map(k => k.saved)).toEqual([false])
  })

  it('do each thing once for one request, also a test, and refuse the id for another key', async () => {
    const c = await company()
    const b = c.b
    const first = await b.post('/api/keys/tavily/test', { requestId: 'request-t' })
    expect((await b.post('/api/keys/tavily/test', { requestId: 'request-t' })).json()).toEqual(first.json())
    await b.post('/api/keys/tavily', { requestId: 'request-s', key: 'first-key-1' })
    expect((await b.post('/api/keys/tavily', { requestId: 'request-s', key: 'other-key-2' })).json().error).toBe('request_id_used')
    expect(c.keys.use('tavily')).toBe('first-key-1')
  })

  it('do not get the result of a test that belongs to an older key', async () => {
    const c = await company()
    const finish = await c.keys.test('tavily')
    c.store.write(() => c.keys.save('tavily', 'newer-key-1'))
    c.store.write(finish)
    expect(c.keys.list()[0]).toMatchObject({ lastTest: null })
  })

  it.each(['short', 'with a space inside', 'ключ-ключ-ключ', 'x'.repeat(501), 'line\nbreak-key', '', 5])('refuse %j without repeating it', async key => {
    const c = await company(undefined, { saveKeys: false })
    const res = await post(c.b, '/api/keys/tavily', { key })
    expect([res.statusCode, res.json().error]).toEqual([400, 'bad_input'])
    if (typeof key === 'string' && key.length > 5) expect(res.body).not.toContain(key)
    expect((await post(c.b, '/api/keys/other', { key: 'long-enough-key' })).statusCode).toBe(400)
    expect(hasKeys(c.store)).toBe(false)
  })

  it('say when the service cannot be reached', async () => {
    const c = await company()
    await closeFakes()
    expect((await post(c.b, '/api/keys/tavily/test')).json()).toMatchObject({ result: 'unreachable' })
  })

  it('do not open with another master key or for another name', async () => {
    const c = await company(undefined, { account: true })
    c.store.write(() => c.store.run('delete from account'))
    writeFileSync(c.config.keyFile, Buffer.alloc(32, 7))
    expect(() => openAccountVault(c.store, c.config.keyFile)).toThrow('does not belong to the saved keys')
    c.store.write(() => c.store.run(`update secret set sealed=(select sealed from provider)`))
    expect(() => c.keys.use('tavily')).toThrow()
  })
})

describe('a planted key', () => {
  const FAILURES: [string, Reply | (() => Reply)][] = [
    ['a good run', call('list_files')], ['401', { status: 401 }], ['402', { status: 402 }], ['429', { status: 429, code: '1302' }], ['400', { status: 400 }], ['500', { status: 500 }],
    ['a cut stream', { ...call('list_files'), cut: 'hard' }], ['an answer that is too long', { finish: 'length' }], ['no numbers', { ...call('list_files'), usage: null }],
  ]
  it.each(FAILURES)('is found nowhere after %s', async (_name, first) => {
    let log = ''
    const printed: string[] = []
    for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { printed.push(a.map(String).join(' ')) })
    const steps = plays({ researcher: [call('web_search', { query: 'x' }), call('web_search', { query: 'y' }), ...WORK] })
    const failing = typeof first === 'function' ? first() : first
    // The searches fail too, and both services repeat the key in what they answer.
    const tavily = await fakeTavily((_q, i) => ({ status: i ? 500 : 401 }))
    tavily.state.usageStatus = 401
    const c = await company((r, i) => i < 3 && failing !== FAILURES[0]![1] ? failing : steps({ ...r, messages: r.messages.filter(m => m.role !== 'assistant' || m.tool_calls?.some(x => x.function.name !== 'list_files')) }), { tavily, saveKeys: false, logger: { stream: { write: line => { log += line } } } })
    const made = (await post(c.b, '/api/providers', { provider: ZAI, key: ZAI_KEY, model: GLM })).json() as { providerId: string; modelId: string }
    await post(c.b, '/api/keys/tavily', { key: TAVILY_KEY })
    const t = c.give(c.researcher, 'Look', 'Look.')
    const answers = [(await post(c.b, `/api/models/${made.modelId}/test`)).body, (await post(c.b, '/api/keys/tavily/test')).body, (await post(c.b, `/api/providers/${made.providerId}`, { provider: ZAI, key: `${ZAI_KEY} broken` })).body,
      (await post(c.b, `/api/providers/${made.providerId}`, { provider: { ...ZAI, address: 'https://other.example' } })).body]
    c.engine.start()
    for (let i = 0; stateOf(c.engine, t.taskId) !== 'done' && i < 5; i++) {
      await until('it asks or ends', () => ['needs_you', 'done'].includes(stateOf(c.engine, t.taskId)))
      const [q] = c.engine.openQuestions()
      if (q) c.engine.answerQuestion(q.id, 'more')
    }
    expect(stateOf(c.engine, t.taskId)).toBe('done')
    await post(c.b, `/api/threads/${t.threadId}/posts`, { text: 'marker-of-the-scan' })
    for (const url of ['/api/keys', '/api/models', '/api/plugins', '/api/spend', '/api/limits', '/api/questions', '/api/projects', `/api/projects/${t.projectId}`, `/api/projects/${t.projectId}/posts`, `/api/threads/${t.threadId}`]) answers.push((await c.b.get(url)).body)
    const files = readdirSync(c.dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && f.name !== 'corpo.db.lock').map(f => readFileSync(join(f.parentPath, f.name)).toString('latin1')).join('\n')
    const places = { files, log, printed: printed.join('\n'), answers: answers.join('\n'), events: JSON.stringify(c.engine.eventsSince(0, 10_000)), messages: JSON.stringify(c.zai.requests) }
    for (const key of [ZAI_KEY, TAVILY_KEY]) {
      // Whole, in part, and as it would look inside other encodings.
      for (const form of [key, key.slice(0, 14), key.slice(-8), Buffer.from(key).toString('base64').slice(0, 20), Buffer.from(key).toString('hex')]) {
        for (const [place, text] of Object.entries(places)) expect(text.includes(form), `${form} in ${place}`).toBe(false)
      }
    }
    // The same search finds what is really there, and the services did get the keys.
    expect([places.files.includes('marker-of-the-scan'), places.answers.includes('marker-of-the-scan'), places.log.includes('/api/keys/:name')]).toEqual([true, true, true])
    expect([c.zai.headers.at(-1)!.authorization, tavily.requests[0]!.key]).toEqual([`Bearer ${ZAI_KEY}`, `Bearer ${TAVILY_KEY}`])
  })
})

describe('limits', () => {
  it('are read and changed, within bounds and in plain words', async () => {
    const c = await company()
    const before = (await c.b.get('/api/limits')).json() as LimitsAnswer
    expect(before.limits).toEqual({ taskMs: 1_800_000, taskTokens: 1_000_000, taskMicros: 1_000_000, dayMicros: 5_000_000, atOnce: 4, timeZone: 'UTC' })
    expect(before.today).toEqual({ day: new Date().toISOString().slice(0, 10), spentMicros: 0, limitMicros: 5_000_000, measured: 'all' })
    expect((await post(c.b, '/api/limits', { limits: { taskMs: 600_000, atOnce: 2, timeZone: 'Asia/Jakarta' } })).json()).toMatchObject({ limits: { taskMs: 600_000, atOnce: 2, timeZone: 'Asia/Jakarta', dayMicros: 5_000_000 } })
    for (const [limits, told] of [
      [{ atOnce: 0 }, 'at least 1'], [{ atOnce: 6 }, 'at most 5'], [{ atOnce: 1.5 }, 'whole number'], [{ taskMs: 1000 }, 'at least 60000'], [{ taskTokens: 1e9 }, 'at most 20000000'], [{ dayMicros: -1 }, 'at least 100000'],
      [{ taskMicros: '5' }, 'whole number'], [{ timeZone: 'Mars/Base' }, 'not a known time zone'], [{}, 'at least one value'], [{ other: 1 }, 'other'],
    ] as const) {
      const res = await post(c.b, '/api/limits', { limits })
      expect([JSON.stringify(limits), res.statusCode]).toEqual([JSON.stringify(limits), 400])
      expect(res.json().message).toContain(told)
    }
    expect(((await c.b.get('/api/limits')).json() as LimitsAnswer).limits.atOnce).toBe(2)
  })

  it('of the day count at once, those of a task for new tasks', async () => {
    let more!: () => void
    const held = new Promise<void>(r => { more = r })
    const work = plays({ manager: WORK })
    const c = await company(async (r, i) => { if (i === 0) await held; return work(r) })
    const t = c.give(c.manager, 'Old', 'x')
    c.engine.start()
    await until('it is called', () => c.zai.requests.length === 1)
    await post(c.b, '/api/limits', { limits: { dayMicros: 100_000, taskMs: 60_000 } })
    more()
    await until('the day is full', () => stateOf(c.engine, t.taskId) === 'needs_you')
    expect(c.engine.openQuestions()[0]!.reason).toBe('day')
    const late = c.give(c.manager, 'New', 'x')
    expect(c.store.all('select limit_ms from task order by rowid')).toEqual([{ limit_ms: 1_800_000 }, { limit_ms: 60_000 }])
    await until('the new one asks too', () => stateOf(c.engine, late.taskId) === 'needs_you')
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'more')
    expect(((await c.b.get('/api/limits')).json() as LimitsAnswer).today.limitMicros).toBe(200_000)
  })

  it('"at the same time" changes while runs work: more start at once, fewer let the running ones finish', async () => {
    const waiting: (() => void)[] = []
    const work = plays({ manager: WORK })
    const c = await company(async r => {
      if (r.messages.length === 2) await new Promise<void>(go => { waiting.push(go) })
      return work(r)
    })
    const working = () => c.store.get<{ n: number }>(`select count(*) n from run where state='working'`)!.n
    await post(c.b, '/api/limits', { limits: { atOnce: 1 } })
    for (let i = 0; i < 6; i++) c.give(c.manager, `T${i}`, 'x')
    c.engine.start()
    await until('one works', () => waiting.length === 1)
    expect(working()).toBe(1)
    await post(c.b, '/api/limits', { limits: { atOnce: 3 } })
    await until('three work', () => waiting.length === 3)
    expect(working()).toBe(3)
    await post(c.b, '/api/limits', { limits: { atOnce: 1 } })
    expect(working()).toBe(3)
    let most = 0
    c.engine.subscribe(e => { if (e.type === 'run.claimed') most = Math.max(most, working()) })
    waiting.splice(0).forEach(go => go())
    for (let left = 3; left > 0; left--) {
      await until('the next one works', () => waiting.length === 1)
      waiting.splice(0).forEach(go => go())
    }
    await until('all are done', () => !c.store.get(`select 1 from task where state<>'done'`))
    expect(most).toBe(1)
  })
})

describe('spend', () => {
  it('is told by day, agent and model, with what is reserved apart', async () => {
    const time = { at: Date.UTC(2026, 11, 29, 18) }
    const scripts = plays({ manager: [{ ...WORK[0], usage: { in: 1000, cached: 400, out: 100 } }, { ...WORK[1], usage: null }], researcher: WORK })
    const c = await company((r, i) => i === 0 ? { status: 429, code: '1302' } : scripts(r), { now: () => time.at })
    c.engine.setLimits({ timeZone: 'Asia/Jakarta' })
    const first = c.give(c.manager, 'One', 'x')
    c.engine.start()
    await until('the first is done', () => stateOf(c.engine, first.taskId) === 'done')
    time.at += 24 * 3600_000
    const second = c.give(c.researcher, 'Two', 'x')
    await until('the second is done', () => stateOf(c.engine, second.taskId) === 'done')
    const s = (await c.b.get('/api/spend')).json() as SpendAnswer
    expect(s.days).toHaveLength(30)
    // Six in the evening in UTC is the next day in Jakarta.
    expect([s.days[0]!.day, s.days[28]!.day, s.days[29]!.day, s.timeZone]).toEqual(['2026-12-02', '2026-12-30', '2026-12-31', 'Asia/Jakarta'])
    const reserved = c.store.get<{ n: number }>(`select micros n from spend where state='kept'`)!.n
    // 600 at 1.40, 400 at 0.26 and 100 at 4.40. The refused call is not counted.
    expect(s.days[28]).toEqual({ day: '2026-12-30', calls: 2, settledMicros: 1384, reservedMicros: reserved, measured: 'all', tokensIn: 1000, tokensCached: 400, tokensOut: 100 })
    expect(s.days[29]).toMatchObject({ calls: 2, settledMicros: 3680, reservedMicros: 0 })
    expect(s.days[0]).toEqual({ day: '2026-12-02', calls: 0, settledMicros: 0, reservedMicros: 0, measured: 'all', tokensIn: 0, tokensCached: 0, tokensOut: 0 })
    expect(s.agents.map(a => [a.agent.name, a.settledMicros, a.reservedMicros])).toEqual([['Product Manager', 1384, reserved], ['Researcher', 3680, 0]])
    expect(s.models).toEqual([{ model: 'glm-5.4', calls: 4, settledMicros: 5064, reservedMicros: reserved, measured: 'all', tokensIn: 3000, tokensCached: 400, tokensOut: 300 }])
    // The sums are what the database holds.
    expect(s.days.reduce((sum, d) => sum + d.settledMicros + d.reservedMicros, 0)).toBe(c.store.get<{ n: number }>('select sum(micros) n from spend')!.n)
  })
})

describe('projects, models and the first agents', () => {
  it('a project is made once with its goal', async () => {
    const c = await company()
    const made = await c.b.post('/api/projects', { requestId: 'request-p', name: ' Landing page ', goal: 'More users' })
    expect((await c.b.post('/api/projects', { requestId: 'request-p', name: ' Landing page ', goal: 'More users' })).json()).toEqual(made.json())
    const { projects } = (await c.b.get('/api/projects')).json()
    expect(projects).toMatchObject([{ id: made.json().projectId, name: 'Landing page', goal: 'More users', chatThreadId: expect.any(String) }])
    expect((await c.b.get(`/api/projects/${projects[0].id}`)).json()).toMatchObject({ project: { goal: 'More users' }, threads: [], coordinator: null })
    for (const body of [{ name: '', goal: '' }, { name: 'x'.repeat(101), goal: '' }, { name: 'x', goal: 'x'.repeat(4001) }, { name: 'x' }]) expect((await post(c.b, '/api/projects', body)).statusCode).toBe(400)
  })

  it('the model page shows providers, models with their prices, and who uses them', async () => {
    const c = await company()
    const { providers, models, defaultModel, uses } = (await c.b.get('/api/models')).json() as ModelsAnswer
    const { provider, model } = c.first()
    expect(providers).toEqual([{ id: provider, ...ZAI, key: 'saved', keyAddedAt: expect.any(Number), keyUsedAt: null }])
    expect(models).toEqual([{ id: model, providerId: provider, ...GLM, readsPictures: 'unknown', pictureTest: null, found: null, lastTest: null, rest: null }])
    expect(defaultModel).toBe(model)
    const use = (id: string, name: string) => ({ agent: { id, name }, choice: null, backup: 'same', backupNow: null, noBackup: 'none' })
    expect(uses).toEqual([use(c.coordinator, 'Coordinator'), use(c.researcher, 'Researcher'), use(c.manager, 'Product Manager'), use(c.designer, 'Designer')])
  })

  it('the first agents are made once and never overwritten, and access that was taken away stays away', async () => {
    const c = await company()
    const agents = () => c.store.all<{ prompt: string }>('select * from agent order by rowid')
    expect(agents()).toMatchObject([{ name: 'Coordinator', max_output_tokens: 8000 }, { name: 'Researcher', max_output_tokens: 32_000 }, { name: 'Product Manager', max_output_tokens: 32_000 }, { name: 'Designer', max_output_tokens: 48_000 }])
    for (const a of agents()) expect(a.prompt.length).toBeGreaterThan(500)
    c.store.write(() => {
      c.store.run(`update agent set name='My own name', prompt='My own words' where builtin='researcher'`)
      c.store.run('delete from plugin_access')
    })
    const changed = agents()
    makeFirstAgents(c.store)
    expect(agents()).toEqual(changed)
    expect(c.store.all('select * from plugin_access')).toEqual([])
  })
})

it('reads a page and cites it, through the whole server', async () => {
  const zai = await fakeZai(plays({ researcher: [call('web_search', { query: 'x' }), call('web_read', { url: 'https://a.example/' }), ...WORK] }))
  const c = await openCompany({ zai, tavily: await fakeTavily(() => [{ title: 'A', url: 'https://a.example/', content: 'a' }]), web: await fakeWeb({ 'a.example': page('x') }) })
  open.add(c)
  const t = c.give(c.researcher, 'Look', 'x')
  c.engine.start()
  await until('done', () => stateOf(c.engine, t.taskId) === 'done')
  expect(c.keys.list().every(k => k.lastUsedAt !== null)).toBe(true)
})
