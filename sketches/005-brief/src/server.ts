// Answers the pages of the app in place of the server, with the types of the real API. Nothing leaves this page.
import type {
  AgentDetail, AgentFields, AgentInfo, AgentUse, AnswerRequest, BriefInfo, ChangeScheduleRequest, FileInfo, MarkBriefRequest, MarkStoryRequest, NewAgentRequest, NewScheduleRequest, PluginInfo, QuestionInfo,
  ScheduleFields, ScheduleInfo, ScheduleRunInfo, SizedFile, SkillDetail, SkillSetting, TaskInfo, TaskState, ThreadLine,
} from '../../../server/src/api-types.ts'
import { changed } from '@web/state/live'
import skillText from '../../../plugins/morning-brief/skills/morning-brief/SKILL.md?raw'
import { MODEL, price, stepsOf, suggested, TODAY, worldOf, type Agent, type Project, type Run, type Scene, type Schedule, type World } from './data.ts'
import type { CataloguePlugin } from './missing.ts'
import { feeds, olderWords } from './texts.ts'

const MIN = 60_000
const DAY = 24 * 60 * MIN
const everyone = { ms: 20 * MIN, tokens: 1_000_000, micros: 2_000_000 }
const DAY_LIMIT = 5_000_000
const bounds = { taskMs: { min: MIN, max: 240 * MIN }, taskTokens: { min: 10_000, max: 20_000_000 }, taskMicros: { min: 10_000, max: 100_000_000 }, dayMicros: { min: 10_000, max: 1_000_000_000 }, atOnce: { min: 1, max: 10 } }

let world: World = worldOf('usual')
let opened = Date.now()
let event = 1
let posts: { project: string, text: string, at: number }[] = []
let uses: Record<string, AgentUse> = {}
let paused = new Set<string>()
const asked = new Set<string>()
const sampleNow = () => world.now + Date.now() - opened
/** As the live stream does it: every answer that is shown comes again. */
const tell = () => changed([...asked], String(event))
export function resetServer(scene: Scene) {
  world = worldOf(scene)
  opened = Date.now()
  posts = []
  uses = {}
  paused = new Set()
  event++
  tell()
}

class Refused extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code }
}
const must = <T>(x: T | undefined, what: string): T => { if (x === undefined) throw new Refused(404, 'not_found', `There is no such ${what}.`); return x }
const agentRow = (id: string) => must(world.agents.find(a => a.id === id), 'agent')
const project = (id: string) => must(world.projects.find(p => p.id === id), 'project')
const schedule = (id: string) => must(world.schedules.find(s => s.id === id), 'schedule')
const run = (id: string) => must(world.runs.find(r => r.id === id), 'thread')
const info = (id: string): AgentInfo => ({ id, name: world.agents.find(a => a.id === id)?.name ?? 'Removed agent', model: MODEL.name })
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const size = (text: string) => new TextEncoder().encode(text).length

// Tasks

const steps = (r: Run) => stepsOf(r, sampleNow(), world.priced)
const taskId = (r: Run) => `task-${r.id}`
function used(r: Run): TaskInfo['used'] {
  const all = steps(r)
  return { ms: r.state === 'working' ? 0 : sum(all.map(s => s.endedAt === null ? 0 : s.endedAt - s.startedAt)), tokens: sum(all.map(s => s.usage?.tokens ?? 0)), costMicros: sum(all.map(s => s.usage?.costMicros ?? 0)), measured: world.priced ? 'all' : 'none' }
}
const endOf = (r: Run) => r.state === 'working' ? sampleNow() : r.start + used(r).ms
const limitsOf = (r: Run) => { const s = world.schedules.find(x => x.id === r.by?.schedule); return s ? s.limits : everyone }
const taskOf = (r: Run): TaskInfo => ({
  id: taskId(r), threadId: r.id, title: r.title, state: r.state, agent: info(r.agent), waitsFor: [], used: used(r), limit: { ms: limitsOf(r).ms, tokens: everyone.tokens, costMicros: limitsOf(r).micros },
  runningSince: r.state === 'working' ? r.start : null, waitsForCamera: false, backup: null, requestId: null, decisionId: null, createdAt: r.start, updatedAt: endOf(r),
})
const isOpen = (r: Run) => r.state === 'working' || r.state === 'needs_you'
const line = (r: Run): ThreadLine => ({ id: r.id, title: r.title, createdAt: r.start, task: taskOf(r), currentStep: r.state === 'working' ? steps(r).at(-1) ?? null : null })

