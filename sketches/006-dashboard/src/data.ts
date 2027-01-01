// The sample company. Every time, cost and count on a page is counted from one list of tasks, which is made here.
import type { Measured, ScheduleFields, Step, SwitchReason, TaskState } from '../../../server/src/api-types.ts'

/** What the sample looks like. The address of a screen names it. */
export const scenes = ['busy', 'calm', 'large', 'new', 'first-day', 'over', 'no-price', 'away', 'longest', 'no-price-all'] as const
export type Scene = typeof scenes[number]

export const ZONE = 'Asia/Jakarta'
export const MIN = 60_000
export const DAY = 24 * 60 * MIN
/** A moment in Jakarta, which has no summer time. */
export const at = (day: string, time: string): number => Date.parse(`${day}T${time}:00+07:00`)
export const TODAY = '2027-01-02'
export const back = (n: number): string => new Date(Date.parse(`${TODAY}T12:00:00Z`) - n * DAY).toISOString().slice(0, 10)
const NOW = at(TODAY, '10:30')

/** One step of the plan of a run. `tokens` is what it adds to what the model must read again with each call. */
interface Plan { tool: string | null, target: string | null, ms: number, tokens: number, says?: string }
export interface Run { start: number, plan: Plan[], state: 'done' | 'stopped' | 'working' | 'asked' }
export interface Question { kind: 'agent' | 'engine', reason: string, text: string, choices: { id: string, label: string }[] }
export interface Task {
  id: string, project: string, agent: string, title: string, asks: string, state: TaskState, createdAt: number
  /** One for each time that the agent worked on it. */
  runs: Run[]
  /** The Coordinator reads the project chat. It is work and costs money, but no list of tasks shows it. */
  turn: boolean
  by: { schedule: string, day: string | null, planned: number | null } | null
  file: { path: string, text: string } | null
  question: Question | null
  /** Of a stopped task: the reason of its last question. Null when the owner just stopped it. */
  stoppedAt: 'time' | 'money' | 'no_progress' | 'provider' | null
}
/** A day on which a schedule started nothing. */
export interface Skipped { schedule: string, day: string, planned: number, result: 'left out' | 'not started', reason: string }
export interface Schedule extends ScheduleFields { id: string, project: string, version: number, on: boolean, paused: { at: number, why: string } | null, createdAt: number, changedAt: number }
export interface Project { id: string, name: string, goal: string, createdAt: number }
export interface Agent { id: string, name: string, about: string, prompt: string, builtin: string | null, department: string, createdAt: number, plugins: string[], model: string, pausedAt: number | null }
export interface Model { id: string, name: string, price: { input: number, output: number } | null, rest: { until: number, reason: SwitchReason } | null }
export interface World {
  scene: Scene, now: number, projects: Project[], agents: Agent[], tasks: Task[], skipped: Skipped[], schedules: Schedule[], models: Model[]
  limits: { atOnce: number, dayMicros: number, extraMicros: number }
}

// Tasks

const hash = (text: string): number => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7)
/** A run of about `minutes`. It reads, thinks, writes one file and hands in. Without an end its last call goes on. */
function planOf(id: string, minutes: number, path: string, end: 'done' | 'cut' | 'open', says = 'The work is finished.'): Plan[] {
  const h = hash(id)
  const rounds = Math.max(2, Math.min(14, Math.round(minutes * 0.75)))
  const think = Math.round(minutes * MIN * 0.5 / rounds)
  const plan: Plan[] = [{ tool: null, target: null, ms: 4000 + h % 3000, tokens: 220, says: 'I start with the files.' }, { tool: 'list_files', target: null, ms: 30, tokens: 260 }]
  for (let i = 0; i < rounds; i++) plan.push({ tool: 'web_read', target: `page ${i + 1}`, ms: 900 + (h * (i + 3)) % 1400, tokens: 2600 + (h * (i + 1)) % 1900 }, { tool: null, target: null, ms: Math.round(think * (0.7 + (h * (i + 2)) % 60 / 100)), tokens: 240 })
  if (end === 'cut') {
    // It was cut at exactly this time, such as at the time limit.
    const more = minutes * MIN / plan.reduce((n, p) => n + p.ms, 0)
    return plan.map(p => ({ ...p, ms: Math.round(p.ms * more) }))
  }
  plan.push({ tool: null, target: null, ms: Math.round(minutes * MIN * 0.38), tokens: 1900 })
  if (end === 'open') return [...plan.slice(0, -1), { tool: null, target: null, ms: 4 * 60 * MIN, tokens: 1900 }]
  return [...plan, { tool: 'write_file', target: `${path}, version 1`, ms: 60, tokens: 60 }, { tool: null, target: null, ms: 3000, tokens: 90 }, { tool: 'hand_in', target: null, ms: 20, tokens: 20 }, { tool: null, target: null, ms: 2500, tokens: 80, says }]
}
export const msOf = (plan: readonly Plan[]): number => plan.reduce((n, p) => n + p.ms, 0)
/** When a run ended, or null while it goes on. */
export const endOf = (r: Run): number | null => r.state === 'working' ? null : r.start + msOf(r.plan)
/** The last moment at which something happened with a task. */
export const touched = (t: Task, now: number): number => { const r = t.runs.at(-1); return r ? endOf(r) ?? now : t.createdAt }

