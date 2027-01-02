// The company: agents that the owner makes and changes, what a started task keeps, and who did what.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { saveAccount } from '../src/accounts/account.ts'
import { makeFirstAgents, originalOf } from '../src/agents/first.ts'
import type { AgentAnswer, AgentsAnswer, AgentVersionAnswer, CatalogueAnswer, PluginsAnswer, QuestionsAnswer, ThreadAnswer } from '../src/api-types.ts'
import { openDatabase } from '../src/db/open.ts'
import { Store } from '../src/db/store.ts'
import { askToPick } from '../src/engine/decision.ts'
import { directionOf } from '../src/engine/designer.ts'
import { startOfDay } from '../src/engine/limits.ts'
import { askForAgent } from '../src/engine/questions.ts'
import { saveVersion } from '../src/engine/tools.ts'
import { fakeAnthropic } from './support/anthropic.ts'
import { openCompany, type CompanyOptions } from './support/company.ts'
import type { CompanyPlan } from './support/company-worker.ts'
import { call, closeFakes, fakeTavily, fakeZai, finish, plays, roleOf, step, turns, work, type ModelRequest, type Script } from './support/fakes.ts'
import { checkHistory } from './support/model.ts'
import { anthropicAt, CLAUDE, PLAIN, ZAI } from './support/models.ts'
import { oldFolder } from './support/old.ts'
import { pluginFiles, yesTo } from './support/plugins.ts'
import { stateOf, tempDir, until } from './support/setup.ts'
import { fakeDocker, toolPlugin } from './support/tools.ts'
import { packed } from './support/zip.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})

const FORMATS = ['openai', 'anthropic'] as const
async function brain(format: typeof FORMATS[number], script: Script) {
  const answer: Script = (r, n) => { checkHistory(r.messages); return script(r, n) }
  const service = format === 'openai' ? await fakeZai(answer) : await fakeAnthropic(answer)
  const options: Pick<CompanyOptions, 'zai' | 'brain'> = format === 'openai' ? { zai: service } : { brain: { provider: anthropicAt(service.baseUrl), key: 'planted-claude-key', model: CLAUDE } }
  return { service, options }
}

const NONE = { ms: null, tokens: null, micros: null }
const FIELDS = { name: 'Copywriter', about: 'Writes texts.', prompt: 'You are the Copywriter. First words.', department: 'Marketing', maxOutputTokens: 5000, limits: NONE }
const NEW = { ...FIELDS, modelId: null, plugins: [] as string[] }
const HAND_IN = [call('write_file', { path: 'docs/x.md', content: 'x' }), call('hand_in')]

/** The whole server with a signed-in owner. */
async function company(script: Script = () => finish(), options: CompanyOptions = {}) {
  const c = await openCompany({ ...(await brain('openai', script)).options, ...options })
  open.add(c)
  const b = await c.owner()
  const post = (url: string, body: object = {}) => b.post(url, { requestId: randomUUID(), ...body })
  const agent = async (id: string) => ((await b.get(`/api/agents/${id}`)).json() as AgentAnswer).agent
  return {
    ...c, b, post, agent,
    all: async () => (await b.get('/api/agents')).json() as AgentsAnswer,
    hire: async (body: object = {}) => (await post('/api/agents', { ...NEW, ...body })).json().agentId as string,
    /** The newest version with these fields changed. */
    change: async (id: string, fields: object, basedOn?: number) => {
      const { name, about, prompt, department, maxOutputTokens, limits, version } = await agent(id)
      return post(`/api/agents/${id}`, { name, about, prompt, department, maxOutputTokens, limits, basedOn: basedOn ?? version, ...fields })
    },
    asked: () => c.engine.openQuestions(),
    quiet: () => until('nothing works', () => !c.store.get(`select 1 from run where state in ('queued','working')`)),
  }
}
type Site = Awaited<ReturnType<typeof company>>
const system = (r: ModelRequest) => r.messages[0]!.content!
const toolSays = (r: ModelRequest) => r.messages.findLast(m => m.role === 'tool')!.content!
const refused = (res: { statusCode: number; json(): { error: string } }) => [res.statusCode, res.json().error]