// Briefs and files

const fileOf = (r: Run) => r.brief ? { path: `briefs/${r.by?.day ?? TODAY}.md`, text: `# ${r.brief.title}\n\n${[r.brief.intro, ...r.brief.stories.map(s => `## ${s.title}\n\n${s.source}, ${s.topic}\n\n${s.text}\n\nWhy it matters: ${s.why}`)].filter(Boolean).join('\n\n')}\n` } : r.state === 'done' ? r.file : null
const fileInfo = (r: Run): FileInfo[] => { const f = fileOf(r); return f ? [{ versionId: `file-${r.id}`, path: f.path, version: 1, size: size(f.text), createdAt: endOf(r), untrusted: r.agent !== 'product-manager' }] : [] }
const briefOf = (r: Run): BriefInfo => ({
  id: r.id, projectId: r.project, taskId: taskId(r), threadId: r.id, versionId: `file-${r.id}`, day: r.by?.day ?? TODAY, createdAt: endOf(r),
  title: r.brief!.title, intro: r.brief!.intro, stories: r.brief!.stories.map((s, i) => ({ ...s, nr: i + 1 })), failed: r.brief!.failed, mark: r.brief!.mark,
})
const withBrief = (r: Run) => r.brief !== null && r.state === 'done'

// Schedules, with the rules of server/src/engine/schedules.ts and server/src/views/schedules.ts

const dayIn = (at: number, zone: string) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
function moment(day: string, time: string, zone: string): number {
  const wanted = Date.parse(`${day}T${time}:00Z`)
  const shown = (at: number) => Date.parse(`${new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'medium' }).format(at).replace(' ', 'T')}Z`)
  const guess = wanted - (shown(wanted) - wanted)
  return guess - (shown(guess) - wanted)
}
function nextOf(s: Schedule): number | null {
  if (!s.on) return null
  const usedUp = new Set([...world.runs.flatMap(r => r.by?.schedule === s.id ? [r.by.day] : []), ...world.skipped.flatMap(x => x.schedule === s.id ? [x.day] : [])])
  for (let i = 0; i < 16; i++) {
    const day = dayIn(sampleNow() + i * DAY, s.timeZone)
    const at = moment(day, s.time, s.timeZone)
    if (s.days.includes(new Date(`${day}T00:00:00Z`).getUTCDay() || 7) && at > Math.max(sampleNow(), s.changedAt) && !usedUp.has(day)) return at
  }
  return null
}
function forecast(s: Schedule): ScheduleInfo['forecast'] {
  const runs = 4 * s.days.length + Math.max(...s.days.map(d => 1 + Number(s.days.includes(d % 7 + 1))))
  const done = world.runs.filter(r => r.by?.schedule === s.id && r.state === 'done').slice(-10).map(r => used(r).costMicros)
  return { runs, highestMicros: world.priced ? runs * s.limits.micros : null, expectedMicros: world.priced && done.length ? Math.round(runs * sum(done) / done.length) : null, dayLimitMicros: DAY_LIMIT }
}
function runsOfSchedule(s: Schedule): ScheduleRunInfo[] {
  const made = world.runs.filter(r => r.by?.schedule === s.id).map((r): [number, ScheduleRunInfo] => [r.start, {
    day: r.by!.day, plannedAt: r.by!.planned, startedAt: r.start, result: r.state === 'done' || r.state === 'stopped' ? r.state : 'open', reason: null,
    task: { taskId: taskId(r), threadId: r.id, state: r.state, used: used(r), runningSince: r.state === 'working' ? r.start : null },
  }])
  const not = world.skipped.filter(x => x.schedule === s.id).map((x): [number, ScheduleRunInfo] => [x.planned, { day: x.day, plannedAt: x.planned, startedAt: null, result: x.result, reason: x.reason, task: null }])
  return [...made, ...not].sort((a, b) => b[0] - a[0]).slice(0, 14).map(x => x[1])
}
const scheduleInfo = ({ project: _, changedAt: __, ...s }: Schedule): ScheduleInfo => {
  const full = schedule(s.id)
  return { ...s, agent: world.agents.some(a => a.id === s.agentId) ? info(s.agentId) : null, by: 'Sam', nextAt: nextOf(full), forecast: forecast(full), runs: runsOfSchedule(full) }
}
const fieldsIn = (b: ScheduleFields): ScheduleFields => ({ agentId: b.agentId, title: b.title, instructions: b.instructions, time: b.time, days: [...b.days].sort(), timeZone: b.timeZone, limits: b.limits })

// Skills and plugins

const settings: SkillSetting[] = [
  { id: 'topics', label: 'Topics', kind: 'text', value: 'Balcony plants; rules for small shops', choices: [] }, { id: 'sources', label: 'Sources', kind: 'text', value: feeds.join(' '), choices: [] },
  { id: 'language', label: 'Language', kind: 'text', value: 'English', choices: [] }, { id: 'most-stories', label: 'Most stories', kind: 'number', value: '5', choices: [] }, { id: 'most-words', label: 'Most words', kind: 'number', value: '350', choices: [] },
]
const SKILL = 'morning-brief'
const about = /^description: (.+)$/m.exec(skillText)![1]!
const corpo = `${JSON.stringify({ settings: settings.map(({ choices: _, ...s }) => s) }, null, 2)}\n`
const skillFiles: SizedFile[] = [{ path: 'SKILL.md', text: skillText, size: size(skillText) }, { path: 'corpo.json', text: corpo, size: size(corpo) }]
const useOf = (a: Agent): AgentUse => uses[a.id] ?? { on: a.skills.includes(SKILL), use: 'fits', values: {} }
const canLearn = () => world.agents.filter(a => a.builtin !== 'coordinator')
const skillMade = () => world.scene === 'installed' || world.scene === 'fresh' ? world.now : Date.parse('2026-12-25T20:15:00+07:00')
const skillDetail = (): SkillDetail => ({
  id: SKILL, name: SKILL, description: about, version: 1, files: skillFiles.length, bytes: sum(skillFiles.map(f => f.size)), changedAt: skillMade(),
  openedThisWeek: world.runs.filter(r => r.agent === 'news-editor' && r.start >= Date.parse('2026-12-28T00:00:00+07:00')).length, problem: null, body: skillText.split('---\n').slice(2).join('---\n').trim(), settings, broken: null, allFiles: skillFiles, needs: [],
  agents: canLearn().map(a => ({ id: a.id, name: a.name, ...useOf(a), effective: Object.fromEntries(settings.map(s => [s.id, useOf(a).values[s.id] ?? s.value])) })),
  versions: [{ nr: 1, createdAt: skillMade(), by: null, changed: [] }],
})
const special = (a: Agent) => a.builtin === 'coordinator' || a.builtin === 'designer'
const plugins: Omit<PluginInfo, 'agents'>[] = [
  { id: 'web-search', name: 'Web search', version: '1.1.0', about: 'Finds pages on the public web and reads them as text.', tools: [{ name: 'web_search', does: 'Finds up to 8 pages.' }, { name: 'web_read', does: 'Reads one page as text.' }], access: [{ kind: 'web', text: 'Reads public pages over https, never a private address' }], secret: null, service: null },
  { id: 'news-feeds', name: 'News feeds', version: '1.0.0', about: 'Reads what is new in the feeds that you chose, and saves a brief that an agent made of it.', tools: [{ name: 'read_feeds', does: 'Reads up to 20 feeds at once.' }, { name: 'hand_in_brief', does: 'Saves a brief with up to 10 stories and ends the task.' }], access: [{ kind: 'web', text: 'Reads public feeds over https, never a private address' }, { kind: 'files', text: 'Saves each brief in the folder "briefs" of the project' }], secret: null, service: null },
]
const catalogue = (): CataloguePlugin[] => [{
  id: SKILL, name: 'Morning brief', version: '1.0.0', publisher: 'Corpo', about: 'A short brief about your topics, made by an agent from the feeds that you choose.', installed: world.installed,
  skills: [{ id: SKILL, name: SKILL, description: about }], suggested,
  needs: [{ id: 'news-feeds', name: 'News feeds', why: 'To read what is new and to save the brief' }, { id: 'web-search', name: 'Web search', why: 'To open the pages behind a story' }],
}]

// Agents

const midnight = () => moment(dayIn(sampleNow(), 'Asia/Jakarta'), '00:00', 'Asia/Jakarta')
const MONDAY = Date.parse('2026-12-28T00:00:00+07:00')
function detail(a: Agent): AgentDetail {
  const own = world.runs.filter(r => r.agent === a.id).reverse()
  const runs = own.map(r => { const all = steps(r); return { runId: `run-${r.id}`, taskId: taskId(r), threadId: r.id, projectId: r.project, title: r.title, state: r.state === 'needs_you' ? 'asked' as const : r.state, startedAt: r.start, ms: endOf(r) - r.start, tokensIn: sum(all.map(s => s.usage?.tokensIn ?? 0)), tokensOut: sum(all.map(s => s.usage?.tokensOut ?? 0)), calls: all.filter(s => s.kind === 'tool').length, version: 1 } })
  const week = runs.filter(r => r.startedAt >= MONDAY)
  const open = own.find(r => r.state === 'working') ?? own.find(isOpen)
  const fields: AgentFields = { name: a.name, about: a.about, prompt: a.prompt, department: '', maxOutputTokens: 32_000, limits: { ms: null, tokens: null, micros: null } }
  const mine = plugins.filter(p => a.plugins.includes(p.id))
  return {
    ...fields, id: a.id, builtin: a.builtin, paused: paused.has(a.id), version: 1, model: { name: MODEL.name, own: false },
    tools: ['list_files', 'read_file', 'write_file', 'ask_owner', 'hand_in', ...useOf(a).on ? ['open_skill'] : [], ...mine.flatMap(p => p.tools.map(t => t.name))],
    now: open ? { taskId: taskId(open), threadId: open.id, projectId: open.project, title: open.title, state: open.state, runId: null, runningSince: open.state === 'working' ? open.start : null, usedMs: used(open).ms, limitMs: limitsOf(open).ms } : null,
    usedTodayMs: sum(runs.filter(r => r.startedAt >= midnight()).map(r => r.ms)), weekMs: sum(week.map(r => r.ms)), runsWeek: week.length, tokensWeek: sum(week.map(r => r.tokensIn + r.tokensOut)),
    backup: 'same', backupNow: null, noBackup: 'none', backupName: null, added: '', limitsForAll: everyone,
    can: { pause: a.builtin !== 'coordinator', remove: a.builtin === null && !runs.length, copy: !special(a), restoreOriginal: a.builtin !== null, plugins: !special(a), skills: a.builtin !== 'coordinator' },
    isOriginal: a.builtin !== null, versions: [{ nr: 1, createdAt: a.createdAt, by: a.builtin ? null : 'Sam', changed: [] }],
    plugins: special(a) ? [] : plugins.map(p => ({ id: p.id, name: p.name, allowed: a.plugins.includes(p.id) })),
    skills: world.installed && a.builtin !== 'coordinator' ? [{ id: SKILL, name: SKILL, description: about, settings, ...useOf(a) }] : [], always: { used: useOf(a).on && useOf(a).use === 'always' ? skillText.length : 0, max: 40_000 }, runs: runs.slice(0, 20),
  }
}

// Projects

const inProject = (id: string) => world.runs.filter(r => r.project === id)
const head = (p: Project) => ({ ...p, chatThreadId: `chat-${p.id}` })
const question = (r: Run): QuestionInfo => ({ id: `question-${r.id}`, taskId: taskId(r), threadId: r.id, threadTitle: r.title, projectId: r.project, projectName: project(r.project).name, agent: info(r.agent), kind: 'agent', reason: 'agent', text: r.question!.text, choices: r.question!.choices.map(c => ({ id: c, label: c })), createdAt: r.start + used(r).ms, decision: null })
const questions = () => world.runs.filter(r => r.state === 'needs_you').map(question)
const states: TaskState[] = ['waiting', 'queued', 'working', 'needs_you', 'stopped', 'done']
const post = (id: string, who: string | null, text: string, at: number, r: Run | null = null) => ({ id, author: who ? 'agent' : 'owner', agent: who ? info(who) : null, text, createdAt: at, delivery: 'delivered', finished: r && { taskId: taskId(r), threadId: r.id, title: r.title, files: fileInfo(r) }, decision: null })
const chat = (p: string) => [
  ...inProject(p).filter(r => !r.by).map(r => post(`wish-${r.id}`, null, r.asks, r.start - 40_000)),
  ...inProject(p).filter(r => r.state === 'done').map(r => post(`end-${r.id}`, 'coordinator', `${r.title} is finished`, endOf(r) + 1000, r)),
  ...posts.filter(x => x.project === p).map((x, i) => ({ ...post(`own-${i}`, null, x.text, x.at), delivery: 'none' })),
].sort((a, b) => a.createdAt - b.createdAt)

type Body = Record<string, unknown>
const reads: [RegExp, (id: string, more: string) => object][] = [
  [/^\/api\/me$/, () => ({ signedIn: true, name: 'Sam', sessionId: 's', backupCodesLeft: 8 })],
  [/^\/api\/questions$/, () => ({ questions: questions() })],
  [/^\/api\/catalogue$/, () => ({ plugins: catalogue() })],
  [/^\/api\/plugins$/, () => ({ plugins: plugins.map(p => ({ ...p, agents: world.agents.filter(a => !special(a)).map(a => ({ id: a.id, name: a.name, about: a.about, allowed: a.plugins.includes(p.id) })) })) })],
  [/^\/api\/skills$/, () => ({ skills: world.installed ? [skillDetail()].map(s => ({ ...s, agents: s.agents.filter(a => a.on).map(({ id, name }) => ({ id, name })) })) : [] })],
  [/^\/api\/skills\/morning-brief$/, () => { if (!world.installed) throw new Refused(404, 'not_found', 'There is no such skill.'); return { skill: skillDetail() } }],
  [/^\/api\/skills\/morning-brief\/versions\/1$/, () => ({ version: { nr: 1, createdAt: skillMade(), name: SKILL, description: about, files: skillFiles, settings } })],
  [/^\/api\/agents$/, () => {
    const all = world.agents.map(detail)
    return {
      summary: { agents: all.length, working: world.runs.filter(r => r.state === 'working').length, atOnce: 3, weekMs: sum(all.map(a => a.weekMs)), weekTokens: sum(all.map(a => a.tokensWeek)) }, agents: all, departments: [],
      runsToday: all.flatMap(a => a.runs.filter(r => r.startedAt >= midnight()).map(r => ({ agentId: a.id, runId: r.runId, taskId: r.taskId, threadId: r.threadId, projectId: r.projectId, title: r.title, state: r.state, startedAt: r.startedAt, endedAt: r.state === 'working' ? null : r.startedAt + r.ms }))).sort((a, b) => a.startedAt - b.startedAt),
      day: { start: midnight(), now: sampleNow(), timeZone: 'Asia/Jakarta' }, template: { name: 'Copywriter', about: 'Writes short, clear texts for pages, posts and messages.', prompt: 'You write short, clear texts.\n\n- Use only facts from the task or the files.\n- Say each thing once.' },
    }
  }],
  [/^\/api\/agents\/([^/]+)$/, id => ({ agent: detail(agentRow(id)) })],
  [/^\/api\/agents\/([^/]+)\/versions\/1$/, id => { const d = detail(agentRow(id)); return { version: { name: d.name, about: d.about, prompt: d.prompt, department: '', maxOutputTokens: d.maxOutputTokens, limits: d.limits, nr: 1, createdAt: d.versions[0]!.createdAt } } }],
  [/^\/api\/limits$/, () => ({
    limits: { taskMs: everyone.ms, taskTokens: everyone.tokens, taskMicros: everyone.micros, dayMicros: DAY_LIMIT, atOnce: 3, timeZone: 'Asia/Jakarta' }, bounds,
    today: { day: TODAY, spentMicros: sum(world.runs.filter(r => r.start >= midnight()).map(r => used(r).costMicros)), limitMicros: DAY_LIMIT, measured: world.priced ? 'all' : 'none' },
  })],
  [/^\/api\/models$/, () => ({
    providers: [{ id: 'own', name: 'Model service', format: 'openai', address: '', keyHeader: 'bearer', key: 'saved', keyAddedAt: world.now, keyUsedAt: world.now }],
    models: [{ ...MODEL, model: MODEL.id, providerId: 'own', contextTokens: 1_000_000, maxOutputTokens: 131_072, price: world.priced ? price : null, effort: null, extra: '{}', promptCache: false, readsPictures: 'yes', pictureTest: null, found: null, lastTest: null, rest: null }],
    defaultModel: MODEL.id, defaultBackup: null, uses: world.agents.map(a => ({ agent: { id: a.id, name: a.name }, choice: null, backup: 'same', backupNow: null, noBackup: 'none' })),
  })],
  [/^\/api\/spend$/, () => ({ timeZone: 'Asia/Jakarta', days: [], agents: [], models: [], webSearch: { month: TODAY.slice(0, 7), service: 'searxng', searches: 0, pages: 0, credits: 0 } })],
  [/^\/api\/projects$/, () => ({ projects: world.projects.map(p => ({ ...head(p), tasks: Object.fromEntries(states.map(s => [s, inProject(p.id).filter(r => r.state === s).length])), openQuestions: inProject(p.id).filter(r => r.state === 'needs_you').length })) })],
  [/^\/api\/projects\/([^/]+)$/, id => ({ project: head(project(id)), threads: inProject(id).map(line), coordinator: null })],
  [/^\/api\/projects\/([^/]+)\/posts$/, id => ({ threadId: `chat-${id}`, posts: chat(id) })],
  [/^\/api\/projects\/([^/]+)\/requests$/, () => ({ requests: [] })],
  [/^\/api\/projects\/([^/]+)\/briefs$/, id => ({ briefs: inProject(project(id).id).filter(withBrief).map(briefOf).reverse().slice(0, 30) })],
  [/^\/api\/projects\/([^/]+)\/schedules$/, id => ({ schedules: world.schedules.filter(s => s.project === project(id).id).map(scheduleInfo) })],
  [/^\/api\/projects\/([^/]+)\/files$/, id => ({ files: inProject(id).flatMap(r => fileInfo(r).map(f => ({ path: f.path, versions: [{ ...f, lines: fileOf(r)!.text.trimEnd().split('\n').length, agent: info(r.agent), taskId: taskId(r), taskState: r.state, threadId: r.id, threadTitle: r.title, direction: null }] }))) })],
  [/^\/api\/briefs\/([^/]+)$/, id => ({ brief: briefOf(must(world.runs.find(r => r.id === id && withBrief(r)), 'brief')) })],
  [/^\/api\/threads\/([^/]+)$/, id => {
    const r = run(id)
    const opens = r.agent === 'news-editor' && r.by !== null
    return {
      project: { id: r.project, name: project(r.project).name }, thread: { id: r.id, title: r.title, createdAt: r.start, isProjectChat: false },
      task: { ...taskOf(r), instructions: r.asks, agentVersion: 1, agentVersionNow: 1, skills: opens ? [{ id: SKILL, name: SKILL, version: 1, use: 'fits', opened: true, versionNow: 1 }] : [] },
      inputs: [], files: fileInfo(r), posts: [], question: r.state === 'needs_you' ? question(r) : null, steps: steps(r),
    }
  }],
]
const free = (name: string, but?: string) => { if (world.agents.some(a => a.id !== but && a.name.toLowerCase() === name.toLowerCase())) throw new Refused(409, 'in_use', 'Another agent has this name.') }
const writes: [RegExp, (id: string, body: Body, more: string) => object][] = [
  [/^\/api\/catalogue\/morning-brief\/install$/, () => { world.installed = true; return { installed: true } }],
  [/^\/api\/briefs\/([^/]+)\/mark$/, (id, b) => { run(id).brief!.mark = (b as unknown as MarkBriefRequest).mark; return { saved: true } }],
  [/^\/api\/briefs\/([^/]+)\/stories\/(\d+)\/mark$/, (id, b, nr) => { run(id).brief!.stories[Number(nr) - 1]!.mark = (b as unknown as MarkStoryRequest).mark; return { saved: true } }],
  [/^\/api\/projects\/([^/]+)\/schedules$/, (id, b) => {
    const made: Schedule = { ...fieldsIn(b as unknown as NewScheduleRequest), id: `schedule-${event}`, project: project(id).id, version: 1, on: false, paused: null, createdAt: sampleNow(), changedAt: sampleNow() }
    world.schedules.push(made)
    return { scheduleId: made.id }
  }],
  [/^\/api\/schedules\/([^/]+)$/, (id, b) => {
    const s = schedule(id)
    const to = b as unknown as ChangeScheduleRequest
    if (to.basedOn !== s.version) throw new Refused(409, 'changed', 'This schedule was changed in the meantime. Load the page again and repeat your change.')
    const next = fieldsIn(to)
    if (next.time !== s.time || next.days.join() !== s.days.join() || next.timeZone !== s.timeZone) s.changedAt = sampleNow()
    Object.assign(s, next, { version: s.version + 1 })
    return { version: s.version }
  }],
  [/^\/api\/schedules\/([^/]+)\/switch$/, (id, b) => { const s = schedule(id); Object.assign(s, { on: b.on, paused: null }, b.on ? { changedAt: sampleNow() } : {}); return { on: s.on } }],
  [/^\/api\/schedules\/([^/]+)\/run$/, id => {
    const s = schedule(id)
    if (world.runs.some(r => r.by?.schedule === id && isOpen(r))) throw new Refused(409, 'in_use', 'The last run is still open. Finish or stop it first.')
    if (!world.agents.some(a => a.id === s.agentId)) throw new Refused(400, 'bad_input', 'Its agent was removed. So nothing was started.')
    const like = world.runs.find(r => r.by?.schedule === 'morning') ?? worldOf('usual').runs.find(r => r.by?.schedule === 'morning')!
    const made: Run = { ...like, id: `run-now-${event}`, project: s.project, agent: s.agentId, title: s.title, asks: s.instructions, start: sampleNow(), state: 'working', plan: [...like.plan, { tool: null, target: null, ms: 900_000, tokens: 2000 }], by: { schedule: id, day: null, planned: null }, brief: null, question: null }
    world.runs.push(made)
    return { taskId: taskId(made), threadId: made.id }
  }],
  [/^\/api\/schedules\/([^/]+)\/remove$/, id => { world.schedules.splice(world.schedules.indexOf(schedule(id)), 1); return { removed: true } }],
  [/^\/api\/questions\/question-([^/]+)\/answer$/, (id, b) => {
    const r = run(id)
    const stop = (b as unknown as AnswerRequest).answer === 'Stop'
    Object.assign(r, { question: null, state: stop ? 'stopped' : 'done', brief: !stop && r.by ? olderWords()[0]! : null })
    return { answered: true }
  }],
  [/^\/api\/tasks\/task-([^/]+)\/stop$/, id => {
    const r = run(id)
    const n = steps(r).filter(s => s.endedAt !== null).length
    Object.assign(r, { state: 'stopped', question: null, plan: r.plan.slice(0, n) })
    return { stopped: true, state: 'stopped' }
  }],
  [/^\/api\/projects$/, (_, b) => { const id = `project-${event}`; world.projects.push({ id, name: String(b.name), goal: String(b.goal), createdAt: sampleNow() }); return { projectId: id } }],
  [/^\/api\/projects\/([^/]+)\/posts$/, (id, b) => { posts.push({ project: id, text: String(b.text), at: sampleNow() }); return { postId: 'own', delivered: false, delivery: 'none' } }],
  [/^\/api\/skills\/morning-brief\/agents\/([^/]+)$/, (id, b) => { const { on, use, values } = b as unknown as AgentUse; agentRow(id); uses[id] = { on, use, values }; return { saved: true } }],
  [/^\/api\/plugins\/([^/]+)\/access$/, (id, b) => { const a = agentRow(String(b.agentId)); a.plugins = [...a.plugins.filter(p => p !== id), ...b.allowed ? [id] : []]; return { allowed: b.allowed } }],
  [/^\/api\/agents$/, (_, b) => {
    const f = b as unknown as NewAgentRequest
    free(f.name)
    const id = `agent-${event}`
    world.agents.push({ id, name: f.name, about: f.about, prompt: f.prompt, builtin: null, createdAt: sampleNow(), skills: [], plugins: f.plugins })
    for (const s of f.skills ?? []) uses[id] = { on: true, use: s.use, values: s.values }
    return { agentId: id }
  }],
  [/^\/api\/agents\/([^/]+)$/, (id, b) => { const f = b as unknown as AgentFields; free(f.name, id); Object.assign(agentRow(id), { name: f.name, about: f.about, prompt: f.prompt }); return { version: 1 } }],
  [/^\/api\/agents\/([^/]+)\/pause$/, (id, b) => { if (b.paused) paused.add(id); else paused.delete(id); return { paused: b.paused } }],
  [/^\/api\/agents\/([^/]+)\/remove$/, id => { world.agents.splice(world.agents.indexOf(agentRow(id)), 1); return { removed: true } }],
  [/^\/api\/models\/choose(-backup)?$/, () => ({ saved: true })],
]

window.fetch = async (input, init) => {
  const url = String(input)
  const headers = { date: new Date(sampleNow()).toUTCString() }
  try {
    const file = /^\/api\/files\/file-(.+)$/.exec(url)
    if (file) return new Response(fileOf(run(decodeURIComponent(file[1]!)))?.text ?? '', { headers })
    const change = init?.method === 'POST'
    for (const [path, answer] of change ? writes : reads) {
      const m = path.exec(url)
      if (!m) continue
      if (!change) asked.add(url)
      const [a, b] = [decodeURIComponent(m[1] ?? ''), m[2] ?? '']
      const body = change ? (answer as typeof writes[number][1])(a, JSON.parse(String(init!.body)) as Body, b) : (answer as typeof reads[number][1])(a, b)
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
  constructor() { setTimeout(() => this.onopen?.(), 0) }
  addEventListener() {}
  close() {}
} as unknown as typeof EventSource