/** What one call of a model adds to what it read before. */
const START_TOKENS = 5200
/** The longest answer that is held until the real one is in. */
const MOST_OUT = 16_000
export interface Call { at: number, endedAt: number | null, tokensIn: number, tokensOut: number, micros: number, priced: boolean }
/** The steps of a task up to `now`. Its time, its tokens and its cost are the sum of these, and are counted nowhere else. */
export function stepsOf(t: Task, now: number, model: Model): Step[] {
  const steps: Step[] = []
  const measured: Measured = model.price ? 'all' : 'none'
  let context = START_TOKENS
  for (const [n, r] of t.runs.entries()) {
    let at = r.start
    for (const [i, p] of r.plan.entries()) {
      if (r.state === 'working' && at > now) break
      const over = r.state !== 'working' || at + p.ms <= now && i < r.plan.length - 1
      const out = p.tool ? 0 : over ? Math.max(60, p.tokens) : MOST_OUT
      steps.push({
        id: `${t.id}-${n}-${i}`, kind: p.tool ? 'tool' : 'model', tool: p.tool, target: p.says ?? p.target, title: null, state: over ? 'ok' : 'running', startedAt: at, endedAt: over ? at + p.ms : null,
        backup: null, pictures: [], skill: null, fileVersionId: null, model: p.tool ? null : model.name,
        usage: p.tool ? null : { tokens: context + out, tokensIn: context, tokensCached: 0, tokensOut: out, costMicros: model.price ? Math.round(context * model.price.input + out * model.price.output) : 0, measured, reserved: !over },
        detail: { arguments: null, result: p.says ?? null, error: null, cut: false },
      })
      context += p.tokens
      at += p.ms
    }
  }
  const last = t.runs.at(-1)
  if (t.question && last) steps.push({ id: `${t.id}-q`, kind: 'question', tool: null, target: t.question.text, title: null, state: 'ok', startedAt: last.start + msOf(last.plan), endedAt: null, backup: null, pictures: [], skill: null, fileVersionId: null, model: null, usage: null, detail: { arguments: t.question.text, result: null, error: null, cut: false } })
  return steps
}

