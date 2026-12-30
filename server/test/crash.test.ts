// Real server processes on a real database file, killed with SIGKILL.
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ProviderMessage } from '@mainactordev/steward'
import { afterEach, describe, expect, it } from 'vitest'
import { openEngine } from '../src/engine/engine.ts'
import { fixed } from './support/models.ts'
import { CALL_COST, checkHistory, PRICE, standIn } from './support/model.ts'
import { peek, seedChain, tempDir } from './support/setup.ts'
import type { WorkerPlan } from './support/worker.ts'

const WORKER = fileURLToPath(new URL('./support/worker.ts', import.meta.url))
const children = new Set<ChildProcess>()
afterEach(() => { for (const c of children) c.kill('SIGKILL') })

function start(dir: string, plan: WorkerPlan = {}) {
  const child = spawn(process.execPath, [WORKER, dir, JSON.stringify(plan)], { stdio: ['pipe', 'pipe', 'pipe'] })
  children.add(child)
  let output = ''
  child.stdout.on('data', d => { output += d })
  child.stderr.on('data', d => { output += d })
  const exit = once(child, 'close').then(([code, signal]) => {
    children.delete(child)
    return { code: code as number | null, signal: signal as string | null, output }
  })
  return { child, exit, ready: () => output.includes('ready') }
}

async function killed(dir: string, plan: WorkerPlan): Promise<void> {
  const end = await start(dir, plan).exit
  expect(end.signal, `the kill point was not reached: ${end.output}`).toBe('SIGKILL')
}

async function finishes(dir: string, plan: WorkerPlan = {}): Promise<void> {
  const end = await start(dir, plan).exit
  expect(end.code, end.output).toBe(0)
}

function seed(first?: string, second?: string) {
  const dir = tempDir()
  const engine = openEngine({ dataDir: dir, modelFor: () => fixed(standIn()) })
  const tasks = seedChain(engine, first, second)
  return { dir, tasks, closed: engine.close() }
}

async function read<T>(dir: string, fn: (db: ReturnType<typeof peek>) => T): Promise<T> {
  const db = peek(dir)
  try { return fn(db) } finally { db.close() }
}

/** The state that every crash must lead to. */
async function expectFinished(dir: string, expected = { versions: 2, runs: 2 }): Promise<void> {
  await read(dir, db => {
    expect(db.all('select title, state from task order by rowid')).toEqual([{ title: 'compare', state: 'done' }, { title: 'brief', state: 'done' }])
    expect(db.one('select count(*) from file_version')).toBe(expected.versions)
    expect(db.one('select count(*) from run')).toBe(expected.runs)
    expect(db.one(`select count(*) from run where state in ('queued','working')`)).toBe(0)
    expect(db.one(`select count(*) from spend where state='open'`)).toBe(0)
    // The brief got exactly the version the comparison made.
    expect(db.all(`select f.path, v.version from task_input i join file_version v on v.id=i.file_version_id join file f on f.id=v.file_id`))
      .toEqual([{ path: 'docs/comparison.md', version: 1 }])
    // Nothing was repaired by the minute check: the restart alone was enough.
    expect(db.one(`select count(*) from event where type like 'check.%'`)).toBe(0)
    for (const { id } of db.all<{ id: string }>('select id from task')) {
      const rows = db.all<{ seq: number; kind: string; body: string }>('select seq, kind, body from message where task_id=? order by seq', id)
      expect(rows.map(r => r.seq)).toEqual(rows.map((_, i) => i + 1))
      expect(rows.filter(r => r.kind === 'opening')).toHaveLength(1)
      checkHistory([{ role: 'system', content: 'x' }, ...rows.map(r => JSON.parse(r.body) as ProviderMessage)])
    }
  })
}

