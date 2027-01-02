// The clock: when a schedule starts its task, when it does not, and what the owner sees and does.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LiveChange, ScheduleInfo, SchedulesAnswer } from '../src/api-types.ts'
import { openDatabase } from '../src/db/open.ts'
import { Store } from '../src/db/store.ts'
import { pauseAgent, removeAgent } from '../src/engine/agents.ts'
import { openEngine } from '../src/engine/engine.ts'
import { momentOf } from '../src/engine/limits.ts'
import { addSchedule, changeSchedule, fieldsOfSchedule, mustSchedule, removeSchedule, runNow, runSchedules, switchSchedule, type ScheduleFields } from '../src/engine/schedules.ts'
import { mayOpen } from '../src/plugins/web/addresses.ts'
import { schedulesOf } from '../src/views/schedules.ts'
import { openCompany, type CompanyOptions } from './support/company.ts'
import { closeFakes } from './support/fakes.ts'
import { CALL_COST, standIn, taskTitle, type Hook } from './support/model.ts'
import { fixed, GLM, ZAI } from './support/models.ts'
import { oldFolder } from './support/old.ts'
import { addAgent, peek, stateOf, tempDir, until } from './support/setup.ts'
import type { WorkerPlan } from './support/worker.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
  await closeFakes()
  vi.restoreAllMocks()
})

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
/** A moment in UTC, such as "2027-01-11 06:00". */
const utc = (text: string) => Date.parse(`${text.replace(' ', 'T')}:00Z`)
/** A Sunday. */
const NOW = utc('2027-01-10 12:00')
const ALL = [1, 2, 3, 4, 5, 6, 7]
const DONE = 'SCRIPT write:a.md hand_in'
const ASKS = 'SCRIPT ask write:a.md hand_in'
const LIMITS = { ms: 10 * MINUTE, micros: 500_000 }

/** The whole server with a stand-in model that follows the instructions, and a clock that the test sets. */
async function company({ before, at = NOW, ...options }: CompanyOptions & { before?: Hook; at?: number } = {}) {
  const time = { at }
  const model = standIn(before)
  const c = await openCompany({ now: () => time.at, ...options, engine: { modelFor: () => fixed(model), ...options.engine } })
  open.add(c)
  const { store, engine } = c
  const projectId = engine.createProject('News')
  engine.start()
  const quiet = () => until('nothing works', () => !store.get(`select 1 from run where state in ('queued','working')`))
  const fields = (more: Partial<ScheduleFields> = {}): ScheduleFields => ({ agentId: c.researcher, title: 'Daily', instructions: DONE, time: '06:00', days: ALL, timeZone: 'UTC', limits: LIMITS, ...more })
  const show = (id: string): ScheduleInfo => schedulesOf(engine, projectId).schedules.find(s => s.id === id)!
  return {
    ...c, time, model, projectId, quiet, fields, show,
    /** A new schedule, switched on. */
    plan: (more: Partial<ScheduleFields> = {}, on = true) => store.write(() => {
      const id = addSchedule(store, projectId, fields(more))
      if (on) switchSchedule(store, id, true)
      return id
    }),
    change: (id: string, more: Partial<ScheduleFields>) => store.write(() => { const s = mustSchedule(store, id); changeSchedule(store, id, s.version, { ...fieldsOfSchedule(s), ...more }) }),
    turn: (id: string, on: boolean) => store.write(() => switchSchedule(store, id, on)),
    now: (id: string) => store.write(() => runNow(store, id)),
    /** The check of this moment, and then all work. */
    async check(when: string | number) {
      time.at = typeof when === 'string' ? utc(when) : when
      engine.check()
      await quiet()
    },
    days: (id: string) => show(id).runs.map(r => [r.day, r.result]).reverse(),
    tasks: () => store.get<{ n: number }>('select count(*) n from task')!.n,
  }
}

