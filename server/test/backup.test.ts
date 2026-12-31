// The backup model: when a task goes on with it, how long it stays there, what the owner is asked, and which models rest.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ProviderMessage } from '@mainactordev/steward'
import { afterEach, describe, expect, it } from 'vitest'
import type { AgentAnswer, ModelFields, ModelsAnswer, SpendAnswer, ThreadAnswer } from '../src/api-types.ts'
import { folderCamera } from '../src/camera.ts'
import { CUT } from '../src/engine/history.ts'
import { inputUpperBound } from '../src/engine/limits.ts'
import { fakeAnthropic } from './support/anthropic.ts'
import { fakeCamera } from './support/camera.ts'
import { openCompany, type CompanyOptions } from './support/company.ts'
import type { CompanyPlan } from './support/company-worker.ts'
import { call, closeFakes, fakeOpenAI, finish, hasParts, plays, roleOf, type ModelRequest, type Refused, type Reply, type Script } from './support/fakes.ts'
import { checkHistory } from './support/model.ts'
import { anthropicAt, openaiAt, PLAIN } from './support/models.ts'
import { oldFolder } from './support/old.ts'
import { peek, stateOf, tempDir, until } from './support/setup.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
})

const FORMATS = ['openai', 'anthropic'] as const
type Format = typeof FORMATS[number]
const other = (f: Format): Format => f === 'openai' ? 'anthropic' : 'openai'
const MINUTE = 60_000
const KEYS = ['planted-first-key-1', 'planted-backup-key-2']
const FIRST: ModelFields = { ...PLAIN, model: 'first-1', name: 'First One', contextTokens: 1_000_000 }
const BACKUP: ModelFields = { ...PLAIN, model: 'backup-1', name: 'Backup One', price: { input: 4_000_000, cachedInput: 400_000, cacheWrite: null, output: 20_000_000 } }

/** Two files, then the end. The step follows from the history, so it is the same for each model that is asked. */
const STEPS = [call('write_file', { path: 'a.md', content: 'A' }), call('write_file', { path: 'b.md', content: 'B' }), call('hand_in')]
/** An answer that was cut by a kill does not count, so it comes again. */
const answers = (r: ModelRequest) => {
  const cut = new Set(r.messages.filter(m => m.role === 'tool' && m.content === CUT).map(m => m.tool_call_id))
  return r.messages.filter(m => m.role === 'assistant' && !m.tool_calls?.some(c => cut.has(c.id))).length
}
const works: Script = r => STEPS[answers(r)] ?? call('hand_in')
/** Works for so many answers, then fails. */
const until_ = (good: number, failure: Reply): Script => (r, n) => answers(r) < good ? works(r, n) : failure
const NO_CREDIT: Refused = { status: 402 }
const NO_KEY: Refused = { status: 401 }
const DOWN: Refused = { status: 500 }

async function serviceOf(format: Format, script: Script) {
  const state = { script }
  const answer: Script = (r, n) => { checkHistory(r.messages); return state.script(r, n) }
  const service = format === 'openai' ? await fakeOpenAI(answer) : await fakeAnthropic(answer)
  return { service, requests: service.requests, says: (s: Script) => { state.script = s }, fields: (name: string) => format === 'openai' ? openaiAt(service.baseUrl, name) : { ...anthropicAt(service.baseUrl), name } }
}

interface Setup extends Partial<CompanyOptions> { format?: Format; first?: Script; backup?: Script; fields?: [Partial<ModelFields>, Partial<ModelFields>]; chosen?: boolean }
/** A company with a first model for everyone and a backup for everyone, each at a service of its own. */
async function company({ format = 'openai', first = works, backup = works, fields: [one, two] = [{}, {}], chosen = true, ...options }: Setup = {}) {
  const [a, b] = [await serviceOf(format, first), await serviceOf(other(format), backup)]
  const c = await openCompany({ brain: { provider: a.fields('Main House'), key: KEYS[0]!, model: { ...FIRST, ...one } }, ...options })
  open.add(c)
  const { store, engine, models } = c
  const added = store.write(() => models.addProvider(b.fields('Reserve House'), KEYS[1]!, { ...BACKUP, ...two }))
  const [firstId, backupId] = [c.first().model, added.modelId!]
  if (chosen) store.write(() => models.chooseBackup(null, backupId))
  // A reservation of a second model must not be what ends a test.
  engine.setLimits({ runMicros: 50_000_000, dayMicros: 500_000_000, runTokens: 20_000_000 })
  const browser = await c.owner()
  const post = (url: string, body: object = {}) => browser.post(url, { requestId: randomUUID(), ...body })
  const get = async <T>(url: string) => (await browser.get(url)).json() as T
  const task = (title = 'Write', agent = c.manager) => c.give(agent, title, 'Write it.')
  const reaches = (taskId: string, state: string) => until(`the task is ${state}`, () => stateOf(engine, taskId) === state)
  return {
    ...c, one: a, two: b, firstId, backupId, backupProvider: added.providerId, post, get, task, reaches,
    calls: () => [a.requests.length, b.requests.length],
    /** One task up to this state. */
    async work(state = 'done', agent?: string) {
      const t = task('Write', agent)
      engine.start()
      await reaches(t.taskId, state)
      return t
    },
    question: () => { const all = engine.openQuestions(); expect(all).toHaveLength(1); return all[0]! },
    answer: async (id: string, answer: string) => expect((await post(`/api/questions/${id}/answer`, { answer })).statusCode).toBe(200),
    thread: (threadId: string) => get<ThreadAnswer>(`/api/threads/${threadId}`),
    page: () => get<ModelsAnswer>('/api/models'),
    switches: () => store.all<{ reason: string; rested: number; ended_by: string | null }>('select reason, rested, ended_by from model_switch order by id'),
    spent: () => store.all<{ model: string; micros: number }>(`select model, micros from spend where refused is null order by id`),
    files: () => store.all<{ path: string; version: number }>('select f.path, v.version from file_version v join file f on f.id=v.file_id order by v.rowid').map(f => `${f.path} ${f.version}`),
  }
}

