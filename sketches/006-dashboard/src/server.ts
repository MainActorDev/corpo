// Answers the pages of the app in place of the server, with the types of the real API. Nothing leaves this page.
import type {
  AgentDetail, AgentFields, AgentInfo, AnswerRequest, ChangeScheduleRequest, FileInfo, HomeTask, LimitValues, Measured, NewAgentRequest, NewScheduleRequest, PausedSchedule, PluginInfo, QuestionInfo,
  ScheduleFields, ScheduleInfo, ScheduleRunInfo, SpendSum, TaskInfo, TaskState, ThreadLine,
} from '../../../server/src/api-types.ts'
import { changed } from '@web/state/live'
import { dashboardOf, spendOf, startsOf } from './dashboard.ts'
import { DAY, MIN, TODAY, ZONE, at, endOf, msOf, stepsOf, touched, worldOf, type Agent, type Project, type Run, type Scene, type Schedule, type Task, type World } from './data.ts'

const everyone = { ms: 20 * MIN, tokens: 1_000_000, micros: 2_000_000 }
const bounds = { taskMs: { min: MIN, max: 240 * MIN }, taskTokens: { min: 10_000, max: 20_000_000 }, taskMicros: { min: 10_000, max: 100_000_000 }, dayMicros: { min: 10_000, max: 1_000_000_000 }, atOnce: { min: 1, max: 10 } }

let world: World = worldOf('busy')
let opened = Date.now()
let event = 1
let posts: { project: string, text: string, at: number }[] = []
const asked = new Set<string>()
const sampleNow = () => world.now + Date.now() - opened
/** As the live stream does it: every answer that is shown comes again. */
const tell = () => changed([...asked], String(event))
const streams = new Set<{ onerror?: () => void }>()
/** In the screen "away" the first answers come, and then the server is gone. */
const down = () => world.scene === 'away' && Date.now() - opened > 900
export function resetServer(scene: Scene) {
  world = worldOf(scene)
  opened = Date.now()
  posts = []
  event++
  tell()
  if (scene === 'away') setTimeout(() => { if (down()) for (const s of [...streams]) s.onerror?.() }, 950)
}
/** The list itself, for the check that counts every number again. */
export const sampleList = () => structuredClone({
  now: sampleNow(), zone: ZONE, limits: world.limits, projects: world.projects, agents: world.agents, schedules: world.schedules, models: world.models,
  tasks: world.tasks.map(t => ({ ...t, runs: t.runs.map(r => ({ start: r.start, end: endOf(r), state: r.state })), calls: spendOf({ ...world, tasks: [t] }, sampleNow()).map(({ task: _, ...s }) => s) })),
})

class Refused extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code }
}
const must = <T>(x: T | undefined, what: string): T => { if (x === undefined) throw new Refused(404, 'not_found', `There is no such ${what}.`); return x }
const agentRow = (id: string) => must(world.agents.find(a => a.id === id), 'agent')
const project = (id: string) => must(world.projects.find(p => p.id === id), 'project')
const schedule = (id: string) => must(world.schedules.find(s => s.id === id), 'schedule')
const task = (id: string) => must(world.tasks.find(t => t.id === id && !t.turn), 'thread')
const modelOf = (agent: string) => world.models.find(m => m.id === world.agents.find(a => a.id === agent)?.model)
const info = (id: string): AgentInfo => ({ id, name: world.agents.find(a => a.id === id)?.name ?? 'Removed agent', model: modelOf(id)?.name ?? '' })
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const size = (text: string) => new TextEncoder().encode(text).length

// Tasks

