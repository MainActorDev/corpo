// Answers the pages of the app in place of the server. Nothing leaves this page.
import type { AgentDetail, AgentFields, AgentInfo, FileInfo, Step, TaskInfo, ThreadLine } from '../../../server/src/api-types.ts'
import { reactive } from 'vue'
import { NOW, sampleNow, sampleSkills, tasks, type Task } from './data.ts'
import { mainText } from './skills.ts'
import { changed } from '@web/state/live'

const MIN = 60_000
const limits = { ms: 20 * MIN, tokens: 1_000_000, micros: 2_000_000 }
const model = { id: 'glm', name: 'GLM-5.4' }
const midnight = new Date(NOW).setHours(0, 0, 0, 0)
const PROJECT = 'website'
const web = [{ name: 'web_search', does: 'Finds up to 8 pages.' }, { name: 'web_read', does: 'Reads one page as text.' }]
const basic = ['list_files', 'read_file', 'write_file', 'ask_owner', 'hand_in']

type Kept = AgentDetail['versions'][number] & { fields: AgentFields }
interface Agent { id: string, builtin: string | null, paused: boolean, web: boolean, model: string | null, versions: Kept[] }
const noLimits = { ms: null, tokens: null, micros: null }
const first = (id: string, name: string, about: string, prompt: string, out: number): Agent => ({
  id, builtin: id, paused: false, web: id === 'researcher', model: null,
  versions: [{ nr: 1, createdAt: new Date(2026, 11, 7, 9, 0).getTime(), by: null, changed: [], fields: { name, about, prompt, department: '', maxOutputTokens: out, limits: { ...noLimits } } }],
})
const firstAgents = () => [
  first('coordinator', 'Coordinator', 'Reads the project chat and decides who works.', 'You read what the owner writes and decide who works next.\n\n- Give each task to the one agent that fits best.\n- Say in one sentence why.\n- Ask the owner when two answers are possible.', 8000),
  first('researcher', 'Researcher', 'Finds facts on the web, compares options and writes them down with links.', 'You are the Researcher. You find facts and write them down with links.\n\n1. Read the task and every file you were given.\n2. Search, and open the pages that matter.\n3. Write one Markdown file. Put the answer first.\n4. Call hand_in.\n\nNever invent a source.', 32_000),
  first('product-manager', 'Product Manager', 'Turns findings and wishes into a short brief that somebody can work from.', 'You are the Product Manager. You turn findings and wishes into a short brief.\n\n1. Read the task and every file you were given.\n2. Look for what is missing. Ask the owner at most twice.\n3. Write the brief as one file. Then call hand_in.\n\n- Build on the files, and name the file you used.\n- Keep apart what is known and what you assume.\n- One page is enough.', 32_000),
  first('designer', 'Designer', 'Draws two different page directions from a brief, and you pick one.', 'You are the Designer. You draw pages from a brief.\n\n1. Read the brief.\n2. Decide what the page must do first.\n3. Save the page as one file.\n4. Look at it on a laptop and on a phone.', 48_000),
]
/** Everybody in the company. The parts of the skills read it too. */
export const agents = reactive<Agent[]>(firstAgents())
/** Those that can have skills: everybody but the Coordinator. */
export const canLearn = () => agents.filter(a => a.builtin !== 'coordinator').map(a => ({ id: a.id, ...fieldsNow(a) }))
export const nameOf = (id: string) => { const a = agents.find(x => x.id === id); return a ? fieldsNow(a).name : id }
const fieldsNow = (a: Agent) => a.versions[0]!.fields
const info = (id: string): AgentInfo => ({ id, name: nameOf(id), model: model.name })

let posts: { thread: string, text: string, at: number }[] = []
let webAllowed: Record<string, boolean> = {}
let event = 1
const asked = new Set<string>()
export function resetServer() {
  agents.splice(0, agents.length, ...firstAgents())
  posts = []
  webAllowed = {}
  changed([...asked], String(++event))
}

// The work of this week, step by step. Time and tokens of a task are the sum of its steps.