describe.each(FORMATS)('a first model that fails (%s)', format => {
  it.each([
    ['no credit', NO_CREDIT, 'credit', 1, 'No credit at Main House, so Backup One goes on.', 30],
    ['a key that is not accepted', NO_KEY, 'key', 1, 'Main House did not accept the key, so Backup One goes on.', 30],
    ['an address or a model that is not known', { status: 404 }, 'missing', 1, 'Main House does not know the address or the model, so Backup One goes on.', 5],
    ['too many requests', { status: 429 }, 'busy', 3, 'Main House gets too many requests, so Backup One goes on.', 5],
    ['errors of the service', DOWN, 'failing', 3, 'Main House failed several times, so Backup One goes on.', 5],
    ['an answer that is cut', { ...STEPS[1]!, cut: 'hard' }, 'failing', 3, 'Main House failed several times, so Backup One goes on.', 5],
  ] as [string, Reply, string, number, string, number][])('switches after %s, in the middle of a task', async (_name, failure, reason, tries, words, minutes) => {
    const time = { at: Date.now() }
    const c = await company({ format, first: until_(1, failure), now: () => time.at })
    const t = await c.work()
    // One good call and the tries at the first, the other two steps at the backup.
    expect(c.calls()).toEqual([1 + tries, 2])
    expect(c.files()).toEqual(['a.md 1', 'b.md 1'])
    // The backup got everything that was done, in its own format, and nothing of the failed answer.
    const { messages } = c.two.requests[0]!
    expect(messages.map(m => m.role)).toEqual(['system', 'user', 'assistant', 'tool'])
    expect(messages[2]!.tool_calls![0]!.function).toMatchObject({ name: 'write_file', arguments: JSON.stringify({ path: 'a.md', content: 'A' }) })
    if ('wrong' in c.two.service) expect(c.two.service.wrong).toEqual([])
    expect(c.switches()).toEqual([{ reason, rested: 0, ended_by: 'end' }])
    expect(c.engine.openQuestions()).toEqual([])

    const { steps } = await c.thread(t.threadId)
    expect(steps.filter(s => s.kind !== 'tool').map(s => s.kind === 'model' ? `${s.model} ${s.state}` : s.target)).toEqual([
      'First One ok', ...Array<string>(tries).fill('First One failed'), words, 'Backup One ok', 'Backup One ok', 'a.md version 1, b.md version 1'])
    expect(steps.find(s => s.backup)).toMatchObject({ kind: 'notice', backup: { first: 'First One', backup: 'Backup One', reason, rested: false, back: false } })
    const rest = { until: time.at + minutes * MINUTE, reason }
    expect((await c.page()).models.map(m => m.rest)).toEqual([rest, null])
  })

  it.each([
    ['content that is refused', { ...STEPS[1]!, finish: 'sensitive' }, 'sensitive'],
    ['a history that is too long', { status: 413 }, 'context'],
    ['another refused request', { status: 400 }, 'provider'],
    ['a redirect', { status: 307, location: 'http://127.0.0.1:9/x' }, 'provider'],
    ['an end that nobody knows', { ...STEPS[1]!, finish: 'odd' }, 'provider'],
  ] as [string, Reply, string][])('asks and does not switch after %s', async (_name, failure, reason) => {
    const c = await company({ format, first: until_(1, failure) })
    await c.work('needs_you')
    expect(c.calls()).toEqual([2, 0])
    expect(c.question().reason).toBe(reason)
    expect(c.question().text).not.toContain('Backup One')
    expect(c.switches()).toEqual([])
    expect((await c.page()).models.map(m => m.rest)).toEqual([null, null])
  })

  it('goes on after the key was removed, without a call', async () => {
    const c = await company({ format })
    await c.post(`/api/providers/${c.first().provider}/key/remove`)
    const t = await c.work()
    expect(c.calls()).toEqual([0, 3])
    expect((await c.thread(t.threadId)).steps[0]!.target).toBe('The key of Main House was removed, so Backup One goes on.')
  })
})