describe.each(FORMATS)('a new agent (%s)', format => {
  const story = (): Script => {
    const others = plays({ coordinator: turns([step(work('copywriter', 'Write the text'))], [finish()]) })
    return r => system(r).startsWith('You are the Copywriter') ? HAND_IN[r.messages.filter(m => m.role === 'assistant').length]! : others(r)
  }

  it('gets work through the chat, with its own instructions, answer length and tools', async () => {
    const { service, options } = await brain(format, story())
    const c = await company(undefined, options)
    const id = await c.hire({ plugins: ['web-search'] })
    const projectId = c.engine.createProject('p')
    c.engine.start()
    await c.post(`/api/projects/${projectId}/posts`, { text: 'Write something' })
    await until('the request is finished', () => c.store.get(`select 1 from work_request where state='finished'`) !== undefined)
    expect(service.requests.find(r => roleOf(r) === 'coordinator')!.messages[1]!.content).toContain('- "Copywriter": Writes texts.')
    const mine = service.requests.filter(r => system(r).startsWith('You are the Copywriter'))
    expect(mine).toHaveLength(2)
    const detail = await c.agent(id)
    expect(system(mine[0]!)).toBe(`${FIELDS.prompt}\n\n${detail.added}`)
    expect(mine[0]!.max_tokens).toBe(5000)
    expect(mine[0]!.tools!.map(t => t.function.name)).toEqual(detail.tools)
    expect(detail.tools).toContain('web_search')
    expect(service.requests.find(r => roleOf(r) === 'coordinator')!.tools!.map(t => t.function.name)).toEqual((await c.agent(c.coordinator)).tools)
    expect(detail).toMatchObject({ version: 1, can: { pause: true, remove: false, copy: true, restoreOriginal: false, plugins: true }, isOriginal: false, now: null, runsWeek: 1, plugins: [{ id: 'web-search', allowed: true }, { id: 'news-feeds', allowed: false }] })
    expect(detail.runs).toMatchObject([{ title: 'Write the text', state: 'done', version: 1, calls: 2, tokensIn: 2000, tokensOut: 200 }])
    expect(detail.versions).toEqual([{ nr: 1, createdAt: expect.any(Number), by: 'Olive Owner', changed: [] }])
  })

  it('keeps the version that a task started with, while the next task gets the new one', async () => {
    let go!: () => void
    const held = new Promise<void>(r => { go = r })
    const { service, options } = await brain(format, async (r, n) => { if (n === 0) await held; return HAND_IN[r.messages.filter(m => m.role === 'assistant').length]! })
    const c = await company(undefined, options)
    const id = await c.hire()
    const first = c.give(id, 'First', 'x')
    c.engine.start()
    await until('it is asked', () => service.requests.length === 1)
    expect((await c.change(id, { prompt: 'You are the Copywriter. Second words.', maxOutputTokens: 6000 })).json()).toMatchObject({ version: 2 })
    const thread = async (threadId: string) => ((await c.b.get(`/api/threads/${threadId}`)).json() as ThreadAnswer).task!
    expect(await thread(first.threadId)).toMatchObject({ agentVersion: 1, agentVersionNow: 2 })
    go()
    await until('the first is done', () => stateOf(c.engine, first.taskId) === 'done')
    const second = c.give(id, 'Second', 'x')
    await until('the second is done', () => stateOf(c.engine, second.taskId) === 'done')
    expect(service.requests.map(r => [/First|Second/.exec(system(r))![0], r.max_tokens])).toEqual([['First', 5000], ['First', 5000], ['Second', 6000], ['Second', 6000]])
    expect(await thread(second.threadId)).toMatchObject({ agentVersion: 2, agentVersionNow: 2 })
    expect((await c.agent(id)).runs.map(r => r.version)).toEqual([2, 1])
  })

  it.each([
    ['in its first model call', { event: 'spend.reserved' }],
    ['after its first tool', { event: 'effect.saved' }],
  ] as [string, NonNullable<CompanyPlan['kill']>][])('keeps it also when the server is killed %s', async (_name, kill) => {
    const { service, options } = await brain(format, r => HAND_IN[r.messages.filter(m => m.role === 'assistant').length]!)
    const dir = tempDir()
    const seed = await company(undefined, { ...options, dir })
    // A call that is cut counts at its highest cost, so there must be room for one more.
    seed.engine.setLimits({ runMicros: 5_000_000 })
    const id = await seed.hire()
    const task = seed.give(id, 'First', 'x')
    const waiting = seed.engine.createTasks(task.projectId, [{ key: 'n', agentId: id, title: 'Later', instructions: 'x', needs: [task.taskId] }]).n!
    await seed.close()
    const run = async (plan: Partial<CompanyPlan>) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL('./support/company-worker.ts', import.meta.url)), dir, JSON.stringify({ ...(format === 'openai' ? { zai: service.baseUrl } : {}), tavily: 'http://127.0.0.1:9/none', ...plan })], { stdio: ['ignore', 'pipe', 'pipe'] })
      let output = ''
      for (const out of [child.stdout, child.stderr]) out.on('data', d => { output += d })
      const [code, signal] = await once(child, 'close') as [number | null, string | null]
      return { code, signal, output }
    }
    const cut = await run({ kill })
    expect(cut.signal, cut.output).toBe('SIGKILL')
    const between = await company(undefined, { ...options, dir })
    expect((await between.change(id, { prompt: 'You are the Copywriter. Second words.', maxOutputTokens: 6000 })).statusCode).toBe(200)
    await between.close()
    const rest = await run({})
    expect(rest.code, rest.output).toBe(0)
    const seen = service.requests.map(r => [/Your task: (\w+)/.exec(r.messages[1]!.content!)![1], /First|Second/.exec(system(r))![0], r.max_tokens])
    expect(new Set(seen.map(String))).toEqual(new Set(['First,First,5000', 'Later,Second,6000']))
    const after = await company(undefined, { ...options, dir })
    expect([task.taskId, waiting.taskId].map(t => stateOf(after.engine, t))).toEqual(['done', 'done'])
  })
})

