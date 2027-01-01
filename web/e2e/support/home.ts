// What Home must say, counted from /api/home by code of its own, and stand-in answers for what no test can wait for.
import { expect, type Page } from '@playwright/test'
import type { HomeAnswer, HomeCost, HomeProblem, HomeTask, HomeWeek } from '../../../server/src/api-types.ts'
import { inDatabase } from './hostile.ts'
import type { Site } from './site.ts'
import { api } from './test.ts'

export const homeOf = (page: Page) => api<HomeAnswer>(page, '/api/home')
export const card = (page: Page, id: string) => page.locator(`[data-card=${id}]`)
export const n = (page: Page, key: string) => page.locator(`[data-n="${key}"]`).filter({ visible: true }).first()
export const row = (page: Page, key: string) => page.locator(`[data-row="${key}"]`)

const DAY = 86_400_000
const two = (x: number) => String(x).padStart(2, '0')
const plural = (x: number, one: string, more = `${one}s`) => `${x} ${x === 1 ? one : more}`
const usd = (micros: number) => micros > 0 && micros < 5000 ? 'under $0.01' : `$${(micros / 1e6).toFixed(2)}`
const cost = (c: Pick<HomeCost, 'micros' | 'measured'>) => c.measured === 'none' || (c.measured === 'some' && !c.micros) ? 'not measured' : c.measured === 'some' ? `${usd(c.micros)} and more` : usd(c.micros)
const span = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** A day of the API: "Tue 29 Dec". */
export const dayWord = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); return `${WEEK[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` }
export const dayIn = (at: number, zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
export const timeIn = (at: number, zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }).format(at)
const away = (at: number, now: number, zone: string) => (Date.parse(dayIn(at, zone)) - Date.parse(dayIn(now, zone))) / DAY
export const past = (at: number, now: number, zone: string) => `${({ 0: 'today', [-1]: 'yesterday' } as Record<number, string>)[away(at, now, zone)] ?? dayWord(dayIn(at, zone)).slice(4)} ${timeIn(at, zone)}`
const ahead = (at: number, now: number, zone: string) => `${({ 0: 'today', 1: 'tomorrow' } as Record<number, string>)[away(at, now, zone)] ?? dayWord(dayIn(at, zone))} ${timeIn(at, zone)}`