describe('no switch', () => {
  // Only z.ai says with a refusal that it does not take the content. Others end their answer with it.
  it.each([['1301', 'sensitive'], ['1261', 'context']])('asks and does not switch after the refusal %s of z.ai', async (code, reason) => {
    const zai = await fakeOpenAI(() => ({ status: 400, code }))
    const reserve = await fakeOpenAI(works)
    const c = await openCompany({ zai })
    open.add(c)
    c.store.write(() => c.models.chooseBackup(null, c.models.addProvider(openaiAt(reserve.baseUrl), KEYS[1]!, BACKUP).modelId!))
    const t = c.give(c.manager, 'Write', 'x')
    c.engine.start()
    await until('it asks', () => stateOf(c.engine, t.taskId) === 'needs_you')
    expect([zai.requests.length, reserve.all.length, c.engine.openQuestions()[0]!.reason]).toEqual([1, 0, reason])
  })

  it('when nobody can be reached there is one, but not without a backup', async () => {
    const c = await company()
    const nobody = createServer().listen(0, '127.0.0.1')
    await once(nobody, 'listening')
    const { port } = nobody.address() as AddressInfo
    await new Promise(done => nobody.close(done))
    c.store.write(() => c.models.changeProvider(c.first().provider, openaiAt(`http://127.0.0.1:${port}/v1`, 'Main House'), KEYS[0]))
    await c.work()
    expect(c.calls()).toEqual([0, 3])
    expect(c.switches()).toMatchObject([{ reason: 'unreachable' }])
    await c.post('/api/models/choose-backup', { agentId: c.researcher, backup: 'none' })
    await c.work('needs_you', c.researcher)
    expect(c.question()).toMatchObject({ reason: 'provider', text: 'Main House cannot be reached. Corpo tried 3 times. Check that this server is connected and that the service runs, then choose "Try again". No file is saved yet.' })
  })

  it.each([
    ['nothing was chosen', { chosen: false }, false],
    ['the backup is the first model itself', { chosen: false }, true],
  ])('when %s, and the question is that of before', async (_name, options, self) => {
    const c = await company({ ...options, first: () => NO_CREDIT })
    if (self) await c.post('/api/models/choose-backup', { agentId: null, backup: c.firstId })
    await c.work('needs_you')
    expect(c.calls()).toEqual([1, 0])
    expect(c.question()).toMatchObject({ reason: 'credit', text: expect.stringMatching(/^The account at Main House has no credit left/) })
    expect((await c.page()).models.map(m => m.rest)).toEqual([null, null])
  })

  it('at a limit, for a model that is unfit, and when no model was chosen', async () => {
    const c = await company()
    c.engine.setLimits({ runMicros: 1 })
    const t = await c.work('needs_you')
    expect(c.question().reason).toBe('money')
    await c.post(`/api/tasks/${t.taskId}/stop`)
    c.engine.setLimits({ runMicros: 50_000_000 })
    c.store.write(() => c.store.run(`update model set test_result='no_tools' where id=?`, c.firstId))
    await c.work('needs_you')
    expect(c.question()).toMatchObject({ reason: 'no_model', text: expect.stringContaining('First One cannot use tools') })
    expect(c.calls()).toEqual([0, 0])
    const empty = await openCompany({ saveKeys: false })
    open.add(empty)
    const none = empty.give(empty.manager, 'Write', 'x')
    empty.engine.start()
    await until('it asks', () => stateOf(empty.engine, none.taskId) === 'needs_you')
    expect(empty.engine.openQuestions()[0]!.text).toContain('No AI model is set up')
  })
})

describe('a backup that cannot go on', () => {
  it.each([
    ['fails too', (_c: object) => {}, () => DOWN, [1, 3], 'Reserve House failed 3 times in a row.'],
    ['has no key', (c: Company) => { c.store.write(() => c.models.removeKey(c.backupProvider)) }, works, [1, 0], 'The key of Reserve House was removed'],
    ['cannot be an agent', (c: Company) => { c.store.write(() => c.store.run(`update model set test_result='no_tools' where id=?`, c.backupId)) }, works, [1, 0], 'Backup One cannot use tools'],
  ] as [string, (c: Company) => void, Script, number[], string][])('and %s leads to one question with both names', async (_name, change, backup, calls, words) => {
    const c = await company({ first: () => NO_CREDIT, backup })
    change(c)
    await c.work('needs_you')
    expect(c.calls()).toEqual(calls)
    const q = c.question()
    expect(q).toMatchObject({ reason: 'credit', choices: [{ id: 'more', label: 'Try again' }, { id: 'stop', label: 'Stop' }] })
    expect(q.text).toMatch(/^Neither First One nor its backup Backup One could go on\. First One: The account at Main House has no credit left/)
    expect(q.text).toContain(`Backup One: ${words.startsWith('Backup') ? 'The model ' : ''}${words}`)
    // Each "Try again" asks the first one once more, may switch once more, and ends in one question again.
    await c.answer(q.id, 'more')
    await until('it asks again', () => c.engine.openQuestions().some(x => x.id !== q.id))
    expect(c.calls()).toEqual(calls.map(n => n * 2))
    expect(c.store.all('select 1 from question')).toHaveLength(2)
  })

  it('and loses its key during the work leads to the same question', async () => {
    const c = await company({ first: () => NO_CREDIT, backup: (r, n) => { if (n === 0) c.store.write(() => c.models.removeKey(c.backupProvider)); return works(r, n) } })
    await c.work('needs_you')
    expect(c.calls()).toEqual([1, 1])
    expect(c.question().text).toMatch(/^Neither First One nor its backup Backup One could go on\..*The key of Reserve House was removed.* Saved so far: a\.md/)
  })

  it('and refuses the content asks about the content only, as before', async () => {
    const c = await company({ first: () => NO_CREDIT, backup: () => ({ ...STEPS[0]!, finish: 'sensitive' }) })
    await c.work('needs_you')
    expect(c.question()).toMatchObject({ reason: 'sensitive', text: expect.stringMatching(/^Reserve House refused because/) })
  })

  const long = (bytes: number): Script => (r, n) => answers(r) === 0 ? call('write_file', { path: 'long.md', content: 'word '.repeat(bytes / 5) }) : until_(1, NO_CREDIT)(r, n)
  const later: Script = r => answers(r) < 2 ? STEPS[1]! : call('hand_in')
  it('is asked about when the history does not fit, and used when only its bytes do not', async () => {
    // It reads 200,000 tokens, and 32,000 of them are for the answer.
    const fits = await company({ first: long(200_000), backup: later })
    await fits.work()
    expect(fits.calls()).toEqual([2, 2])
    const { messages, tools } = fits.two.requests[0]!
    expect(inputUpperBound('backup-1', messages, tools!, {})).toBeGreaterThan(200_000 - 32_000)

    const c = await company({ first: long(400_000), backup: later })
    await c.work('needs_you')
    expect(c.calls()).toEqual([2, 0])
    expect(c.question().text).toMatch(/^Neither First One nor its backup Backup One could go on\..* Backup One: The history of this task is longer than the model can read\./)
    expect(c.switches()).toEqual([])
  })

  it('counts what the service counted, and asks as before when the service knows better', async () => {
    const small = { contextTokens: 60_000, maxOutputTokens: 10_000 }
    const counted = (tokens: number): Script => (r, n) => answers(r) === 0 ? { ...STEPS[0]!, usage: { in: tokens, out: 100 } } : until_(1, NO_CREDIT)(r, n)
    const c = await company({ first: counted(49_900), fields: [{}, small] })
    await c.work('needs_you')
    expect([c.calls(), c.question().reason]).toEqual([[2, 0], 'credit'])
    const d = await company({ first: counted(40_000), backup: () => ({ status: 413 }), fields: [{}, small] })
    await d.work('needs_you')
    expect([d.calls(), d.question().reason]).toEqual([[2, 1], 'context'])
    // Back at the first model there is room again.
    d.one.says(works)
    await d.answer(d.question().id, 'more')
    await until('it is done', () => d.files().length === 2 && d.engine.openQuestions().length === 0 && !d.store.get(`select 1 from task where state<>'done'`))
    expect(d.calls()[1]).toBe(1)
  })
})
type Company = Awaited<ReturnType<typeof company>>