type More = Partial<Task> & { minutes?: number }
const noteOf = (title: string, path: string) => ({ path, text: `# ${title}\n\nThis is a file of the sample. It has a few lines, so that the page can show it.\n\n- One\n- Two\n- Three\n` })
/** A finished task, when nothing else is said. */
function job(id: string, project: string, agent: string, title: string, day: string, time: string, minutes: number, path: string | null, more: More = {}): Task {
  const state = more.state ?? 'done'
  const start = at(day, time)
  const end = state === 'done' ? 'done' : state === 'working' ? 'open' : 'cut'
  const run: Run = { start, plan: planOf(id, minutes, path ?? 'notes.md', end), state: state === 'needs_you' ? 'asked' : state === 'done' || state === 'stopped' || state === 'working' ? state : 'done' }
  return { id, project, agent, title, asks: `${title}. Keep it short, and say what you could not find.`, state, createdAt: start - 2000, runs: state === 'queued' ? [] : [run], turn: false, by: null, file: path && state === 'done' ? noteOf(title, path) : null, question: null, stoppedAt: null, ...more }
}
/** The Coordinator reads the chat before each task that was asked for there, and once more when the result is in. */
function withTurns(tasks: Task[], now: number): Task[] {
  const turn = (t: Task, n: number, start: number): Task => ({ id: `turn-${t.id}-${n}`, project: t.project, agent: 'coordinator', title: 'Reads the project chat', asks: '', state: 'done', createdAt: start, turn: true, by: null, file: null, question: null, stoppedAt: null, runs: [{ start, state: 'done', plan: [{ tool: null, target: null, ms: 11_000 + hash(t.id) % 9000, tokens: 400 }, { tool: 'start_step', target: null, ms: 40, tokens: 40 }] }] })
  return [...tasks, ...tasks.filter(t => !t.by).flatMap(t => {
    const end = t.state === 'done' ? endOf(t.runs.at(-1)!)! : null
    return [turn(t, 1, t.createdAt - 24_000), ...end && end + 30_000 < now ? [turn(t, 2, end + 3000)] : []]
  })]
}
const ask = (text: string, ...choices: string[]): Question => ({ kind: 'agent', reason: 'agent', text, choices: choices.map(c => ({ id: c, label: c })) })

// The company

const STANDARD: Model = { id: 'standard', name: 'Standard model', price: { input: 1.4, output: 4.4 }, rest: null }
const LARGE: Model = { id: 'large', name: 'Large model', price: { input: 2, output: 8 }, rest: null }
const agent = (id: string, name: string, about: string, more: Partial<Agent> = {}): Agent => ({ id, name, about, prompt: `You are the ${name} of this company.\n\n- Use only facts from the task or the files.\n- Say each thing once.`, builtin: id, department: '', createdAt: at('2026-12-08', '09:00'), plugins: [], model: 'standard', pausedAt: null, ...more })
const team = (): Agent[] => [
  agent('coordinator', 'Coordinator', 'Reads the project chat and decides who works.'),
  agent('researcher', 'Researcher', 'Finds facts on the web, compares options and writes them down with links.', { plugins: ['web-search'] }),
  agent('product-manager', 'Product Manager', 'Turns findings and wishes into a short plan that somebody can work from.'),
  agent('designer', 'Designer', 'Draws two different page directions from a plan, and you pick one.', { model: 'large' }),
]
const writer = (): Agent => agent('copywriter', 'Copywriter', 'Writes short, clear texts for pages, letters and labels.', { builtin: null, createdAt: at('2026-12-12', '16:20') })
const project = (id: string, name: string, goal: string, day: string): Project => ({ id, name, goal, createdAt: at(day, '09:30') })
const SHOP = project('shop', 'Online shop', 'Sell the cups and bowls of the studio on the web.', '2026-12-08')
const CATALOGUE = project('catalogue', 'Spring catalogue', 'A catalogue of 24 pages, printed by the end of February.', '2026-12-10')
const LETTERS = project('letters', 'Letters to customers', 'Answer every letter within two days.', '2026-12-16')
const SITE = project('site', 'Studio website', 'Show the courses, and let people book a place.', '2026-12-18')