describe('the moment of a time', () => {
  it.each([
    ['2027-01-11', '06:00', 'Asia/Jakarta', '2027-01-10 23:00'], ['2027-01-11', '00:00', 'Pacific/Kiritimati', '2027-01-10 10:00'], ['2027-01-11', '23:59', 'Pacific/Pago_Pago', '2027-01-12 10:59'],
    // Berlin, 28 March: 02:00 to 02:59 do not exist. 31 October: they come twice.
    ['2027-03-28', '01:59', 'Europe/Berlin', '2027-03-28 00:59'], ['2027-03-28', '02:00', 'Europe/Berlin', '2027-03-28 01:00'], ['2027-03-28', '02:30', 'Europe/Berlin', '2027-03-28 01:00'], ['2027-03-28', '02:59', 'Europe/Berlin', '2027-03-28 01:00'],
    ['2027-03-28', '03:00', 'Europe/Berlin', '2027-03-28 01:00'], ['2027-03-28', '06:00', 'Europe/Berlin', '2027-03-28 04:00'], ['2027-03-27', '06:00', 'Europe/Berlin', '2027-03-27 05:00'], ['2027-03-29', '01:00', 'Europe/Berlin', '2027-03-28 23:00'],
    ['2027-10-31', '01:59', 'Europe/Berlin', '2027-10-30 23:59'], ['2027-10-31', '02:00', 'Europe/Berlin', '2027-10-31 00:00'], ['2027-10-31', '02:30', 'Europe/Berlin', '2027-10-31 00:30'], ['2027-10-31', '03:00', 'Europe/Berlin', '2027-10-31 02:00'], ['2027-10-31', '06:00', 'Europe/Berlin', '2027-10-31 05:00'],
    // Here the clock changes at midnight itself: the day began at 01:00, or 23:00 came twice on the day before.
    ['2018-11-04', '00:00', 'America/Sao_Paulo', '2018-11-04 03:00'], ['2018-11-04', '00:30', 'America/Sao_Paulo', '2018-11-04 03:00'], ['2018-11-04', '01:00', 'America/Sao_Paulo', '2018-11-04 03:00'], ['2018-02-17', '23:30', 'America/Sao_Paulo', '2018-02-18 01:30'], ['2018-02-18', '00:00', 'America/Sao_Paulo', '2018-02-18 03:00'],
    // And here the last hour of the day does not exist.
    ['2027-03-27', '23:30', 'America/Nuuk', '2027-03-28 01:00'], ['2027-04-04', '01:45', 'Australia/Lord_Howe', '2027-04-03 14:45'], ['2027-10-03', '02:15', 'Australia/Lord_Howe', '2027-10-02 15:30'],
  ])('%s %s in %s is %s UTC', (day, time, zone, expected) => {
    expect(new Date(momentOf(day, time, zone)).toISOString().slice(0, 16).replace('T', ' ')).toBe(expected)
  })
})

