// Home and "Needs you": one answer over all projects.
import { afterEach, describe, expect, it } from 'vitest'
import type { HomeAnswer, HomeWeek, LiveChange, Measured, QuestionsAnswer, TaskState } from '../src/api-types.ts'
import { newId } from '../src/db/store.ts'
import { pauseAgent, removeAgent } from '../src/engine/agents.ts'
import { startRest } from '../src/engine/backup.ts'
import { addAllowance, dayOf, sameTimeOn } from '../src/engine/limits.ts'
import { addSchedule, removeSchedule, runNow, switchSchedule } from '../src/engine/schedules.ts'
import { pages } from '../src/views/pages.ts'
import { openCompany, type CompanyOptions } from './support/company.ts'
import { standIn } from './support/model.ts'
import { fixed, GLM, PLAIN, ZAI } from './support/models.ts'
import { until } from './support/setup.ts'
import { browser } from './support/web.ts'

const open = new Set<{ close(): unknown }>()
afterEach(async () => {
  for (const c of open) await c.close()
  open.clear()
})

const DAY = 24 * 60 * 60_000
const DONE = 'SCRIPT write:b.md write:a.md hand_in'
const ASKS = 'SCRIPT ask write:a.md hand_in'

async function company() {
  // A Sunday, 12:00 UTC.
  const time = { at: Date.parse('2027-01-10T12:00:00Z') }
  const c = await openCompany({ now: () => time.at, engine: { modelFor: () => fixed(standIn()) } })
  open.add(c)
  c.engine.start()
  const b = await c.owner()
  const { store } = c
  const quiet = () => until('nothing works', () => !store.get(`select 1 from run where state in ('queued','working')`))
  return {
    ...c, time, b, quiet,
    home: async () => (await b.get('/api/home')).json() as HomeAnswer,
    needs: async () => (await b.get('/api/questions')).json() as QuestionsAnswer,
    plan: (projectId: string, title: string, instructions: string) => store.write(() => {
      const id = addSchedule(store, projectId, { agentId: c.researcher, title, instructions, time: '06:00', days: [1, 2, 3, 4, 5, 6, 7], timeZone: 'UTC', limits: { ms: 600_000, micros: 500_000 } })
      switchSchedule(store, id, true)
      return id
    }),
    /** Three days whose task the owner stops, and the check after them. */
    async threeBadDays() {
      for (let i = 0; i < 3; i++) {
        time.at += DAY
        c.engine.check()
        await quiet()
        for (const q of c.engine.openQuestions()) c.engine.stopTask(q.taskId)
      }
      time.at += 60_000
      c.engine.check()
    },
  }
}

const HOUR = 60 * 60_000
/** A moment, such as "2027-01-11 06:00" in UTC. */
const utc = (text: string) => Date.parse(`${text.replace(' ', 'T')}Z`)

/** Work that was done long ago, written straight into the tables, so that each time and each cost is exact. */
async function past({ at = '2027-01-10 12:00', timeZone = 'UTC', ...options }: CompanyOptions & { at?: string; timeZone?: string } = {}) {
  const time = { at: utc(at) }
  const c = await openCompany({ now: () => time.at, engine: { modelFor: () => fixed(standIn()) }, ...options })
  open.add(c)
  const { store, engine } = c
  engine.setLimits({ timeZone })
  const show = pages(engine)
  const project = (name: string, created = '2026-01-01 00:00') => {
    const id = engine.createProject(name)
    store.write(() => store.run('update project set created_at=? where id=?', utc(created), id))
    return id
  }
  const main = project('Main')
  interface Made { taskId: string; threadId: string; runId: string }
  /** `ended`: when its state changed last. `reason`: of a question it had, which is open while the task needs the owner. */
  const task = (state: TaskState, ended: string | number, more: { agent?: string; project?: string; title?: string; started?: string; routing?: boolean; reason?: string; detail?: object } = {}): Made => store.write(() => {
    const [taskId, threadId, runId] = [newId(), newId(), newId()]
    const to = typeof ended === 'number' ? ended : utc(ended)
    const from = more.started ? utc(more.started) : to
    const projectId = more.project ?? main
    store.run('insert into thread(id,project_id,title,created_at,hidden) values(?,?,?,?,?)', threadId, projectId, more.title ?? 'Task', from, more.routing ? 1 : 0)
    store.run(`insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at,routing) values(?,?,?,?,?,'x',?,1,1,1,?,?,?)`,
      taskId, projectId, threadId, more.agent ?? (more.routing ? c.coordinator : c.researcher), more.title ?? 'Task', state, from, to, more.routing ? 1 : 0)
    store.run('insert into run(id,task_id,state,queued_at,started_at) values(?,?,?,?,?)', runId, taskId, state === 'needs_you' || state === 'waiting' ? 'asked' : state, from, state === 'queued' ? null : from)
    if (more.reason) store.run(`insert into question(id,task_id,run_id,kind,reason,text,choices,detail,created_at,closed_at) values(?,?,?,'engine',?,'Which?','[]',?,?,?)`,
      newId(), taskId, runId, more.reason, JSON.stringify(more.detail ?? {}), to, state === 'needs_you' ? null : to)
    return { taskId, threadId, runId }
  })
  /** One call of a model, on the day that the limits count it for. */
  const spend = (t: Made, began: string | number, micros: number, more: { state?: 'open' | 'settled' | 'kept'; priced?: boolean; refused?: number } = {}) => store.write(() => {
    const at = typeof began === 'number' ? began : utc(began)
    store.run(`insert into spend(run_id,task_id,model,day,state,micros,tokens,reserved_micros,created_at,priced,refused) values(?,?,'m',?,?,?,1,?,?,?,?)`,
      t.runId, t.taskId, dayOf(at, engine.limits().timeZone), more.state ?? 'settled', micros, micros, at, more.priced === false ? 0 : 1, more.refused ?? null)
  })
  const counts = (w: HomeWeek) => w.days.map(d => d.count)
  return { ...c, time, show, home: () => show.home(), project, main, task, spend, counts }
}
type Past = Awaited<ReturnType<typeof past>>
const cost = (micros: number, heldMicros = 0, measured: Measured = 'all') => ({ micros, heldMicros, measured })

