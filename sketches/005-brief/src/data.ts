// The sample company. Every time, cost and count on a page is counted from one list of runs, which is made here.
import type { Measured, ScheduleFields, Step } from '../../../server/src/api-types.ts'
import { feeds, five, longest, longWord, olderWords, quiet, second, today, withFailed, type Words } from './texts.ts'

/** What the sample looks like. The address of a screen names it. */
export const scenes = ['usual', 'live', 'late', 'quiet', 'not-useful', 'early', 'failed', 'paused', 'new', 'two', 'five', 'source', 'longest', 'never', 'left', 'no-agent', 'no-price', 'wrong', 'fresh', 'installed'] as const
export type Scene = typeof scenes[number]

const MIN = 60_000
const DAY = 24 * 60 * MIN
/** A moment in Jakarta, which has no summer time. */
export const at = (day: string, time: string): number => Date.parse(`${day}T${time}:00+07:00`)
export const TODAY = '2027-01-02'
export const back = (n: number): string => new Date(Date.parse(`${TODAY}T12:00:00Z`) - n * DAY).toISOString().slice(0, 10)
/** The clock of the sample is Saturday, 2 January 2027, 07:30. A few screens need another minute of that day. */
const clocks: Partial<Record<Scene, string>> = { live: '06:03', early: '05:40', late: '08:30' }

export interface Made { title: string, path: string, text: string }
/** One step of the plan of a run. `tokens` is what it adds to what the model must read again with each call. */
interface Plan { tool: string | null, target: string | null, ms: number, tokens: number, args?: object, result?: string, failed?: boolean }
export interface Run {
  id: string, project: string, agent: string, title: string, asks: string, start: number, state: 'done' | 'stopped' | 'working' | 'needs_you', plan: Plan[]
  /** Set for a run of a schedule. `day` is null for "Run now". */
  by: { schedule: string, day: string | null, planned: number | null } | null
  brief: Words | null, file: { path: string, text: string } | null, says: string, question: { text: string, choices: string[] } | null
}
/** A day on which a schedule started nothing. */
export interface Skipped { schedule: string, day: string, planned: number, result: 'left out' | 'not started', reason: string }
export interface Schedule extends ScheduleFields { id: string, project: string, version: number, on: boolean, paused: { at: number, why: string } | null, createdAt: number, changedAt: number }
export interface Project { id: string, name: string, goal: string, createdAt: number }
export interface Agent { id: string, name: string, about: string, prompt: string, builtin: string | null, createdAt: number, skills: string[], plugins: string[] }
export interface World {
  scene: Scene, now: number, projects: Project[], agents: Agent[], runs: Run[], skipped: Skipped[], schedules: Schedule[]
  /** The plugin "Morning brief" is installed, so its skill is there. */
  installed: boolean, priced: boolean
}

// Runs

const hash = (text: string): number => [...text].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7)
const think = (ms: number, tokens = 250, says: string | null = null): Plan => ({ tool: null, target: says, ms, tokens, ...says ? { result: says } : {} })
const call = (tool: string, target: string | null, ms: number, tokens: number, args: object = {}, result = 'Done.'): Plan => ({ tool, target, ms, tokens, args, result })
const end = (w: Words) => `The brief is handed in, with ${w.stories.length || 'no'} ${w.stories.length === 1 ? 'story' : 'stories'}.`
const planOf = (id: string, w: Words): Plan[] => {
  const h = hash(id)
  return [
    think(4200 + h % 900, 90, 'I open the skill morning-brief first.'), call('open_skill', null, 40, 900, { name: 'morning-brief' }), think(3100, 120),
    call('read_feeds', `${feeds.length} feeds`, 2600 + h % 1800, 9000 + h % 2500, { addresses: feeds }, 'New entries of the feeds.'), think(21_000 + h % 9000, 700, 'I choose the stories and open their pages.'),
    ...w.stories.slice(0, 8).flatMap(s => [call('web_read', new URL(s.address).host.slice(0, 60), 900 + h % 700, 3600, { url: s.address }, 'The page as text.'), think(5200 + h % 2100, 150)]),
    think(64_000 + h % 31_000 + w.stories.length * 9000, 1500), call('hand_in_brief', w.title, 60, 40, { title: w.title }, 'Saved.'), think(2100, 60, end(w)),
  ]
}
const broken = (id: string): Plan[] => [
  think(4300, 90, 'I open the skill morning-brief first.'), call('open_skill', null, 40, 900, { name: 'morning-brief' }), think(3000, 120),
  { ...call('read_feeds', `${feeds.length} feeds`, 20_000, 300, { addresses: feeds }), failed: true, result: 'No feed could be read. None of the sites answered in time.' }, think(9000 + hash(id) % 3000, 200),
  { ...call('read_feeds', `${feeds.length} feeds`, 20_000, 300, { addresses: feeds }), failed: true, result: 'No feed could be read. None of the sites answered in time.' }, think(5000, 120, 'No source can be read, so there is no brief.'),
]
const work = (id: string, path: string, says: string): Plan[] => {
  const h = hash(id)
  return [think(6100 + h % 2000, 200, 'I start with the files.'), call('list_files', null, 20, 200), think(4000, 120), ...[1, 2, 3].flatMap(i => [call('web_read', `page ${i}`, 1100 + h % 600, 3200), think(8000 + h % 5000, 300)]), think(95_000 + h % 60_000, 2100), call('write_file', `${path}, version 1`, 50, 60), think(3000, 90), call('hand_in', null, 20, 20), think(4000, 90, says)]
}