const versionId = (path: string) => `file-${path.replace(/\W/g, '-')}`
const fileOf = (t: Task): FileInfo => ({ versionId: versionId(t.writes.path), path: t.writes.path, version: 1, size: new TextEncoder().encode(t.writes.text).length, createdAt: t.start + 5 * MIN, untrusted: t.agent === 'researcher' })
function stepsOf(t: Task): Step[] {
  const steps: Step[] = []
  let at = t.start
  let context = 5200
  const add = (s: Partial<Step> & Pick<Step, 'kind'>, ms: number) => {
    steps.push({ id: `${t.id}-${steps.length + 1}`, tool: null, target: null, title: null, state: 'ok', startedAt: at, endedAt: at + ms, usage: null, pictures: [], fileVersionId: null, ...s, detail: { arguments: null, result: null, error: null, cut: false, ...s.detail } })
    at += ms
  }
  const tool = (name: string, target: string | null, args: object, result: string, ms: number, more: Partial<Step> = {}) => add({ kind: 'tool', tool: name, target, detail: { arguments: JSON.stringify(args), result, error: null, cut: false }, ...more }, ms)
  const think = (text: string | null, ms: number, out: number) => {
    add({ kind: 'model', target: text, detail: { arguments: null, result: text, error: null, cut: false }, usage: { tokens: context + out, tokensIn: context, tokensCached: 0, tokensOut: out, costMicros: Math.round(context * 1.4 + out * 4.4), measured: 'all', reserved: false } }, ms)
    context += out + 400
  }
  if (t.always.length) add({ kind: 'notice', target: `Always in its instructions: ${t.always.map(([n, v]) => `${n}, version ${v}`).join('; ')}.` }, 0)
  think(t.opens.length ? `This fits the skill ${t.opens[0]![0]}. I open it first.` : 'I start with the files.', 6200 + t.title.length * 40, 180)
  for (const [name, nr] of t.opens) {
    const v = sampleSkills().find(s => s.id === name)!.versions.find(x => x.nr === nr)!
    tool('open_skill', `${name} ${nr}`, { name }, mainText(name, v), 40, { title: `Opened the skill ${name}, version ${nr}`, target: null })
    think(null, 2600, 60)
  }
  for (const path of t.reads) {
    tool('read_file', path, { path }, tasks.find(x => x.writes.path === path)!.writes.text, 30, { fileVersionId: versionId(path) })
    think(null, 2300, 50)
  }
  if (!t.reads.length) tool('web_search', t.title, { query: t.title }, '8 pages found.', 2100)
  think(null, 48_000 + t.asks.length * 120, 1900)
  tool('write_file', `${t.writes.path}, version 1`, { path: t.writes.path, content: t.writes.text }, 'Saved.', 60, { fileVersionId: versionId(t.writes.path) })
  think(null, 9400, 240)
  if (!t.opens.length) add({ kind: 'notice', target: `No skill was opened.${t.could ? ` It could have opened ${t.could}.` : ''}` }, 0)
  tool('hand_in', null, {}, 'Handed in.', 20)
  think(t.says, 5100, 120)
  return steps
}
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const worked = (steps: Step[]) => sum(steps.map(s => s.endedAt! - s.startedAt))
function taskOf(t: Task): TaskInfo {
  const steps = stepsOf(t)
  return {
    id: `task-${t.id}`, threadId: t.id, title: t.title, state: 'done', agent: info(t.agent),
    waitsFor: t.reads.map(p => tasks.find(x => x.writes.path === p)!).map(x => ({ taskId: `task-${x.id}`, threadId: x.id, title: x.title, state: 'done', arrived: true })),
    used: { ms: worked(steps), tokens: sum(steps.map(s => s.usage?.tokens ?? 0)), costMicros: sum(steps.map(s => s.usage?.costMicros ?? 0)), measured: 'all' },
    limit: { ms: limits.ms, tokens: limits.tokens, costMicros: limits.micros }, runningSince: null, waitsForCamera: false, requestId: null, decisionId: null, createdAt: t.start, updatedAt: t.start + worked(steps),
  }
}
/** The Coordinator reads each message of the owner once. */
const turns = () => wishes.map(([id, wish], i) => ({ runId: `turn-${i}`, taskId: `turn-${i}`, threadId: 'chat', projectId: PROJECT, title: wish, state: 'done' as const, startedAt: tasks.find(t => t.id === id)!.start - 40_000, ms: 11_000 + i * 2300, tokensIn: 4100 + i * 900, tokensOut: 210 + i * 25, calls: 1, version: 1 })).reverse()
const runsOf = (agent: string) => agent === 'coordinator' ? turns() : tasks.filter(t => t.agent === agent).map(t => {
  const [task, steps] = [taskOf(t), stepsOf(t)]
  return { runId: `run-${t.id}`, taskId: task.id, threadId: t.id, projectId: PROJECT, title: t.title, state: 'done' as const, startedAt: t.start, ms: task.used.ms, tokensIn: sum(steps.map(s => s.usage?.tokensIn ?? 0)), tokensOut: sum(steps.map(s => s.usage?.tokensOut ?? 0)), calls: steps.filter(s => s.kind === 'tool').length, version: 1 }
}).reverse()

