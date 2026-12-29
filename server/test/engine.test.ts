import { ProviderError } from '@mainactordev/steward'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { openEngine, type Engine, type EngineOptions } from '../src/engine/engine.ts'
import type { Limits } from '../src/engine/limits.ts'
import { openFileStore } from '../src/files.ts'
import { CALL_COST, PRICE, nextAnswer, standIn, taskTitle, type Hook } from './support/model.ts'
import { addAgent, seedChain, stateOf, tempDir, until } from './support/setup.ts'

const open = new Set<Engine>()
afterEach(async () => {
  for (const e of open) await e.close()
  open.clear()
})

function setup(before?: Hook, options: Partial<EngineOptions> & { dir?: string } = {}) {
  const { dir = tempDir(), ...rest } = options
  const model = standIn(before)
  const engine = openEngine({ dataDir: dir, providerFor: () => model, priceOf: () => PRICE, retryDelaysMs: [1, 1], ...rest })
  open.add(engine)
  const close = async () => { open.delete(engine); await engine.close() }
  const count = (sql: string, ...args: string[]) => engine.store.get<{ n: number }>(`select count(*) n from ${sql}`, ...args)!.n
  return { dir, engine, model, close, count }
}

function one(engine: Engine, script: string, maxOutputTokens?: number) {
  return engine.createTasks(engine.createProject('p'), [{ key: 'a', agentId: addAgent(engine, maxOutputTokens), title: 'a', instructions: `SCRIPT ${script}` }]).a!
}

const reaches = (engine: Engine, taskId: string, state: string) => until(`task is ${state}`, () => stateOf(engine, taskId) === state)

/** A promise that the test ends itself. */
function gate<T = void>() {
  let open!: (v: T) => void
  const wait = new Promise<T>(r => { open = r })
  return { wait, open }
}

describe('handoff', () => {
  it('queues a task with two inputs only when the last one arrives', async () => {
    const slow = gate()
    const { engine, count } = setup(async m => { if (taskTitle(m) === 'b') await slow.wait })
    const agentId = addAgent(engine)
    const t = engine.createTasks(engine.createProject('p'), [
      { key: 'a', agentId, title: 'a', instructions: 'SCRIPT write:a.md hand_in' },
      { key: 'b', agentId, title: 'b', instructions: 'SCRIPT write:b.md hand_in' },
      { key: 'c', agentId, title: 'c', instructions: 'SCRIPT read:a.md+read:b.md write:c.md hand_in', needs: ['a', 'b'] },
    ])
    engine.start()
    await reaches(engine, t.a!.taskId, 'done')
    expect(stateOf(engine, t.c!.taskId)).toBe('waiting')
    expect(count('run where task_id=?', t.c!.taskId)).toBe(0)
    slow.open()
    await reaches(engine, t.c!.taskId, 'done')
    expect(count('run')).toBe(3)
    expect(count('file_version')).toBe(3)
    expect(count('task_input where file_version_id is not null')).toBe(2)
  })

  it('feeds two tasks from one', async () => {
    const { engine, count } = setup()
    const agentId = addAgent(engine)
    const t = engine.createTasks(engine.createProject('p'), [
      { key: 'a', agentId, title: 'a', instructions: 'SCRIPT write:a.md write:a.md hand_in' },
      { key: 'b', agentId, title: 'b', instructions: 'SCRIPT read:a.md write:b.md hand_in', needs: ['a'] },
      { key: 'c', agentId, title: 'c', instructions: 'SCRIPT read:a.md write:c.md hand_in', needs: ['a'] },
    ])
    engine.start()
    await reaches(engine, t.b!.taskId, 'done')
    await reaches(engine, t.c!.taskId, 'done')
    expect(count('run')).toBe(3)
    // Only the newest version of a.md is handed over.
    expect(engine.store.all('select v.version from task_input i join file_version v on v.id=i.file_version_id')).toEqual([{ version: 2 }, { version: 2 }])
    // A task made later for finished work starts at once.
    const late = engine.createTasks(engine.store.get<{ id: string }>('select id from project')!.id,
      [{ key: 'd', agentId, title: 'd', instructions: 'SCRIPT read:a.md write:d.md hand_in', needs: [t.a!.taskId] }])
    await reaches(engine, late.d!.taskId, 'done')
  })

  it('refuses a hand-in without a file, and asks after three text answers', async () => {
    const { engine, model } = setup()
    const { taskId } = one(engine, 'hand_in text text text')
    engine.start()
    // The first hand_in is refused; the model then repeats it, so this script never gets to its text steps.
    await until('a refused hand-in', () => model.calls.length > 3)
    engine.stopTask(taskId)
    const talk = one(engine, 'text text text')
    await reaches(engine, talk.taskId, 'needs_you')
    expect(engine.openQuestions()).toMatchObject([{ reason: 'no_hand_in', choices: [{ id: 'more' }, { id: 'stop' }] }])
  })
})