/** Every number by its name. A list: one of them is right, for clocks that go on. */
function expected(d: HomeAnswer, zone: string): Record<string, string | string[]> {
  const { now } = d.day
  const e: Record<string, string | string[]> = {}
  const before = (w: HomeWeek) => w.before === null ? 'No week before it yet' : `${w.before} in the week before`
  const total = (x: { total: number; list: unknown[] }) => x.total > x.list.length ? `${x.list.length} of ${x.total}` : String(x.total)
  const long = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long' })
  e.today = long.format(now)
  e.clock = [0, 60_000, -60_000].map(x => timeIn(now + x, zone))
  e['working.value'] = String(d.working.now)
  e['working.of'] = `of ${d.working.atOnce} at once`
  e['working.line'] = d.working.waiting ? `${plural(d.working.waiting, 'task waits', 'tasks wait')} for a place` : 'No task waits for a place'
  e['finished.value'] = String(d.finished.count)
  e['finished.of'] = d.finished.count === 1 ? 'task' : 'tasks'
  e['finished.line'] = before(d.finished)
  const s = d.spent
  e['spent.value'] = cost(s.today)
  e['spent.of'] = s.today.measured === 'none' ? '' : `of ${usd(s.limitMicros)}`
  e['spent.line'] = s.reached ? 'The limit is reached' : !s.yesterdayByNow ? 'Your first day' : s.yesterdayByNow.measured === 'none' ? 'Your model has no price' : `${cost(s.yesterdayByNow)} yesterday at this time`
  e['problems.value'] = String(d.problems.total)
  e['problems.of'] = 'in 7 days'
  e['problems.line'] = `${plural(d.stopped.count, 'task')} stopped${d.stopped.before === null ? '' : `, ${d.stopped.before} the week before`}`
  e['problems.total'] = total(d.problems)
  for (const p of d.problems.list) {
    if (p.kind === 'model') e[`problem.${p.id}.until`] = `It gives errors. Corpo leaves it out until ${timeIn(p.until, zone)}.`
    if (p.kind === 'stopped' || p.kind === 'agent') e[`problem.${p.id}.at`] = past(p.at, now, zone)
  }
  const needs = d.questions.length + d.paused.length
  e['needs.total'] = String(needs)
  e['needs.more'] = String(needs - 2)
  for (const p of d.paused) e[`paused.${p.id}.at`] = past(p.since, now, zone)
  const kinds = new Set(s.days.filter(x => x.micros || x.measured !== 'all').map(x => x.measured))
  const sum = { micros: s.days.reduce((a, x) => a + x.micros, 0), measured: kinds.size > 1 ? 'some' as const : [...kinds][0] ?? 'all' as const }
  e.spent14 = cost(sum)
  e.held = usd(s.today.heldMicros)
  e.young = plural(d.recent.total, 'finished task')
  e['live.total'] = total(d.live)
  for (const t of d.live.list) {
    const worked = t.task.used.ms + (t.task.runningSince === null ? 0 : now - t.task.runningSince)
    e[`live.${t.id}.time`] = [-1000, 0, 1000, 2000, 3000].map(x => span(worked + (t.task.runningSince === null ? 0 : x)))
    e[`live.${t.id}.limit`] = `of ${span(t.task.limit.ms)}`
    e[`live.${t.id}.cost`] = cost({ micros: t.task.used.costMicros, measured: t.task.used.measured })
  }
  e['projects.total'] = String(d.projects.total)
  for (const p of d.projects.list) Object.assign(e, { [`project.${p.id}.working`]: String(p.working), [`project.${p.id}.waits`]: String(p.waitsForYou), [`project.${p.id}.finished`]: String(p.finished), [`project.${p.id}.spent`]: cost(p.cost), [`project.${p.id}.last`]: p.lastAt ? past(p.lastAt, now, zone) : 'no work yet' })
  e['agents.total'] = String(d.agents.total)
  for (const a of d.agents.list) {
    const lead = a.builtin === 'coordinator'
    Object.assign(e, { [`agent.${a.id}.finished`]: lead ? '' : String(a.finished), [`agent.${a.id}.stopped`]: lead ? '' : String(a.stopped), [`agent.${a.id}.spent`]: cost(a.cost), [`agent.${a.id}.more`]: String(a.open - 1) })
  }
  e['coming.shown'] = String(d.coming.list.length)
  e['coming.total'] = String(d.coming.total)
  for (const c of d.coming.list) e[`coming.${c.id}.at`] = ahead(c.at, now, zone)
  e['recent.shown'] = String(d.recent.list.length)
  e['recent.total'] = String(d.recent.total)
  for (const t of d.recent.list) e[`recent.${t.id}.at`] = past(t.task.updatedAt, now, zone)
  return e
}
const keyOf = (p: HomeProblem) => p.kind === 'limit' ? 'limit' : p.id
const barsOf = (w: HomeWeek) => w.days.map(x => `${dayWord(x.day)} ${x.count}`).join(', ')