const steps = (t: Task) => { const m = modelOf(t.agent); return m ? stepsOf(t, sampleNow(), m) : [] }
const measuredOf = (agent: string): Measured => modelOf(agent)?.price ? 'all' : 'none'
/** The time of the runs that are over. The one that goes on is added by the page. */
const workedMs = (t: Task) => sum(t.runs.map(r => r.state === 'working' ? 0 : msOf(r.plan)))
const runMs = (r: Run) => (endOf(r) ?? sampleNow()) - r.start
function used(t: Task): TaskInfo['used'] {
  const all = steps(t)
  return { ms: workedMs(t), tokens: sum(all.map(s => s.usage?.tokens ?? 0)), costMicros: sum(all.map(s => s.usage?.costMicros ?? 0)), measured: measuredOf(t.agent) }
}
const limitsOf = (t: Task) => world.schedules.find(x => x.id === t.by?.schedule)?.limits ?? everyone
const taskId = (t: Task) => `task-${t.id}`
const taskOf = (t: Task): TaskInfo => ({
  id: taskId(t), threadId: t.id, title: t.title, state: t.state, agent: info(t.agent), waitsFor: [], used: used(t), limit: { ms: limitsOf(t).ms, tokens: everyone.tokens, costMicros: limitsOf(t).micros },
  runningSince: t.state === 'working' ? t.runs.at(-1)!.start : null, waitsForCamera: false, backup: null, requestId: null, decisionId: null, createdAt: t.createdAt, updatedAt: touched(t, sampleNow()),
})
const isOpen = (t: Task) => t.state !== 'done' && t.state !== 'stopped'
const line = (t: Task): ThreadLine & { task: TaskInfo } => ({ id: t.id, title: t.title, createdAt: t.createdAt, task: taskOf(t), currentStep: t.state === 'working' ? steps(t).at(-1) ?? null : null })
const home = (t: Task): HomeTask => ({ ...line(t), project: { id: t.project, name: project(t.project).name } })
const fileInfo = (t: Task): FileInfo[] => t.file ? [{ versionId: `file-${t.id}`, path: t.file.path, version: 1, size: size(t.file.text), createdAt: touched(t, sampleNow()), untrusted: t.agent === 'researcher' }] : []
/** As soon as there is a place, the oldest one that waits begins. */
function fill() {
  for (const t of world.tasks.filter(x => x.state === 'queued').sort((a, b) => a.createdAt - b.createdAt)) {
    if (world.tasks.filter(x => x.state === 'working').length >= world.limits.atOnce) return
    t.state = 'working'
    t.runs.push({ start: sampleNow(), state: 'working', plan: [{ tool: null, target: null, ms: 4 * 60 * MIN, tokens: 1500 }] })
  }
}

// Schedules

function scheduleRuns(s: Schedule): ScheduleRunInfo[] {
  const made = world.tasks.filter(t => t.by?.schedule === s.id).map((t): [number, ScheduleRunInfo] => [t.createdAt, {
    day: t.by!.day, plannedAt: t.by!.planned, startedAt: t.createdAt, result: t.state === 'done' || t.state === 'stopped' ? t.state : 'open', reason: null,
    task: { taskId: taskId(t), threadId: t.id, state: t.state, used: used(t), runningSince: taskOf(t).runningSince },
  }])
  const not = world.skipped.filter(x => x.schedule === s.id).map((x): [number, ScheduleRunInfo] => [x.planned, { day: x.day, plannedAt: x.planned, startedAt: null, result: x.result, reason: x.reason, task: null }])
  return [...made, ...not].sort((a, b) => b[0] - a[0]).slice(0, 14).map(x => x[1])
}
function scheduleInfo(s: Schedule): ScheduleInfo {
  const runs = 4 * s.days.length + Math.max(...s.days.map(d => 1 + Number(s.days.includes(d % 7 + 1))))
  const done = world.tasks.filter(t => t.by?.schedule === s.id && t.state === 'done').slice(-10).map(t => used(t).costMicros)
  const priced = measuredOf(s.agentId) === 'all'
  const { project: _, changedAt: __, ...rest } = s
  return {
    ...rest, agent: world.agents.some(a => a.id === s.agentId) ? info(s.agentId) : null, agentPaused: !!world.agents.find(a => a.id === s.agentId)?.pausedAt, by: 'Sam', nextAt: startsOf(world, s, sampleNow(), sampleNow() + 15 * DAY)[0] ?? null,
    forecast: { runs, highestMicros: priced ? runs * s.limits.micros : null, expectedMicros: priced && done.length ? Math.round(runs * sum(done) / done.length) : null, dayLimitMicros: world.limits.dayMicros }, runs: scheduleRuns(s),
  }
}
const pausedOnes = (): PausedSchedule[] => world.schedules.flatMap(s => s.paused ? [{ id: s.id, title: s.title, projectId: s.project, projectName: project(s.project).name, why: s.paused.why, since: s.paused.at }] : [])
const fieldsIn = (b: ScheduleFields): ScheduleFields => ({ agentId: b.agentId, title: b.title, instructions: b.instructions, time: b.time, days: [...b.days].sort(), timeZone: b.timeZone, limits: b.limits })