describe('making and changing', () => {
  it('names are unique without looking at capitals, spaces around them and ways to write a letter, also of a paused agent', async () => {
    const c = await company()
    const id = await c.hire({ name: '  Zo\u00eb  ' })
    expect((await c.agent(id)).name).toBe('Zo\u00eb')
    await c.post(`/api/agents/${id}/pause`, { paused: true })
    for (const name of ['Zo\u00eb', 'ZO\u00cb', 'zoe\u0308', ' Zoe\u0308 ', 'researcher', 'COORDINATOR']) expect(refused(await c.post('/api/agents', { ...NEW, name })), name).toEqual([409, 'in_use'])
    const other = await c.hire()
    expect(refused(await c.change(other, { name: 'zoe\u0308' }))).toEqual([409, 'in_use'])
    // Its own name in other capitals is free.
    expect((await c.change(other, { name: 'COPYWRITER' })).statusCode).toBe(200)
    expect((await c.agent(other)).name).toBe('COPYWRITER')
  })

  it('two old agents with one name still open, stay two, and can each be changed', async () => {
    const dir = tempDir()
    const before = await company(undefined, { dir })
    const old = [1, 2].map(n => before.engine.createAgent({ name: 'Writer', prompt: `Old ${n}.`, model: '', maxOutputTokens: 1000 }))
    await before.close()
    const c = await company(undefined, { dir })
    expect((await c.all()).agents.filter(a => a.name === 'Writer').map(a => a.id)).toEqual(old)
    expect((await c.change(old[0]!, { prompt: 'New.' })).json().version).toBe(2)
    expect((await c.agent(old[1]!)).prompt).toBe('Old 2.')
    expect(refused(await c.post('/api/agents', { ...NEW, name: 'writer' }))).toEqual([409, 'in_use'])
    expect((await c.change(old[0]!, { name: 'Writer One' })).statusCode).toBe(200)
  })

  it('refuses what does not fit, and then nothing is left of it', async () => {
    const c = await company()
    const before = c.store.get<{ n: number }>('select count(*) n from agent')!.n
    const events = c.store.lastEventId()
    for (const wrong of [
      { name: '' }, { name: '   ' }, { name: 'x'.repeat(61) }, { name: 'a\nb' }, { name: 'a\u0000b' }, { name: 'a\u2028b' }, { about: '' }, { about: 'x'.repeat(201) }, { about: 'a\nb' },
      { prompt: ' ' }, { prompt: 'x'.repeat(40_001) }, { department: 'x'.repeat(41) }, { department: 'a\tb' }, { maxOutputTokens: 999 }, { maxOutputTokens: 1_000_001 }, { maxOutputTokens: null },
      { limits: { ms: 1, tokens: null, micros: null } }, { limits: { ms: null, tokens: 20_000_001, micros: null } }, { limits: { ms: null, tokens: null, micros: 1 } }, { limits: { ms: null } },
    ]) expect(refused(await c.post('/api/agents', { ...NEW, ...wrong })), JSON.stringify(wrong)).toEqual([400, 'bad_input'])
    // These are found out after the agent was made, in the same transaction.
    expect(refused(await c.post('/api/agents', { ...NEW, modelId: 'none' }))).toEqual([404, 'not_found'])
    expect(refused(await c.post('/api/agents', { ...NEW, plugins: ['web-search', 'none'] }))).toEqual([404, 'not_found'])
    c.store.write(() => c.store.run(`update model set test_result='no_tools'`))
    expect(refused(await c.post('/api/agents', { ...NEW, modelId: c.first().model }))).toEqual([400, 'bad_input'])
    expect([c.store.get<{ n: number }>('select count(*) n from agent')!.n, c.store.get<{ n: number }>('select count(*) n from agent_version')!.n, c.store.lastEventId()]).toEqual([before, before, events])
    const { maxOutputTokens: _left, ...short } = NEW
    const id = (await c.post('/api/agents', { ...short, department: '' })).json().agentId as string
    expect(await c.agent(id)).toMatchObject({ maxOutputTokens: 32_000, department: '', model: { name: 'GLM-5.4', own: false } })
  })

  it('an agent from before without a line about it can be changed, and one that has a line keeps one', async () => {
    const c = await company()
    const old = c.engine.createAgent({ name: 'Old', prompt: 'Old.', model: '', maxOutputTokens: 1000 })
    expect((await c.change(old, { prompt: 'New.' })).statusCode).toBe(200)
    expect(refused(await c.change(c.researcher, { about: '' }))).toEqual([400, 'bad_input'])
  })

  it('a page that shows an older version changes nothing, and neither does a change without a difference', async () => {
    const c = await company()
    const id = await c.hire()
    expect((await c.change(id, { prompt: 'Two.' })).json().version).toBe(2)
    for (const basedOn of [1, 3]) expect(refused(await c.change(id, { prompt: 'Three.' }, basedOn))).toEqual([409, 'changed'])
    expect(refused(await c.post(`/api/agents/${id}/restore`, { basedOn: 1, version: 1 }))).toEqual([409, 'changed'])
    const events = c.store.lastEventId()
    expect((await c.change(id, {})).json().version).toBe(2)
    expect([c.store.lastEventId(), (await c.agent(id)).versions.length]).toEqual([events, 2])
    // The same request twice makes one agent and one version.
    const [first, again] = [await c.b.post('/api/agents', { ...NEW, requestId: 'request-same', name: 'Twice' }), await c.b.post('/api/agents', { ...NEW, requestId: 'request-same', name: 'Twice' })]
    expect(again.json()).toEqual(first.json())
    const change = { ...FIELDS, requestId: 'request-change', name: 'Twice', prompt: 'Two.', basedOn: 1 }
    for (let i = 0; i < 2; i++) expect((await c.b.post(`/api/agents/${first.json().agentId}`, change)).json().version).toBe(2)
    expect((await c.agent(first.json().agentId)).versions).toHaveLength(2)
  })

  it('goes back to a version or to the original, always with a new version', async () => {
    const c = await company()
    const id = await c.hire({ limits: { ms: 60_000, tokens: null, micros: null } })
    await c.change(id, { name: 'Writer', prompt: 'Two.', department: '', limits: NONE })
    expect((await c.post(`/api/agents/${id}/restore`, { basedOn: 2, version: 1 })).json().version).toBe(3)
    expect(await c.agent(id)).toMatchObject({ ...FIELDS, limits: { ms: 60_000, tokens: null, micros: null }, version: 3 })
    expect((await c.agent(id)).versions.map(v => [v.nr, v.changed])).toEqual([[3, ['name', 'prompt', 'department', 'limits']], [2, ['name', 'prompt', 'department', 'limits']], [1, []]])
    expect(((await c.b.get(`/api/agents/${id}/versions/2`)).json() as AgentVersionAnswer).version).toEqual({ ...FIELDS, nr: 2, createdAt: expect.any(Number), name: 'Writer', prompt: 'Two.', department: '' })
    expect((await c.b.get(`/api/agents/${id}/versions/9`)).statusCode).toBe(404)
    expect(refused(await c.post(`/api/agents/${id}/restore`, { basedOn: 3, version: 9 }))).toEqual([404, 'not_found'])
    expect(refused(await c.post(`/api/agents/${id}/restore`, { basedOn: 3, version: 'original' }))).toEqual([400, 'bad_input'])
    // Its first name now belongs to somebody else.
    await c.change(id, { name: 'Writer' })
    await c.hire()
    expect(refused(await c.post(`/api/agents/${id}/restore`, { basedOn: 4, version: 1 }))).toEqual([409, 'in_use'])

    for (const own of [c.coordinator, c.designer, c.researcher]) {
      const { builtin, name } = await c.agent(own)
      expect(await c.agent(own)).toMatchObject({ isOriginal: true, can: { restoreOriginal: true } })
      await c.change(own, { name: `My ${name}`, prompt: 'Mine.', department: 'Mine', maxOutputTokens: 2000 })
      expect((await c.agent(own)).isOriginal).toBe(false)
      expect((await c.post(`/api/agents/${own}/restore`, { basedOn: 2, version: 'original' })).json().version).toBe(3)
      expect(await c.agent(own)).toMatchObject({ ...originalOf(builtin), name: `My ${name}`, department: 'Mine', isOriginal: true })
    }
    makeFirstAgents(c.store)
    expect((await c.all()).agents).toHaveLength(6)
  })
})