const PRICE = { input: 0.6, output: 2.2 }
export const price = { input: 600_000, cachedInput: 600_000, cacheWrite: null, output: 2_200_000 }
const START_TOKENS = 5200
/** The steps of a run up to `now`. Its time, its tokens and its cost are the sum of these, and are counted nowhere else. */
export function stepsOf(r: Run, now: number, priced: boolean): Step[] {
  const steps: Step[] = []
  let [t, context] = [r.start, START_TOKENS]
  const measured: Measured = priced ? 'all' : 'none'
  for (const [i, p] of r.plan.entries()) {
    if (r.state === 'working' && t > now) break
    const over = r.state !== 'working' || t + p.ms <= now && i < r.plan.length - 1
    const out = p.tool ? 0 : Math.max(60, p.tokens)
    steps.push({
      id: `${r.id}-${i + 1}`, kind: p.tool ? 'tool' : 'model', tool: p.tool, target: p.target, title: over && p.tool === 'open_skill' ? 'Opened the skill morning-brief, version 1' : null,
      state: !over ? 'running' : p.failed ? 'failed' : 'ok', startedAt: t, endedAt: over ? t + p.ms : null, backup: null, pictures: [],
      skill: over && p.tool === 'open_skill' ? { id: 'morning-brief', name: 'morning-brief', version: 1, file: null, versionNow: 1 } : null, fileVersionId: null,
      model: p.tool ? null : MODEL.name, usage: p.tool ? null : { tokens: context + out, tokensIn: context, tokensCached: 0, tokensOut: out, costMicros: priced ? Math.round(context * PRICE.input + out * PRICE.output) : 0, measured, reserved: !over },
      detail: { arguments: p.args ? JSON.stringify(p.args) : null, result: over && !p.failed ? p.result ?? null : null, error: over && p.failed ? p.result ?? null : null, cut: false },
    })
    context += p.tokens
    t += p.ms
  }
  if (r.question) steps.push({ id: `${r.id}-q`, kind: 'question', tool: null, target: r.question.text, title: null, state: 'ok', startedAt: t, endedAt: null, backup: null, pictures: [], skill: null, fileVersionId: null, model: null, usage: null, detail: { arguments: r.question.text, result: null, error: null, cut: false } })
  return steps
}
export const MODEL = { id: 'standard', name: 'Standard model' }

// The company

const ASKS = 'Write the brief of today with the skill morning-brief. Use the topics and the sources from its settings.'
export const suggested = { title: 'Morning brief', instructions: ASKS, time: '06:00', days: [1, 2, 3, 4, 5, 6, 7], limits: { ms: 10 * MIN, micros: 500_000 } }
const zone = 'Asia/Jakarta'
const agent = (id: string, name: string, about: string, prompt: string, more: Partial<Agent> = {}): Agent => ({ id, name, about, prompt, builtin: id, createdAt: at('2026-12-21', '09:00'), skills: [], plugins: [], ...more })
const team = (): Agent[] => [
  agent('coordinator', 'Coordinator', 'Reads the project chat and decides who works.', 'You read what the owner writes and decide who works next.'),
  agent('researcher', 'Researcher', 'Finds facts on the web, compares options and writes them down with links.', 'You find facts and write them down with links. Never invent a source.', { plugins: ['web-search'] }),
  agent('product-manager', 'Product Manager', 'Turns findings and wishes into a short brief that somebody can work from.', 'You turn findings and wishes into a short plan. One page is enough.'),
  agent('designer', 'Designer', 'Draws two different page directions from a brief, and you pick one.', 'You draw pages from a brief.'),
]
const editor = (ready: boolean, name = 'News Editor'): Agent => agent('news-editor', name, 'Reads the news and writes short texts about it.', 'You are the News Editor. You read what is new and write it down in few words.\n\n- Say only what the source says.\n- Put the most important thing first.\n- Use short sentences.', {
  builtin: null, createdAt: at('2026-12-25', '20:30'), skills: ready ? ['morning-brief'] : [], plugins: ready ? ['news-feeds', 'web-search'] : [],
})