describe('Home', () => {
  it('has an answer without a failing number in a new company', async () => {
    const c = await openCompany({ saveKeys: false, now: () => utc('2027-01-10 12:00') })
    open.add(c)
    const home = pages(c.engine).home()
    const week = (before: null) => ({ count: 0, days: ['04', '05', '06', '07', '08', '09', '10'].map(d => ({ day: `2027-01-${d}`, count: 0 })), before })
    expect({ ...home, agents: null, spent: { ...home.spent, days: home.spent.days.length } }).toEqual({
      hasModel: false, hasProject: false, since: null, questions: [], paused: [],
      day: { start: utc('2027-01-10 00:00'), end: utc('2027-01-11 00:00'), now: utc('2027-01-10 12:00'), timeZone: 'UTC' },
      working: { now: 0, waiting: 0, atOnce: 4 }, finished: week(null), stopped: week(null),
      spent: { today: cost(0), limitMicros: 5_000_000, reached: false, yesterdayByNow: null, days: 14 },
      live: { total: 0, list: [] }, projects: { total: 0, list: [] }, agents: null, coming: { total: 0, list: [] }, recent: { total: 0, list: [] }, problems: { total: 0, list: [] },
      asOf: String(c.store.lastEventId()),
    })
    expect(home.agents.total).toBe(4)
    expect(home.agents.list[0]).toEqual({ id: c.coordinator, name: 'Coordinator', about: expect.any(String), builtin: 'coordinator', pausedAt: null, now: null, open: 0, finished: 0, stopped: 0, cost: cost(0) })
    // A provider without a model is not enough.
    c.store.write(() => c.models.addProvider(ZAI, 'some-key-1'))
    expect(pages(c.engine).home().hasModel).toBe(false)
    c.store.write(() => c.models.addModel(c.models.providers()[0]!.id, GLM))
    const id = c.engine.createProject('p')
    expect(pages(c.engine).home()).toMatchObject({ hasModel: true, hasProject: true, since: utc('2027-01-10 12:00'), projects: { total: 1, list: [{ id, name: 'p', working: 0, waitsForYou: 0, finished: 0, cost: cost(0), lastAt: null }] } })
  })

  it('needs a session, and is the same over HTTP', async () => {
    const c = await company()
    const res = await browser(c.app).get('/api/home')
    expect([res.statusCode, res.json().error]).toEqual([401, 'not_signed_in'])
    c.engine.createProject('p')
    expect(await c.home()).toEqual(JSON.parse(JSON.stringify(pages(c.engine).home())))
  })

  it('has the questions of all projects, as Needs you has them', async () => {
    const c = await company()
    const [one, two] = [c.give(c.researcher, 'First', ASKS, c.engine.createProject('One')), c.give(c.manager, 'Second', ASKS, c.engine.createProject('Two'))]
    await c.quiet()
    const home = await c.home()
    expect(home.questions.map(q => [q.projectName, q.threadId]).sort()).toEqual([['One', one.threadId], ['Two', two.threadId]])
    expect(home.questions).toEqual((await c.needs()).questions)
    // A task that waits for the owner does not work.
    expect([home.live.total, home.recent.total, home.working.now, home.projects.list.map(p => p.waitsForYou)]).toEqual([0, 0, 0, [1, 1]])
  })

  it('has the newest six finished tasks of all projects, also those of a schedule, with their first file', async () => {
    const c = await company()
    const projects = [c.engine.createProject('One'), c.engine.createProject('Two')]
    const finish = async (start: () => unknown) => { c.time.at += 60_000; start(); await c.quiet() }
    for (let i = 1; i <= 7; i++) await finish(() => c.give(c.researcher, `Task ${i}`, DONE, projects[i % 2]))
    const id = c.plan(projects[1]!, 'Daily', DONE)
    await finish(() => c.store.write(() => runNow(c.store, id)))
    await finish(() => c.engine.stopTask(c.give(c.researcher, 'Stopped', DONE, projects[0]).taskId))
    const { recent, finished, stopped } = await c.home()
    expect(recent.list.map(t => [t.title, t.project.name, t.file?.path])).toEqual([
      ['Daily', 'Two', 'a.md'], ['Task 7', 'Two', 'a.md'], ['Task 6', 'One', 'a.md'], ['Task 5', 'Two', 'a.md'], ['Task 4', 'One', 'a.md'], ['Task 3', 'Two', 'a.md'],
    ])
    expect([recent.total, finished.count, stopped.count]).toEqual([8, 8, 1])
    expect(recent.list[0]).toMatchObject({ task: { state: 'done', agent: { name: 'Researcher' }, updatedAt: c.time.at - 60_000 }, project: { id: projects[1] }, file: { versionId: expect.any(String) } })
  })
})