describe('a pause', () => {
  it('takes the agent out of the list, the steps and the choices, but not out of the plugins', async () => {
    const bad = step(work('researcher', 'Look'))
    const seen: ModelRequest[] = []
    const c = await company(r => { if (roleOf(r) === 'coordinator') seen.push(r); return roleOf(r) === 'coordinator' ? bad : HAND_IN[r.messages.filter(m => m.role === 'assistant').length]! })
    await c.post(`/api/agents/${c.researcher}/pause`, { paused: true })
    const projectId = c.engine.createProject('p')
    c.engine.start()
    await c.post(`/api/projects/${projectId}/posts`, { text: 'Look at it' })
    await until('the owner is asked', () => c.asked().length === 1)
    expect(seen[0]!.messages[1]!.content).not.toContain('"Researcher"')
    expect(toolSays(seen[1]!)).toContain('the agent "Researcher" is paused; choose another one or ask the owner')
    const [q] = c.asked()
    expect(q).toMatchObject({ reason: 'routing', choices: [{ id: c.manager }, { id: c.designer }, { id: 'stop' }] })
    const { plugins } = (await c.b.get('/api/plugins')).json() as PluginsAnswer
    expect(plugins[0]!.agents.map(a => a.id)).toEqual([c.researcher, c.manager])

    // Paused, or removed, after the question was asked.
    const fresh = await c.hire()
    c.store.write(() => c.store.run('update question set choices=? where id=?', JSON.stringify([...q!.choices, { id: fresh, label: 'Copywriter' }]), q!.id))
    await c.post(`/api/agents/${c.manager}/pause`, { paused: true })
    const answer = (id: string) => c.post(`/api/questions/${q!.id}/answer`, { answer: id })
    const no = await answer(c.manager)
    expect([...refused(no), no.json().message]).toEqual([400, 'bad_input', expect.stringContaining('Product Manager is paused')])
    await c.post(`/api/agents/${fresh}/remove`)
    expect((await answer(fresh)).json().message).toContain('This agent was removed')
    expect(((await c.b.get('/api/questions')).json() as QuestionsAnswer).questions).toHaveLength(1)
    await c.post(`/api/agents/${c.manager}/pause`, { paused: false })
    expect((await answer(c.manager)).statusCode).toBe(200)
    await until('the manager is done', () => c.store.get(`select 1 from task where agent_id=? and state='done'`, c.manager) !== undefined)
  })

  it('lets the work go on that the agent already has, waiting or queued', async () => {
    const c = await company(r => HAND_IN[r.messages.filter(m => m.role === 'assistant').length]!)
    const first = c.give(c.manager, 'First', 'x')
    const next = c.engine.createTasks(first.projectId, [{ key: 'n', agentId: c.manager, title: 'Next', instructions: 'x', needs: [first.taskId] }]).n!
    expect((await c.post(`/api/agents/${c.manager}/pause`, { paused: true })).json()).toMatchObject({ paused: true })
    const events = c.store.lastEventId()
    await c.post(`/api/agents/${c.manager}/pause`, { paused: true })
    expect(c.store.lastEventId()).toBe(events)
    c.engine.start()
    await until('both are done', () => [first, next].every(t => stateOf(c.engine, t.taskId) === 'done'))
    expect(await c.agent(c.manager)).toMatchObject({ paused: true, runsWeek: 2 })
  })

  it('of everybody is told to the coordinator, who cannot be paused itself', async () => {
    const seen: ModelRequest[] = []
    const c = await company(r => { seen.push(r); return finish('Nobody can work now.') })
    for (const id of [c.researcher, c.manager, c.designer]) await c.post(`/api/agents/${id}/pause`, { paused: true })
    expect(refused(await c.post(`/api/agents/${c.coordinator}/pause`, { paused: true }))).toEqual([400, 'bad_input'])
    c.engine.start()
    await c.post(`/api/projects/${c.engine.createProject('p')}/posts`, { text: 'Look at it' })
    await c.quiet()
    expect(seen[0]!.messages[1]!.content).toContain('All of them are paused, so nobody can start work now')
  })
})

it('an agent can be removed until it has work, and then nothing of it is left', async () => {
  const c = await company()
  const id = await c.hire({ plugins: ['web-search'], modelId: c.first().model })
  await c.change(id, { prompt: 'Two.' })
  expect((await c.agent(id)).can.remove).toBe(true)
  expect((await c.post(`/api/agents/${id}/remove`)).json()).toMatchObject({ removed: true })
  for (const table of ['agent_version', 'plugin_access']) expect(c.store.all(`select 1 from ${table} where agent_id=?`, id)).toEqual([])
  expect([(await c.b.get(`/api/agents/${id}`)).statusCode, c.store.db.pragma('foreign_key_check')]).toEqual([404, []])
  const busy = await c.hire()
  c.give(busy, 'First', 'x')
  expect((await c.agent(busy)).can.remove).toBe(false)
  for (const no of [busy, c.coordinator, c.designer, c.researcher]) expect(refused(await c.post(`/api/agents/${no}/remove`))).toEqual([409, 'in_use'])
  expect((await c.agent(c.coordinator)).can).toEqual({ pause: false, remove: false, copy: false, restoreOriginal: true, plugins: false, skills: false })
  expect((await c.agent(c.designer)).can).toEqual({ pause: true, remove: false, copy: false, restoreOriginal: true, plugins: false, skills: true })
  for (const special of [c.coordinator, c.designer]) expect(refused(await c.post('/api/plugins/web-search/access', { agentId: special, allowed: true }))).toEqual([404, 'not_found'])
})

it('a limit of the agent counts before the one for everyone, also for the coordinator and for "More time"', async () => {
  const c = await company(() => call('list_files'))
  c.engine.setLimits({ runMs: 600_000, runTokens: 300_000, runMicros: 2_000_000 })
  const limitsOf = (taskId: string) => { const t = c.store.get<{ ms: number; tokens: number; micros: number }>('select limit_ms ms, limit_tokens tokens, limit_micros micros from task where id=?', taskId)!; return [t.ms, t.tokens, t.micros] }
  const id = await c.hire({ limits: { ms: 60_000, tokens: 50_000, micros: null } })
  const task = c.give(id, 'First', 'x')
  expect(limitsOf(task.taskId)).toEqual([60_000, 50_000, 2_000_000])
  expect(limitsOf(c.give(c.researcher, 'First', 'x').taskId)).toEqual([600_000, 300_000, 2_000_000])
  await c.change(c.coordinator, { limits: { ms: null, tokens: null, micros: 150_000 } })
  await c.post(`/api/projects/${task.projectId}/posts`, { text: 'Hello' })
  expect(limitsOf(c.store.get<{ id: string }>('select id from task where routing=1')!.id)).toEqual([600_000, 300_000, 150_000])
  expect(await c.agent(id)).toMatchObject({ limits: { ms: 60_000, tokens: 50_000, micros: null }, limitsForAll: { ms: 600_000, tokens: 300_000, micros: 2_000_000 }, now: { limitMs: 60_000 } })
  c.engine.start()
  await until('the limit is reached', () => c.asked().some(q => q.taskId === task.taskId))
  const q = c.asked().find(x => x.taskId === task.taskId)!
  expect(q.reason).toBe('tokens')
  await c.post(`/api/questions/${q.id}/answer`, { answer: 'more' })
  expect(limitsOf(task.taskId)).toEqual([120_000, 100_000, 4_000_000])
})