describe('when it starts', () => {
  it('is its minute and not before, once however often it is checked, with the planned and the real time', async () => {
    const c = await company()
    const id = c.plan({ timeZone: 'Asia/Jakarta' })
    expect(c.show(id)).toMatchObject({ on: true, nextAt: utc('2027-01-10 23:00'), runs: [] })
    await c.check('2027-01-10 22:59')
    expect(c.tasks()).toBe(0)
    for (const when of ['2027-01-10 23:00', '2027-01-10 23:00', '2027-01-10 23:01', '2027-01-11 16:59']) await c.check(when)
    expect(c.show(id).runs).toEqual([{ day: '2027-01-11', plannedAt: utc('2027-01-10 23:00'), startedAt: utc('2027-01-10 23:00'), result: 'done', reason: null, task: { taskId: expect.any(String), threadId: expect.any(String), state: 'done', runningSince: null, used: { ms: 0, tokens: 30, costMicros: 2 * CALL_COST, measured: 'all' } } }])
    expect(c.show(id).nextAt).toBe(utc('2027-01-11 23:00'))
    expect(c.store.all('select title, instructions from task')).toEqual([{ title: 'Daily', instructions: DONE }])
    await c.check('2027-01-11 23:00')
    expect(c.days(id)).toEqual([['2027-01-11', 'done'], ['2027-01-12', 'done']])
  })

  it('is only on its days, through a whole week', async () => {
    const c = await company()
    const id = c.plan({ days: [1, 3, 7] })
    const next: (number | null)[] = []
    for (let day = 1; day <= 8; day++) {
      next.push(c.show(id).nextAt)
      for (const hour of [5, 6, 20]) await c.check(utc('2027-01-10 00:00') + day * DAY + hour * HOUR)
    }
    expect(c.days(id).map(([day]) => day)).toEqual(['2027-01-11', '2027-01-13', '2027-01-17', '2027-01-18'])
    expect(next.map(at => new Date(at!).getUTCDate())).toEqual([11, 13, 13, 17, 17, 17, 17, 18])
  })

  it('is the next day after it was switched on too late, and a new one is off', async () => {
    const c = await company({ at: utc('2027-01-11 05:00') })
    const id = c.plan({}, false)
    expect(c.show(id)).toMatchObject({ on: false, paused: null, nextAt: null })
    await c.check('2027-01-11 06:30')
    c.time.at = utc('2027-01-11 10:00')
    c.turn(id, true)
    expect(c.show(id).nextAt).toBe(utc('2027-01-12 06:00'))
    await c.check('2027-01-11 10:01')
    expect(c.tasks()).toBe(0)
    // At exactly its minute it is too late as well.
    const other = c.plan({ time: '10:01' })
    await c.check('2027-01-11 10:02')
    expect(c.show(other).runs).toEqual([])
    await c.check('2027-01-12 06:00')
    expect(c.days(id)).toEqual([['2027-01-12', 'done']])
    c.turn(id, false)
    await c.check('2027-01-13 06:00')
    expect(c.days(id)).toHaveLength(1)
  })

  it('follows a new time, before and after the run of today', async () => {
    const c = await company()
    const id = c.plan()
    c.time.at = utc('2027-01-11 05:00')
    c.change(id, { time: '04:00' })
    await c.check('2027-01-11 05:01')
    expect(c.tasks()).toBe(0)
    c.change(id, { time: '07:00' })
    await c.check('2027-01-11 06:59')
    expect(c.tasks()).toBe(0)
    await c.check('2027-01-11 07:00')
    // Today is used up, so a later time counts from tomorrow on.
    c.change(id, { time: '09:00' })
    await c.check('2027-01-11 09:00')
    expect(c.days(id)).toEqual([['2027-01-11', 'done']])
    expect(c.show(id).nextAt).toBe(utc('2027-01-12 09:00'))
    // Another title moves nothing, also when it is changed after the time.
    c.time.at = utc('2027-01-12 09:30')
    c.change(id, { title: 'Renamed' })
    await c.check('2027-01-12 09:31')
    expect(c.days(id)).toHaveLength(2)
    c.time.at = utc('2027-01-13 10:00')
    c.change(id, { days: [3] })
    await c.check('2027-01-13 10:01')
    expect(c.days(id)).toHaveLength(2)
  })

  it('follows a new zone, and a day is never used twice', async () => {
    const c = await company()
    const id = c.plan({ timeZone: 'Asia/Jakarta' })
    await c.check('2027-01-10 23:00')
    expect(c.days(id)).toEqual([['2027-01-11', 'done']])
    // In Los Angeles it is still the 10th, 15:00. The 11th is used up there too.
    c.change(id, { timeZone: 'America/Los_Angeles' })
    expect(c.show(id).nextAt).toBe(utc('2027-01-12 14:00'))
    await c.check('2027-01-11 14:00')
    expect(c.days(id)).toHaveLength(1)
    await c.check('2027-01-12 14:00')
    expect(c.days(id)).toHaveLength(2)
    c.change(id, { timeZone: 'UTC', time: '15:00' })
    await c.check('2027-01-13 15:00')
    expect(c.days(id).map(([day]) => day)).toEqual(['2027-01-11', '2027-01-12', '2027-01-13'])
  })

  it('is late on the same day, and never on a day after it', async () => {
    const c = await company()
    const id = c.plan()
    await c.check('2027-01-11 23:59')
    expect(c.show(id).runs[0]).toMatchObject({ day: '2027-01-11', plannedAt: utc('2027-01-11 06:00'), startedAt: utc('2027-01-11 23:59') })
    // A Mac that slept for three days and woke before the time.
    await c.check('2027-01-15 05:00')
    expect(c.days(id)).toHaveLength(1)
    await c.check('2027-01-15 08:00')
    // Asleep from before the time until after midnight.
    await c.check('2027-01-16 05:59')
    await c.check('2027-01-17 00:01')
    expect(c.days(id).map(([day]) => day)).toEqual(['2027-01-11', '2027-01-15'])
  })

  it('is once when the engine starts, after days without it', async () => {
    const c = await company()
    const id = c.plan()
    await c.close()
    const time = { at: utc('2027-01-14 09:00') }
    const again = await openCompany({ dir: c.dir, saveKeys: false, account: false, now: () => time.at, engine: { modelFor: () => fixed(standIn()) } })
    open.add(again)
    again.engine.start()
    await until('it is done', () => again.store.get(`select 1 from task where state='done'`) !== undefined)
    expect(again.store.all('select day, planned_at, at from schedule_run where schedule_id=?', id)).toEqual([{ day: '2027-01-14', planned_at: utc('2027-01-14 06:00'), at: time.at }])
  })

  it.each([
    ['2027-03-27', 'in the gap', '02:30', '2027-03-28 01:00'], ['2027-03-27', 'after the gap', '06:00', '2027-03-28 04:00'], ['2027-10-30', 'that comes twice', '02:30', '2027-10-31 00:30'], ['2027-10-30', 'after the second time', '06:00', '2027-10-31 05:00'],
  ])('is once on the day of a clock change (%s, a time %s)', async (from, _name, at, expected) => {
    const c = await company({ at: utc(`${from} 12:00`) })
    const id = c.plan({ time: at, timeZone: 'Europe/Berlin' })
    const end = utc(expected) + 20 * HOUR
    for (let t = utc(expected) - 3 * HOUR; t < end; t += 30 * MINUTE) await c.check(t)
    expect(c.show(id).runs.map(r => [r.plannedAt, r.startedAt])).toEqual([[utc(expected), utc(expected)]])
  })

  it('is at midnight when the last hour of the day does not exist, and still once for each day', async () => {
    const c = await company({ at: utc('2027-03-27 12:00') })
    const id = c.plan({ time: '23:30', timeZone: 'America/Nuuk' })
    expect(c.show(id).nextAt).toBe(utc('2027-03-28 01:00'))
    for (const when of ['2027-03-28 00:59', '2027-03-28 01:00', '2027-03-28 01:30', '2027-03-29 00:29', '2027-03-29 00:30', '2027-03-29 00:45']) await c.check(when)
    expect(c.show(id).runs.map(r => [r.day, r.startedAt]).reverse()).toEqual([['2027-03-27', utc('2027-03-28 01:00')], ['2027-03-28', utc('2027-03-29 00:30')]])
  })
})