describe('files', () => {
  it('refuses bad paths and other projects, and tells the agent why', async () => {
    const paths = ['/etc/passwd', '../x', 'a/../../x', 'a\\..\\x', 'C:/x', 'nul\0byte', 'x'.repeat(301), '', './']
    let turn = 0
    const { engine, model, count } = setup(() => {
      const n = turn++
      const path = paths[n]
      if (path !== undefined) return { message: { role: 'assistant', content: null, tool_calls: [{ id: `p${n}`, type: 'function', function: { name: 'write_file', arguments: JSON.stringify({ path, content: 'x' }) } }] } }
      if (n === paths.length) return { message: { role: 'assistant', content: null, tool_calls: [{ id: `p${n}`, type: 'function', function: { name: 'read_file', arguments: JSON.stringify({ path: 'secret.md' }) } }] } }
      return undefined
    })
    const agentId = addAgent(engine)
    const other = engine.createTasks(engine.createProject('other'), [{ key: 'o', agentId, title: 'o', instructions: 'SCRIPT x' }])
    engine.stopTask(other.o!.taskId)
    engine.store.write(() => {
      engine.store.run(`insert into run(id,task_id,state,queued_at) values('r-other',?,'done',0)`, other.o!.taskId)
      engine.store.run(`insert into file(id,project_id,path) select 'f-other', project_id, 'secret.md' from task where id=?`, other.o!.taskId)
      engine.store.run(`insert into file_version(id,file_id,version,sha256,size,task_id,run_id,created_at) values('v-other','f-other',1,'00',1,?,'r-other',0)`, other.o!.taskId)
    })
    const { taskId } = one(engine, 'hand_in')
    engine.start()
    await until('all paths were tried', () => model.calls.length > paths.length + 1)
    const results = model.calls[paths.length + 1]!.filter(m => m.role === 'tool').map(m => m.content)
    expect(results).toHaveLength(paths.length + 1)
    expect(results.every(r => r?.startsWith('error: '))).toBe(true)
    expect(results.at(-1)).toContain('no such file')
    expect(count('file_version')).toBe(1)
    engine.stopTask(taskId)
  })
})

describe('repeated call ids', () => {
  it('keeps the effects of two calls with the same id apart', async () => {
    const { engine, count } = setup(m => ({ message: nextAnswer(m, () => 'call_0') }))
    const { taskId } = one(engine, 'write:a.md write:b.md+write:c.md hand_in')
    engine.start()
    await reaches(engine, taskId, 'done')
    expect(count('file')).toBe(3)
    // Three files and the hand-in.
    expect(count('effect')).toBe(4)
    expect(engine.store.all('select call_id from effect order by rowid')).toEqual([{ call_id: 'call_0' }, { call_id: 'call_0_2' }, { call_id: 'call_0_3' }, { call_id: 'call_0_4' }])
  })
})