const NEWS = 'news'
const SHOP = 'shop'
const job = (id: string, project: string, who: string, title: string, asks: string, start: number, file: Made | null, says: string, more: Partial<Run> = {}): Run =>
  ({ id, project, agent: who, title, asks, start, state: 'done', plan: work(id, file?.path ?? 'notes.md', says), by: null, brief: null, file: file && { path: file.path, text: file.text }, says, question: null, ...more })
const shopWork = (): Run[] => [
  job('labels', SHOP, 'researcher', 'Find the rules for parcel labels', 'Find out what must stand on a parcel with plants.', at(back(2), '10:12'), { title: '', path: 'research/labels.md', text: '# Labels\n\n- Name of the plant\n- Day of packing\n' }, 'Two things must stand on the label.'),
  job('sale', SHOP, 'product-manager', 'Write the plan for the spring sale', 'Write a plan for the sale in spring, on one page.', at(back(1), '14:05'), { title: '', path: 'plan/spring-sale.md', text: '# Spring sale\n\n1. Herbs in March\n2. Tomatoes in April\n3. Sets for shade in May\n' }, 'The plan fits on one page.'),
  job('pots', SHOP, 'researcher', 'Compare the prices of clay pots', 'Compare what five makers ask for a clay pot of 5 litres.', at(back(1), '15:40'), { title: '', path: 'research/pots.md', text: '# Clay pots\n\nFive makers, from 3.10 to 6.80 for a pot of 5 litres.\n' }, 'The cheapest pot costs less than half of the most expensive one.'),
  job('sets', SHOP, 'product-manager', 'List the balcony sets for summer', 'Make a list of the balcony sets for summer.', at(back(1), '16:40'), null, '', { state: 'needs_you', plan: work('sets', 'plan/sets.md', '').slice(0, 7), question: { text: 'Should the list have a set for a balcony without sun?', choices: ['Yes, add one', 'No, only sunny ones'] } }),
]
const suppliers = (now: number): Run => job('suppliers', SHOP, 'researcher', 'Compare three sellers of seeds', 'Compare three sellers of seeds: price, time to deliver, smallest order.', now - 4 * MIN - 12_000, null, '', { state: 'working', plan: [...work('suppliers', 'research/seeds.md', '').slice(0, 10), think(900_000, 2100)] })

const scheduleOf = (more: Partial<Schedule> = {}): Schedule => ({ id: 'morning', project: NEWS, agentId: 'news-editor', ...structuredClone(suggested), timeZone: zone, version: 1, on: true, paused: null, createdAt: at('2026-12-25', '20:50'), changedAt: at('2026-12-25', '20:50'), ...more })
const links = (): Schedule => ({ id: 'links', project: NEWS, agentId: 'researcher', title: 'Look for dead links', instructions: 'Open the 20 pages that our website links to most. Write down each link that leads nowhere.', time: '09:00', days: [1], timeZone: zone, limits: { ms: 20 * MIN, micros: 1_000_000 }, version: 2, on: true, paused: null, createdAt: at('2026-12-22', '11:00'), changedAt: at('2026-12-22', '11:20') })
const linksRun = (): Run => job('links-28', NEWS, 'researcher', 'Look for dead links', links().instructions, at('2026-12-28', '09:00'), { title: '', path: 'reports/links.md', text: '# Dead links\n\n2 of 20 links lead nowhere.\n' }, '2 of 20 links lead nowhere.', { by: { schedule: 'links', day: '2026-12-28', planned: at('2026-12-28', '09:00') } })

/** A run of the morning brief. Without words it was stopped. */
function morning(day: string, words: Words | null, late = 0, project = NEWS, schedule = 'morning'): Run {
  const id = `${project}-${day}`
  const start = at(day, '06:00') + late * MIN
  return { id, project, agent: 'news-editor', title: suggested.title, asks: ASKS, start, state: words ? 'done' : 'stopped', plan: words ? planOf(id, words) : broken(id), by: { schedule, day, planned: at(day, '06:00') }, brief: words, file: null, says: '', question: null }
}
const firstTry = (): Run => ({ ...morning('2026-12-25', null), id: 'news-try', start: at('2026-12-25', '20:55'), by: { schedule: 'morning', day: null, planned: null } })