describe('after the switch', () => {
  /** On the backup, with an open question of the agent. */
  async function asking() {
    const steps = [STEPS[0]!, call('ask_owner', { question: 'Red?' }), STEPS[1]!, call('hand_in')]
    const c = await company({ first: until_(1, NO_CREDIT), backup: r => steps[answers(r)] ?? call('hand_in') })
    const t = await c.work('needs_you')
    expect((await c.thread(t.threadId)).task!.backup).toEqual({ model: 'Backup One', first: 'First One', reason: 'credit', since: expect.any(Number) })
    c.one.says(works)
    return { c, t }
  }

  it('the task stays there over a question of the agent and a post of the owner, until it ends', async () => {
    const { c, t } = await asking()
    await c.post(`/api/threads/${t.threadId}/posts`, { text: 'Shorter' })
    await c.answer(c.question().id, 'Yes')
    await c.reaches(t.taskId, 'done')
    expect(c.calls()).toEqual([2, 3])
    expect((await c.thread(t.threadId)).task!.backup).toBeNull()
  })

  it('it stays there after a restart', async () => {
    const { c, t } = await asking()
    const [dir, id] = [c.dir, c.question().id]
    await c.close()
    open.delete(c)
    const again = await openCompany({ dir, saveKeys: false, account: false })
    open.add(again)
    again.engine.answerQuestion(id, 'Yes')
    again.engine.start()
    await until('it is done', () => stateOf(again.engine, t.taskId) === 'done')
    expect(c.calls()).toEqual([2, 3])
  })

  it('it stays there after "More time"', async () => {
    const c = await company({ first: until_(1, NO_CREDIT) })
    const t = c.task()
    // Enough for the first model. The highest cost of an answer of the backup is 640,000.
    c.store.write(() => c.store.run('update task set limit_micros=600000 where id=?', t.taskId))
    c.engine.start()
    await c.reaches(t.taskId, 'needs_you')
    expect([c.question().reason, c.calls()]).toEqual(['money', [2, 0]])
    c.one.says(works)
    await c.answer(c.question().id, 'more')
    await c.reaches(t.taskId, 'done')
    expect(c.calls()).toEqual([2, 2])
  })

  it('"Try again" goes back to the first model, ends its rest, and can switch once more', async () => {
    const c = await company({ first: until_(1, NO_CREDIT), backup: () => DOWN })
    const t = await c.work('needs_you')
    expect((await c.page()).models[0]!.rest).toMatchObject({ reason: 'credit' })
    c.one.says(until_(2, NO_KEY))
    c.two.says(works)
    await c.answer(c.question().id, 'more')
    await c.reaches(t.taskId, 'done')
    // The first one did the second step, and then the backup only the last.
    expect(c.calls()).toEqual([4, 4])
    expect(c.files()).toEqual(['a.md 1', 'b.md 1'])
    expect(c.switches()).toEqual([{ reason: 'credit', rested: 0, ended_by: 'again' }, { reason: 'key', rested: 0, ended_by: 'end' }])
    const { steps } = await c.thread(t.threadId)
    expect(steps.filter(s => s.kind !== 'tool').map(s => s.kind === 'model' ? s.model : s.kind === 'question' ? '?' : s.target)).toEqual([
      'First One', 'First One', 'No credit at Main House, so Backup One goes on.', 'Backup One', 'Backup One', 'Backup One', '?', 'Go on with the work.', 'You chose "Try again", so First One is asked again.',
      'First One', 'First One', 'Main House did not accept the key, so Backup One goes on.', 'Backup One', 'a.md version 1, b.md version 1'])
    expect(steps.filter(s => s.backup).map(s => [s.backup!.reason, s.backup!.back])).toEqual([['credit', false], ['credit', true], ['key', false]])
  })

  it('"Try again" about the work itself does not leave the backup', async () => {
    const talk: Reply = { text: 'Done, I think.' }
    const c = await company({ first: () => NO_CREDIT, backup: () => talk })
    const t = await c.work('needs_you')
    expect(c.question().reason).toBe('no_hand_in')
    const before = c.calls()
    c.two.says(r => r.messages.some(m => m.role === 'tool') ? call('hand_in') : STEPS[0]!)
    await c.answer(c.question().id, 'more')
    await c.reaches(t.taskId, 'done')
    expect(c.calls()).toEqual([before[0], before[1]! + 2])
  })
})