// Agents and plugins

const dayIn = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t)
const midnight = () => Date.parse(`${dayIn(sampleNow())}T00:00:00+07:00`)
const MONDAY = at('2026-12-28', '00:00')
const special = (a: Agent) => a.builtin === 'coordinator' || a.builtin === 'designer'
const plugins: Omit<PluginInfo, 'agents'>[] = [{ id: 'web-search', name: 'Web search', version: '1.1.0', about: 'Finds pages on the public web and reads them as text.', tools: [{ name: 'web_search', does: 'Finds up to 8 pages.' }, { name: 'web_read', does: 'Reads one page as text.' }], access: [{ kind: 'web', text: 'Reads public pages over https, never a private address' }], secret: null, service: null }]
function detail(a: Agent): AgentDetail {
  const own = world.tasks.filter(t => t.agent === a.id)
  const runs = own.flatMap(t => t.runs.map((r, i) => {
    const calls = steps(t).filter(s => s.startedAt >= r.start && s.startedAt <= (endOf(r) ?? sampleNow()))
    return { runId: `run-${t.id}-${i}`, taskId: taskId(t), threadId: t.turn ? `chat-${t.project}` : t.id, projectId: t.project, title: t.title, state: r.state, startedAt: r.start, ms: runMs(r), tokensIn: sum(calls.map(s => s.usage?.tokensIn ?? 0)), tokensOut: sum(calls.map(s => s.usage?.tokensOut ?? 0)), calls: calls.filter(s => s.kind === 'tool').length, version: 1 }
  })).sort((x, y) => y.startedAt - x.startedAt)
  const week = runs.filter(r => r.startedAt >= MONDAY)
  const open = own.filter(t => !t.turn && isOpen(t)).sort((x, y) => Number(y.state === 'working') - Number(x.state === 'working') || y.createdAt - x.createdAt)[0]
  const fields: AgentFields = { name: a.name, about: a.about, prompt: a.prompt, department: a.department, maxOutputTokens: 32_000, limits: { ms: null, tokens: null, micros: null } }
  return {
    ...fields, id: a.id, builtin: a.builtin, paused: !!a.pausedAt, version: 1, model: modelOf(a.id) ? { name: modelOf(a.id)!.name, own: a.model !== 'standard' } : null,
    tools: ['list_files', 'read_file', 'write_file', 'ask_owner', 'hand_in', ...plugins.filter(p => a.plugins.includes(p.id)).flatMap(p => p.tools.map(t => t.name))],
    now: open ? { taskId: taskId(open), threadId: open.id, projectId: open.project, title: open.title, state: open.state, runId: null, runningSince: taskOf(open).runningSince, usedMs: used(open).ms, limitMs: limitsOf(open).ms } : null,
    usedTodayMs: sum(runs.filter(r => r.startedAt >= midnight()).map(r => r.ms)), weekMs: sum(week.map(r => r.ms)), runsWeek: week.length, tokensWeek: sum(week.map(r => r.tokensIn + r.tokensOut)),
    backup: 'same', backupNow: null, noBackup: 'none', backupName: null, added: '', limitsForAll: everyone,
    can: { pause: a.builtin !== 'coordinator', remove: a.builtin === null && !runs.length, copy: !special(a), restoreOriginal: a.builtin !== null, plugins: !special(a), skills: a.builtin !== 'coordinator' },
    isOriginal: a.builtin !== null, versions: [{ nr: 1, createdAt: a.createdAt, by: a.builtin ? null : 'Sam', changed: [] }], plugins: special(a) ? [] : plugins.map(p => ({ id: p.id, name: p.name, allowed: a.plugins.includes(p.id) })),
    skills: [], always: { used: 0, max: 40_000 }, runs: runs.slice(0, 20),
  }
}