describe('a kill and two checks', () => {
  const WORKER = fileURLToPath(new URL('./support/worker.ts', import.meta.url))
  async function worker(dir: string, plan: WorkerPlan = {}) {
    const child = spawn(process.execPath, [WORKER, dir, JSON.stringify({ now: utc('2027-01-11 06:00'), ...plan })], { stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    for (const out of [child.stdout, child.stderr]) out.on('data', d => { output += d })
    const [code, signal] = await once(child, 'close') as [number | null, string | null]
    return { code, signal, output }
  }
  async function seed() {
    const dir = tempDir()
    const engine = openEngine({ dataDir: dir, modelFor: () => fixed(standIn()), now: () => NOW })
    const agentId = addAgent(engine)
    const projectId = engine.createProject('News')
    engine.store.write(() => switchSchedule(engine.store, addSchedule(engine.store, projectId, { agentId, title: 'Daily', instructions: DONE, time: '06:00', days: ALL, timeZone: 'UTC', limits: LIMITS }), true))
    await engine.close()
    return dir
  }
  const saved = (dir: string) => {
    const db = peek(dir)
    try { return db.all('select r.day, t.state from schedule_run r left join task t on t.id=r.task_id').concat(db.one('select count(*) from task')) } finally { db.close() }
  }
  const ONE = [{ day: '2027-01-11', state: 'done' }, 1]

  const AFTER = [{ day: '2027-01-11', state: 'queued' }, 1]
  // The first transaction puts the runs of a lost process back. The second one starts the day, with four events.
  it.each<[string, NonNullable<WorkerPlan['kill']>, unknown[]]>([
    ['before it', { write: true, nth: 2 }, [0]], ...[1, 2, 3, 4].map((nth): [string, NonNullable<WorkerPlan['kill']>, unknown[]] => [`inside it, at event ${nth}`, { inside: true, nth }, [0]]),
    ['right after it', { event: 'task.created' }, AFTER], ['after all its events', { event: 'schedule.run' }, AFTER],
  ])('gives one task when killed %s', async (_name, kill, then) => {
    const dir = await seed()
    const cut = await worker(dir, { kill })
    expect(cut.signal, cut.output).toBe('SIGKILL')
    expect(saved(dir)).toEqual(then)
    for (let i = 0; i < 2; i++) {
      const rest = await worker(dir)
      expect(rest.code, rest.output).toBe(0)
      expect(saved(dir)).toEqual(ONE)
    }
  })

  it('gives one task when another check comes between reading and saving', async () => {
    const dir = await seed()
    const at = utc('2027-01-11 06:00')
    const [a, b] = [0, 1].map(() => new Store(openDatabase(join(dir, 'corpo.db')), () => at)) as [Store, Store]
    const { write } = a
    a.write = (...args) => { runSchedules(b); return write.apply(a, args) as never }
    runSchedules(a)
    for (const s of [a, b]) s.db.close()
    expect(saved(dir)).toEqual([{ day: '2027-01-11', state: 'queued' }, 1])
  })
})

describe('a day without a task', () => {
  it('is left out while an earlier task is open, and the next one starts after it', async () => {
    const c = await company()
    const id = c.plan({ instructions: ASKS })
    await c.check('2027-01-11 06:00')
    await c.check('2027-01-12 06:00')
    expect(c.show(id).runs[0]).toEqual({ day: '2027-01-12', plannedAt: utc('2027-01-12 06:00'), startedAt: null, result: 'left out', reason: 'The task of an earlier run was still open.', task: null })
    expect(c.show(id).runs[1]).toMatchObject({ result: 'open', task: { state: 'needs_you' } })
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'Red')
    await c.quiet()
    // The day that was left out is not made up.
    await c.check('2027-01-12 07:00')
    await c.check('2027-01-13 06:00')
    expect(c.days(id)).toEqual([['2027-01-11', 'done'], ['2027-01-12', 'left out'], ['2027-01-13', 'open']])
  })

  it('has the reason when the agent is paused or gone', async () => {
    const c = await company()
    const agentId = c.engine.createAgent({ name: 'Editor', prompt: 'x', model: '', maxOutputTokens: 1000 })
    const id = c.plan({ agentId })
    c.store.write(() => pauseAgent(c.store, agentId, true))
    await c.check('2027-01-11 06:00')
    expect(c.show(id).agentPaused).toBe(true)
    c.store.write(() => pauseAgent(c.store, agentId, false))
    await c.check('2027-01-11 07:00')
    c.store.write(() => removeAgent(c.store, agentId))
    await c.check('2027-01-12 06:00')
    expect(c.show(id).runs.map(r => [r.day, r.result, r.reason, r.task])).toEqual([['2027-01-12', 'not started', 'Its agent was removed.', null], ['2027-01-11', 'not started', 'Editor is paused.', null]])
    expect(c.show(id)).toMatchObject({ agentId, agent: null, agentPaused: false })
    expect(c.tasks()).toBe(0)
    expect(() => c.now(id)).toThrow('Its agent was removed. So nothing was started.')
  })

  it('pauses the schedule after three in a row, also through a stopped task, until it is switched on again', async () => {
    const c = await company()
    const id = c.plan({ instructions: ASKS })
    await c.check('2027-01-11 06:00')
    c.engine.stopTask(c.show(id).runs[0]!.task!.taskId)
    c.store.write(() => pauseAgent(c.store, c.researcher, true))
    await c.check('2027-01-12 06:00')
    c.store.write(() => pauseAgent(c.store, c.researcher, false))
    // A try between them counts neither way, whatever its end. This one is still open on the next day.
    c.engine.stopTask(c.now(id).taskId)
    const { taskId } = c.now(id)
    await c.check('2027-01-12 06:01')
    expect(c.show(id)).toMatchObject({ on: true, paused: null })
    await c.check('2027-01-13 06:00')
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'Red')
    await c.quiet()
    expect(stateOf(c.engine, taskId)).toBe('done')
    await c.check('2027-01-13 06:01')
    expect(c.show(id)).toMatchObject({ on: false, nextAt: null, paused: { at: utc('2027-01-13 06:01'), why: '3 days in a row did not end well: 2027-01-11 stopped, 2027-01-12 not started, 2027-01-13 left out.' } })
    expect(c.store.all(`select project_id, data, person_id from event where type='schedule.paused'`)).toEqual([{ project_id: c.projectId, data: JSON.stringify({ schedule: id }), person_id: null }])
    await c.check('2027-01-14 06:00')
    expect(c.days(id).filter(([day]) => day)).toHaveLength(3)
    // The count starts anew: two more bad days are not enough.
    c.change(id, { title: 'Still paused' })
    expect(c.show(id).paused).not.toBeNull()
    c.turn(id, true)
    expect(c.show(id)).toMatchObject({ on: true, paused: null, nextAt: utc('2027-01-15 06:00') })
    for (const day of ['15', '16']) {
      await c.check(`2027-01-${day} 06:00`)
      c.engine.stopTask(c.show(id).runs[0]!.task!.taskId)
    }
    await c.check('2027-01-17 05:00')
    expect(c.show(id).on).toBe(true)
    await c.check('2027-01-17 06:00')
    c.engine.stopTask(c.show(id).runs[0]!.task!.taskId)
    await c.check('2027-01-17 06:01')
    expect(c.show(id).on).toBe(false)
  })

  it('does not count further after a day that ended well', async () => {
    const c = await company()
    const id = c.plan({ instructions: ASKS })
    for (let day = 11; day <= 17; day++) {
      await c.check(`2027-01-${day} 06:00`)
      const { taskId } = c.show(id).runs[0]!.task!
      if (day === 13) c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'Red')
      else if (day !== 16) c.engine.stopTask(taskId)
      await c.quiet()
      if (day === 16) break
    }
    await c.check('2027-01-16 07:00')
    expect(c.days(id).map(([, result]) => result)).toEqual(['stopped', 'stopped', 'done', 'stopped', 'stopped', 'open'])
    expect(c.show(id).on).toBe(true)
  })
})