/** Every number, row and bar that Home shows is the one of the server at this moment. */
export async function numbersAreRight(page: Page, zone: string, answer?: HomeAnswer): Promise<void> {
  await expect(async () => {
    const d = answer ?? await homeOf(page)
    const shown = await page.evaluate(() => {
      const seen = (e: Element) => e.getClientRects().length > 0
      const attr = (at: string, name: string) => [...document.querySelectorAll(at)].map(e => e.getAttribute(name))
      const rows = (id: string) => attr(`[data-card=${id}] [data-row]`, 'data-row').map(x => x!.slice(x!.indexOf('.') + 1))
      return {
        numbers: [...document.querySelectorAll<HTMLElement>('[data-n]')].filter(seen).map(e => [e.dataset.n!, e.textContent!.trim().replace(/\s+/g, ' ')] as const),
        days: attr('[data-chart] [data-day]', 'aria-label'), finished: attr('[data-number=finished] [role=img]', 'aria-label')[0], stopped: attr('[data-number=problems] [role=img]', 'aria-label')[0],
        needs: attr('[data-card=needs] [data-need]', 'data-need'), paused: document.querySelectorAll('[data-card=needs] [data-paused-card]').length,
        rows: { live: rows('live'), agents: rows('agents'), projects: rows('projects'), coming: rows('coming'), recent: rows('recent'), problems: rows('problems') },
      }
    })
    const e = expected(d, zone)
    const wrong = shown.numbers.filter(([key]) => !key.startsWith('scale.')).flatMap(([key, text]) => { const must = e[key]; return must !== undefined && (Array.isArray(must) ? must.includes(text) : must === text) ? [] : [{ key, text, must }] })
    expect(wrong).toEqual([])
    for (const key of ['today', 'clock', ...['working', 'finished', 'spent', 'problems'].flatMap(k => [`${k}.value`, `${k}.of`, `${k}.line`])]) expect(shown.numbers.map(x => x[0]), key).toContain(key)
    expect(shown.rows).toEqual({ live: d.live.list.map(t => t.id), agents: d.agents.list.map(a => a.id), projects: d.projects.list.map(p => p.id), coming: d.coming.list.map(c => c.id), recent: d.recent.list.map(t => t.id), problems: d.problems.list.map(keyOf) })
    expect(shown.needs).toEqual(d.questions.slice(0, 2).map(q => q.id))
    expect(shown.paused).toBe(Math.min(d.paused.length, 2 - shown.needs.length))
    expect(shown.finished).toBe(`Finished in 7 days: ${barsOf(d.finished)}`)
    expect(shown.stopped).toBe(`Stopped tasks: ${barsOf(d.stopped)}`)
    if (shown.days.length || (d.since ?? 0) < d.day.start) expect(shown.days).toEqual(d.spent.days.map(x => `${dayWord(x.day)}: ${cost(x)}`))
  }).toPass({ timeout: 20_000, intervals: [200, 500] })
}

/** Three weeks of work in the first project, written straight into the tables, because no test can wait for it. */
export async function oldWork(site: Site): Promise<void> {
  await site.stop()
  inDatabase(site.dir, db => {
    const agent = (db.prepare(`select id from agent where name='Researcher'`).get() as { id: string }).id
    const project = (db.prepare('select id from project order by created_at, rowid').get() as { id: string }).id
    db.prepare('update project set created_at=? where id=?').run(Date.now() - 20 * DAY, project)
    for (const [i, [ago, state, micros]] of ([[0.001, 'done', 120_000], [1, 'done', 310_000], [1, 'stopped', 90_000], [2, 'done', 2000], [5, 'done', 700_000], [8, 'done', 50_000], [9, 'stopped', 1_250_000], [12, 'done', 400_000]] as const).entries()) {
      const at = Math.round(Date.now() - ago * DAY)
      const [task, thread, run] = [`old-task-${i}`, `old-thread-${i}`, `old-run-${i}`]
      db.prepare('insert into thread(id,project_id,title,created_at,hidden) values(?,?,?,?,0)').run(thread, project, `Older work ${i}`, at)
      db.prepare(`insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at,routing) values(?,?,?,?,?,'x',?,600000,1000000,1000000,?,?,0)`).run(task, project, thread, agent, `Older work ${i}`, state, at, at)
      db.prepare('insert into run(id,task_id,state,queued_at,started_at,ended_at) values(?,?,?,?,?,?)').run(run, task, state, at, at, at)
      db.prepare(`insert into spend(run_id,task_id,model,day,state,micros,tokens,reserved_micros,created_at,priced) values(?,?,'m',?,'settled',?,1,?,?,1)`).run(run, task, dayIn(at, 'UTC'), micros, micros, at)
    }
  })
  await site.start()
}