const KILL_POINTS: [string, NonNullable<WorkerPlan['kill']>][] = [
  ['during the model call', { model: true, task: 'compare' }],
  ['before a tool runs', { event: 'message.saved', data: { kind: 'model' }, task: 'compare' }],
  ['after its effect', { event: 'effect.saved', task: 'compare' }],
  ['after the hand-in commit', { event: 'task.state', data: { to: 'done' }, task: 'compare' }],
  ['next run claimed', { event: 'run.claimed', task: 'brief' }],
  ["next run's model call", { model: true, task: 'brief' }],
]

describe('a killed server', () => {
  it('finishes the chain without a crash', async () => {
    const { dir, closed } = seed()
    await closed
    await finishes(dir)
    await expectFinished(dir)
    // compare: write, hand in. brief: read, write, hand in. Five calls at 20 micro-dollars.
    await read(dir, db => expect(db.one('select sum(micros) from spend')).toBe(5 * CALL_COST))
  })

  it.each(KILL_POINTS)('kill point: %s', async (_name, kill) => {
    const { dir, closed } = seed()
    await closed
    await killed(dir, { kill })
    await finishes(dir)
    await expectFinished(dir)
  })

  it('saves the hand-in and the next run together', async () => {
    const { dir, tasks, closed } = seed()
    await closed
    await killed(dir, { kill: { event: 'task.state', data: { to: 'done' }, task: 'compare' } })
    await read(dir, db => {
      expect(db.one<string>('select state from task where id=?', tasks.brief.taskId)).toBe('queued')
      expect(db.one('select count(*) from run where task_id=?', tasks.brief.taskId)).toBe(1)
      expect(db.one('select count(*) from task_input where task_id=? and file_version_id is not null', tasks.brief.taskId)).toBe(1)
    })
  })

  it('finishes after a kill at every single event', async () => {
    const whole = seed()
    await whole.closed
    const before = await read(whole.dir, db => db.one('select count(*) from event'))
    await finishes(whole.dir)
    const events = await read(whole.dir, db => db.one('select count(*) from event')) - before
    expect(events).toBeGreaterThan(30)
    for (let nth = 1; nth <= events; nth += 4) {
      await Promise.all([0, 1, 2, 3].filter(i => nth + i <= events).map(async i => {
        const { dir, closed } = seed()
        await closed
        await killed(dir, { kill: { nth: nth + i } })
        await finishes(dir)
        await expectFinished(dir)
      }))
    }
  })

  it('keeps a history that a model accepts after two kills in one run', async () => {
    const { dir, closed } = seed()
    await closed
    await killed(dir, { kill: { event: 'message.saved', data: { kind: 'model' }, task: 'compare' } })
    await killed(dir, { kill: { event: 'effect.saved', task: 'compare' } })
    await finishes(dir)
    await expectFinished(dir)
    await read(dir, db => {
      const kinds = db.all<{ kind: string }>(`select kind from message where task_id=(select id from task where title='compare') order by seq`).map(r => r.kind)
      expect(kinds).toEqual(['opening', 'model', 'repair', 'continue', 'model', 'repair', 'continue', 'model', 'repair'])
    })
  })

  it('does not double the opening after two kills in the first model call', async () => {
    const { dir, closed } = seed()
    await closed
    for (let i = 0; i < 2; i++) await killed(dir, { kill: { model: true, task: 'compare' } })
    await finishes(dir)
    await expectFinished(dir)
    await read(dir, db => {
      const kinds = db.all<{ kind: string }>(`select kind from message where task_id=(select id from task where title='compare') order by seq`).map(r => r.kind)
      expect(kinds).toEqual(['opening', 'model', 'tool', 'model', 'repair'])
    })
  })

  it('counts the reservation of a cut model call as spent', async () => {
    const { dir, closed } = seed()
    await closed
    await killed(dir, { kill: { model: true, task: 'compare' } })
    const cut = await read(dir, db => db.all<{ state: string; micros: number; reserved_micros: number }>('select state, micros, reserved_micros from spend'))
    expect(cut).toHaveLength(1)
    expect(cut[0]!.state).toBe('open')
    // 1000 tokens of answer at 2 micro-dollars, plus the request at 1 micro-dollar a byte.
    expect(cut[0]!.micros).toBeGreaterThan(2000)
    await finishes(dir)
    await read(dir, db => {
      expect(db.all('select state, micros from spend where id=1')).toEqual([{ state: 'kept', micros: cut[0]!.reserved_micros }])
      expect(db.one('select sum(micros) from spend')).toBe(cut[0]!.reserved_micros + 5 * CALL_COST)
    })
  })

  it('keeps a question open, takes the answer once and goes on', async () => {
    const { dir, closed } = seed('ask write:docs/comparison.md hand_in')
    await closed
    await killed(dir, { kill: { event: 'question.asked' } })
    await finishes(dir)
    await read(dir, db => {
      expect(db.one('select count(*) from question where closed_at is null')).toBe(1)
      expect(db.one<string>(`select state from task where title='compare'`)).toBe('needs_you')
    })
    // The answer is saved, and the server dies before the next run is claimed.
    await killed(dir, { answer: 'Blue', kill: { event: 'question.answered' } })
    await read(dir, db => {
      expect(db.one<string>('select answer from question')).toBe('Blue')
      expect(db.one(`select count(*) from run where state='queued'`)).toBe(1)
    })
    await finishes(dir)
    // One run more than usual: the question ended the first one.
    await expectFinished(dir, { versions: 2, runs: 3 })
    await read(dir, db => expect(db.one(`select count(*) from message where body like '%The owner answered your question: Blue%'`)).toBe(1))
  })

  it.each([
    ['before it is delivered', { event: 'post.created' }],
    ['right after it is delivered', { event: 'post.delivered' }],
  ])("delivers the owner's message exactly once when killed %s", async (_name, kill) => {
    const { dir, closed } = seed()
    await closed
    await killed(dir, { say: 'Use fewer words', kill })
    await finishes(dir)
    await expectFinished(dir)
    await read(dir, db => {
      expect(db.one(`select count(*) from message where kind='owner' and body like '%Use fewer words%'`)).toBe(1)
      expect(db.one('select count(*) from post where author=\'owner\' and delivered_seq is null')).toBe(0)
    })
  })

  it('asks the owner after three starts without a new step', async () => {
    const { dir, closed } = seed()
    await closed
    for (let i = 0; i < 3; i++) await killed(dir, { kill: { model: true, task: 'compare' } })
    await finishes(dir)
    await read(dir, db => {
      expect(db.one<string>(`select state from task where title='compare'`)).toBe('needs_you')
      expect(db.one<string>('select reason from question')).toBe('no_progress')
      expect(db.one<string>('select text from question')).toContain('started 3 times in a row')
      // The fourth start did not call the model.
      expect(db.one('select count(*) from spend')).toBe(3)
    })
    await finishes(dir, { answer: 'more' })
    await expectFinished(dir, { versions: 2, runs: 3 })
  })
})

describe('two servers on one database', () => {
  // Several rounds: at first both servers sometimes refused, because each blocked the other half way.
  it.each([1, 2, 3, 4, 5, 6])('lets one work and refuses the other, round %i', async () => {
    const { dir, closed } = seed()
    await closed
    const both = [start(dir, { hold: true }), start(dir, { hold: true })]
    const refused = await Promise.race(both.map(async (s, i) => ({ i, end: await s.exit })))
    expect(refused.end.code, refused.end.output).toBe(3)
    const winner = both[1 - refused.i]!
    winner.child.stdin.end()
    expect((await winner.exit).code).toBe(0)
    await expectFinished(dir)
  })

  it('is not blocked by the lock of a killed server', async () => {
    const { dir, closed } = seed()
    await closed
    const first = start(dir, { hold: true, kill: { event: 'run.claimed', task: 'brief' } })
    expect((await first.exit).signal).toBe('SIGKILL')
    expect(existsSync(join(dir, 'corpo.db.lock'))).toBe(true)
    await finishes(dir)
    await expectFinished(dir)
    expect(readdirSync(join(dir, 'files'))).toHaveLength(2)
  })
})