describe('the task', () => {
  const limitsOf = (c: Awaited<ReturnType<typeof company>>, taskId: string) => c.store.get('select limit_ms ms, limit_tokens tokens, limit_micros micros from task where id=?', taskId)

  it('has the limits of the schedule, also with "more time", and the agent keeps its own for other work', async () => {
    // The first call needs more than the time of the schedule.
    let slow = true
    const c = await company({ before: messages => { if (slow && taskTitle(messages) === 'Daily') { slow = false; c.time.at += 11 * MINUTE } } })
    c.store.write(() => c.store.run('update agent set limit_ms=?, limit_tokens=?, limit_micros=? where id=?', 20 * MINUTE, 300_000, 900_000, c.researcher))
    const id = c.plan()
    await c.check('2027-01-11 06:00')
    const { taskId } = c.show(id).runs[0]!.task!
    expect(limitsOf(c, taskId)).toEqual({ ...LIMITS, tokens: 300_000 })
    const [question] = c.engine.openQuestions()
    expect(question).toMatchObject({ taskId, reason: 'time' })
    c.engine.answerQuestion(question!.id, 'more')
    expect(limitsOf(c, taskId)).toEqual({ ms: 20 * MINUTE, micros: 1_000_000, tokens: 600_000 })
    await c.quiet()
    expect(stateOf(c.engine, taskId)).toBe('done')
    expect(limitsOf(c, c.now(id).taskId)).toEqual({ ...LIMITS, tokens: 300_000 })
    expect(limitsOf(c, c.give(c.researcher, 'Other', DONE).taskId)).toEqual({ ms: 20 * MINUTE, tokens: 300_000, micros: 900_000 })
    await c.quiet()
  })

  it('brings no turn of the coordinator, and the owner can write in its thread', async () => {
    const c = await company()
    const id = c.plan({ instructions: ASKS })
    await c.check('2027-01-11 06:00')
    const { taskId, threadId } = c.show(id).runs[0]!.task!
    expect(c.engine.sendOwnerMessage(threadId, 'Shorter, please')).toBe('agent')
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'Red')
    await c.quiet()
    expect(stateOf(c.engine, taskId)).toBe('done')
    expect(c.store.get(`select count(*) n from message where kind='owner' and body like '%Shorter, please%'`)).toEqual({ n: 1 })
    await c.check('2027-01-12 06:00')
    c.engine.stopTask(c.show(id).runs[0]!.task!.taskId)
    await c.check('2027-01-12 07:00')
    expect(c.store.all('select agent_id, routing, request_id, opened_by from task')).toEqual(Array(2).fill({ agent_id: c.researcher, routing: 0, request_id: null, opened_by: null }))
    expect(c.store.all('select 1 from work_request')).toEqual([])
    expect(c.store.all(`select distinct person_id from event where type in ('schedule.run','task.created','run.queued')`)).toEqual([{ person_id: null }])
  })

  it('may open an address in the instructions, and none that only an agent wrote', async () => {
    const c = await company()
    const id = c.plan({ instructions: `Read https://feed.example/rss\n${ASKS}` })
    await c.check('2027-01-11 06:00')
    const { taskId } = c.show(id).runs[0]!.task!
    c.store.write(() => c.store.run(`update question set text='See https://agent.example/', choices='[{"id":"https://agent.example/","label":"Yes"}]' where task_id=?`, taskId))
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'https://agent.example/')
    await c.quiet()
    expect(['https://feed.example/rss', 'https://agent.example/', 'https://feed.example/other'].map(url => mayOpen(c.store, taskId, url))).toEqual([true, false, false])
  })

  it('is not touched by a change or a removal of its schedule', async () => {
    const c = await company()
    const id = c.plan({ instructions: ASKS })
    await c.check('2027-01-11 06:00')
    const { taskId } = c.show(id).runs[0]!.task!
    const before = c.store.get('select * from task where id=?', taskId)
    c.change(id, { title: 'New', instructions: 'New', limits: { ms: HOUR, micros: 900_000 } })
    c.store.write(() => removeSchedule(c.store, id))
    expect(c.store.get('select * from task where id=?', taskId)).toEqual(before)
    c.engine.answerQuestion(c.engine.openQuestions()[0]!.id, 'Red')
    await c.check('2027-01-12 06:00')
    expect([stateOf(c.engine, taskId), c.tasks()]).toEqual(['done', 1])
  })
})