const schedule = (id: string, project: string, agentId: string, title: string, time: string, days: number[], made: [string, string], more: Partial<Schedule> = {}): Schedule => ({
  id, project, agentId, title, instructions: `${title}. Write it down in one short file.`, time, days, timeZone: ZONE, limits: { ms: 20 * MIN, micros: 1_000_000 }, version: 1, on: true, paused: null, createdAt: at(...made), changedAt: at(...made), ...more,
})
const EVERY = [1, 2, 3, 4, 5, 6, 7]
const ordersAt = (day: string): Task => job(`orders-${day}`, 'shop', 'researcher', 'Read the new orders', day, '06:00', 5, `orders/${day}.md`, { createdAt: at(day, '06:00'), by: { schedule: 'orders', day, planned: at(day, '06:00') } })
const schedulesNow = (): Schedule[] => [
  schedule('week', 'site', 'product-manager', 'Write the plan of the week', '09:00', [1], ['2026-12-21', '18:00']),
  schedule('stock', 'shop', 'product-manager', 'Check the stock list', '08:00', EVERY, ['2026-12-29', '19:00'], { on: false, paused: { at: at(TODAY, '08:00'), why: `3 days in a row did not end well: ${[back(2), back(1), TODAY].map(d => `${d} left out`).join(', ')}.` } }),
  schedule('orders', 'shop', 'researcher', 'Read the new orders', '06:00', EVERY, ['2026-12-30', '20:10']),
  schedule('post', 'letters', 'copywriter', 'Sort the new letters', '13:00', EVERY, [back(1), '18:30']),
  schedule('links', 'site', 'researcher', 'Look for dead links', '15:30', EVERY, [back(1), '19:20']),
  schedule('evening', 'catalogue', 'product-manager', 'Sum up the day', '18:00', EVERY, [TODAY, '09:40']),
]
const STOCK_ASK = ask('Two bowls have no number in the stock list. Should I leave them out?', 'Leave them out', 'Count them as zero')
/** 22 tasks: 16 done, 2 stopped, 3 that work and 1 that asks. */
const usual = (): Task[] => [
  job('courses', 'site', 'researcher', 'Find what other studios ask for a course', back(18), '10:10', 17, 'research/courses.md'),
  job('sizes', 'catalogue', 'product-manager', 'Plan the 24 pages', back(15), '14:20', 7, 'plan/pages.md'),
  job('packing', 'shop', 'researcher', 'Compare boxes for cups', back(13), '09:15', 16, 'research/boxes.md'),
  job('hours', 'site', 'copywriter', 'Write the page about the opening hours', back(12), '15:30', 11, 'site/hours.md'),
  job('paper', 'catalogue', 'researcher', 'Compare paper for the catalogue', back(11), '11:05', 14, null, { state: 'stopped' }),
  job('thanks', 'letters', 'copywriter', 'Write a thank-you card', back(9), '16:45', 9, 'letters/thanks.md'),
  job('bowls', 'shop', 'copywriter', 'Describe the six new bowls', back(8), '10:40', 15, 'shop/bowls.md'),
  job('week-28', 'site', 'product-manager', 'Write the plan of the week', back(5), '09:00', 6, 'plan/week-53.md', { createdAt: at(back(5), '09:00'), by: { schedule: 'week', day: back(5), planned: at(back(5), '09:00') } }),
  job('shipping', 'shop', 'researcher', 'Compare three parcel services', back(5), '13:25', 19, 'research/parcels.md'),
  job('photos', 'catalogue', 'designer', 'Plan the photos for each page', back(4), '11:10', 17, 'catalogue/photos.md'),
  job('booking', 'site', 'product-manager', 'Describe how people book a course', back(4), '16:00', 13, 'plan/booking.md'),
  job('stock-30', 'shop', 'product-manager', 'Check the stock list', back(3), '08:00', 6, null, { state: 'needs_you', question: STOCK_ASK, createdAt: at(back(3), '08:00'), by: { schedule: 'stock', day: back(3), planned: at(back(3), '08:00') } }),
  ordersAt(back(2)),
  job('late', 'letters', 'copywriter', 'Answer the letter about a broken cup', back(2), '14:35', 10, 'letters/broken-cup.md'),
  ordersAt(back(1)),
  job('prices', 'shop', 'product-manager', 'Set the prices for spring', back(1), '15:10', 16, 'plan/prices.md'),
  ordersAt(TODAY),
  job('labels', 'shop', 'copywriter', 'Write the care labels', TODAY, '07:42', 9, 'shop/care-labels.md'),
  job('studio-photos', 'site', 'researcher', 'Find old photos of the studio', TODAY, '08:36', 20, null, { state: 'stopped', stoppedAt: 'time' }),
  job('cover', 'catalogue', 'designer', 'Draw the cover of the catalogue', TODAY, '10:11', 16, null, { state: 'working' }),
  job('old-customers', 'letters', 'copywriter', 'Write the letter to old customers', TODAY, '10:18', 11, null, { state: 'working' }),
  job('glaze', 'shop', 'researcher', 'Compare three makers of glaze', TODAY, '10:24', 6, null, { state: 'working' }),
]
const stockSkipped = (): Skipped[] => [back(2), back(1), TODAY].map(day => ({ schedule: 'stock', day, planned: at(day, '08:00'), result: 'left out', reason: 'The task of an earlier run was still open.' }))
/** The same work, one hour after everything ended well. */
const quiet = (): Task[] => usual().map(t => {
  if (t.state === 'done' || t.id === 'paper') return t
  const r = t.runs[0]!
  const start = t.state === 'working' ? r.start - 70 * MIN : r.start
  const path = `${t.project}/${t.id}.md`
  return { ...t, state: 'done', question: null, stoppedAt: null, file: noteOf(t.title, path), createdAt: t.createdAt - r.start + start, runs: [{ start, state: 'done', plan: planOf(t.id, 11, path, 'done') }], by: t.id === 'stock-30' ? null : t.by }
})