// Projects

const inProject = (id: string) => world.tasks.filter(t => t.project === id && !t.turn)
const head = ({ id, name, goal, createdAt }: Project) => ({ id, name, goal, createdAt, chatThreadId: `chat-${id}` })
const question = (t: Task): QuestionInfo => ({ id: `question-${t.id}`, taskId: taskId(t), threadId: t.id, threadTitle: t.title, projectId: t.project, projectName: project(t.project).name, agent: info(t.agent), kind: t.question!.kind, reason: t.question!.reason, text: t.question!.text, choices: t.question!.choices, createdAt: touched(t, sampleNow()), decision: null })
const questions = () => world.tasks.filter(t => t.state === 'needs_you' && t.question).map(question).sort((a, b) => a.createdAt - b.createdAt)
const states: TaskState[] = ['waiting', 'queued', 'working', 'needs_you', 'stopped', 'done']
const post = (id: string, who: string | null, text: string, when: number, t: Task | null = null) => ({ id, author: who ? 'agent' : 'owner', agent: who ? info(who) : null, text, createdAt: when, delivery: 'delivered', finished: t && { taskId: taskId(t), threadId: t.id, title: t.title, files: fileInfo(t) }, decision: null })
const chat = (p: string) => [
  ...inProject(p).filter(t => !t.by).map(t => post(`wish-${t.id}`, null, t.asks, t.createdAt - 40_000)),
  ...inProject(p).filter(t => t.state === 'done').map(t => post(`end-${t.id}`, 'coordinator', `${t.title} is finished`, touched(t, sampleNow()) + 1000, t)),
  ...posts.filter(x => x.project === p).map((x, i) => ({ ...post(`own-${i}`, null, x.text, x.at), delivery: 'none' })),
].sort((a, b) => a.createdAt - b.createdAt)

// Spend

const rowsNow = () => spendOf(world, sampleNow())
function spendSum(rows: ReturnType<typeof spendOf>): SpendSum {
  const priced = rows.filter(r => r.priced)
  return { calls: rows.length, settledMicros: sum(priced.filter(r => !r.held).map(r => r.micros)), reservedMicros: sum(priced.filter(r => r.held).map(r => r.micros)), measured: priced.length === rows.length ? 'all' : priced.length ? 'some' : 'none', tokensIn: 0, tokensCached: 0, tokensOut: 0 }
}