type Row = Record<string, unknown>
/** Every row of every table, in one order. */
function dump(path: string): Map<string, Row[]> {
  const db = new Database(path, { readonly: true })
  const names = db.prepare(`select name from sqlite_master where type='table' and name not like 'sqlite_%' order by name`).pluck().all() as string[]
  const all = new Map(names.map(name => [name, (db.prepare(`select * from ${name}`).all() as Row[]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))]))
  db.close()
  return all
}

describe('a database from before', () => {
  it.each([3, 4, 5, 8] as const)('of layout %i keeps every row, and what has started keeps what it had', layout => {
    const { dataDir } = oldFolder({ layout })
    const path = join(dataDir, 'corpo.db')
    const old = new Database(path)
    old.exec(`
      insert into account(id,name,password_hash,totp_key,last_step,created_at,updated_at) values(1,'Olive','x','x',0,7,7);
      insert into event(at,type,data) values(1,'project.created','{}');
      insert into thread(id,project_id,title,created_at) values('h-done','p','Done',3),('h-new','p','New',3);
      insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at) values
        ('t-done','p','h-done','pm','Done','x','done',1,1,1,3,3),('t-new','p','h-new','pm','New','x','queued',1,1,1,3,3);
      insert into run(id,task_id,state,queued_at) values('r-done','t-done','done',3),('r-new','t-new','queued',4);
      insert into message(task_id,seq,run_id,kind,body,created_at) values('t-done',1,'r-done','opening','{"role":"user","content":"x"}',3);`)
    old.close()
    const before = dump(path)
    openDatabase(path).close()
    const after = dump(path)
    for (const [table, rows] of before) {
      if (['provider', 'model', 'setting', 'work_request', 'handoff', 'search_service'].includes(table) && layout < 8) continue
      expect(after.get(table)!.length, table).toBe(rows.length)
      // From layout 8 on nothing of an old row is touched, apart from the new columns.
      if (layout === 8) for (const row of rows) expect(after.get(table), table).toContainEqual(expect.objectContaining(row))
    }
    expect(after.get('person')).toEqual([{ id: 'owner', name: 'Olive', role: 'owner', created_at: 7 }])
    expect(after.get('event')!.map(e => e.person_id)).toEqual([null])
    expect(after.get('agent_version')).toMatchObject([{ agent_id: 'co', nr: 1, prompt: 'You are the coordinator.', person_id: null }, { agent_id: 'pm', nr: 1, name: 'Product Manager', max_output_tokens: 32_000, limit_ms: null }])
    const pinned = after.get('task')!.map(t => [t.id, t.agent_version_id])
    expect(pinned).toEqual(expect.arrayContaining([['t', 'first-pm'], ['t-done', null], ['t-new', null]]))

    // The second start, also of the first agents, changes nothing.
    const start = () => {
      const db = openDatabase(path)
      makeFirstAgents(new Store(db, () => 9))
      expect([db.pragma('user_version', { simple: true }), db.pragma('foreign_key_check'), db.pragma('integrity_check', { simple: true })]).toEqual([15, [], 'ok'])
      db.close()
      return dump(path)
    }
    expect(start()).toEqual(start())
  })

  it('goes on with the instructions that its open task had', async () => {
    const { service, options } = await brain('openai', r => HAND_IN[r.messages.filter(m => m.role === 'assistant').length - 1] ?? call('hand_in'))
    const { dataDir } = oldFolder({ layout: 8 })
    const c = await company(undefined, { ...options, dir: dataDir, saveKeys: false })
    await c.change('pm', { prompt: 'New words.' })
    c.engine.start()
    await until('the old work is done', () => stateOf(c.engine, 't') === 'done')
    expect(new Set(service.requests.map(r => system(r).split('\n')[0]))).toEqual(new Set(['You are the Product Manager of before.']))
  })
})