describe('the owner changes something during a switch', () => {
  /** The backup waits in its first call until the test lets it go. */
  async function held(then: Script = works) {
    let go!: () => void
    const wait = new Promise<void>(r => { go = r })
    const c = await company({ first: until_(1, NO_CREDIT), backup: async (r, n) => { if (n === 0) await wait; return then(r, n) } })
    const t = c.task()
    c.engine.start()
    await until('the backup is asked', () => c.calls()[1] === 1)
    const third = await serviceOf('openai', works)
    const { modelId } = c.store.write(() => c.models.addProvider(third.fields('Third House'), KEYS[1]!, { ...PLAIN, model: 'third-1', name: 'Third One' }))
    c.one.says(works)
    return { c, t, go, third, thirdId: modelId! }
  }

  it.each([
    ['the model of the agent', (id: string) => ['/api/models/choose', { modelId: id }], [2, 1], 1],
    ['the backup of the agent', (id: string) => ['/api/models/choose-backup', { backup: id }], [3, 1], 0],
    ['the agent to no backup', () => ['/api/models/choose-backup', { backup: 'none' }], [3, 1], 0],
  ] as [string, (id: string) => [string, object], number[], number][])('%s: the next call chooses anew', async (_name, change, calls, thirdCalls) => {
    const { c, t, go, third, thirdId } = await held()
    const [url, body] = change(thirdId)
    expect((await c.post(url, { agentId: c.manager, ...body })).statusCode).toBe(200)
    expect((await c.thread(t.threadId)).task!.backup).toBeNull()
    go()
    await c.reaches(t.taskId, 'done')
    // The answer that was on its way still counts.
    expect([c.calls(), third.requests.length, c.files()]).toEqual([calls, thirdCalls, ['a.md 1', 'b.md 1']])
    expect(c.switches()).toEqual([{ reason: 'credit', rested: 0, ended_by: 'changed' }])
  })

  it('the default for everyone, and the call on its way fails: no question, the new choice goes on', async () => {
    const { c, t, go, third, thirdId } = await held(() => NO_KEY)
    await c.post('/api/models/choose', { agentId: null, modelId: thirdId })
    go()
    await c.reaches(t.taskId, 'done')
    expect([c.calls(), third.requests.length, c.engine.openQuestions()]).toEqual([[2, 1], 2, []])
  })

  it('a choice that leads to the same two models changes nothing', async () => {
    const { c, t, go } = await held()
    await c.post('/api/models/choose-backup', { agentId: c.manager, backup: c.backupId })
    go()
    await c.reaches(t.taskId, 'done')
    expect(c.calls()).toEqual([2, 2])
  })
})

describe('the rest', () => {
  it.each([['credit', NO_CREDIT, 30], ['failing', DOWN, 5]] as const)('of a model with %s: new tasks start with the backup for %3$i minutes, and say so', async (reason, failure, minutes) => {
    const time = { at: Date.now() }
    const c = await company({ first: () => failure, now: () => time.at })
    await c.work()
    const [first] = c.calls()
    time.at += minutes * MINUTE - 1
    const t = await c.work()
    expect(c.calls()[0]).toBe(first)
    expect(c.switches()).toEqual([{ reason, rested: 0, ended_by: 'end' }, { reason, rested: 1, ended_by: 'end' }])
    const { steps } = await c.thread(t.threadId)
    expect(steps[0]).toMatchObject({ kind: 'notice', target: 'First One rests for a while after a failure, so Backup One does this task.', backup: { rested: true, reason } })
    time.at += 1
    expect((await c.page()).models[0]!.rest).toBeNull()
    c.one.says(works)
    await c.work()
    expect(c.calls()[0]).toBe(first! + 3)
  })

  it('for credit counts for every model of the provider, for a failure only for the one', async () => {
    for (const [failure, rests] of [[NO_CREDIT, true], [DOWN, false]] as const) {
      const c = await company({ first: () => failure })
      const sibling = c.store.write(() => c.models.addModel(c.first().provider, { ...FIRST, model: 'sibling-1', name: 'Sibling' }))
      await c.post('/api/models/choose', { agentId: c.researcher, modelId: sibling })
      await c.work()
      c.one.says(works)
      const [before] = c.calls()
      await c.work('done', c.researcher)
      expect(c.calls()[0]! - before!, String(rests)).toBe(rests ? 0 : 3)
    }
  })

  it('for credit ends for the whole provider when the owner looked after it, but not with a call that works', async () => {
    const c = await company()
    const sibling = c.store.write(() => c.models.addModel(c.first().provider, { ...FIRST, model: 'sibling-1', name: 'Sibling' }))
    const rest = (reason: string) => c.store.write(() => c.store.run('update model set rest=? where id in (?,?)', JSON.stringify({ until: c.store.now() + MINUTE, reason, text: 'x' }), c.firstId, sibling))
    const resting = async () => (await c.page()).models.filter(m => m.rest).map(m => m.name)
    // This task has begun, so it calls its first model although that one rests.
    c.one.says(async (r, n) => { if (answers(r) === 0) rest('credit'); return works(r, n) })
    await c.work()
    expect(await resting()).toEqual(['Sibling'])
    c.one.says(works)
    rest('credit')
    await c.post(`/api/models/${c.firstId}/test`)
    expect(await resting()).toEqual([])
    // A failure is one of the model alone.
    rest('failing')
    await c.post(`/api/models/${c.firstId}/test`)
    expect(await resting()).toEqual(['Sibling'])
  })

  it('is ignored by a task without a backup, by one whose backup cannot be used, and by work that has started', async () => {
    let go!: () => void
    const wait = new Promise<void>(r => { go = r })
    const c = await company()
    c.one.says(async (r, n) => {
      const title = /Your task: (\w+)/.exec(r.messages[1]!.content!)![1]
      if (title === 'Slow') { if (answers(r) === 1) await wait; return works(r, n) }
      return title === 'Fails' ? NO_CREDIT : works(r, n)
    })
    const slow = c.task('Slow')
    c.engine.start()
    await until('it is in its second call', () => c.calls()[0] === 2)
    const fails = c.task('Fails')
    await c.reaches(fails.taskId, 'done')
    expect((await c.page()).models[0]!.rest).not.toBeNull()
    go()
    await c.reaches(slow.taskId, 'done')
    expect(c.store.all('select 1 from model_switch where task_id=?', slow.taskId)).toEqual([])
    // Its good calls ended the rest, so it is made again.
    const rest = () => c.store.write(() => c.store.run('update model set rest=? where id=?', JSON.stringify({ until: c.store.now() + MINUTE, reason: 'busy', text: 'x' }), c.firstId))
    expect((await c.page()).models[0]!.rest).toBeNull()
    rest()
    await c.post('/api/models/choose-backup', { agentId: c.researcher, backup: 'none' })
    const alone = await c.work('done', c.researcher)
    rest()
    await c.post(`/api/providers/${c.backupProvider}/key/remove`)
    const keyless = await c.work()
    for (const t of [alone, keyless]) expect((await c.thread(t.threadId)).steps.filter(s => s.kind === 'model').map(s => s.model)).toEqual(Array(3).fill('First One'))
  })

  it('ends early with another key, address or model, and with a test that works, but not with another name', async () => {
    const c = await company({ first: () => NO_CREDIT })
    const provider = c.one.fields('Main House')
    const id = c.first().provider
    const rests = async () => (await c.page()).models[0]!.rest !== null
    for (const [change, ends] of [
      [() => c.post(`/api/providers/${id}`, { provider: { ...provider, name: 'Main Home' } }), false],
      [() => c.post(`/api/models/${c.firstId}`, { model: { ...FIRST, name: 'First Name' } }), false],
      [() => c.post(`/api/providers/${id}`, { provider, key: 'planted-new-key-3' }), true],
      [() => c.post(`/api/providers/${id}`, { provider: { ...provider, address: `${provider.address}/x` }, key: KEYS[0] }), true],
      [() => c.post(`/api/providers/${id}`, { provider, key: KEYS[0] }), true],
      [() => c.post(`/api/models/${c.firstId}`, { model: { ...FIRST, model: 'first-2' } }), true],
      [() => c.post(`/api/models/${c.firstId}/test`), true],
    ] as [() => Promise<{ statusCode: number }>, boolean][]) {
      c.store.write(() => c.store.run('update model set rest=? where id=?', JSON.stringify({ until: c.store.now() + MINUTE, reason: 'credit', text: 'x' }), c.firstId))
      expect((await change()).statusCode).toBe(200)
      expect(await rests(), change.toString()).toBe(!ends)
    }
  })

  it('does not begin when the failure is one of a key that was changed meanwhile', async () => {
    const c = await company({ first: () => { c.saveKey('planted-new-key-3'); return NO_KEY } })
    // saveKey keeps the fields of the first provider.
    await c.work()
    expect(c.calls()).toEqual([1, 3])
    expect((await c.page()).models[0]!.rest).toBeNull()
  })

  it('two tasks that fail at the same time each switch once', async () => {
    let both!: () => void
    const wait = new Promise<void>(r => { both = r })
    const c = await company({ first: async (_r, n) => { if (n === 1) both(); await wait; return NO_CREDIT } })
    const tasks = [c.task('One'), c.engine.createTasks(c.engine.createProject('q'), [{ key: 'a', agentId: c.manager, title: 'Two', instructions: 'x' }]).a!]
    c.engine.start()
    for (const t of tasks) await c.reaches(t.taskId, 'done')
    expect(c.calls()).toEqual([2, 6])
    expect(c.switches()).toEqual(Array(2).fill({ reason: 'credit', rested: 0, ended_by: 'end' }))
  })
})