const news: Project = { id: NEWS, name: 'News for the shop', goal: 'A short brief every morning about what matters to the shop.', createdAt: at('2026-12-22', '10:30') }
const shop: Project = { id: SHOP, name: 'Garden shop', goal: 'Sell balcony sets on the website from March on.', createdAt: at('2026-12-21', '09:30') }
/** What the list of bad days says, in the words of the server. */
const whyPaused = (days: string[]) => `3 days in a row did not end well: ${days.map(d => `${d} stopped`).join(', ')}.`

export function worldOf(scene: Scene): World {
  const now = at(TODAY, clocks[scene] ?? '07:30')
  const old = olderWords().map((words, i) => morning(back(i + 1), words, i === 3 ? 47 : 0))
  const base: World = { scene, now, projects: [news, shop], agents: [...team(), editor(true)], runs: [], skipped: [], schedules: [scheduleOf(), links()], installed: true, priced: scene !== 'no-price' }
  const done = (w: World): World => ({ ...w, runs: w.runs.sort((a, b) => a.start - b.start) })
  const all = (...more: Run[]): World => done({ ...base, runs: [...shopWork(), suppliers(now), linksRun(), firstTry(), ...old, ...more] })
  const todayIs = (words: Words | null, late = 0): World => all(morning(TODAY, words, late))

  switch (scene) {
    case 'live': { const r = morning(TODAY, today()); return all({ ...r, state: 'working', start: r.start + 9000 }) }
    case 'late': return todayIs(today(), 130)
    case 'quiet': return todayIs(quiet())
    case 'not-useful': return todayIs({ ...today(), mark: 'not useful' })
    case 'early': return all()
    case 'failed': return todayIs(null)
    case 'five': return todayIs(five())
    case 'source': return todayIs(withFailed())
    case 'paused': {
      const bad = [back(2), back(1), TODAY]
      const w = done({ ...base, runs: [...shopWork(), suppliers(now), linksRun(), firstTry(), ...old.slice(2), ...bad.map(d => morning(d, null))] })
      return { ...w, schedules: [scheduleOf({ on: false, paused: { at: at(TODAY, '06:02'), why: whyPaused(bad) } }), links()] }
    }
    case 'two': {
      const harbour: Project = { id: 'harbour', name: 'Deliveries', goal: 'Know early what changes on the way to the shop.', createdAt: at('2026-12-31', '18:00') }
      const w = todayIs(today())
      return done({ ...w, projects: [...w.projects, harbour], runs: [...w.runs, morning(TODAY, second(), 0, harbour.id, 'harbour')], schedules: [...w.schedules, scheduleOf({ id: 'harbour', project: harbour.id, title: 'Delivery news', createdAt: at('2026-12-31', '18:10'), changedAt: at('2026-12-31', '18:10') })] })
    }
    case 'longest': {
      const w = todayIs(longest())
      return { ...w, projects: [{ ...news, name: longWord(100) }, shop], agents: [...team(), editor(true, longWord(60))], schedules: [scheduleOf({ title: longWord(120), instructions: `${longWord(600)} ${ASKS.repeat(20)}`.slice(0, 4000) }), links()] }
    }
    case 'left': {
      const open = { ...morning(back(1), null), state: 'needs_you' as const, question: { text: 'Two sources ask for a password. Should I go on without them?', choices: ['Go on without them', 'Stop'] } }
      const w = done({ ...base, runs: [...shopWork(), suppliers(now), linksRun(), firstTry(), ...old.slice(1), open] })
      return { ...w, skipped: [{ schedule: 'morning', day: TODAY, planned: at(TODAY, '06:00'), result: 'left out', reason: 'The task of an earlier run was still open.' }] }
    }
    case 'no-agent': {
      const days = [back(1), TODAY]
      return done({ ...base, agents: team(), runs: [...shopWork(), suppliers(now), linksRun()], schedules: [scheduleOf({ createdAt: at(back(2), '19:00'), changedAt: at(back(2), '19:00') }), links()], skipped: days.map(day => ({ schedule: 'morning', day, planned: at(day, '06:00'), result: 'not started', reason: 'Its agent was removed.' })) })
    }
    case 'never': return done({ ...base, runs: [...shopWork(), suppliers(now), linksRun()], schedules: [scheduleOf({ on: false, createdAt: at(TODAY, '07:20'), changedAt: at(TODAY, '07:20') }), links()] })
    case 'fresh':
    case 'installed': return done({ ...base, agents: [...team(), { ...editor(false), createdAt: at(TODAY, '07:10') }], runs: [...shopWork(), suppliers(now), linksRun()], schedules: [links()], installed: scene === 'installed' })
    case 'new': return { ...base, projects: [], agents: team(), runs: [], schedules: [], installed: false }
    default: return todayIs(today())
  }
}