describe('run now', () => {
  it('works while it is off, does not use up the day, and is refused while a run is open or the agent is paused', async () => {
    const c = await company()
    const id = c.plan({ instructions: ASKS }, false)
    const first = c.now(id)
    await c.quiet()
    expect(() => c.now(id)).toThrow('The last run is still open')
    expect(c.show(id).runs).toMatchObject([{ day: null, plannedAt: null, startedAt: NOW, result: 'open', task: first }])
    c.engine.stopTask(first.taskId)
    c.store.write(() => pauseAgent(c.store, c.researcher, true))
    expect(() => c.now(id)).toThrow('Researcher is paused')
    c.store.write(() => pauseAgent(c.store, c.researcher, false))
    c.change(id, { instructions: DONE })
    c.turn(id, true)
    c.time.at = utc('2027-01-11 05:00')
    c.now(id)
    await c.quiet()
    await c.check('2027-01-11 06:00')
    expect(c.days(id)).toEqual([[null, 'stopped'], [null, 'done'], ['2027-01-11', 'done']])
  })
})

describe('the forecast', () => {
  it('is the limit and the real average, times the runs of a month', async () => {
    const c = await company()
    c.engine.setLimits({ dayMicros: 7_000_000 })
    const id = c.plan()
    expect(c.show(id).forecast).toEqual({ runs: 30, highestMicros: 30 * LIMITS.micros, expectedMicros: null, dayLimitMicros: 7_000_000 })
    for (const [days, runs] of [[[1], 5], [[1, 4], 9], [[1, 2], 10], [[1, 7], 10], [[1, 2, 3, 4, 5], 22], [[1, 2, 3, 4, 5, 6], 26]] as const) {
      c.change(id, { days: [...days] })
      expect(c.show(id).forecast).toMatchObject({ runs, highestMicros: runs * LIMITS.micros })
    }
    c.change(id, { days: [1] })
    await c.check('2027-01-11 06:00')
    c.change(id, { instructions: ASKS })
    // Neither a stopped task nor one that is open counts.
    c.engine.stopTask(c.now(id).taskId)
    c.now(id)
    await c.quiet()
    expect(c.show(id).forecast.expectedMicros).toBe(5 * 2 * CALL_COST)
    c.engine.stopTask(c.show(id).runs[0]!.task!.taskId)
    // Ten newer ones with one call more push the first one out.
    c.change(id, { instructions: 'SCRIPT list write:a.md hand_in' })
    for (let i = 0; i < 9; i++) { c.time.at += MINUTE; c.now(id); await c.quiet() }
    expect(c.show(id).forecast.expectedMicros).toBe(Math.round(5 * (2 + 9 * 3) / 10 * CALL_COST))
    c.time.at += MINUTE
    c.now(id)
    await c.quiet()
    expect(c.show(id).forecast.expectedMicros).toBe(5 * 3 * CALL_COST)
    for (let i = 0; i < 2; i++) { c.time.at += MINUTE; c.now(id); await c.quiet() }
    // The list shows 14 of the 15.
    expect(c.show(id).runs.map(r => r.startedAt)).toEqual(Array.from({ length: 14 }, (_, i) => c.time.at - Math.min(i, 12) * MINUTE))
  })

  it('is not known when the model has no price', async () => {
    const model = standIn()
    const c = await company({ brain: { provider: ZAI, key: 'planted-key-123', model: { ...GLM, price: null } }, engine: { modelFor: () => fixed(model, null) } })
    const id = c.plan()
    await c.check('2027-01-11 06:00')
    expect(c.days(id)).toEqual([['2027-01-11', 'done']])
    expect(c.show(id).forecast).toMatchObject({ runs: 30, highestMicros: null, expectedMicros: null })
    // With a price later, that run still says nothing about the cost.
    c.store.write(() => c.models.changeModel(c.first().model, GLM))
    expect(c.show(id).forecast).toMatchObject({ highestMicros: 30 * LIMITS.micros, expectedMicros: null })
  })
})