describe('the choice', () => {
  it('starts with nothing, is kept for each agent, and tells what it leads to', async () => {
    const c = await company({ chosen: false })
    const manager = async () => (await c.page()).uses.find(u => u.agent.id === c.manager)!
    const detail = async () => { const { agent: { backup, backupNow, noBackup, backupName } } = await c.get<AgentAnswer>(`/api/agents/${c.manager}`); return { backup, backupNow, noBackup, backupName } }
    const choose = async (agentId: string | null, backup: string) => (await c.post('/api/models/choose-backup', { agentId, backup }))
    expect((await c.page()).defaultBackup).toBeNull()
    expect(await manager()).toMatchObject({ choice: null, backup: 'same', backupNow: null, noBackup: 'none' })
    expect(await detail()).toEqual({ backup: 'same', backupNow: null, noBackup: 'none', backupName: null })
    await choose(null, c.backupId)
    expect((await c.page()).defaultBackup).toBe(c.backupId)
    expect(await detail()).toEqual({ backup: 'same', backupNow: c.backupId, noBackup: null, backupName: 'Backup One' })
    await choose(c.manager, 'none')
    expect(await manager()).toMatchObject({ backup: 'none', backupNow: null, noBackup: 'none' })
    await choose(c.manager, c.backupId)
    await c.post('/api/models/choose', { agentId: c.manager, modelId: c.backupId })
    expect(await manager()).toMatchObject({ choice: c.backupId, backup: c.backupId, backupNow: null, noBackup: 'first' })
    await choose(c.manager, 'same')
    expect(await manager()).toMatchObject({ backup: 'same', backupNow: null, noBackup: 'first' })

    const own = await choose(c.manager, c.backupId)
    expect([own.statusCode, own.json().message]).toEqual([400, 'Product Manager already thinks with Backup One, so it cannot be the backup too. Choose another model.'])
    expect((await choose(null, 'same')).statusCode).toBe(400)
    for (const [agentId, backup] of [[c.manager, 'nothing'], ['nobody', 'none']] as const) expect((await choose(agentId, backup)).statusCode).toBe(404)
    c.store.write(() => c.store.run(`update model set test_result='no_tools' where id=?`, c.backupId))
    expect((await choose(c.researcher, c.backupId)).json().message).toContain('Backup One cannot use tools')
  })

  it('can be made for a new agent, and is left out by the page of before', async () => {
    const c = await company()
    const NEW = { about: 'Writes.', prompt: 'Write.', department: '', modelId: null, plugins: [], limits: { ms: null, tokens: null, micros: null } }
    for (const [name, backup, expected] of [['One', undefined, 'same'], ['Two', 'none', 'none'], ['Three', c.backupId, c.backupId]] as const) {
      const { agentId } = (await c.post('/api/agents', { ...NEW, name, ...(backup ? { backup } : {}) })).json() as { agentId: string }
      expect((await c.get<AgentAnswer>(`/api/agents/${agentId}`)).agent.backup).toBe(expected)
    }
    expect((await c.post('/api/agents', { ...NEW, name: 'Four', backup: c.firstId })).statusCode).toBe(400)
    expect(c.store.all(`select 1 from agent where name='Four'`)).toEqual([])
  })

  it('keeps a model from being removed, and names who has it', async () => {
    const c = await company()
    await c.post('/api/models/choose-backup', { agentId: c.researcher, backup: c.backupId })
    const remove = (url: string) => c.post(`${url}/remove`)
    for (const url of [`/api/models/${c.backupId}`, `/api/providers/${c.backupProvider}`]) {
      const res = await remove(url)
      expect([res.statusCode, res.json().message]).toEqual([409, expect.stringContaining('is in use: the default backup, the backup of Researcher. Choose another model there first.')])
    }
    await c.post('/api/models/choose-backup', { agentId: null, backup: 'none' })
    expect((await remove(`/api/models/${c.backupId}`)).json().message).toContain('is in use: the backup of Researcher.')
    // It did some work before it goes. The thread still names it.
    await c.post('/api/models/choose-backup', { agentId: null, backup: c.backupId })
    c.one.says(() => NO_CREDIT)
    const t = await c.work()
    for (const agentId of [null, c.researcher]) await c.post('/api/models/choose-backup', { agentId, backup: 'none' })
    expect((await remove(`/api/models/${c.backupId}`)).statusCode).toBe(200)
    expect((await c.thread(t.threadId)).steps.map(s => s.target)).toContain('No credit at Main House, so Backup One goes on.')
  })
})