describe('the days on Home', () => {
  // In both it is another day than in UTC.
  for (const [timeZone, midnight, at] of [['Asia/Jakarta', '2027-01-09 17:00', '2027-01-09 18:00'], ['America/Los_Angeles', '2027-01-10 08:00', '2027-01-11 07:00']] as const) {
    it(`begin at midnight in ${timeZone}`, async () => {
      const c = await past({ timeZone, at })
      const start = utc(midnight)
      for (const at of [start - 1, start - 1, start, start + 1]) c.spend(c.task('done', at), at, 100)
      c.task('stopped', start - 1)
      c.task('stopped', start)
      const { day, finished, stopped, spent } = c.home()
      expect(day).toEqual({ start, end: start + 24 * HOUR, now: c.time.at, timeZone })
      expect([c.counts(finished), c.counts(stopped)]).toEqual([[0, 0, 0, 0, 0, 2, 2], [0, 0, 0, 0, 0, 1, 1]])
      expect(finished.days.at(-1)!.day).toBe('2027-01-10')
      expect(spent.days.slice(-2)).toEqual([{ day: '2027-01-09', ...cost(200) }, { day: '2027-01-10', ...cost(200) }])
    })
  }

  it('can have 23 hours, and the same time of day is still the same', async () => {
    // In Berlin the clock goes from 02:00 to 03:00 on this Sunday. It is 12:00:30 there.
    const c = await past({ at: '2027-03-28 10:00:30', timeZone: 'Europe/Berlin' })
    const noonBefore = (day: string) => utc(`${day} 11:00:30`)
    const { day } = c.home()
    expect([day.start, day.end]).toEqual([utc('2027-03-27 23:00'), utc('2027-03-28 22:00')])
    c.task('done', utc('2027-03-27 23:00') - 1)
    c.task('done', utc('2027-03-28 00:00'))
    for (const at of [noonBefore('2027-03-21'), noonBefore('2027-03-21') + 1]) c.task('done', at)
    const t = c.task('stopped', '2027-02-01 00:00')
    c.spend(t, noonBefore('2027-03-27'), 30)
    c.spend(t, noonBefore('2027-03-27') + 1, 4)
    const { finished, spent } = c.home()
    expect([c.counts(finished), finished.before, spent.yesterdayByNow]).toEqual([[0, 0, 0, 0, 0, 1, 1], 1, cost(30)])
  })

  it('compares with a time that did not exist by the first moment after the gap', () => {
    // 02:30:10 on the day before and the day of the change.
    expect(sameTimeOn('2027-03-28', utc('2027-03-29 00:30:10'), 'Europe/Berlin')).toBe(utc('2027-03-28 01:00'))
    expect(sameTimeOn('2027-03-27', utc('2027-03-29 00:30:10'), 'Europe/Berlin')).toBe(utc('2027-03-27 01:30:10'))
  })

  it('compare this week with the same seven days before, up to now', async () => {
    const c = await past()
    const before = () => [c.home().finished.before, c.home().stopped.before]
    expect(before()).toEqual([0, 0])
    // The first one is too old, and the last one is later in the day than now.
    for (const at of ['2026-12-27 23:59:59', '2026-12-28 00:00', '2027-01-03 12:00', '2027-01-03 12:00:01']) c.task('done', at)
    c.task('stopped', '2027-01-03 11:59')
    c.task('done', '2027-01-04 00:00')
    expect([before(), c.home().finished.count]).toEqual([[2, 1], 1])
    // The earlier week begins on 28 December.
    c.store.write(() => c.store.run('update project set created_at=?', utc('2026-12-28 00:00')))
    expect(before()).toEqual([2, 1])
    c.store.write(() => c.store.run('update project set created_at=?', utc('2026-12-28 00:00') + 1))
    expect(before()).toEqual([null, null])
  })

  it('compare today with yesterday up to now', async () => {
    const c = await past()
    expect(c.home().spent.yesterdayByNow).toEqual(cost(0))
    const t = c.task('done', '2027-01-09 20:00')
    c.spend(t, '2027-01-08 23:59:59', 1)
    c.spend(t, '2027-01-09 00:00', 20)
    c.spend(t, '2027-01-09 12:00', 300)
    c.spend(t, '2027-01-09 12:00:01', 4000)
    expect(c.home().spent.yesterdayByNow).toEqual(cost(320))
    c.store.write(() => c.store.run('update project set created_at=?', utc('2027-01-10 00:00') - 1))
    expect(c.home().spent.yesterdayByNow).toEqual(cost(320))
    c.store.write(() => c.store.run('update project set created_at=?', utc('2027-01-10 00:00')))
    expect(c.home()).toMatchObject({ since: utc('2027-01-10 00:00'), spent: { yesterdayByNow: null } })
  })

  it('keep a finished task where it ended, whatever comes later', async () => {
    const c = await past({ at: '2027-01-08 12:00' })
    c.engine.start()
    const { threadId } = c.give(c.researcher, 'Early', DONE, c.main)
    await until('it is done', () => c.home().recent.total === 1)
    c.time.at = utc('2027-01-10 12:00')
    c.engine.sendOwnerMessage(threadId, 'Thank you')
    expect(c.counts(c.home().finished)).toEqual([0, 0, 0, 0, 1, 0, 0])
  })
})