describe('who did it', () => {
  const events = (c: Site, after: number) => c.store.all<{ type: string; person_id: string | null }>('select type, person_id from event where id>? order by id', after)

  it('is kept with every change that a route makes', async () => {
    // A download that never ends, because the events after it would come in the middle of other requests.
    const c = await company(undefined, { tavily: await fakeTavily(), engine: { docker: { ...fakeDocker().docker, pull: () => new Promise(() => {}) } } })
    const { store, engine } = c
    // The engine does not run, so all that happens comes from the requests.
    const runOf = (taskId: string) => store.get<{ id: string }>('select id from run where task_id=? order by rowid desc', taskId)!.id
    const task = c.give(c.manager, 'Ask', 'x')
    store.write(() => askForAgent(store, runOf(task.taskId), 'Which?', []))
    const design = c.give(c.designer, 'Design', 'x')
    store.write(() => {
      const [a, b] = (['A', 'B'] as const).map(letter => {
        const { id } = saveVersion(store, { projectId: design.projectId, path: `design/${letter}.html`, sha256: letter, size: 1, lines: 1, taskId: design.taskId, runId: runOf(design.taskId) })
        store.run(`insert into direction(file_version_id,task_id,letter,name,line) values(?,?,?,'n','l')`, id, design.taskId, letter)
        return directionOf(store, id)!
      })
      askToPick(store, { runId: runOf(design.taskId), taskId: design.taskId, bootId: '', number: 1 }, 'Which one?', a!, b!, false)
    })
    store.write(() => {
      store.run(`insert into brief(id,task_id,file_version_id,day,title,intro,created_at) select 'brief-1', task_id, id, '2027-01-01', 't', '', 1 from file_version limit 1`)
      store.run(`insert into brief_story(brief_id,nr,title,url,source,text,why,topic) values('brief-1',1,'t','https://a.example/','s','t','w','t')`)
    })
    const plan = { agentId: c.manager, title: 'Daily', instructions: 'x', time: '06:00', days: [1], timeZone: 'UTC', limits: { ms: 600_000, micros: 500_000 } }
    const schedule = (await c.post(`/api/projects/${engine.createProject('clock')}/schedules`, plan)).json().scheduleId as string
    const [question, decision] = engine.openQuestions().map(q => q.id)
    const chat = engine.createProject('chat')
    const spare = store.write(() => c.models.addProvider({ ...ZAI, name: 'Spare' }, 'spare-key-1', PLAIN))
    const extra = store.write(() => c.models.addModel(spare.providerId, { ...PLAIN, name: 'Extra' }))
    const [changed, removed] = [await c.hire(), await c.hire({ name: 'Short' })]
    const draft = { name: 'tone', description: 'How we sound.', body: 'Be short.', files: [], settings: [], broken: null }
    const skill = async (name: string) => (await c.post('/api/skills', { draft: { ...draft, name } })).json().skillId as string
    const [taught, forgotten] = [await skill('first-one'), await skill('second-one')]
    const [second, third] = [await c.owner(1), await c.owner(2)]
    const session = async (b: typeof second) => (await b.get('/api/me')).json().sessionId as string
    const ended = await session(second)
    expect(await session(third)).not.toBe(ended)

    const install = yesTo(((await c.b.get('/api/catalogue')).json() as CatalogueAnswer).plugins.find(p => p.id === 'morning-brief')!)
    const withTools = packed(pluginFiles(toolPlugin()))
    await c.b.send({ method: 'POST', url: `/api/packages?requestId=${randomUUID()}&fileName=b.zip`, payload: withTools, headers: { 'content-type': 'application/zip' } })
    await c.post('/api/plugins/tools/install', yesTo(((await c.b.get('/api/catalogue')).json() as CatalogueAnswer).plugins.find(p => p.id === 'tools')!))
    await c.b.get('/api/containers')
    const ROUTES: [route: string, address: string, body?: () => object][] = [
      ['/api/packages', `/api/packages?requestId=${randomUUID()}&fileName=a.zip`, () => packed(pluginFiles())],
      ['/api/packages/:id/discard', '/api/packages/sample/discard'],
      ['/api/projects', '/api/projects', () => ({ name: 'p', goal: '' })],
      ['/api/projects/:id/posts', `/api/projects/${chat}/posts`, () => ({ text: 'Hello' })],
      ['/api/threads/:id/posts', `/api/threads/${task.threadId}/posts`, () => ({ text: 'Hello' })],
      ['/api/questions/:id/answer', `/api/questions/${question}/answer`, () => ({ answer: 'This' })],
      ['/api/decisions/:id/answer', `/api/decisions/${decision}/answer`, () => ({ pick: 'A' })],
      ['/api/decisions/:id/undo', `/api/decisions/${decision}/undo`],
      ['/api/tasks/:id/stop', `/api/tasks/${task.taskId}/stop`],
      ['/api/requests/:id/stop', 'the open request'],
      ['/api/keys/:name', '/api/keys/tavily', () => ({ key: 'another-key-1' })],
      ['/api/keys/:name/test', '/api/keys/tavily/test'],
      ['/api/keys/:name/remove', '/api/keys/tavily/remove'],
      ['/api/limits', '/api/limits', () => ({ limits: { atOnce: 2 } })],
      ['/api/plugins/:id/access', '/api/plugins/web-search/access', () => ({ agentId: c.manager, allowed: true })],
      ['/api/plugins/:id/service', '/api/plugins/web-search/service', () => ({ service: 'searxng' })],
      ['/api/plugins/:id/service/test', '/api/plugins/web-search/service/test'],
      ['/api/plugins/:id/install', '/api/plugins/morning-brief/install', () => install],
      ['/api/plugins/:id/call', '/api/plugins/morning-brief/call', () => ({ tool: 'mark_brief', args: { requestId: 'request-of-page', id: 'brief-1', mark: 'not useful' } })],
      ['/api/plugins/:id/try', '/api/plugins/tools/try'],
      ['/api/containers/image', '/api/containers/image'],
      ['/api/plugins/:id/remove', '/api/plugins/morning-brief/remove', () => ({ withSkills: true })],
      ['/api/providers', '/api/providers', () => ({ provider: { ...ZAI, name: 'New' }, key: 'new-key-123' })],
      ['/api/providers/:id', `/api/providers/${spare.providerId}`, () => ({ provider: { ...ZAI, name: 'Renamed' } })],
      ['/api/models', '/api/models', () => ({ providerId: spare.providerId, model: PLAIN })],
      ['/api/models/choose', '/api/models/choose', () => ({ agentId: c.manager, modelId: c.first().model })],
      ['/api/models/choose-backup', '/api/models/choose-backup', () => ({ agentId: c.manager, backup: 'none' })],
      ['/api/models/:id', `/api/models/${extra}`, () => ({ model: { ...PLAIN, name: 'Other' } })],
      ['/api/models/:id/test', `/api/models/${c.first().model}/test`],
      ['/api/models/:id/remove', `/api/models/${extra}/remove`],
      ['/api/providers/:id/key/remove', `/api/providers/${spare.providerId}/key/remove`],
      ['/api/providers/:id/remove', `/api/providers/${spare.providerId}/remove`],
      ['/api/agents', '/api/agents', () => ({ ...NEW, name: 'New one' })],
      ['/api/agents/:id', `/api/agents/${changed}`, () => ({ ...FIELDS, prompt: 'Two.', basedOn: 1 })],
      ['/api/agents/:id/restore', `/api/agents/${changed}/restore`, () => ({ basedOn: 2, version: 1 })],
      ['/api/agents/:id/pause', `/api/agents/${changed}/pause`, () => ({ paused: true })],
      ['/api/agents/:id/remove', `/api/agents/${removed}/remove`],
      ['/api/skills', '/api/skills', () => ({ draft })],
      ['/api/skills/check', '/api/skills/check', () => ({ files: [{ path: 'SKILL.md', size: 9, text: 'x' }] })],
      ['/api/skills/import', '/api/skills/import', () => ({ basedOn: null, files: [{ path: 'SKILL.md', text: '---\nname: brought\ndescription: x\n---\nx' }] })],
      ['/api/skills/:id', `/api/skills/${taught}`, () => ({ basedOn: 1, draft: { ...draft, name: 'first-one', body: 'Be long.' } })],
      ['/api/skills/:id/restore', `/api/skills/${taught}/restore`, () => ({ basedOn: 2, version: 1 })],
      ['/api/skills/:id/agents/:agentId', `/api/skills/${taught}/agents/${c.manager}`, () => ({ on: true, use: 'fits', values: {} })],
      ['/api/skills/:id/remove', `/api/skills/${forgotten}/remove`],
      ['/api/briefs/:id/mark', '/api/briefs/brief-1/mark', () => ({ mark: 'useful' })],
      ['/api/briefs/:id/stories/:nr/mark', '/api/briefs/brief-1/stories/1/mark', () => ({ mark: 'less' })],
      ['/api/projects/:id/schedules', `/api/projects/${chat}/schedules`, () => plan],
      ['/api/schedules/:id', `/api/schedules/${schedule}`, () => ({ ...plan, title: 'Other', basedOn: 1 })],
      ['/api/schedules/:id/switch', `/api/schedules/${schedule}/switch`, () => ({ on: true })],
      ['/api/schedules/:id/run', `/api/schedules/${schedule}/run`],
      ['/api/schedules/:id/remove', `/api/schedules/${schedule}/remove`],
      ['/api/sessions/:id/end', `/api/sessions/${ended}/end`],
      ['/api/sessions/end-others', '/api/sessions/end-others'],
    ]
    // A new route that changes something must be added above.
    const real = c.app.routeList.filter(r => r.startsWith('POST ')).map(r => r.slice(5)).filter(r => r !== '/api/sign-in' && r !== '/api/sign-out')
    expect(ROUTES.map(([route]) => route).sort()).toEqual(real.sort())
    expect(c.app.routeList.filter(r => !/^(GET|POST) /.test(r))).toEqual([])
    for (const [route, address, body] of ROUTES) {
      const before = store.lastEventId()
      const url = route === '/api/requests/:id/stop' ? `/api/requests/${store.get<{ id: string }>(`select id from work_request where project_id=? and state='open'`, chat)!.id}/stop` : address
      const content = body?.()
      const res = Buffer.isBuffer(content) ? await c.b.send({ method: 'POST', url, payload: content, headers: { 'content-type': 'application/zip' } }) : await c.post(url, content)
      expect(res.statusCode, `${route}: ${res.body}`).toBe(200)
      const made = events(c, before)
      // The only one that changes nothing.
      if (route === '/api/skills/check') { expect(made).toEqual([]); continue }
      expect(made.length, route).toBeGreaterThan(0)
      expect(made.filter(e => e.person_id !== 'owner'), route).toEqual([])
    }
  })

  it('is nobody for what Corpo does itself, and a listener that writes does not inherit the person', async () => {
    const c = await company()
    const { store } = c
    expect(new Set(events(c, 0).map(e => e.person_id))).toEqual(new Set([null]))
    const seen: (string | null)[] = []
    const stop = store.subscribe(e => {
      if (e.type !== 'project.created') return
      seen.push(store.by)
      store.write(() => store.event('check.listener', {}))
    })
    const before = store.lastEventId()
    await c.post('/api/projects', { name: 'p', goal: '' })
    stop()
    expect(seen).toEqual([null])
    expect(events(c, before)).toEqual([{ type: 'project.created', person_id: 'owner' }, { type: 'check.listener', person_id: null }])
    // It is not in what a browser hears either.
    expect(Object.keys(store.eventsSince(before)[0]!)).not.toContain('personId')
  })

  it('is forgotten when the change fails, together with the change', async () => {
    const { store } = await company()
    const before = store.lastEventId()
    expect(() => store.write(() => { store.event('check.lost', {}); throw new Error('no') }, 'owner')).toThrow('no')
    expect([store.by, store.lastEventId()]).toEqual([null, before])
    store.write(() => store.event('check.next', {}))
    expect(store.all('select type, person_id from event where id>?', before)).toEqual([{ type: 'check.next', person_id: null }])
  })

  it('has the name of the account, also after that changed', async () => {
    const c = await company()
    const id = await c.hire()
    await saveAccount(c.store, c.vault, { name: 'Another Name', password: 'planted-password-2', key: c.key, usedStep: 0 })
    expect(c.store.all('select id, name, role from person')).toEqual([{ id: 'owner', name: 'Another Name', role: 'owner' }])
    expect(c.store.get('select person_id from agent_version where agent_id=?', id)).toEqual({ person_id: 'owner' })
  })
})