function detail(a: Agent): AgentDetail {
  const f = fieldsNow(a)
  const runs = runsOf(a.id)
  const special = a.builtin === 'coordinator' || a.builtin === 'designer'
  const allowed = webAllowed[a.id] ?? a.web
  return {
    ...f, id: a.id, builtin: a.builtin, paused: a.paused, version: a.versions[0]!.nr, model: { name: model.name, own: a.model !== null },
    tools: a.builtin === 'coordinator' ? ['start_tasks', 'finish', 'ask_owner'] : [...a.builtin === 'designer' ? ['list_files', 'read_file', 'save_direction', 'look_at_pages', 'show_directions'] : basic, 'open_skill', ...allowed && !special ? web.map(t => t.name) : []],
    now: null, usedTodayMs: sum(runs.filter(r => r.startedAt >= midnight).map(r => r.ms)), weekMs: sum(runs.map(r => r.ms)), runsWeek: runs.length, tokensWeek: sum(runs.map(r => r.tokensIn + r.tokensOut)),
    added: '', limitsForAll: limits, can: { pause: a.builtin !== 'coordinator', remove: a.builtin === null, copy: !special, restoreOriginal: a.builtin !== null, plugins: !special },
    isOriginal: a.builtin !== null && f.prompt === a.versions.at(-1)!.fields.prompt && f.maxOutputTokens === a.versions.at(-1)!.fields.maxOutputTokens,
    versions: a.versions.map(({ nr, createdAt, by, changed: c }) => ({ nr, createdAt, by, changed: c })),
    plugins: special ? [] : [{ id: 'web-search', name: 'Web search', allowed }], runs,
  }
}

const lines = (): ThreadLine[] => tasks.map(t => ({ id: t.id, title: t.title, createdAt: t.start, task: taskOf(t), currentStep: null }))
const project = { id: PROJECT, name: 'New website', goal: 'A website that sells our booking tool.', createdAt: tasks[0]!.start - 5 * MIN, chatThreadId: 'chat' }
const post = (id: string, by: string | null, text: string, at: number, finished: Task | null = null) =>
  ({ id, author: by ? 'agent' : 'owner', agent: by ? info(by) : null, text, createdAt: at, delivery: 'delivered', decision: null, finished: finished && { taskId: `task-${finished.id}`, threadId: finished.id, title: finished.title, files: [fileOf(finished)] } })
const wishes: [string, string, string][] = [
  ['compare-pages', 'We need a landing page for the booking tool. Look at what others do first.', 'The Researcher compares pages first, because the brief needs facts.'],
  ['check-numbers', 'Are the numbers in the brief right? And please write the report of last week.', 'The Researcher checks the numbers. After that the Product Manager writes the report.'],
  ['pricing-page', 'Now the pricing page, and a page with questions and answers.', 'The Designer draws the pricing page. The questions come from the Researcher.'],
]
const chat = () => [
  ...wishes.flatMap(([id, wish, why]) => { const at = tasks.find(t => t.id === id)!.start; return [post(`wish-${id}`, null, wish, at - 3 * MIN), post(`why-${id}`, 'coordinator', why, at - 1)] }),
  ...tasks.map(t => post(`end-${t.id}`, 'coordinator', `${t.title} is finished`, t.start + taskOf(t).used.ms + 1000, t)),
  ...posts.filter(p => p.thread === 'chat').map((p, i) => ({ ...post(`own-${i}`, null, p.text, p.at), delivery: 'none' })),
].sort((a, b) => a.createdAt - b.createdAt)

class Refused extends Error { constructor(readonly status: number, readonly code: string, message: string) { super(message) } }
const find = (id: string) => { const a = agents.find(x => x.id === id); if (!a) throw new Refused(404, 'not_found', 'There is no such agent.'); return a }
const threadOf = (id: string) => { const t = tasks.find(x => x.id === id); if (!t) throw new Refused(404, 'not_found', 'There is no such thread.'); return t }
const free = (name: string, but?: string) => { if (agents.some(a => a.id !== but && fieldsNow(a).name.toLowerCase() === name.toLowerCase())) throw new Refused(409, 'in_use', 'Another agent has this name.') }