describe('the money on Home', () => {
  it('counts a call that runs now with its highest cost, and one that was cut too', async () => {
    const c = await past()
    const t = c.task('working', '2027-01-10 11:00')
    c.spend(t, '2027-01-10 11:00', 100)
    c.spend(t, '2027-01-10 11:10', 2000, { state: 'kept' })
    c.spend(t, '2027-01-10 11:20', 30_000, { state: 'open' })
    const home = c.home()
    for (const sum of [home.spent.today, home.projects.list[0]!.cost, home.agents.list[0]!.cost]) expect(sum).toEqual(cost(32_100, 30_000))
    expect(home.spent.days.at(-1)).toEqual({ day: '2027-01-10', ...home.spent.today })
    expect(home.spent.today.micros).toBe(c.store.get<{ n: number }>(`select sum(micros) n from spend where day='2027-01-10'`)!.n)
  })

  it('says when calls had no price', async () => {
    const c = await past()
    const [plain, mixed] = [c.task('done', '2027-01-10 11:00'), c.task('done', '2027-01-10 11:00', { agent: c.manager, project: c.project('Other') })]
    c.spend(plain, '2027-01-10 11:00', 0, { priced: false })
    const measured = () => { const h = c.home(); return [h.spent.today.measured, ...h.projects.list.map(p => `${p.name} ${p.cost.measured}`).sort(), ...h.agents.list.filter(a => a.cost.measured !== 'all').map(a => `${a.name} ${a.cost.measured}`)] }
    expect(measured()).toEqual(['none', 'Main none', 'Other all', 'Researcher none'])
    // A call that was refused cost nothing and says nothing.
    c.spend(mixed, '2027-01-10 11:00', 0, { refused: 429, priced: false })
    expect(measured()).toEqual(['none', 'Main none', 'Other all', 'Researcher none'])
    c.spend(mixed, '2027-01-10 11:00', 50)
    c.spend(mixed, '2027-01-10 11:00', 0, { priced: false })
    expect(measured()).toEqual(['some', 'Main none', 'Other some', 'Product Manager some', 'Researcher none'])
    expect(c.home().spent.days.slice(-2).map(d => d.measured)).toEqual(['all', 'some'])
  })

  it('claims no zero while no model has a price', async () => {
    const c = await past({ saveKeys: false })
    c.store.write(() => c.models.addProvider(ZAI, 'some-key-1', { ...GLM, price: null }))
    const { spent, projects, agents } = c.home()
    expect([spent.today, spent.yesterdayByNow, spent.days[0], projects.list[0]!.cost, agents.list[0]!.cost]).toEqual([cost(0, 0, 'none'), cost(0, 0, 'none'), { day: '2026-12-28', ...cost(0, 0, 'none') }, cost(0, 0, 'none'), cost(0, 0, 'none')])
  })

  it('has the limit of today with what the owner allowed, and says when it is used up', async () => {
    const c = await past()
    const t = c.task('needs_you', '2027-01-10 11:00', { reason: 'day', detail: { limit: 'day', day: '2027-01-10', dayLimit: 5_000_000 } })
    c.spend(t, '2027-01-10 11:00', 4_999_999)
    expect(c.home().spent).toMatchObject({ limitMicros: 5_000_000, reached: true })
    expect(c.home().problems).toEqual({ total: 1, list: [{ kind: 'limit', limitMicros: 5_000_000 }] })
    c.engine.start()
    c.store.write(() => addAllowance(c.store, t.taskId, { limit: 'day', day: '2027-01-10', dayLimit: 5_000_000 }))
    c.engine.stopTask(t.taskId)
    expect(c.home().spent).toMatchObject({ limitMicros: 10_000_000, reached: false })
    // A second task that stopped at the old limit still asks, but there is room again.
    const late = c.task('needs_you', '2027-01-10 11:00', { reason: 'day', detail: { limit: 'day', day: '2027-01-10', dayLimit: 5_000_000 } })
    expect(c.home().spent.reached).toBe(false)
    c.store.write(() => c.store.run('update question set closed_at=? where task_id=?', c.store.now(), late.taskId))
    c.spend(t, '2027-01-10 11:30', 5_000_000)
    expect(c.home().spent.reached).toBe(false)
    c.spend(t, '2027-01-10 11:31', 1)
    expect(c.home().spent.reached).toBe(true)
    // The allowance was for that day only.
    c.time.at += 24 * HOUR
    expect(c.home().spent).toMatchObject({ limitMicros: 5_000_000, reached: false, today: cost(0) })
  })

  it('does not take the limit of yesterday for the one of today', async () => {
    const c = await past()
    c.task('needs_you', '2027-01-09 23:00', { reason: 'day', detail: { limit: 'day', day: '2027-01-09', dayLimit: 5_000_000 } })
    c.task('needs_you', '2027-01-10 11:00', { reason: 'money', detail: { limit: 'money', day: '2027-01-10', dayLimit: 5_000_000 } })
    expect([c.home().questions.length, c.home().spent.reached, c.home().problems.total]).toEqual([2, false, 0])
  })

  it('adds up to the same sum over projects and over agents', async () => {
    const c = await past({ timeZone: 'Asia/Jakarta' })
    const projects = [c.main, c.project('Two'), c.project('Three')]
    const agents = [c.researcher, c.manager, c.designer, c.coordinator]
    let [all, month] = [0, 0]
    for (let i = 0; i < 120; i++) {
      const at = c.time.at - i * 9 * HOUR
      const agent = agents[i % 4]!
      const t = c.task(i % 5 ? 'done' : 'stopped', at, { agent, project: projects[i % 3]!, routing: agent === c.coordinator })
      const micros = 1000 + i * 7
      c.spend(t, at, micros, i === 0 ? { state: 'open' } : {})
      all += micros
      if (dayOf(at, 'Asia/Jakarta') >= '2026-12-12') month += micros
    }
    const home = c.home()
    const sum = (list: { cost: { micros: number } }[]) => list.reduce((n, x) => n + x.cost.micros, 0)
    expect(month).toBeLessThan(all)
    expect([sum(home.projects.list), sum(home.agents.list)]).toEqual([month, month])
    expect(home.spent.days.at(-1)).toEqual({ day: '2027-01-10', ...home.spent.today })
    expect(home.spent.today.heldMicros).toBe(1000)
    const count = (list: { finished: number }[]) => list.reduce((n, x) => n + x.finished, 0)
    expect(count(home.projects.list)).toBe(count(home.agents.list))
  })
})