it('a broken schedule stops neither the others nor the engine, and a failing database stops all', async () => {
  const halted: unknown[] = []
  const c = await company({ engine: { onHalt: e => halted.push(e) } })
  const [broken, good] = [c.plan(), c.plan({ title: 'Good' })]
  c.store.write(() => c.store.run(`update schedule set time_zone='Mars/Base' where id=?`, broken))
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  await c.check('2027-01-11 06:00')
  expect(log.mock.calls).toEqual([[`schedule ${broken} could not start: RangeError`]])
  expect([c.days(broken), c.days(good)]).toEqual([[], [['2027-01-11', 'done']]])
  expect(c.show(broken)).toMatchObject({ on: true, nextAt: null })
  await c.check('2027-01-12 06:00')
  expect(c.days(good)).toHaveLength(2)
  expect(halted).toEqual([])
  c.store.write(() => c.store.run('drop table schedule_run'))
  c.time.at += DAY
  c.engine.check()
  expect(halted).toHaveLength(1)
})

describe('the routes', () => {
  async function site() {
    const c = await company()
    const b = await c.owner()
    const url = `/api/projects/${c.projectId}/schedules`
    const post = (to: string, body: object = {}) => b.post(to, { requestId: randomUUID(), ...body })
    return { ...c, b, url, post, list: async () => ((await b.get(url)).json() as SchedulesAnswer).schedules }
  }

  it('make, change, switch, try and remove a schedule, each once, with an event and the person', async () => {
    const c = await site()
    const at = c.store.lastEventId()
    const requestId = randomUUID()
    const fields = c.fields({ days: [5, 1, 5] })
    const { scheduleId } = (await c.post(c.url, { ...fields, requestId })).json()
    expect((await c.post(c.url, { ...fields, requestId })).json().scheduleId).toBe(scheduleId)
    expect((await c.post(c.url, { ...fields, title: 'x', requestId })).json().error).toBe('request_id_used')
    expect(await c.list()).toEqual([{
      id: scheduleId, version: 1, ...fields, days: [1, 5], agent: { id: c.researcher, name: 'Researcher', model: 'glm-5.4' }, agentPaused: false, on: false, paused: null, createdAt: NOW, by: 'Olive Owner', nextAt: null,
      forecast: { runs: 9, highestMicros: 9 * LIMITS.micros, expectedMicros: null, dayLimitMicros: 5_000_000 }, runs: [],
    }])
    const one = `/api/schedules/${scheduleId}`
    const change = { ...fields, days: [1, 5], title: 'Other', basedOn: 1 }
    const again = randomUUID()
    for (let i = 0; i < 2; i++) expect((await c.post(one, { ...change, requestId: again })).json().version).toBe(2)
    // Somebody else still sees the first version.
    expect((await c.post(one, { ...change, title: 'Third' })).json().error).toBe('changed')
    // Nothing is different, so nothing is saved.
    expect((await c.post(one, { ...change, basedOn: 2 })).json().version).toBe(2)
    for (const on of [true, true, false]) expect((await c.post(`${one}/switch`, { on })).json()).toMatchObject({ on })
    const tried = randomUUID()
    const first = (await c.post(`${one}/run`, { requestId: tried })).json()
    await c.quiet()
    expect((await c.post(`${one}/run`, { requestId: tried })).json()).toEqual(first)
    expect((await c.list())[0]!.runs).toMatchObject([{ day: null, result: 'done', task: { taskId: first.taskId, threadId: first.threadId } }])
    expect((await c.post(`${one}/remove`)).json()).toMatchObject({ removed: true })
    expect(await c.list()).toEqual([])
    expect((await c.b.get(`/api/threads/${first.threadId}`)).statusCode).toBe(200)
    const events = c.store.all<{ type: string; project_id: string; person_id: string; data: string }>(`select type, project_id, person_id, data from event where id>? and type like 'schedule.%' order by id`, at)
    expect(events.map(e => e.type)).toEqual(['schedule.added', 'schedule.changed', 'schedule.switched', 'schedule.switched', 'schedule.run', 'schedule.removed'])
    for (const e of events) expect([e.project_id, e.person_id, (JSON.parse(e.data) as { schedule: string }).schedule]).toEqual([c.projectId, 'owner', scheduleId])
  })

  it('refuse wrong input, unknown ids, and agents that cannot have one', async () => {
    const c = await site()
    const { scheduleId } = (await c.post(c.url, c.fields())).json()
    const one = `/api/schedules/${scheduleId}`
    const wrong: object[] = [
      { title: '' }, { title: 'x'.repeat(121) }, { title: 'a\nb' }, { instructions: ' ' }, { instructions: 'x'.repeat(4001) }, ...['24:00', '6:00', '06:60', '06:00:00', ''].map(time => ({ time })),
      ...[[], [0], [8], [1.5], ['1'], null].map(days => ({ days })), { timeZone: 'Mars/Base' }, { timeZone: '' }, { limits: { ms: 1, micros: 500_000 } }, { limits: { ms: 600_000, micros: 1 } }, { limits: { ms: 600_000 } }, { limits: { ms: 600_000, micros: null } },
      { agentId: c.coordinator }, { agentId: c.designer },
    ]
    for (const more of wrong) {
      for (const [to, basedOn] of [[c.url, {}], [one, { basedOn: 1 }]] as const) {
        const res = await c.post(to, { ...c.fields(), ...basedOn, ...more })
        expect([res.statusCode, res.json().error], `${to} ${JSON.stringify(more).slice(0, 80)}`).toEqual([400, 'bad_input'])
      }
    }
    for (const more of [{ title: 'x'.repeat(120) }, { instructions: 'x'.repeat(4000) }, { time: '23:59' }]) expect((await c.post(c.url, { ...c.fields(), ...more })).statusCode).toBe(200)
    expect((await c.post(c.url, c.fields({ agentId: 'none' }))).statusCode).toBe(404)
    expect((await c.post(`${one}/switch`)).statusCode).toBe(400)
    expect((await c.post(one, c.fields())).statusCode).toBe(400)
    expect((await c.b.get('/api/projects/none/schedules')).statusCode).toBe(404)
    await c.post(`${one}/remove`)
    for (const id of ['none', scheduleId]) {
      for (const [path, body] of [['', { ...c.fields(), basedOn: 1 }], ['/switch', { on: true }], ['/run', {}], ['/remove', {}]] as const) expect((await c.post(`/api/schedules/${id}${path}`, body)).statusCode, path).toBe(404)
    }
    expect((await c.post('/api/projects/none/schedules', c.fields())).statusCode).toBe(404)
    // A try that cannot start says why.
    const asks = (await c.post(c.url, c.fields({ instructions: ASKS }))).json().scheduleId as string
    await c.post(`/api/schedules/${asks}/run`)
    const second = await c.post(`/api/schedules/${asks}/run`)
    expect([second.statusCode, second.json().error]).toEqual([409, 'in_use'])
  })

  it('tell an open page of every change, also of its tasks, its agent and the limits', async () => {
    const c = await site()
    const changes: LiveChange[] = []
    const out = { writeHead() {}, on() {}, end() {}, destroy() {}, writableLength: 0, write: (text: string) => { const data = /^event: change\ndata: (.*)$/m.exec(text)?.[1]; if (data) changes.push(JSON.parse(data) as LiveChange) } }
    const { sessionId } = (await c.b.get('/api/me')).json() as { sessionId: string }
    c.app.live.open(sessionId, out as never, {}, undefined)
    c.give(c.researcher, 'Other', DONE, c.projectId)
    await c.quiet()
    expect(changes.filter(x => x.changed.includes(c.url))).toEqual([])
    const id = c.plan()
    await c.check('2027-01-11 06:00')
    c.store.write(() => pauseAgent(c.store, c.researcher, true))
    c.engine.setLimits({ dayMicros: 9_000_000 })
    c.store.write(() => removeSchedule(c.store, id))
    const told = new Set(changes.filter(x => x.changed.includes(c.url)).map(x => x.type))
    expect([...told].sort()).toEqual(['agent.paused', 'limits.changed', 'message.saved', 'run.claimed', 'run.queued', 'schedule.added', 'schedule.removed', 'schedule.run', 'schedule.switched', 'spend.reserved', 'spend.settled', 'task.created', 'task.state'])
  })
})