describe('questions and messages', () => {
  it('takes an answer once', async () => {
    const { engine, model, count } = setup()
    const { taskId } = one(engine, 'ask+write:not-run.md write:a.md hand_in')
    engine.start()
    await reaches(engine, taskId, 'needs_you')
    const [q] = engine.openQuestions()
    expect(q).toMatchObject({ kind: 'agent', text: 'Which colour?', choices: [{ id: 'Red' }, { id: 'Blue' }] })
    // The second call in the same answer did not run: the question had ended the run.
    expect(count('file')).toBe(0)
    expect(engine.answerQuestion(q!.id, 'Blue')).toBe(true)
    expect(engine.answerQuestion(q!.id, 'Red')).toBe(false)
    // The stand-in sees the call that did not run as failed and asks again.
    await until('the next question', () => engine.openQuestions().length === 1)
    expect(engine.store.get('select answer from question where id=?', q!.id)).toEqual({ answer: 'Blue' })
    expect(count('run')).toBe(2)
    expect(model.calls[1]!.at(-1)).toEqual({ role: 'user', content: 'The owner answered your question: Blue' })
    engine.stopTask(taskId)
    expect(engine.openQuestions()).toEqual([])
  })

  it('delivers a message after the current step, and before the work can be handed in', async () => {
    const hold = gate()
    let n = 0
    const { engine, model } = setup(async () => { if (++n === 2) await hold.wait })
    const { taskId, threadId } = one(engine, 'write:a.md hand_in')
    engine.start()
    await until('the second call', () => model.calls.length === 2)
    expect(engine.sendOwnerMessage(threadId, 'Shorter please')).toBe('agent')
    hold.open()
    await reaches(engine, taskId, 'done')
    // Call 2 was the hand-in. It is refused, the message comes, and call 3 hands in.
    expect(model.calls).toHaveLength(3)
    expect(model.calls[2]!.at(-1)).toEqual({ role: 'user', content: 'Message from the owner: Shorter please' })
    expect(engine.sendOwnerMessage(threadId, 'Thanks')).toBe('thread')
  })
})

describe('stop', () => {
  it('ignores an answer that comes after the stop', async () => {
    const late = gate()
    let aborted = false
    // This model service ignores the signal and answers anyway.
    const { engine, model, count } = setup(async (_m, signal) => {
      signal?.addEventListener('abort', () => { aborted = true })
      await late.wait
    })
    const { compare, brief } = seedChain(engine)
    engine.start()
    await until('the model call', () => model.calls.length === 1)
    expect(engine.stopTask(compare.taskId)).toBe(true)
    expect(aborted).toBe(true)
    const events = count('event')
    late.open()
    await new Promise(r => setImmediate(r))
    // close() waits until the run has ended completely.
    await engine.close()
    open.delete(engine)
    const db = new Database(`${engine.store.db.name}`, { readonly: true })
    const n = (sql: string) => db.prepare(`select count(*) from ${sql}`).pluck().get()
    expect(n('message')).toBe(1)
    expect(n('file_version')).toBe(0)
    expect(n('event')).toBe(events)
    expect(db.prepare('select state, micros=reserved_micros same from spend').all()).toEqual([{ state: 'kept', same: 1 }])
    expect(db.prepare('select state from task where id=?').pluck().get(compare.taskId)).toBe('stopped')
    expect(db.prepare('select state from run').pluck().all()).toEqual(['stopped'])
    // The task that waits for it says so.
    expect(db.prepare(`select task_id from event where type='task.blocked'`).pluck().all()).toEqual([brief.taskId])
    db.close()
  })
})

describe('restart', () => {
  it('does not count three clean shutdowns', async () => {
    const dir = tempDir()
    let taskId = ''
    for (let i = 0; i < 4; i++) {
      const { engine, model, close } = setup(() => new Promise(() => {}), { dir })
      if (i === 0) taskId = one(engine, 'write:a.md hand_in').taskId
      engine.start()
      await until('the model call', () => model.calls.length === 1)
      await close()
    }
    const { engine, count } = setup(undefined, { dir })
    expect(engine.store.get('select state, stalled_starts, claims from run')).toEqual({ state: 'queued', stalled_starts: 0, claims: 4 })
    engine.start()
    await reaches(engine, taskId, 'done')
    expect(count('question')).toBe(0)
    expect(count(`message where kind='opening'`)).toBe(1)
  })
})