const WORD = 'Donaudampfschifffahrtselektrizitaetenhauptbetriebswerkbauunterbeamtengesellschaft'
/** A company with 30 agents, 12 projects and 200 tasks, as the server would send it. `long`: with the longest names, and no price for one of its models. */
export function largeHome(real: HomeAnswer, long = false): HomeAnswer {
  const { now, start } = real.day
  const MIN = 60_000
  const title = (i: number) => long ? `Compare the offers of all the makers of clay, glaze and boxes that the studio has worked with, number ${i} ${WORD}` : ['Draw the cover', 'Read the new orders', 'Write the care labels', 'Look for dead links', 'Sum up the day', 'Set the prices'][i % 6]!
  const agentName = (i: number) => long ? `The one who reads all letters of the customers ${i} ${WORD}`.slice(0, 60) : ['Researcher', 'Copywriter', 'Designer', 'Editor', 'Planner', 'Translator'][i % 6]!
  const projectName = (i: number) => long ? `Everything about the spring catalogue and the shop ${i} ${WORD}`.slice(0, 120) : ['Online shop', 'Spring catalogue', 'Studio website', 'Letters', 'Fair in June', 'Archive'][i % 6]!
  const measured = long ? 'some' as const : 'all' as const
  const project = (i: number) => ({ id: `project-${i}`, name: projectName(i) })
  const agent = (i: number) => ({ id: `agent-${i}`, name: agentName(i), model: 'Model' })
  const task = (i: number, state: HomeTask['task']['state'], updatedAt: number): HomeTask => ({
    id: `thread-${i}`, title: title(i), createdAt: updatedAt - 10 * MIN, project: project(i % 12),
    currentStep: state === 'working' ? { id: `step-${i}`, kind: i % 2 ? 'tool' : 'model', tool: i % 2 ? 'write_file' : null, target: i % 2 ? `${long ? WORD : 'docs/'}notes.md` : null, title: null, state: 'running', startedAt: now - MIN, endedAt: null, usage: null, model: null } : null,
    task: {
      id: `task-${i}`, threadId: `thread-${i}`, title: title(i), state, agent: agent(i % 30), waitsFor: [], used: { ms: 9 * MIN, tokens: 1000, costMicros: 1_230_000, measured }, limit: { ms: 90 * MIN, tokens: 1_000_000, costMicros: 2_000_000 },
      runningSince: state === 'working' ? now - 3 * MIN : null, waitsForCamera: false, backup: null, requestId: null, decisionId: null, createdAt: updatedAt - 10 * MIN, updatedAt,
    },
  })
  const week = (day: number): HomeWeek => ({ count: real.finished.days.length * day, days: real.finished.days.map(x => ({ ...x, count: day })), before: 2 * day })
  const first = [...Array(6).keys()]
  return {
    ...real, since: start - 90 * DAY, working: { now: 10, waiting: 2, atOnce: 10 }, finished: week(6), stopped: week(1),
    questions: first.map(i => ({ id: `question-${i}`, taskId: `task-${i + 50}`, threadId: `thread-${i + 50}`, threadTitle: title(i), projectId: 'project-1', projectName: projectName(1), agent: agent(i), kind: 'agent', reason: 'agent', text: long ? `${title(i)}?` : 'Should I leave them out?', choices: [{ id: 'a', label: long ? WORD.repeat(3) : 'Leave them out' }, { id: 'b', label: long ? title(1) : 'Count them as zero' }], createdAt: now - DAY, decision: null })),
    paused: [{ id: 'schedule-9', title: title(9), projectId: 'project-1', projectName: projectName(1), why: '', since: now - DAY }],
    spent: { today: { micros: 41_230_000, heldMicros: 3_000_000, measured }, limitMicros: 50_000_000, reached: false, yesterdayByNow: { micros: 31_000_000, heldMicros: 0, measured }, days: real.spent.days.map((x, i) => ({ day: x.day, micros: i === 13 ? 41_230_000 : (i % 5) * 9_000_000, heldMicros: i === 13 ? 3_000_000 : 0, measured })) },
    live: { total: 12, list: first.slice(0, 5).map(i => ({ ...task(i, i < 4 ? 'working' : 'queued', now), routing: false })) },
    projects: { total: 12, list: first.map(i => ({ ...project(i), working: i % 3, waitsForYou: i % 2, finished: 20 + i, cost: { micros: 123_450_000, heldMicros: 0, measured }, lastAt: now - i * 5 * 60 * MIN })) },
    agents: { total: 30, list: first.map(i => ({ id: `agent-${i}`, name: agentName(i), about: '', builtin: null, pausedAt: null, now: i < 5 ? { title: title(i), threadId: `thread-${i}`, projectId: `project-${i}`, state: 'working' } : null, open: i < 5 ? i + 1 : 0, finished: 12, stopped: i % 2, cost: { micros: 45_600_000, heldMicros: 0, measured } })) },
    coming: { total: 15, list: first.map(i => ({ id: `schedule-${i}`, title: title(i), at: now + (i + 1) * 9 * 60 * MIN, agent: agent(i), project: project(i) })) },
    recent: { total: 169, list: first.map(i => ({ ...task(i + 100, 'done', now - i * 7 * 60 * MIN), file: { versionId: `file-${i}`, path: `docs/${long ? WORD : 'labels'}.md` } })) },
    problems: { total: 9, list: [
      { kind: 'limit', limitMicros: 50_000_000 }, { kind: 'model', id: 'model-1', name: long ? WORD : 'GLM-5.4', reason: 'failing', until: now + 30 * MIN }, { kind: 'agent', id: 'agent-7', name: agentName(7), at: now - DAY },
      { kind: 'stopped', id: 'thread-70', title: title(70), project: project(1), agent: agent(1), reason: 'time', at: now - DAY }] },
  }
}
/** From now on the page gets these answers, for Home and for the number in the menu. */
export async function answerWith(page: Page, now: () => HomeAnswer): Promise<void> {
  await page.route('**/api/home', r => r.fulfill({ json: now() }))
  await page.route('**/api/questions', r => r.fulfill({ json: { asOf: now().asOf, questions: now().questions, paused: now().paused } }))
}