describe('the numbers of the company', () => {
  const at = (iso: string) => Date.parse(iso)

  it('a day starts at midnight where the owner is, also when the clock changes then', () => {
    expect(startOfDay('2027-01-04', 'Asia/Jakarta')).toBe(at('2027-01-03T17:00:00Z'))
    expect(startOfDay('2027-01-04', 'UTC')).toBe(at('2027-01-04T00:00:00Z'))
    expect(startOfDay('2027-01-04', 'Pacific/Kiritimati')).toBe(at('2027-01-03T10:00:00Z'))
    expect(startOfDay('2027-01-04', 'Pacific/Pago_Pago')).toBe(at('2027-01-04T11:00:00Z'))
    // On this day the clock in Sao Paulo went from midnight to one.
    expect(startOfDay('2018-11-04', 'America/Sao_Paulo')).toBe(at('2018-11-04T03:00:00Z'))
  })

  it('count a run where it started: Sunday and Monday, in the time zone of the owner', async () => {
    const time = { at: at('2027-01-03T18:00:00Z') }
    const c = await company(undefined, { now: () => time.at })
    const ran = (title: string, started: string, state: string, ms: number) => {
      const t = c.give(c.manager, title, 'x')
      const run = c.store.get<{ id: string }>('select id from run where task_id=?', t.taskId)!.id
      c.store.write(() => {
        c.store.run('update run set state=?, started_at=?, ended_at=?, used_ms=? where id=?', state, at(started), at(started) + ms, ms, run)
        c.store.run('update task set state=? where id=?', state === 'asked' ? 'needs_you' : 'done', t.taskId)
        // This model has no price, and one call was turned down.
        c.store.run(`insert into spend(run_id,task_id,model,day,state,micros,tokens,reserved_micros,tokens_in,tokens_out,created_at,priced) values(?,?,'x','2027-01-04','settled',0,1100,0,1000,100,1,0)`, run, t.taskId)
        c.store.run(`insert into spend(run_id,task_id,model,day,state,micros,tokens,reserved_micros,created_at,priced,refused) values(?,?,'x','2027-01-04','settled',0,0,0,1,0,429)`, run, t.taskId)
      })
      return t
    }
    ran('Sunday', '2027-01-03T16:59:59Z', 'done', 1000)
    const monday = ran('Monday', '2027-01-03T17:00:00Z', 'asked', 2000)

    c.engine.setLimits({ timeZone: 'Asia/Jakarta' })
    const jakarta = await c.all()
    const manager = () => jakarta.agents.find(a => a.id === c.manager)!
    expect(jakarta.day).toEqual({ start: at('2027-01-03T17:00:00Z'), now: time.at, timeZone: 'Asia/Jakarta' })
    expect(jakarta.summary).toEqual({ agents: 4, working: 0, atOnce: 4, weekMs: 2000, weekTokens: 1100 })
    expect(manager()).toMatchObject({ usedTodayMs: 2000, weekMs: 2000, runsWeek: 1, tokensWeek: 1100, now: { taskId: monday.taskId, title: 'Monday', state: 'needs_you', runId: null, runningSince: null, usedMs: 2000 } })
    expect(jakarta.runsToday).toEqual([{ agentId: c.manager, runId: expect.any(String), taskId: monday.taskId, threadId: monday.threadId, projectId: monday.projectId, title: 'Monday', state: 'asked', startedAt: at('2027-01-03T17:00:00Z'), endedAt: at('2027-01-03T17:00:02Z') }])
    expect((await c.agent(c.manager)).runs.map(r => [r.title, r.state, r.ms, r.tokensIn, r.tokensOut, r.calls, r.version])).toEqual([['Monday', 'asked', 2000, 1000, 100, 1, null], ['Sunday', 'done', 1000, 1000, 100, 1, null]])

    c.engine.setLimits({ timeZone: 'UTC' })
    const utc = await c.all()
    expect([utc.day.start, utc.summary.weekMs, utc.runsToday.length]).toEqual([at('2027-01-03T00:00:00Z'), 3000, 2])
    // The week is more than the day: on Tuesday in Jakarta, Monday still counts.
    c.engine.setLimits({ timeZone: 'Asia/Jakarta' })
    time.at = at('2027-01-04T18:00:00Z')
    expect((await c.all()).agents.find(a => a.id === c.manager)).toMatchObject({ usedTodayMs: 0, weekMs: 2000, runsWeek: 1 })
    c.engine.setLimits({ timeZone: 'UTC' })
    time.at = at('2027-01-04T00:00:00Z')
    const later = await c.all()
    expect([later.day.start, later.summary.weekMs, later.runsToday.length, later.agents.find(a => a.id === c.manager)!.runsWeek]).toEqual([time.at, 0, 0, 0])
  })

  it('count work that runs now, but only while this server really works on it', async () => {
    const time = { at: at('2027-01-05T08:00:00Z') }
    let go!: () => void
    const held = new Promise<void>(r => { go = r })
    const c = await company(async () => { await held; return finish() }, { now: () => time.at })
    const projectId = c.engine.createProject('p')
    c.engine.start()
    await c.post(`/api/projects/${projectId}/posts`, { text: 'Hello' })
    await until('it is asked', () => c.store.get(`select 1 from spend where state='open'`) !== undefined)
    time.at += 5000
    const { agents: [coordinator], summary, runsToday } = await c.all()
    const chat = c.store.get<{ id: string }>('select chat_thread_id id from project')!.id
    expect(coordinator).toMatchObject({ usedTodayMs: 5000, weekMs: 5000, runsWeek: 1, now: { threadId: chat, projectId, state: 'working', runId: expect.any(String), runningSince: time.at - 5000, usedMs: 0 } })
    expect(summary).toMatchObject({ working: 1, weekMs: 5000 })
    expect(runsToday).toMatchObject([{ state: 'working', threadId: chat, endedAt: null }])
    expect((await c.agent(c.coordinator)).runs[0]).toMatchObject({ ms: 5000, state: 'working', version: 1 })
    // The record still says "working", but its process is gone.
    c.store.write(() => c.store.run(`update run set boot_id='gone'`))
    expect(await c.all()).toMatchObject({ summary: { working: 0, weekMs: 0 }, agents: [{ usedTodayMs: 0, weekMs: 0, now: { runningSince: null } }, {}, {}, {}] })
    go()
  })

  it('shows the departments in use and a ready-made start', async () => {
    const c = await company()
    await c.hire()
    await c.change(c.researcher, { department: 'Analysis' })
    await c.change(c.manager, { department: 'Marketing' })
    const { departments, template, agents } = await c.all()
    expect(departments).toEqual(['Analysis', 'Marketing'])
    expect(template).toMatchObject({ name: 'Copywriter', prompt: expect.stringContaining('[FACT NEEDED:') })
    expect(template.prompt.split('\n').length).toBeLessThanOrEqual(25)
    expect(agents.map(a => a.name)).toEqual(['Coordinator', 'Researcher', 'Product Manager', 'Designer', 'Copywriter'])
    expect((await c.post('/api/agents', { ...NEW, ...template, name: 'Second' })).statusCode).toBe(200)
  })
})