describe('provider errors', () => {
  const failing = (times: number, error: () => Error) => {
    let n = 0
    return () => { if (n++ < times) throw error() }
  }
  const busy = () => new ProviderError('busy', 'PROVIDER_UNAVAILABLE', 503, true)

  it('repeats a retryable error twice, each with its own reservation', async () => {
    const { engine, model } = setup(failing(2, busy))
    const { taskId } = one(engine, 'write:a.md hand_in')
    engine.start()
    await reaches(engine, taskId, 'done')
    expect(model.calls).toHaveLength(4)
    expect(engine.store.all('select state from spend order by id')).toEqual([{ state: 'kept' }, { state: 'kept' }, { state: 'settled' }, { state: 'settled' }])
  })

  it('asks the owner after the third failure in a row, and can try again', async () => {
    const { engine, model } = setup(failing(3, busy))
    const { taskId } = one(engine, 'write:a.md hand_in')
    engine.start()
    await reaches(engine, taskId, 'needs_you')
    expect(model.calls).toHaveLength(3)
    const [q] = engine.openQuestions()
    expect(q).toMatchObject({ reason: 'provider', choices: [{ id: 'more', label: 'Try again' }, { id: 'stop' }] })
    engine.answerQuestion(q!.id, 'more')
    await reaches(engine, taskId, 'done')
    expect(engine.store.get('select limit_micros n from task')).toEqual({ n: engine.limits().runMicros })
  })

  it('does not repeat any other error', async () => {
    const { engine, model } = setup(failing(1, () => new ProviderError('no', 'PROVIDER_BAD_REQUEST', 400, false)))
    const { taskId } = one(engine, 'write:a.md hand_in')
    engine.start()
    await reaches(engine, taskId, 'needs_you')
    expect(model.calls).toHaveLength(1)
    expect(engine.openQuestions()[0]!.text).toContain('(code 400)')
  })

  it('ends the wait before a repeat when the owner stops the task', async () => {
    const { engine, model, close } = setup(failing(9, busy), { retryDelaysMs: [2 ** 30, 2 ** 30] })
    const { taskId } = one(engine, 'write:a.md hand_in')
    engine.start()
    await until('the failed call is kept', () => engine.store.get(`select 1 from spend where state='kept'`) !== undefined)
    engine.stopTask(taskId)
    await close()
    expect(model.calls).toHaveLength(1)
  })
})