// A large company. Nothing here is random: the same numbers come each time.

const ROLES: [string, string][] = [
  ['Editor', 'Texts'], ['Translator', 'Texts'], ['Proofreader', 'Texts'], ['Letter Writer', 'Texts'], ['Course Planner', 'Studio'], ['Glaze Expert', 'Studio'], ['Kiln Planner', 'Studio'], ['Stock Keeper', 'Shop'], ['Price Checker', 'Shop'], ['Order Reader', 'Shop'], ['Parcel Planner', 'Shop'], ['Returns Helper', 'Shop'],
  ['Photo Planner', 'Pictures'], ['Page Tester', 'Website'], ['Link Checker', 'Website'], ['Search Helper', 'Website'], ['Form Tester', 'Website'], ['Bookkeeper', 'Office'], ['Tax Reader', 'Office'], ['Meeting Planner', 'Office'], ['Calendar Keeper', 'Office'], ['News Reader', 'Office'], ['Fair Planner', 'Studio'], ['Gift Planner', 'Shop'], ['Label Writer', 'Texts'],
]
const slug = (name: string) => name.toLowerCase().replaceAll(' ', '-')
const MANY = ['Wedding orders', 'Courses for children', 'Winter fair', 'Shop in the old town', 'Glaze library', 'Repairs', 'Gift cards', 'Yearly numbers']
const VERBS = ['Compare', 'Check', 'Describe', 'List', 'Plan', 'Sort', 'Rewrite', 'Translate', 'Count', 'Collect']
const THINGS = ['the new bowls', 'the parcel prices', 'the course dates', 'the letters of the week', 'the photos for the shop', 'the glaze tests', 'the open bills', 'the links on the website', 'the gift boxes', 'the stock of clay', 'the kiln times', 'the questions of visitors', 'the labels for plates', 'the spring prices', 'the returns', 'the fair tables', 'the names of colours', 'the opening hours', 'the wedding sets', 'the repair steps', 'the small cups']
const ASKS: Question[] = [
  ask('Two bowls have no number in the stock list. Should I leave them out?', 'Leave them out', 'Count them as zero'), ask('Which price counts for the blue plates, 18 or 21 dollars?', '18 dollars', '21 dollars'),
  ask('Should the page for children show prices?', 'Yes', 'No'), { kind: 'engine', reason: 'time', text: 'The task used its 20 minutes. No file is saved yet.', choices: [{ id: 'more', label: 'More time' }, { id: 'stop', label: 'Stop' }] },
  ask('Three letters are in French. Should I answer in French?', 'Yes, in French', 'In English'), ask('Who signs the letter to the fair?'), ask('May I leave out the tests from before 2026?', 'Yes', 'No, keep them'), ask('Should the gift card have an end date?', 'After one year', 'No end date'),
]
function large(): Pick<World, 'projects' | 'agents' | 'tasks' | 'schedules' | 'models'> {
  const FAST: Model = { id: 'fast', name: 'Fast model', price: { input: 0.6, output: 2.2 }, rest: { until: at(TODAY, '11:10'), reason: 'busy' } }
  const agents = [...team(), writer(), ...ROLES.map(([name, department], i) => agent(slug(name), name, `Helps with ${name.split(' ')[0]!.toLowerCase()} work and writes down what it did.`, { builtin: null, department, model: i % 3 ? 'standard' : 'fast', createdAt: at('2026-12-04', '10:00'), pausedAt: name === 'Tax Reader' ? at(back(1), '17:45') : null }))]
  const projects = [SHOP, CATALOGUE, LETTERS, SITE, ...MANY.map(n => project(slug(n), n, `All work for: ${n.toLowerCase()}.`, '2026-12-04'))].map(p => ({ ...p, createdAt: at('2026-12-03', '09:30') }))
  const workers = agents.filter(a => a.builtin !== 'coordinator' && !a.pausedAt)
  const tasks: Task[] = []
  for (let i = 0; i < 200; i++) {
    const title = `${VERBS[i % 10]} ${THINGS[(i * 2 + Math.floor(i / 10)) % 21]}`
    const who = workers[(i * 11 + Math.floor(i / 7)) % workers.length]!
    const where = projects[(i * 5 + Math.floor(i / 12)) % 12]!
    const minutes = 4 + i * 7 % 15
    const path = `${where.id}/${slug(title)}.md`
    // The newest 20 are open: 10 work, 2 wait for a place, 8 ask.
    const open = i - 180
    if (open >= 10) {
      const q = open - 12
      tasks.push(q >= 0
        ? job(`t${i}`, where.id, who.id, title, q > 5 ? back(1) : TODAY, `${String(q > 5 ? 15 + q : 5 + Math.floor(q / 2) * 2).padStart(2, '0')}:${q % 2 ? '40' : '12'}`, minutes, null, { state: 'needs_you', question: ASKS[q]! })
        : job(`t${i}`, where.id, who.id, title, TODAY, `10:2${open - 5}`, minutes, null, { state: 'queued' }))
    } else if (open >= 0) tasks.push(job(`t${i}`, where.id, who.id, title, TODAY, `10:${12 + Math.floor(open * 1.8)}`, 17 - open, null, { state: 'working' }))
    else {
      // 32 tasks today, and the others on the 28 days before.
      const today = i >= 148
      const day = today ? TODAY : back(28 - Math.floor(i * 28 / 148))
      const minute = today ? 15 + (i - 148) * 18 : 20 + i * 97 % 1080
      const bad = i % 17 === 3
      tasks.push(job(`t${i}`, where.id, who.id, title, day, `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`, minutes, bad ? null : path, bad ? { state: 'stopped', stoppedAt: (['time', 'money', 'no_progress', null] as const)[i % 4]! } : {}))
    }
  }
  // One that went on over midnight: its calls count on two days, and its bar starts at the edge.
  const night = tasks[147]!
  night.runs = [{ start: at(back(1), '23:52'), state: 'done', plan: planOf(night.id, 17, 'night.md', 'done') }]
  night.createdAt = night.runs[0]!.start - 2000
  const made: [string, string] = [back(1), '20:00']
  const plan: [string, string, string, string, number[]][] = [['site', 'link-checker', 'Look for dead links', '11:00', EVERY], ['shop', 'order-reader', 'Read the new orders', '12:00', EVERY], ['letters', 'letter-writer', 'Sort the new letters', '13:00', EVERY], ['yearly-numbers', 'bookkeeper', 'Add up the bills', '14:30', EVERY], ['shop', 'stock-keeper', 'Check the stock list', '16:00', EVERY], ['catalogue', 'product-manager', 'Sum up the day', '18:00', EVERY], ['site', 'page-tester', 'Test the booking form', '20:00', EVERY], ['winter-fair', 'news-reader', 'Look for news about fairs', '22:30', [6, 7]], ['site', 'product-manager', 'Write the plan of the week', '09:00', [1]]]
  return { agents, projects, tasks, models: [STANDARD, LARGE, FAST], schedules: plan.map(([p, a, title, time, days], i) => schedule(`s${i}`, p, a, title, time, days, made)) }
}