describe('the money', () => {
  it('is booked on the model that was called, and the limits count both', async () => {
    const usage = { in: 100_000, out: 10_000 }
    const paid = (s: Script): Script => async (r, n) => { const a = await s(r, n); return 'status' in a ? a : { ...a, usage } }
    const c = await company({ first: paid(until_(1, NO_CREDIT)), backup: paid(works) })
    const t = await c.work()
    // 100,000 in and 10,000 out: 2 and 10 dollars for a million at the first, 4 and 20 at the backup.
    expect(c.spent()).toEqual([{ model: 'first-1', micros: 300_000 }, { model: 'backup-1', micros: 600_000 }, { model: 'backup-1', micros: 600_000 }])
    expect((await c.thread(t.threadId)).task!.used.costMicros).toBe(1_500_000)
    expect((await c.get<SpendAnswer>('/api/spend')).models.map(m => [m.model, m.settledMicros])).toEqual([['backup-1', 1_200_000], ['first-1', 300_000]])
    // What was reserved for the backup has its price and its answer length: 32,000 at 20 dollars, and more for the input.
    expect(c.store.get<{ n: number }>(`select min(reserved_micros) n from spend where model='backup-1'`)!.n).toBeGreaterThan(640_000)
  })

  it.each(['task', 'day'] as const)('stops the backup at the limit of the %s, with what the first one spent', async which => {
    const paid: Reply = { ...STEPS[0]!, usage: { in: 100_000, out: 10_000 } }
    const c = await company({ first: (r, n) => answers(r) ? NO_CREDIT : n === 0 ? paid : NO_CREDIT })
    // 300,000 are spent. The next call can cost some more than 640,000.
    c.engine.setLimits(which === 'task' ? { runMicros: 900_000 } : { dayMicros: 900_000 })
    await c.work('needs_you')
    expect([c.calls(), c.question().reason]).toEqual([[2, 0], which === 'task' ? 'money' : 'day'])
  })
})

describe.each(FORMATS)('a server that is killed (first model %s)', format => {
  it.each([
    // It dies before the request is out, so the service sees that call only once.
    ['in the call that fails', { event: 'spend.reserved', nth: 2 }, 0],
    ['while the switch is being saved', { event: 'task.model', inside: true }, 1],
    ['right after the switch', { event: 'task.model' }, 0],
    ['in the first call of the backup', { event: 'spend.reserved', nth: 3 }, 0],
    ['after the first answer of the backup', { event: 'message.saved', data: { kind: 'model' }, nth: 2 }, 0],
    ['after the first tool of the backup', { event: 'effect.saved', nth: 2 }, 0],
  ] as [string, NonNullable<CompanyPlan['kill']>, number][])('%s loses and repeats nothing', async (_name, kill, more) => {
    const c = await company({ format, first: until_(1, NO_CREDIT), dir: tempDir() })
    const { dir } = c
    const t = c.task()
    await c.close()
    open.delete(c)
    const run = async (plan: Partial<CompanyPlan>) => {
      const child = spawn(process.execPath, [fileURLToPath(new URL('./support/company-worker.ts', import.meta.url)), dir, JSON.stringify({ tavily: 'http://127.0.0.1:9/none', ...plan })], { stdio: ['ignore', 'pipe', 'pipe'] })
      let output = ''
      for (const out of [child.stdout, child.stderr]) out.on('data', d => { output += d })
      const [code, signal] = await once(child, 'close') as [number | null, string | null]
      return { code, signal, output }
    }
    const cut = await run({ kill })
    expect(cut.signal, cut.output).toBe('SIGKILL')
    const rest = await run({})
    expect(rest.code, rest.output).toBe(0)
    const db = peek(dir)
    try {
      expect(db.one('select state from task where id=?', t.taskId)).toBe('done')
      expect(db.all('select f.path, v.version from file_version v join file f on f.id=v.file_id order by f.path')).toEqual([{ path: 'a.md', version: 1 }, { path: 'b.md', version: 1 }])
      expect(db.all('select reason, ended_by from model_switch')).toEqual([{ reason: 'credit', ended_by: 'end' }])
      expect(db.one(`select count(*) from spend where state='open'`)).toBe(0)
      checkHistory([{ role: 'system', content: 'x' }, ...db.all<{ body: string }>('select body from message order by seq').map(r => JSON.parse(r.body) as ProviderMessage)])
    } finally { db.close() }
    // The first model is asked again only when the switch was not saved.
    expect(c.one.requests).toHaveLength(2 + more)
    for (const s of [c.one, c.two]) if ('wrong' in s.service) expect(s.service.wrong).toEqual([])
  })
})