it('a folder of layout 12 gets the tables, and its open tasks go on', async () => {
  const { dataDir } = oldFolder({ layout: 12 })
  const before = peek(dataDir)
  const tables = before.all<{ name: string }>(`select name from sqlite_master where type='table' and name not like 'sqlite_%'`).map(t => t.name)
  const dump = (db: typeof before) => tables.map(t => [t, db.all(`select * from ${t}`)] as const)
  const old = dump(before)
  expect(before.one('pragma user_version')).toBe(12)
  before.close()
  // Only the upgrade, twice.
  for (let i = 0; i < 2; i++) openDatabase(join(dataDir, 'corpo.db')).close()
  const after = peek(dataDir)
  expect([after.one('pragma user_version'), after.one('pragma integrity_check'), after.all('pragma foreign_key_check')]).toEqual([15, 'ok', []])
  expect(dump(after)).toEqual(old)
  expect([after.all('select * from schedule'), after.all('select * from schedule_run')]).toEqual([[], []])
  after.close()
  // Neither task has a script, so each writes a file first.
  const model = standIn(messages => messages.some(m => m.content?.startsWith('Saved')) ? undefined : { message: { role: 'assistant', content: null, tool_calls: [{ id: 'w', type: 'function', function: { name: 'write_file', arguments: '{"path":"a.md","content":"x"}' } }] } })
  const c = await openCompany({ dir: dataDir, saveKeys: false, engine: { modelFor: () => fixed(model) } })
  open.add(c)
  c.engine.start()
  await until('the old work is done', () => stateOf(c.engine, 't') === 'done')
  c.engine.answerQuestion(c.engine.openQuestions().find(q => q.taskId === 't2')!.id, 'Red')
  await until('the other one too', () => stateOf(c.engine, 't2') === 'done')
  expect(((await (await c.owner()).get('/api/projects/p/schedules')).json() as SchedulesAnswer).schedules).toEqual([])
})