/** The longest text that a field takes. With `open` it has no space at all. */
const long = (n: number, open = false): string => (open ? 'Donaudampfschifffahrtselektrizitaetenhauptbetriebswerkbauunterbeamtengesellschaft'.repeat(9) : 'Compare the offers of all the makers of clay, glaze and boxes that the studio has worked with in the last years and write down which one is the best '.repeat(6)).slice(0, n).trim()
const DAY_ASK: Question = { kind: 'engine', reason: 'day', text: 'The limit for today is reached. No file is saved yet.', choices: [{ id: 'more', label: 'More time' }, { id: 'stop', label: 'Stop' }] }

/** What a day has cost so far. Only for the limit of the screen "over", which lies just above it. */
function spentToday(w: World): number {
  return w.tasks.flatMap(t => stepsOf(t, w.now, w.models.find(m => m.id === w.agents.find(a => a.id === t.agent)!.model)!)).filter(s => s.usage && s.startedAt >= at(TODAY, '00:00')).reduce((n, s) => n + s.usage!.costMicros, 0)
}

export function worldOf(scene: Scene): World {
  const base: World = { scene, now: NOW, projects: [SHOP, CATALOGUE, LETTERS, SITE], agents: [...team(), writer()], tasks: [], skipped: stockSkipped(), schedules: schedulesNow(), models: [STANDARD, LARGE], limits: { atOnce: 4, dayMicros: 5_000_000, extraMicros: 0 } }
  const done = (w: World): World => ({ ...structuredClone(w), tasks: withTurns(structuredClone(w.tasks), w.now).sort((a, b) => a.createdAt - b.createdAt) })
  const busy: World = { ...base, tasks: usual() }
  switch (scene) {
    case 'calm': return done({ ...base, tasks: quiet(), skipped: [], schedules: schedulesNow().map(s => s.id === 'stock' ? { ...s, on: true, paused: null, createdAt: at(back(1), '19:00'), changedAt: at(back(1), '19:00') } : s) })
    case 'large': return done({ ...base, ...large(), skipped: [], limits: { atOnce: 10, dayMicros: 40_000_000, extraMicros: 0 } })
    case 'new': return { ...base, projects: [], agents: team().map(a => ({ ...a, createdAt: at(TODAY, '10:20') })), skipped: [], schedules: [], models: [], limits: { ...base.limits, atOnce: 3 } }
    case 'first-day': return done({
      ...base, projects: [{ ...SHOP, createdAt: at(TODAY, '09:05') }], agents: team().map(a => ({ ...a, createdAt: at(TODAY, '08:50') })), skipped: [], schedules: [], limits: { ...base.limits, atOnce: 3 },
      tasks: [job('makers', 'shop', 'researcher', 'Find out what a good shop page needs', TODAY, '09:12', 11, 'research/shop-page.md'), job('start', 'shop', 'product-manager', 'Write the plan for the shop', TODAY, '09:27', 8, 'plan/shop.md')],
    })
    case 'over': {
      const w = done({ ...busy, tasks: usual().map(t => t.state !== 'working' ? t : { ...t, state: 'needs_you', question: DAY_ASK, runs: t.runs.map(r => ({ ...r, state: 'asked', plan: planOf(t.id, Math.max(3, Math.min(13, (NOW - r.start) / MIN - 3)), '', 'cut') })) }) })
      return { ...w, limits: { ...w.limits, dayMicros: Math.ceil(spentToday(w) / 100_000) * 100_000 } }
    }
    // The Standard model has no price. The Designer uses another one, so a part of the cost is known.
    case 'no-price': return done({ ...busy, models: [{ ...STANDARD, price: null }, LARGE] })
    case 'no-price-all': return done({ ...busy, models: [{ ...STANDARD, price: null }, { ...LARGE, price: null }] })
    case 'longest': return done({
      ...busy,
      projects: [{ ...SHOP, name: long(100) }, { ...CATALOGUE, name: long(100, true) }, LETTERS, SITE],
      agents: [...team().map(a => a.id === 'researcher' ? { ...a, name: long(60) } : a), { ...writer(), name: long(60, true) }],
      tasks: usual().map((t, i) => ({ ...t, title: i % 2 ? long(120) : long(120, true), file: t.file && { ...t.file, path: `${long(190, true)}-${i}.md` }, question: t.question && ask(long(400), long(200), long(200, true)) })),
      schedules: schedulesNow().map((s, i) => ({ ...s, title: long(120, i % 2 === 0) })),
    })
    default: return done(busy)
  }
}