describe.each(FORMATS)('the two special agents (first model %s)', format => {
  it('the Coordinator goes on with the backup, with little thinking', async () => {
    const c = await company({ format, first: () => DOWN, backup: () => finish('Hello.'), fields: [{}, { effort: 'high' }] })
    c.engine.start()
    await c.post(`/api/projects/${c.engine.createProject('p')}/posts`, { text: 'Hello' })
    await until('the request is finished', () => c.store.get(`select 1 from work_request where state='finished'`) !== undefined)
    expect(c.calls()).toEqual([3, 1])
    expect([roleOf(c.two.requests[0]!), c.two.requests[0]!.max_tokens]).toEqual(['coordinator', 8000])
    if ('bodies' in c.two.service) expect(c.two.service.bodies[0]).toMatchObject({ output_config: { effort: 'low' } })
    else expect(c.two.requests[0]!.reasoning_effort).toBe('low')
  })

  const html = (text: string) => `<!doctype html><html lang="en"><head><title>${text}</title></head><body><main><h1>${text}</h1></main></body></html>`
  const save = (direction: 'A' | 'B') => call('save_direction', { direction, name: `Idea ${direction}`, line: 'x', html: html(direction) })
  const draws = plays({ designer: [save('A'), save('B'), call('look_at_pages'), call('show_directions', { question: 'Which?' })] })
  const pictures = (r: ModelRequest) => r.messages.flatMap(m => m.parts ?? []).length
  async function studio(options: Setup) {
    const dir = tempDir()
    open.add(fakeCamera(dir))
    return company({ format, dir, engine: { camera: folderCamera(join(dir, 'camera'), { silentMs: 60_000 }) }, ...options })
  }

  it.each([['can', 0], ['cannot', 400]])('the Designer goes on with a backup that %s read pictures', async (_name, noPictures) => {
    const c = await studio({ first: r => hasParts(r) ? NO_CREDIT : draws(r), backup: draws })
    c.two.service.state.noPictures = noPictures
    await c.work('needs_you', c.designer)
    expect(c.question()).toMatchObject({ kind: 'decision' })
    // Refused with pictures costs nothing and is not in the list of the script.
    expect([c.calls(), pictures(c.two.requests[0]!)]).toEqual([[4, 1], noPictures ? 0 : 4])
    if (noPictures) expect(c.two.requests[0]!.messages.at(-1)!.content).toContain('cannot read pictures')
    expect((await c.page()).models.map(m => m.readsPictures)).toEqual(['unknown', noPictures ? 'no' : 'unknown'])
    expect(c.store.all('select blind from look')).toEqual([{ blind: noPictures ? 1 : 0 }])
  })

  it('the Designer shows the pictures to a backup after the first model could not read them', async () => {
    const c = await studio({ first: r => answers(r) < 3 ? draws(r) : NO_CREDIT, backup: draws })
    c.one.service.state.noPictures = 400
    await c.work('needs_you', c.designer)
    expect(c.question()).toMatchObject({ kind: 'decision' })
    expect(pictures(c.two.requests[0]!)).toBe(4)
    expect(c.store.all('select blind from look')).toEqual([{ blind: 0 }])
  })
})

it('a folder from before, with work that was cut and an open question, goes on without a backup until there is one', async () => {
  const { dataDir } = oldFolder({ layout: 10 })
  const one = await serviceOf('openai', () => NO_CREDIT)
  const two = await serviceOf('anthropic', r => answers(r) < 2 ? STEPS[0]! : call('hand_in'))
  const c = await openCompany({ dir: dataDir, zai: one.service, saveKeys: false })
  open.add(c)
  expect(c.store.all('select backup from agent where backup is not null union all select rest from model where rest is not null union all select reason from model_switch')).toEqual([])
  expect([c.models.defaultBackup(), c.models.uses().every(u => u.noBackup === 'none')]).toEqual([null, true])
  c.engine.start()
  await until('it asks', () => stateOf(c.engine, 't') === 'needs_you')
  const q = c.engine.openQuestions().find(x => x.taskId === 't')!
  expect(q).toMatchObject({ reason: 'credit', text: expect.stringMatching(/^The account at z\.ai has no credit left/) })
  c.store.write(() => c.models.chooseBackup(null, c.models.addProvider(two.fields('Reserve House'), KEYS[1]!, BACKUP).modelId!))
  c.engine.answerQuestion(q.id, 'more')
  c.engine.answerQuestion(c.engine.openQuestions().find(x => x.taskId === 't2')!.id, 'Red')
  await until('both are done', () => ['t', 't2'].every(id => stateOf(c.engine, id) === 'done'))
  expect(c.store.all('select distinct reason from model_switch')).toEqual([{ reason: 'credit' }])
})

it('no key and no word of a service is in an answer or an event', async () => {
  const c = await company({ first: until_(1, { ...NO_CREDIT, text: 'planted-words' }), backup: () => ({ ...DOWN, text: 'planted-words' }) })
  const t = await c.work('needs_you')
  const all = JSON.stringify([await c.thread(t.threadId), await c.page(), await c.get('/api/questions'), await c.get(`/api/agents/${c.manager}`), c.store.all('select * from event'), c.store.all('select * from model_switch'), c.store.all('select rest from model')])
  expect(all).toContain('No credit at Main House')
  expect(all).not.toMatch(/planted/)
})