describe('who works, on Home', () => {
  it('shows a turn of the coordinator with the project chat, and nothing else works', async () => {
    const c = await openCompany({ engine: { modelFor: () => fixed(standIn(() => new Promise(() => {}) as never)) } })
    open.add(c)
    const projectId = c.engine.createProject('One')
    c.engine.start()
    const b = await c.owner()
    expect((await b.post(`/api/projects/${projectId}/posts`, { requestId: 'request-1', text: 'Hello' })).statusCode).toBe(200)
    await until('it thinks', () => c.store.get(`select 1 from spend where state='open'`) !== undefined)
    const home = (await b.get('/api/home')).json() as HomeAnswer
    const { chat } = c.store.get<{ chat: string }>('select chat_thread_id chat from project where id=?', projectId)!
    expect(home.working).toEqual({ now: 1, waiting: 0, atOnce: 4 })
    expect(home.live.total).toBe(1)
    expect(home.live.list[0]).toMatchObject({ id: chat, routing: true, task: { threadId: chat, state: 'working', runningSince: expect.any(Number), agent: { id: c.coordinator } }, project: { id: projectId }, currentStep: { state: 'running' } })
    expect(home.agents.list[0]).toMatchObject({ id: c.coordinator, open: 1, now: { threadId: chat, projectId, state: 'working' } })
    expect(home.projects.list[0]).toMatchObject({ working: 1, finished: 0 })
    expect(home.spent.today.heldMicros).toBeGreaterThan(0)
    const hidden = c.store.get<{ id: string }>('select id from thread where hidden=1')!.id
    expect(JSON.stringify(home)).not.toContain(hidden)
  })

  it('puts what works before what is queued, each from the oldest start, and shows five', async () => {
    const c = await past()
    c.task('queued', '2027-01-10 11:00', { title: 'Queued 2', started: '2027-01-10 09:00' })
    c.task('queued', '2027-01-10 11:00', { title: 'Queued 1', started: '2027-01-10 08:00' })
    c.task('queued', '2027-01-10 11:00', { title: 'Turn', started: '2027-01-10 10:00', routing: true })
    c.task('working', '2027-01-10 11:00', { title: 'Works 2', started: '2027-01-10 10:30' })
    c.task('working', '2027-01-10 11:00', { title: 'Works 1', started: '2027-01-10 10:00' })
    c.task('working', '2027-01-10 11:00', { title: 'Works 3', started: '2027-01-10 11:00' })
    c.task('waiting', '2027-01-10 11:00', { title: 'Waits' })
    c.task('needs_you', '2027-01-10 11:00', { title: 'Asks', reason: 'time' })
    const { live, working } = c.home()
    expect(live.list.map(t => t.title)).toEqual(['Works 1', 'Works 2', 'Works 3', 'Queued 1', 'Queued 2'])
    expect([live.total, working]).toEqual([6, { now: 3, waiting: 3, atOnce: 4 }])
  })

  it('never counts a turn of the coordinator as a finished or stopped task', async () => {
    const c = await past()
    for (const state of ['done', 'stopped'] as const) for (const routing of [true, false]) c.spend(c.task(state, '2027-01-10 11:00', { routing }), '2027-01-10 11:00', 100)
    c.task('done', '2027-01-03 11:00', { routing: true })
    const home = c.home()
    expect([home.finished.count, home.stopped.count, home.finished.before, home.recent.total, home.problems.total]).toEqual([1, 1, 0, 1, 1])
    expect(home.projects.list[0]).toMatchObject({ finished: 1, cost: cost(400) })
    expect(home.agents.list.slice(0, 2).map(a => [a.name, a.finished, a.stopped, a.cost.micros])).toEqual([['Coordinator', 0, 0, 200], ['Researcher', 1, 1, 200]])
  })

  it('puts the agents in the order of what they do, then of their cost, and shows six', async () => {
    const c = await past()
    const agent = (name: string) => c.engine.createAgent({ name, prompt: 'x', model: 'x', maxOutputTokens: 1000 })
    const [queued, waits, asks, cheap] = [agent('Queued'), agent('Waits'), agent('Asks'), agent('Cheap')]
    c.spend(c.task('done', '2026-12-11 23:59', { agent: c.manager }), '2026-12-11 23:59', 9_000_000)
    c.spend(c.task('done', '2026-12-12 00:00', { agent: c.manager }), '2026-12-12 00:00', 50)
    c.spend(c.task('stopped', '2027-01-10 10:00', { agent: cheap }), '2027-01-10 10:00', 20)
    c.task('needs_you', '2027-01-10 11:00', { agent: asks, reason: 'time' })
    c.task('waiting', '2027-01-10 11:00', { agent: waits })
    c.task('needs_you', '2027-01-10 11:30', { agent: queued, reason: 'time' })
    c.task('queued', '2027-01-10 11:00', { agent: queued, title: 'Older' })
    const newer = c.task('queued', '2027-01-10 11:10', { agent: queued, title: 'Newer' })
    c.task('working', '2027-01-10 11:00')
    const { agents } = c.home()
    expect(agents.list.map(a => [a.name, a.now?.state, a.open])).toEqual([['Researcher', 'working', 1], ['Queued', 'queued', 3], ['Waits', 'waiting', 1], ['Asks', 'needs_you', 1], ['Product Manager', undefined, 0], ['Cheap', undefined, 0]])
    expect(agents.list[1]!.now).toEqual({ title: 'Newer', threadId: newer.threadId, projectId: c.main, state: 'queued' })
    // Thirty days with today.
    expect(agents.list[4]).toMatchObject({ finished: 1, stopped: 0, cost: cost(50) })
    expect(agents.list[5]).toMatchObject({ finished: 0, stopped: 1, cost: cost(20) })
    expect(agents.total).toBe(8)
    const empty = agent('Empty')
    c.store.write(() => removeAgent(c.store, empty))
    expect(c.home().agents.total).toBe(8)
  })

  it('puts the project with the newest activity first, and shows six', async () => {
    const c = await past()
    const ids = ['B', 'C', 'D', 'E', 'F', 'G'].map(name => c.project(name))
    c.task('done', '2027-01-10 08:00')
    ids.slice(0, 5).forEach((project, i) => c.task('done', `2027-01-10 0${i + 1}:00`, { project }))
    c.task('needs_you', '2027-01-10 09:00', { project: ids[1]!, reason: 'time' })
    c.task('needs_you', '2027-01-10 10:00', { project: ids[1]!, reason: 'routing', routing: true })
    const { projects } = c.home()
    expect(projects.list.map(p => [p.name, p.waitsForYou, p.lastAt])).toEqual([
      ['C', 2, utc('2027-01-10 10:00')], ['Main', 0, utc('2027-01-10 08:00')], ['F', 0, utc('2027-01-10 05:00')], ['E', 0, utc('2027-01-10 04:00')], ['D', 0, utc('2027-01-10 03:00')], ['B', 0, utc('2027-01-10 01:00')],
    ])
    expect(projects.total).toBe(7)
  })
})