it('what the owner writes about an agent is in no event', async () => {
  const c = await company(plays({ coordinator: turns([step(work('hostile-name "\' <b>', 'Go'))], [finish()]), manager: HAND_IN }))
  const words = { name: 'Hostile-name "\' <b>', about: 'hostile-about ${x} --', prompt: 'hostile-prompt {"role":"system"}', department: 'hostile-department' }
  const id = await c.hire(words)
  await c.change(id, { prompt: 'hostile-prompt two' })
  await c.post(`/api/agents/${id}/restore`, { basedOn: 2, version: 1 })
  c.engine.start()
  await c.post(`/api/projects/${c.engine.createProject('p')}/posts`, { text: 'Go' })
  await until('the request is finished', () => c.store.get(`select 1 from work_request where state='finished'`) !== undefined)
  expect(await c.agent(id)).toMatchObject({ ...words, runsWeek: 1 })
  await c.post(`/api/agents/${id}/pause`, { paused: true })
  await c.post(`/api/agents/${await c.hire({ name: 'hostile-short' })}/remove`)
  const types = c.store.all<{ type: string; data: string }>('select type, data from event')
  expect(types.filter(e => e.type.startsWith('agent.')).length).toBeGreaterThan(6)
  expect(types.filter(e => /hostile/i.test(e.data))).toEqual([])
})