describe('limits', () => {
  it.each([
    ['a model without a price', { priceOf: () => undefined }, 1000],
    ['an agent without a maximum answer length', {}, null],
    ['an agent with a maximum that Steward would drop', {}, 1_000_001],
  ])('never calls %s', async (_name, options, max) => {
    const { engine, model, count } = setup(undefined, options)
    const { taskId } = one(engine, 'write:a.md hand_in')
    engine.store.write(() => engine.store.run('update agent set max_output_tokens=?', max))
    engine.start()
    await reaches(engine, taskId, 'needs_you')
    expect(model.calls).toHaveLength(0)
    expect(count('spend')).toBe(0)
    expect(engine.openQuestions()[0]!.reason).toBe('config')
  })

  it('lets exactly one of two runs spend the last money of the day', async () => {
    const hold = gate()
    const { engine, model } = setup(() => hold.wait)
    // One reservation is 2,000,000 for the answer and some thousands for the request. 3,000,000 is enough for one.
    engine.setLimits({ dayMicros: 3_000_000, runMicros: 10_000_000, runTokens: 10_000_000 })
    const a = one(engine, 'write:a.md hand_in', 1_000_000)
    const b = one(engine, 'write:b.md hand_in', 1_000_000)
    engine.start()
    await until('one task has to ask', () => engine.openQuestions().length === 1)
    expect(engine.openQuestions()[0]).toMatchObject({ reason: 'day', taskId: b.taskId })
    expect(model.calls).toHaveLength(1)
    expect(stateOf(engine, a.taskId)).toBe('working')
    hold.open()
    await reaches(engine, a.taskId, 'done')
    engine.answerQuestion(engine.openQuestions()[0]!.id, 'more')
    await reaches(engine, b.taskId, 'done')
  })

  it('prices cached input on its own, and keeps the reservation when the usage is missing', async () => {
    let n = 0
    const { engine } = setup(() => ({ usage: n++ ? null : { promptTokens: 100, completionTokens: 10, cacheReadTokens: 60 } }))
    const { taskId } = one(engine, 'write:a.md hand_in')
    engine.start()
    await reaches(engine, taskId, 'done')
    // 40 at 1, 60 cached at 0.5, 10 out at 2.
    expect(engine.store.all('select state, micros, micros=reserved_micros whole from spend order by id'))
      .toMatchObject([{ state: 'settled', micros: 90 }, { state: 'kept', whole: 1 }])
  })

  it('cuts a model call that outlasts the time of the run', async () => {
    const { engine, count } = setup(() => new Promise(() => {}))
    engine.setLimits({ runMs: 100 })
    const { taskId } = one(engine, 'write:a.md hand_in')
    engine.start()
    await reaches(engine, taskId, 'needs_you')
    expect(engine.openQuestions()[0]).toMatchObject({ reason: 'time', choices: [{ id: 'more' }, { id: 'stop' }] })
    expect(count(`spend where state='kept'`)).toBe(1)
  })

  it('does not count the time of a question', async () => {
    let time = Date.UTC(2026, 11, 29)
    const { engine } = setup(undefined, { now: () => time })
    const { taskId } = one(engine, 'ask write:a.md hand_in')
    engine.start()
    await reaches(engine, taskId, 'needs_you')
    time += 7 * 24 * 3600_000
    engine.answerQuestion(engine.openQuestions()[0]!.id, 'Red')
    await reaches(engine, taskId, 'done')
    expect(engine.store.get('select sum(used_ms) n from run')).toEqual({ n: 0 })
  })

  // The first call uses up exactly the whole limit, so the second one may not start.
  const CASES: Record<string, { set: Partial<Limits>; usage?: { promptTokens: number; completionTokens: number }; minutes?: number }> = {
    time: { set: { runMs: 60 * 60_000 }, minutes: 60 },
    tokens: { set: { runTokens: 50_000 }, usage: { promptTokens: 50_000, completionTokens: 0 } },
    money: { set: { runMicros: 50_000 }, usage: { promptTokens: 0, completionTokens: 25_000 } },
    day: { set: { dayMicros: 50_000 }, usage: { promptTokens: 0, completionTokens: 25_000 } },
  }

  describe.each(Object.entries(CASES))('at the limit of %s', (limit, c) => {
    async function atLimit() {
      let time = Date.UTC(2026, 11, 29, 8)
      let n = 0
      const s = setup(() => {
        if (n++) return undefined
        time += (c.minutes ?? 0) * 60_000
        return c.usage ? { usage: c.usage } : undefined
      }, { now: () => time })
      s.engine.setLimits(c.set)
      const tasks = seedChain(s.engine, 'write:docs/comparison.md write:docs/more.md hand_in')
      s.engine.start()
      await reaches(s.engine, tasks.compare.taskId, 'needs_you')
      const [q] = s.engine.openQuestions()
      expect(s.model.calls).toHaveLength(1)
      expect(q).toMatchObject({ kind: 'engine', reason: limit, choices: [{ id: 'more', label: 'More time' }, { id: 'accept' }, { id: 'stop' }] })
      expect(q!.text).toContain('docs/comparison.md (version 1)')
      return { ...s, ...tasks, q: q! }
    }

    it('goes on with the same history after "more time"', async () => {
      const { engine, compare, brief, q, count } = await atLimit()
      expect(() => engine.answerQuestion(q.id, 'maybe')).toThrow('not one of the choices')
      engine.answerQuestion(q.id, 'more')
      await reaches(engine, compare.taskId, 'done')
      if (limit !== 'day') await reaches(engine, brief.taskId, 'done')
      expect(count(`message where kind='opening' and task_id=?`, compare.taskId)).toBe(1)
      expect(count('file_version where task_id=?', compare.taskId)).toBe(2)
    })

    it('hands over what is there after "accept"', async () => {
      const { engine, compare, brief, q, count } = await atLimit()
      engine.answerQuestion(q.id, 'accept')
      expect(stateOf(engine, compare.taskId)).toBe('done')
      expect(count('task_input where task_id=? and file_version_id is not null', brief.taskId)).toBe(1)
      // A new task has its own allowance, but the day is still used up.
      await reaches(engine, brief.taskId, limit === 'day' ? 'needs_you' : 'done')
    })

    it('ends the task after "stop"', async () => {
      const { engine, model, compare, brief, q, count } = await atLimit()
      engine.answerQuestion(q.id, 'stop')
      expect(stateOf(engine, compare.taskId)).toBe('stopped')
      expect(stateOf(engine, brief.taskId)).toBe('waiting')
      expect(count(`event where type='task.blocked' and task_id=?`, brief.taskId)).toBe(1)
      expect(engine.answerQuestion(q.id, 'more')).toBe(false)
      expect(model.calls).toHaveLength(1)
    })
  })

  it('raises the day only once when two tasks get more time, and starts fresh the next day', async () => {
    let time = Date.UTC(2026, 11, 29, 16, 30)
    const { engine } = setup(undefined, { now: () => time })
    engine.setLimits({ dayMicros: 1, timeZone: 'Asia/Jakarta' })
    const a = one(engine, 'write:a.md hand_in')
    const b = one(engine, 'write:b.md hand_in')
    engine.start()
    await until('both ask', () => engine.openQuestions().length === 2)
    const asked = engine.openQuestions()
    engine.setLimits({ dayMicros: 1 })
    for (const q of asked) engine.answerQuestion(q.id, 'more')
    expect(engine.store.all(`select key, value from setting where key like 'day_extra:%'`)).toEqual([{ key: 'day_extra:2026-12-29', value: '1' }])
    await until('both ask again', () => engine.openQuestions().length === 2)
    // Half past midnight in Jakarta, still the 29th in UTC.
    time += 3600_000
    engine.setLimits({ dayMicros: 5_000_000 })
    for (const q of engine.openQuestions()) engine.answerQuestion(q.id, 'more')
    await reaches(engine, a.taskId, 'done')
    await reaches(engine, b.taskId, 'done')
    expect(engine.store.all('select distinct day from spend')).toEqual([{ day: '2026-12-30' }])
    expect(engine.store.get('select sum(micros) n from spend')).toEqual({ n: 4 * CALL_COST })
  })
})