describe('what comes next, on Home', () => {
  const plan = (c: Past, title: string, more: { time?: string; agentId?: string; timeZone?: string; on?: boolean; project?: string } = {}) => c.store.write(() => {
    const id = addSchedule(c.store, more.project ?? c.main, { agentId: more.agentId ?? c.researcher, title, instructions: DONE, time: more.time ?? '06:00', days: [1, 2, 3, 4, 5, 6, 7], timeZone: more.timeZone ?? 'UTC', limits: { ms: 600_000, micros: 500_000 } })
    if (more.on !== false) switchSchedule(c.store, id, true)
    return id
  })

  it('has only the schedules that can start, by their time', async () => {
    const c = await past()
    const gone = c.engine.createAgent({ name: 'Gone', prompt: 'x', model: 'x', maxOutputTokens: 1000 })
    const other = c.project('Other')
    const tomorrow = plan(c, 'Tomorrow')
    const today = plan(c, 'Today', { time: '20:00', timeZone: 'Asia/Jakarta', project: other })
    plan(c, 'Off', { on: false })
    plan(c, 'Of a paused agent', { agentId: c.manager })
    plan(c, 'Of a removed agent', { agentId: gone })
    const [paused, removed, broken] = [plan(c, 'Paused'), plan(c, 'Removed'), plan(c, 'Broken zone')]
    c.store.write(() => {
      pauseAgent(c.store, c.manager, true)
      removeAgent(c.store, gone)
      c.store.run(`update schedule set on_since=null, paused_at=?, paused_why='x' where id=?`, c.time.at, paused)
      removeSchedule(c.store, removed)
      c.store.run(`update schedule set time_zone='No/Where' where id=?`, broken)
    })
    expect(c.home().coming).toEqual({
      total: 2, list: [
        { id: today, title: 'Today', at: utc('2027-01-10 13:00'), agent: { id: c.researcher, name: 'Researcher' }, project: { id: other, name: 'Other' } },
        { id: tomorrow, title: 'Tomorrow', at: utc('2027-01-11 06:00'), agent: { id: c.researcher, name: 'Researcher' }, project: { id: c.main, name: 'Main' } },
      ],
    })
    c.store.write(() => pauseAgent(c.store, c.manager, false))
    expect(c.home().coming.list.map(s => s.title)).toEqual(['Today', 'Tomorrow', 'Of a paused agent'])
  })

  it('shows six of them', async () => {
    const c = await past()
    for (let i = 8; i > 0; i--) plan(c, `At ${i}`, { time: `0${i}:00` })
    const { coming } = c.home()
    expect([coming.total, coming.list.map(s => s.title)]).toEqual([8, ['At 1', 'At 2', 'At 3', 'At 4', 'At 5', 'At 6']])
  })
})