type Body = Record<string, unknown>
const reads: [RegExp, (id: string, more: string) => object][] = [
  [/^\/api\/me$/, () => ({ signedIn: true, name: 'Sam', sessionId: 's', backupCodesLeft: 8 })],
  [/^\/api\/dashboard$/, () => dashboardOf(world, sampleNow(), { info, home, questions: questions(), paused: pausedOnes() })],
  [/^\/api\/questions$/, () => ({ questions: questions(), paused: pausedOnes() })],
  [/^\/api\/plugins$/, () => ({ plugins: plugins.map(p => ({ ...p, agents: world.agents.filter(a => !special(a)).map(a => ({ id: a.id, name: a.name, about: a.about, allowed: a.plugins.includes(p.id) })) })) })],
  [/^\/api\/skills$/, () => ({ skills: [] })],
  [/^\/api\/keys$/, () => ({ keys: [] })],
  [/^\/api\/sessions$/, () => ({ sessions: [{ id: 's', device: 'Chrome on Mac', createdAt: world.now - DAY, lastSeenAt: world.now, expiresAt: world.now + 20 * DAY, current: true }] })],
  [/^\/api\/agents$/, () => {
    const all = world.agents.map(detail)
    return {
      summary: { agents: all.length, working: world.tasks.filter(t => t.state === 'working').length, atOnce: world.limits.atOnce, weekMs: sum(all.map(a => a.weekMs)), weekTokens: sum(all.map(a => a.tokensWeek)) }, agents: all, departments: [...new Set(all.map(a => a.department).filter(Boolean))].sort(),
      runsToday: world.tasks.flatMap(t => t.runs.filter(r => r.start >= midnight()).map((r, i) => ({ agentId: t.agent, runId: `run-${t.id}-${i}`, taskId: taskId(t), threadId: t.turn ? `chat-${t.project}` : t.id, projectId: t.project, title: t.title, state: r.state, startedAt: r.start, endedAt: endOf(r) }))).sort((a, b) => a.startedAt - b.startedAt),
      day: { start: midnight(), now: sampleNow(), timeZone: ZONE }, template: { name: 'Editor', about: 'Reads texts and makes them clear.', prompt: 'You make texts clear.\n\n- Say each thing once.' },
    }
  }],
  [/^\/api\/agents\/([^/]+)$/, id => ({ agent: detail(agentRow(id)) })],
  [/^\/api\/agents\/([^/]+)\/versions\/1$/, id => { const d = detail(agentRow(id)); return { version: { name: d.name, about: d.about, prompt: d.prompt, department: d.department, maxOutputTokens: d.maxOutputTokens, limits: d.limits, nr: 1, createdAt: d.versions[0]!.createdAt } } }],
  [/^\/api\/limits$/, () => {
    const today = spendSum(rowsNow().filter(r => r.at >= midnight()))
    return {
      limits: { taskMs: everyone.ms, taskTokens: everyone.tokens, taskMicros: everyone.micros, dayMicros: world.limits.dayMicros, atOnce: world.limits.atOnce, timeZone: ZONE }, bounds,
      today: { day: TODAY, spentMicros: today.settledMicros + today.reservedMicros, limitMicros: world.limits.dayMicros + world.limits.extraMicros, measured: today.measured },
    }
  }],
  [/^\/api\/models$/, () => ({
    providers: world.models.length ? [{ id: 'own', name: 'Model service', format: 'openai', address: '', keyHeader: 'bearer', key: 'saved', keyAddedAt: world.now, keyUsedAt: world.now }] : [],
    models: world.models.map(m => ({ id: m.id, name: m.name, model: m.id, providerId: 'own', contextTokens: 1_000_000, maxOutputTokens: 131_072, price: m.price && { input: m.price.input * 1e6, cachedInput: m.price.input * 1e6, cacheWrite: null, output: m.price.output * 1e6 }, effort: null, extra: '{}', promptCache: false, readsPictures: 'yes', pictureTest: null, found: null, lastTest: null, rest: m.rest })),
    defaultModel: world.models[0]?.id ?? null, defaultBackup: null, uses: world.agents.map(a => ({ agent: { id: a.id, name: a.name }, choice: a.model === 'standard' ? null : a.model, backup: 'same', backupNow: null, noBackup: 'none' })),
  })],
  [/^\/api\/spend$/, () => {
    const rows = rowsNow().filter(r => r.at >= midnight() - 29 * DAY)
    const by = <T>(keys: T[], of: (r: typeof rows[number], k: T) => boolean) => keys.map(k => [k, spendSum(rows.filter(r => of(r, k)))] as const).filter(x => x[1].calls)
    return {
      timeZone: ZONE, days: Array.from({ length: 30 }, (_, i) => { const from = midnight() - (29 - i) * DAY; return { day: dayIn(from), ...spendSum(rows.filter(r => r.at >= from && r.at < from + DAY)) } }),
      agents: by(world.agents, (r, a) => r.task.agent === a.id).map(([a, s]) => ({ agent: info(a.id), ...s })), models: by(world.models, (r, m) => modelOf(r.task.agent) === m).map(([m, s]) => ({ model: m.name, ...s })),
      webSearch: { month: TODAY.slice(0, 7), service: 'searxng', searches: 0, pages: 0, credits: 0 },
    }
  }],
  [/^\/api\/projects$/, () => ({ projects: world.projects.map(p => ({ ...head(p), tasks: Object.fromEntries(states.map(s => [s, inProject(p.id).filter(t => t.state === s).length])), openQuestions: inProject(p.id).filter(t => t.state === 'needs_you').length })) })],
  [/^\/api\/projects\/([^/]+)$/, id => ({ project: head(project(id)), threads: inProject(id).map(line), coordinator: null })],
  [/^\/api\/projects\/([^/]+)\/posts$/, id => ({ threadId: `chat-${id}`, posts: chat(id) })],
  [/^\/api\/projects\/([^/]+)\/requests$/, () => ({ requests: [] })],
  [/^\/api\/projects\/([^/]+)\/schedules$/, id => ({ schedules: world.schedules.filter(s => s.project === project(id).id).map(scheduleInfo) })],
  [/^\/api\/projects\/([^/]+)\/files$/, id => ({ files: inProject(id).flatMap(t => fileInfo(t).map(f => ({ path: f.path, versions: [{ ...f, lines: t.file!.text.trimEnd().split('\n').length, agent: info(t.agent), taskId: taskId(t), taskState: t.state, threadId: t.id, threadTitle: t.title, direction: null }] }))) })],
  [/^\/api\/threads\/([^/]+)$/, id => {
    const t = task(id)
    return {
      project: { id: t.project, name: project(t.project).name }, thread: { id: t.id, title: t.title, createdAt: t.createdAt, isProjectChat: false },
      task: { ...taskOf(t), instructions: t.asks, agentVersion: 1, agentVersionNow: 1, skills: [] }, inputs: [], files: fileInfo(t), posts: [], question: t.state === 'needs_you' ? question(t) : null, steps: steps(t),
    }
  }],
]
const writes: [RegExp, (id: string, body: Body) => object][] = [
  [/^\/api\/questions\/question-([^/]+)\/answer$/, (id, b) => {
    const t = task(id)
    if (!t.question) throw new Refused(409, 'already_answered', 'This question was already answered.')
    const { answer } = b as unknown as AnswerRequest
    const { kind, reason } = t.question
    t.question = null
    if (kind === 'engine' && answer === 'stop') { t.state = 'stopped'; t.stoppedAt = reason === 'time' || reason === 'money' ? reason : null }
    else {
      // "More time" on the limit of a day raises that day once, also when several tasks ask.
      if (reason === 'day' && !world.limits.extraMicros) world.limits.extraMicros = world.limits.dayMicros
      t.state = 'queued'
    }
    fill()
    return { answered: true }
  }],
  [/^\/api\/tasks\/task-([^/]+)\/stop$/, id => {
    const t = task(id)
    const run = t.runs.at(-1)
    if (run?.state === 'working') {
      const ms = sampleNow() - run.start
      let before = 0
      run.plan = run.plan.flatMap(p => { const from = before; before += p.ms; return from >= ms ? [] : [{ ...p, ms: Math.min(p.ms, ms - from) }] })
      run.state = 'stopped'
    }
    Object.assign(t, { state: 'stopped', question: null })
    fill()
    return { stopped: true, state: 'stopped' }
  }],
  [/^\/api\/projects\/([^/]+)\/schedules$/, (id, b) => {
    const made: Schedule = { ...fieldsIn(b as unknown as NewScheduleRequest), id: `schedule-${event}`, project: project(id).id, version: 1, on: false, paused: null, createdAt: sampleNow(), changedAt: sampleNow() }
    world.schedules.push(made)
    return { scheduleId: made.id }
  }],
  [/^\/api\/schedules\/([^/]+)$/, (id, b) => { const s = schedule(id); Object.assign(s, fieldsIn(b as unknown as ChangeScheduleRequest), { version: s.version + 1, changedAt: sampleNow() }); return { version: s.version } }],
  [/^\/api\/schedules\/([^/]+)\/switch$/, (id, b) => { const s = schedule(id); Object.assign(s, { on: b.on, paused: null }, b.on ? { changedAt: sampleNow() } : {}); return { on: s.on } }],
  [/^\/api\/schedules\/([^/]+)\/run$/, id => {
    const s = schedule(id)
    if (world.tasks.some(t => t.by?.schedule === id && isOpen(t))) throw new Refused(409, 'in_use', 'The last run is still open. Finish or stop it first.')
    const made: Task = { id: `run-now-${event}`, project: s.project, agent: s.agentId, title: s.title, asks: s.instructions, state: 'queued', createdAt: sampleNow(), runs: [], turn: false, by: { schedule: id, day: null, planned: null }, file: null, question: null, stoppedAt: null }
    world.tasks.push(made)
    fill()
    return { taskId: taskId(made), threadId: made.id }
  }],
  [/^\/api\/schedules\/([^/]+)\/remove$/, id => { world.schedules.splice(world.schedules.indexOf(schedule(id)), 1); return { removed: true } }],
  [/^\/api\/projects$/, (_, b) => { const id = `project-${event}`; world.projects.push({ id, name: String(b.name), goal: String(b.goal), createdAt: sampleNow() }); return { projectId: id } }],
  [/^\/api\/projects\/([^/]+)\/posts$/, (id, b) => { posts.push({ project: id, text: String(b.text), at: sampleNow() }); return { postId: 'own', delivered: false, delivery: 'none' } }],
  [/^\/api\/plugins\/([^/]+)\/access$/, (id, b) => { const a = agentRow(String(b.agentId)); a.plugins = [...a.plugins.filter(p => p !== id), ...b.allowed ? [id] : []]; return { allowed: b.allowed } }],
  [/^\/api\/agents$/, (_, b) => {
    const f = b as unknown as NewAgentRequest
    const id = `agent-${event}`
    world.agents.push({ id, name: f.name, about: f.about, prompt: f.prompt, builtin: null, department: f.department, createdAt: sampleNow(), plugins: f.plugins, model: 'standard', pausedAt: null })
    return { agentId: id }
  }],
  [/^\/api\/agents\/([^/]+)$/, (id, b) => { const f = b as unknown as AgentFields; Object.assign(agentRow(id), { name: f.name, about: f.about, prompt: f.prompt, department: f.department }); return { version: 1 } }],
  [/^\/api\/agents\/([^/]+)\/pause$/, (id, b) => { agentRow(id).pausedAt = b.paused ? sampleNow() : null; return { paused: b.paused } }],
  [/^\/api\/limits$/, (_, b) => { const l = b.limits as Partial<LimitValues>; if (l.dayMicros) world.limits.dayMicros = l.dayMicros; if (l.atOnce) { world.limits.atOnce = l.atOnce; fill() } return { limits: l } }],
]

