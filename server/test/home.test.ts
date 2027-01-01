// Home and "Needs you": one answer over all projects.
import { afterEach, describe, expect, it } from 'vitest'
import type { HomeAnswer, LiveChange, QuestionsAnswer } from '../src/api-types.ts'
import { addSchedule, removeSchedule, runNow, switchSchedule } from '../src/engine/schedules.ts'
import { openCompany } from './support/company.ts'
import { standIn } from './support/model.ts'
import { fixed } from './support/models.ts'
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

describe('Home', () => {
  it('is empty in a new company, and knows when there is a project', async () => {
    const c = await company()
    expect(await c.home()).toEqual({ hasProject: false, questions: [], paused: [], live: [], finished: [], asOf: String(c.store.lastEventId()) })
    c.engine.createProject('p')
    expect((await c.home()).hasProject).toBe(true)
  })

  it('needs a session', async () => {
    const c = await company()
    const res = await browser(c.app).get('/api/home')
    expect([res.statusCode, res.json().error]).toEqual([401, 'not_signed_in'])
  })

  it('has the questions of all projects, as Needs you has them', async () => {
    const c = await company()
    const [one, two] = [c.give(c.researcher, 'First', ASKS, c.engine.createProject('One')), c.give(c.manager, 'Second', ASKS, c.engine.createProject('Two'))]
    await c.quiet()
    const home = await c.home()
    expect(home.questions.map(q => [q.projectName, q.threadId]).sort()).toEqual([['One', one.threadId], ['Two', two.threadId]])
    expect(home.questions).toEqual((await c.needs()).questions)
    // A task that waits for the owner does not work.
    expect([home.live, home.finished]).toEqual([[], []])
  })

  it('has the newest five finished tasks of all projects, also those of a schedule, with their first file', async () => {
    const c = await company()
    const projects = [c.engine.createProject('One'), c.engine.createProject('Two')]
    const finish = async (start: () => unknown) => { c.time.at += 60_000; start(); await c.quiet() }
    for (let i = 1; i <= 6; i++) await finish(() => c.give(c.researcher, `Task ${i}`, DONE, projects[i % 2]))
    const id = c.plan(projects[1]!, 'Daily', DONE)
    await finish(() => c.store.write(() => runNow(c.store, id)))
    await finish(() => c.engine.stopTask(c.give(c.researcher, 'Stopped', DONE, projects[0]).taskId))
    const { finished } = await c.home()
    expect(finished.map(t => [t.title, t.project.name, t.file?.path])).toEqual([
      ['Daily', 'Two', 'a.md'], ['Task 6', 'One', 'a.md'], ['Task 5', 'Two', 'a.md'], ['Task 4', 'One', 'a.md'], ['Task 3', 'Two', 'a.md'],
    ])
    expect(finished[0]).toMatchObject({ task: { state: 'done', agent: { name: 'Researcher' }, updatedAt: c.time.at - 60_000 }, project: { id: projects[1] }, file: { versionId: expect.any(String), lines: expect.any(Number) } })
  })

  it('has the tasks that work or start next, and no turn of the coordinator', async () => {
    const c = await openCompany({ engine: { modelFor: () => fixed(standIn(() => new Promise(() => {}) as never)) } })
    open.add(c)
    c.engine.setLimits({ atOnce: 1 })
    const [one, two] = [c.engine.createProject('One'), c.engine.createProject('Two')]
    c.give(c.researcher, 'First', DONE, one)
    c.give(c.manager, 'Second', DONE, two)
    const b = await c.owner()
    expect((await b.post(`/api/projects/${two}/posts`, { requestId: 'request-1', text: 'Hello' })).statusCode).toBe(200)
    const { live } = (await b.get('/api/home')).json() as HomeAnswer
    expect(live.map(t => [t.title, t.project.name, t.task.state])).toEqual([['First', 'One', 'queued'], ['Second', 'Two', 'queued']])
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