describe('the problems on Home', () => {
  it('come in their order, with the reason and never with the text of a service', async () => {
    const c = await past()
    const { providerId } = c.store.write(() => c.models.addProvider({ ...ZAI, name: 'Second' }, 'some-key-2', PLAIN))
    const second = c.models.models().find(m => m.providerId === providerId)!.id
    c.store.write(() => {
      startRest(c.store, c.first().model, 'busy', 'planted words of the service')
      startRest(c.store, second, 'credit', 'planted words of the service')
    })
    c.time.at -= HOUR
    c.store.write(() => pauseAgent(c.store, c.manager, true))
    c.time.at += HOUR
    c.store.write(() => pauseAgent(c.store, c.designer, true))
    const other = c.project('Other')
    c.task('stopped', '2027-01-10 10:00', { title: 'Without a question' })
    const asked = c.task('stopped', '2027-01-10 11:00', { title: 'At its limit', reason: 'money', project: other })
    c.store.write(() => c.store.run(`insert into question(id,task_id,run_id,kind,reason,text,choices,detail,created_at,closed_at) values('last',?,?,'engine','time','Which?','[]','{}',1,1)`, asked.taskId, asked.runId))
    c.task('stopped', '2027-01-04 00:00', { title: 'The oldest' })
    c.task('stopped', utc('2027-01-04 00:00') - 1, { title: 'Too old' })
    const until5 = c.time.at + 5 * 60_000
    const models = [{ kind: 'model', id: c.first().model, name: 'GLM-5.4', reason: 'busy', until: until5 }, { kind: 'model', id: second, name: 'Plain 1', reason: 'credit', until: c.time.at + 30 * 60_000 }]
    const agents = [{ kind: 'agent', id: c.designer, name: 'Designer', at: c.time.at }, { kind: 'agent', id: c.manager, name: 'Product Manager', at: c.time.at - HOUR }]
    expect(c.home().problems).toEqual({ total: 7, list: [...models, ...agents] })
    expect(JSON.stringify(c.home())).not.toContain('planted')
    // A rest is over at its time, not after it.
    c.time.at = until5 - 1
    expect(c.home().problems.total).toBe(7)
    c.time.at = until5
    expect(c.home().problems).toEqual({ total: 6, list: [models[1], ...agents, expect.objectContaining({ title: 'At its limit' })] })
    c.time.at += HOUR
    c.store.write(() => { for (const id of [c.manager, c.designer]) pauseAgent(c.store, id, false) })
    const researcher = expect.objectContaining({ id: c.researcher, name: 'Researcher' })
    expect(c.home().problems).toEqual({
      total: 3, list: [
        { kind: 'stopped', id: asked.threadId, title: 'At its limit', project: { id: other, name: 'Other' }, agent: researcher, reason: 'time', at: utc('2027-01-10 11:00') },
        { kind: 'stopped', id: expect.any(String), title: 'Without a question', project: { id: c.main, name: 'Main' }, agent: researcher, reason: null, at: utc('2027-01-10 10:00') },
        expect.objectContaining({ title: 'The oldest', at: utc('2027-01-04 00:00') }),
      ],
    })
    c.engine.setLimits({ dayMicros: 100 })
    c.spend(asked, c.time.at, 100)
    expect(c.home().problems).toMatchObject({ total: 4, list: [{ kind: 'limit', limitMicros: 100 }, { kind: 'stopped' }, { kind: 'stopped' }, { kind: 'stopped' }] })
  })
})