describe('a disk or database that fails', () => {
  it('reports nothing as done when the disk is full, and goes on after a restart', async () => {
    let halted = 0
    const dir = tempDir()
    const first = setup(m => ({ message: { ...nextAnswer(m), content: 'x'.repeat(300_000) } }), { dir, onHalt: () => { halted++ } })
    const { compare, brief } = seedChain(first.engine)
    // SQLite itself answers "database or disk is full" (SQLITE_FULL) once the file may not grow.
    first.engine.store.db.pragma('max_page_count = 1')
    first.engine.start()
    await until('the engine stops', () => halted === 1)
    expect(stateOf(first.engine, compare.taskId)).toBe('working')
    expect(first.count(`event where type='task.state' and json_extract(data,'$.to')='done'`)).toBe(0)
    expect(first.count('file_version')).toBe(0)
    await first.close()

    const next = setup(undefined, { dir })
    next.engine.start()
    await reaches(next.engine, brief.taskId, 'done')
    expect(next.count('file_version')).toBe(2)
    expect(next.count('run')).toBe(2)
  })

  it('stops when the file content cannot be saved', async () => {
    let halted = 0
    const dir = tempDir()
    const real = openFileStore(`${dir}/files`, Date.now)
    // Injected: the error Node gives for a full disk.
    const full = { ...real, put: () => { throw Object.assign(new Error('ENOSPC: no space left on device, write'), { errno: -28, code: 'ENOSPC', syscall: 'write' }) } }
    const first = setup(undefined, { dir, files: full, onHalt: () => { halted++ } })
    const { compare, brief } = seedChain(first.engine)
    first.engine.start()
    await until('the engine stops', () => halted === 1)
    expect(stateOf(first.engine, compare.taskId)).toBe('working')
    expect(first.count('effect')).toBe(0)
    await first.close()

    const next = setup(undefined, { dir })
    next.engine.start()
    await reaches(next.engine, brief.taskId, 'done')
    expect(next.count('file_version')).toBe(2)
  })

  it('survives a failure of any single write', async () => {
    const counting = setup()
    const chain = seedChain(counting.engine)
    let writes = 0
    const { write } = counting.engine.store
    counting.engine.store.write = fn => { writes++; return write.call(counting.engine.store, fn) as ReturnType<typeof fn> }
    counting.engine.start()
    await reaches(counting.engine, chain.brief.taskId, 'done')
    expect(writes).toBeGreaterThan(15)

    for (let bad = 1; bad <= writes; bad++) {
      const dir = tempDir()
      let halted = 0
      const first = setup(undefined, { dir, onHalt: () => { halted++ } })
      const { brief } = seedChain(first.engine)
      const real = first.engine.store.write
      let n = 0
      // Injected: from this write on, the work is done and then the commit fails.
      first.engine.store.write = fn => real.call(first.engine.store, () => {
        const out = fn()
        if (++n >= bad) throw new Database.SqliteError('database or disk is full', 'SQLITE_FULL')
        return out
      }) as ReturnType<typeof fn>
      try { first.engine.start() } catch { halted++ }
      await until(`write ${bad} stops the engine`, () => halted > 0)
      // "done" may only be seen when everything that belongs to it was saved.
      if (stateOf(first.engine, brief.taskId) === 'done') expect(first.count('file_version')).toBe(2)
      await first.close()

      const next = setup(undefined, { dir })
      next.engine.start()
      await reaches(next.engine, brief.taskId, 'done')
      expect([next.count('file_version'), next.count('run'), next.count(`message where kind='opening'`)]).toEqual([2, 2, 2])
      await next.close()
    }
  })
})