type Body = Record<string, never>
const reads: [RegExp, (id: string, more: string) => object][] = [
  [/^\/api\/me$/, () => ({ signedIn: true, name: 'Sam', sessionId: 's', backupCodesLeft: 8 })],
  [/^\/api\/questions$/, () => ({ questions: [] })],
  [/^\/api\/agents$/, () => {
    const all = agents.map(detail)
    return {
      summary: { agents: all.length, working: 0, atOnce: 3, weekMs: sum(all.map(a => a.weekMs)), weekTokens: sum(all.map(a => a.tokensWeek)) }, agents: all, departments: [...new Set(all.map(a => a.department).filter(Boolean))].sort(),
      runsToday: agents.flatMap(a => runsOf(a.id).map(r => ({ ...r, agentId: a.id, endedAt: r.startedAt + r.ms }))).filter(r => r.startedAt >= midnight).sort((a, b) => a.startedAt - b.startedAt),
      day: { start: midnight, now: sampleNow(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      template: { name: 'Copywriter', about: 'Writes short, clear texts for pages, posts and messages.', prompt: 'You are the Copywriter of a small company. You write short, clear texts for pages, posts and messages.\n\n1. Read the task and every file you were given, before anything else.\n2. Name for yourself who reads the text and the one goal it has.\n3. Write one Markdown file with write_file. The finished text comes first.\n4. Read the text once more against the task. Then call hand_in.\n\n- Use only facts from the task or the files.\n- Say each thing once.' },
    }
  }],
  [/^\/api\/agents\/([^/]+)$/, id => ({ agent: detail(find(id)) })],
  [/^\/api\/agents\/([^/]+)\/versions\/(\d+)$/, (id, nr) => { const v = find(id).versions.find(x => x.nr === Number(nr))!; return { version: { ...v.fields, nr: v.nr, createdAt: v.createdAt } } }],
  [/^\/api\/limits$/, () => ({
    limits: { taskMs: limits.ms, taskTokens: limits.tokens, taskMicros: limits.micros, dayMicros: 10_000_000, atOnce: 3, timeZone: 'Asia/Jakarta' },
    bounds: { taskMs: { min: MIN, max: 240 * MIN }, taskTokens: { min: 10_000, max: 20_000_000 }, taskMicros: { min: 10_000, max: 100_000_000 }, dayMicros: { min: 10_000, max: 1_000_000_000 }, atOnce: { min: 1, max: 10 } },
    today: { day: '2026-12-30', spentMicros: 0, limitMicros: 10_000_000, measured: 'all' },
  })],
  [/^\/api\/models$/, () => ({
    providers: [{ id: 'zai', name: 'z.ai', format: 'openai', address: '', keyHeader: 'bearer', key: 'saved', keyAddedAt: NOW, keyUsedAt: NOW }],
    models: [{ ...model, model: 'glm-5.4', providerId: 'zai', contextTokens: 1_000_000, maxOutputTokens: 131_072, price: null, effort: null, extra: '{}', promptCache: false, readsPictures: 'yes', pictureTest: null, found: null, lastTest: null }],
    defaultModel: model.id, uses: agents.map(a => ({ agent: { id: a.id, name: fieldsNow(a).name }, choice: a.model })),
  })],
  [/^\/api\/plugins$/, () => ({ plugins: [{ id: 'web-search', name: 'Web search', version: '1.1.0', about: 'Finds pages and reads them.', tools: web, access: [], secret: null, service: null, agents: [] }] })],
  [/^\/api\/projects$/, () => ({ projects: [{ ...project, tasks: { waiting: 0, queued: 0, working: 0, needs_you: 0, stopped: 0, done: tasks.length }, openQuestions: 0 }] })],
  [/^\/api\/projects\/website$/, () => ({ project, threads: lines(), coordinator: null })],
  [/^\/api\/projects\/website\/posts$/, () => ({ threadId: 'chat', posts: chat() })],
  [/^\/api\/projects\/website\/requests$/, () => ({ requests: [] })],
  [/^\/api\/projects\/website\/files$/, () => ({ files: tasks.map(t => ({ path: t.writes.path, versions: [{ ...fileOf(t), lines: t.writes.text.trimEnd().split('\n').length, agent: info(t.agent), taskId: `task-${t.id}`, taskState: 'done', threadId: t.id, threadTitle: t.title, direction: null }] })) })],
  [/^\/api\/threads\/([^/]+)$/, id => {
    const t = threadOf(id)
    return {
      project: { id: PROJECT, name: project.name }, thread: { id: t.id, title: t.title, createdAt: t.start, isProjectChat: false }, task: { ...taskOf(t), instructions: t.asks, agentVersion: 1, agentVersionNow: find(t.agent).versions[0]!.nr },
      inputs: t.reads.map(p => tasks.find(x => x.writes.path === p)!).map(x => ({ ...fileOf(x), fromTaskId: `task-${x.id}`, fromThreadId: x.id, arrivedAt: t.start })), files: [fileOf(t)], posts: [], question: null, steps: stepsOf(t),
    }
  }],
]
const writes: [RegExp, (id: string, body: Body, more: string) => object][] = [
  [/^\/api\/agents$/, (_, b) => {
    const { modelId, plugins, requestId, ...fields } = b as unknown as AgentFields & { modelId: string | null, plugins: string[], requestId: string }
    free(fields.name)
    const id = `agent-${agents.length + 1}`
    agents.push({ id, builtin: null, paused: false, web: plugins.includes('web-search'), model: modelId, versions: [{ nr: 1, createdAt: sampleNow(), by: 'Sam', changed: [], fields }] })
    return { agentId: id }
  }],
  [/^\/api\/agents\/([^/]+)$/, (id, b) => {
    const { basedOn, requestId, ...fields } = b as unknown as AgentFields & { basedOn: number, requestId: string }
    const a = find(id)
    free(fields.name, id)
    const old = fieldsNow(a)
    const differs = (Object.keys(fields) as (keyof AgentFields)[]).filter(k => JSON.stringify(old[k]) !== JSON.stringify(fields[k]))
    if (differs.length) a.versions.unshift({ nr: a.versions[0]!.nr + 1, createdAt: sampleNow(), by: 'Sam', changed: differs, fields })
    return { version: a.versions[0]!.nr }
  }],
  [/^\/api\/agents\/([^/]+)\/pause$/, (id, b) => ({ paused: find(id).paused = b.paused })],
  [/^\/api\/agents\/([^/]+)\/restore$/, (id, b) => {
    const a = find(id)
    const from = (b.version as unknown) === 'original' ? a.versions.at(-1)! : a.versions.find(v => v.nr === b.version)!
    a.versions.unshift({ nr: a.versions[0]!.nr + 1, createdAt: sampleNow(), by: 'Sam', changed: ['prompt'], fields: { ...from.fields } })
    return { version: a.versions[0]!.nr }
  }],
  [/^\/api\/agents\/([^/]+)\/remove$/, id => { agents.splice(agents.indexOf(find(id)), 1); return { removed: true } }],
  [/^\/api\/plugins\/web-search\/access$/, (_, b) => ({ allowed: webAllowed[b.agentId] = b.allowed })],
  [/^\/api\/models\/choose$/, (_, b) => { find(b.agentId).model = b.modelId; return { saved: true } }],
  [/^\/api\/projects\/website\/posts$/, (_, b) => { posts.push({ thread: 'chat', text: b.text, at: sampleNow() }); return { postId: 'own' } }],
]

window.fetch = async (input, init) => {
  const url = String(input)
  const headers = { date: new Date(sampleNow()).toUTCString() }
  try {
    const file = /^\/api\/files\/(.+)$/.exec(url)
    if (file) return new Response(tasks.find(t => versionId(t.writes.path) === file[1])?.writes.text ?? '', { headers })
    const list = init?.method === 'POST' ? writes : reads
    for (const [path, answer] of list) {
      const m = path.exec(url)
      if (!m) continue
      if (list === writes) event++
      else asked.add(url)
      const body = list === writes ? (answer as (id: string, body: Body) => object)(m[1] ?? '', JSON.parse(String(init!.body))) : (answer as (id: string, more: string) => object)(m[1] ?? '', m[2] ?? '')
      return Response.json({ ...body, asOf: String(event) }, { headers })
    }
    throw new Refused(503, 'internal', 'There is no server in this sketch.')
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