/** A stream that says only what the test says. */
export const ownStream = (page: Page) => page.addInitScript(() => {
  const all: EventTarget[] = []
  class Stream extends EventTarget { onopen: (() => void) | null = null; onerror = null; constructor() { super(); all.push(this); setTimeout(() => this.onopen?.()) } close() {} }
  Object.assign(window, { EventSource: Stream, tell: (id: number, changed: string[]) => all.at(-1)!.dispatchEvent(new MessageEvent('change', { lastEventId: String(id), data: JSON.stringify({ id: String(id), changed }) })) })
})
export const tell = (page: Page, id: number, changed: string[] = ['/api/home']) => page.evaluate(([i, urls]) => { (window as unknown as { tell(id: number, changed: string[]): void }).tell(i, urls) }, [id, changed] as const)

/** What is cut or runs out of its box. Names of rows are cut on purpose, and nothing else. */
export const cutTexts = (page: Page, longest = false) => page.evaluate(long => {
  const out: string[] = []
  const text = (e: Element) => `${e.tagName} ${e.textContent!.trim().slice(0, 40)}`
  if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways')
  for (const e of document.querySelectorAll('[data-home], [data-home] *')) {
    if (!e.checkVisibility() || e.closest('svg, .sr-only') || e.getBoundingClientRect().width <= 1 || (e.querySelector('.sr-only') && e.clientWidth < 30)) continue
    const s = getComputedStyle(e)
    const r = e.getBoundingClientRect()
    const wide = e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0
    const meant = e.closest('.truncate, .name, [class*=line-clamp]')
    if (wide && ['auto', 'scroll'].includes(s.overflowX)) out.push(`scrolls sideways: ${text(e)}`)
    if (wide && !meant && s.display !== 'inline') out.push(`cut or over its box: ${text(e)}`)
    if (!long && meant === e && !e.closest('.data') && (wide || e.scrollHeight > e.clientHeight + 2)) out.push(`a usual text does not fit: ${text(e)}`)
    if (!meant && (r.right > innerWidth + 1 || r.left < -1)) out.push(`past the edge: ${text(e)}`)
  }
  return [...new Set(out)]
}, longest)