describe('a paused schedule', () => {
  it('needs the owner once, until it is switched on again or removed', async () => {
    const c = await company()
    const [one, two] = [c.engine.createProject('One'), c.engine.createProject('Two')]
    const [daily, other] = [c.plan(one, 'Daily', ASKS), c.plan(two, 'Other', ASKS)]
    c.plan(two, 'Good', DONE)
    expect((await c.needs()).paused).toEqual([])
    await c.threeBadDays()
    const why = '3 days in a row did not end well: 2027-01-11 stopped, 2027-01-12 stopped, 2027-01-13 stopped.'
    const paused = [
      { id: daily, title: 'Daily', projectId: one, projectName: 'One', why, since: c.time.at },
      { id: other, title: 'Other', projectId: two, projectName: 'Two', why, since: c.time.at },
    ]
    expect((await c.needs()).paused).toEqual(paused)
    expect((await c.home()).paused).toEqual(paused)
    c.store.write(() => switchSchedule(c.store, daily, true))
    expect((await c.needs()).paused).toEqual([paused[1]])
    c.store.write(() => removeSchedule(c.store, other))
    expect([(await c.needs()).paused, (await c.home()).paused]).toEqual([[], []])
  })

  it('is told to an open page, and so is the end of the pause', async () => {
    const c = await company()
    const id = c.plan(c.engine.createProject('One'), 'Daily', ASKS)
    const changes: LiveChange[] = []
    const out = { writeHead() {}, on() {}, end() {}, destroy() {}, writableLength: 0, write: (text: string) => { const data = /^event: change\ndata: (.*)$/m.exec(text)?.[1]; if (data) changes.push(JSON.parse(data) as LiveChange) } }
    c.app.live.open((await c.b.get('/api/me')).json().sessionId as string, out as never, {}, undefined)
    await c.threeBadDays()
    c.store.write(() => switchSchedule(c.store, id, true))
    for (const type of ['schedule.paused', 'schedule.switched']) expect(changes.find(x => x.type === type)!.changed, type).toEqual(expect.arrayContaining(['/api/questions', '/api/home']))
  })
})