window.fetch = async (input, init) => {
  if (down()) throw new TypeError('The server of the sketch is away.')
  const url = String(input)
  const headers = { date: new Date(sampleNow()).toUTCString() }
  try {
    const file = /^\/api\/files\/file-(.+)$/.exec(url)
    if (file) return new Response(task(decodeURIComponent(file[1]!)).file?.text ?? '', { headers })
    const change = init?.method === 'POST'
    for (const [path, answer] of change ? writes : reads) {
      const m = path.exec(url)
      if (!m) continue
      if (!change) asked.add(url)
      const id = decodeURIComponent(m[1] ?? '')
      const body = change ? (answer as typeof writes[number][1])(id, JSON.parse(String(init!.body)) as Body) : (answer as typeof reads[number][1])(id, '')
      if (change) { event++; setTimeout(tell, 20) }
      return Response.json({ ...body, asOf: String(event) }, { headers })
    }
    throw new Refused(400, 'bad_input', 'This sketch does not do that.')
  } catch (e) {
    const r = e instanceof Refused ? e : new Refused(500, 'internal', 'Something is wrong in this sketch.')
    if (!(e instanceof Refused)) console.error(e)
    return Response.json({ error: r.code, message: r.message }, { status: r.status, headers })
  }
}
/** The live stream: open, and quiet. */
window.EventSource = class {
  onopen?: () => void
  onerror?: () => void
  constructor() { streams.add(this); setTimeout(() => down() ? this.onerror?.() : this.onopen?.(), 0) }
  addEventListener() {}
  close() { streams.delete(this) }
} as unknown as typeof EventSource
