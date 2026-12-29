import type { Agent, AgentId, DocId, FileInfo, FileRef, Item, Notice, Post, Status, Thread, ThreadId } from './types'
import { computed, reactive } from 'vue'
import { agents, docs, doneOn, landingFeed, lastWeekDone, noticeData, planUsed, projects, team, threadData, today } from './data'
import { frozen } from '../size'
import { events, log, now, nowExact, oldProject, pastWeeks, plugin, seconds } from './log'
import { advance, clocks, elapsedOf, haltRun, restartRun, run, timeIn } from './run'

export const threads = reactive(threadData)
export const threadList = computed(() => Object.values(threads))
/** Only the landing page has threads in this sample. */
export const threadsOf = (project: string) => project === 'landing' ? threadList.value : []
export const feeds = reactive<Record<string, Post[]>>({ landing: landingFeed, docs: [], pricing: [] })
export const notices = reactive<Notice[]>(noticeData)
/** Threads finished since the last visit, newest first. */
export const finished = reactive<ThreadId[]>(['compare', 'speed', 'faq'])

export const ui = reactive({
  signedIn: false,
  online: true,
  dark: true,
  search: false,
  /** Goes up when DESIGN draws, so that every screen starts fresh. */
  drawing: 0,
  picked: null as 'A' | 'B' | 'neither' | null,
})

// --- Reading the state ---

export const asksYou = (t: Thread) => t.status === 'needs' || t.status === 'stopped'
export const needsYou = computed(() => threadList.value.filter(asksYou))
export const working = computed(() => threadList.value.filter(t => t.status === 'working'))
export const unread = computed(() => notices.filter(n => n.unread).length)
export const projectName = (id: string) => projects.find(p => p.id === id)?.name ?? 'Project'
export const question = (t: Thread) => t.id === 'design'
  ? 'Which direction should the Designer finish?'
  : t.id === 'examples' ? '3 of 5 launch posts found. Keep looking?' : `Stopped at ${t.limit} min. Keep going?`

export function stepsOf(t: Thread) {
  return t.items.findLast(i => i.kind === 'steps') as Extract<Item, { kind: 'steps' }> | undefined
}
export function doing(t: Thread) {
  const s = stepsOf(t)
  return s?.lines[s.at] ?? t.title
}
export function agentNow(id: AgentId): { status: Status | 'free', text: string, thread?: ThreadId } {
  const mine = threadList.value.filter(t => t.agent === id)
  const find = (s: Status) => mine.find(t => t.status === s)
  const w = find('working')
  if (w)
    return { status: 'working', text: doing(w), thread: w.id }
  const n = find('needs') ?? find('stopped')
  if (n)
    return { status: n.status, text: n.status === 'needs' ? 'Waiting for your pick' : 'Stopped at its limit', thread: n.id }
  const q = find('waiting')
  if (q)
    return { status: 'waiting', text: `Next: ${q.title.toLowerCase()}`, thread: q.id }
  return { status: 'free', text: 'Free' }
}

/** Home stats, counted from the threads, except last week and the AI plan. */
export const stats = computed(() => {
  const all = threadList.value
  const done = all.filter(t => t.status === 'done')
  const days = [0, 0, 0, 0, 0, 0, 0]
  done.forEach(t => days[doneOn[t.id] ?? today]!++)
  const spent = all.reduce((sum, t) => sum + elapsedOf(t.id), 0)
  return {
    done: done.length,
    total: all.length,
    percent: Math.round(done.length / all.length * 100),
    days,
    lastWeek: lastWeekDone,
    seconds: spent,
    byAgent: team.map(id => ({ id, seconds: all.filter(t => t.agent === id).reduce((sum, t) => sum + elapsedOf(t.id), 0) })),
    plan: planUsed,
  }
})

// --- Changing it ---

function notify(thread: ThreadId, text: string) {
  notices.unshift({ id: Date.now() + Math.random(), thread, text, time: now(), unread: true })
}
function start(t: Thread) {
  for (const id of t.after ?? []) {
    const doc = id === 'design' ? pickedDoc.value : threads[id].result
    if (doc && !t.items.some(i => i.kind === 'handoff' && i.doc === doc))
      t.items.push({ kind: 'handoff', from: threads[id].agent, doc })
  }
  t.items.push({ kind: 'steps', at: 0, lines: t.plan ?? ['Working'] })
  t.status = 'working'
  Object.assign(clocks[t.id]!, { seconds: 0, start: nowExact() })
  t.time = now()
  log(t.agent, 'start', `Started: ${t.title}`, { thread: t.id })
}
function startReady() {
  for (const t of threadList.value) {
    if (t.status === 'waiting' && t.after?.every(id => threads[id].status === 'done'))
      start(t)
  }
}
function finish(t: Thread) {
  t.status = 'done'
  t.time = now()
  if (t.closing)
    t.items.push({ kind: 'say', text: t.closing, time: now() })
  if (t.result)
    t.items.push({ kind: 'doc', doc: t.result })
  if (t.id === 'examples')
    docs.examples.meta = '5 of 5 found'
  finished.unshift(t.id)
  notify(t.id, `${t.result ? docs[t.result].title : t.title} is done`)
  log(t.agent, 'done', `Finished: ${t.title}`, { thread: t.id, doc: t.result })
  startReady()
}

export const pickedDoc = computed<DocId | null>(() => ui.picked === 'A' ? 'direction-a' : ui.picked === 'B' ? 'direction-b' : null)
let beforePick: string | null = null

export function pick(choice: 'A' | 'B') {
  const t = threads.design
  beforePick = JSON.stringify({ design: t, page: threads.page })
  ui.picked = choice
  Object.assign(t, { status: 'done', time: now(), result: pickedDoc.value })
  t.items.push({ kind: 'say', text: `Direction ${choice} is the design now. The Frontend Engineer has it.`, time: now() })
  threads.page.waitsFor = 'Starts when the signup form is done'
  threads.page.items.push({ kind: 'handoff', from: 'designer', doc: pickedDoc.value! })
  readNotice('design')
  finished.unshift('design')
  log('you', 'you', `Picked direction ${choice}`, { thread: 'design', doc: pickedDoc.value! })
  startReady()
}
export function undoPick() {
  if (!beforePick)
    return
  const old = JSON.parse(beforePick)
  threads.design = old.design
  threads.page = old.page
  delete threads.design.result
  ui.picked = null
  beforePick = null
  log('you', 'you', 'Took back the pick', { thread: 'design' })
  if (finished.includes('design'))
    finished.splice(finished.indexOf('design'), 1)
}
export function askForNew(feedback: string) {
  const t = threads.design
  ui.picked = 'neither'
  t.items.push(
    { kind: 'you', text: feedback, time: now() },
    { kind: 'note', text: '15 more min for two new directions' },
    { kind: 'steps', at: 0, lines: ['Reading your feedback', 'Drawing a new A', 'Drawing a new B', 'Checking both on a phone', 'Comparing them with the brief'] },
  )
  Object.assign(t, { status: 'working', limit: t.limit + 15, pace: 80, time: now() })
  log('you', 'you', 'Asked for two new directions', { thread: 'design' })
  readNotice('design')
}

export function giveTime(t: Thread) {
  const resting = t.status !== 'working'
  t.limit += 10
  t.items.push({ kind: 'note', text: 'You gave 10 more min' })
  log('you', 'you', `Gave 10 more min: ${t.title}`, { thread: t.id })
  if (resting)
    resume(t)
}
export function resume(t: Thread) {
  if (t.id === 'examples' && !stepsOf(t))
    t.items.push({ kind: 'steps', at: 0, lines: ['Looking for example 4', 'Looking for example 5', 'Writing down what works'] })
  if (t.id === 'form')
    restartRun()
  t.status = 'working'
  t.time = now()
  readNotice(t.id)
}
export function stop(t: Thread) {
  if (t.id === 'form')
    haltRun()
  t.status = 'halted'
  t.time = now()
  t.items.push({ kind: 'note', text: 'You stopped this' })
  log('you', 'stop', `Stopped: ${t.title}`, { thread: t.id })
}
export function accept(t: Thread) {
  t.status = 'done'
  t.time = now()
  t.items.push({ kind: 'note', text: 'You accepted this as it is' })
  log('you', 'you', `Accepted as it is: ${t.title}`, { thread: t.id, doc: t.result })
  if (t.result)
    t.items.push({ kind: 'doc', doc: t.result })
  readNotice(t.id)
  finished.unshift(t.id)
  startReady()
}
export function readNotice(thread?: ThreadId) {
  notices.forEach(n => (!thread || n.thread === thread) && (n.unread = false))
}

export function send(text: string, files: FileRef[], project: string, thread?: ThreadId) {
  const clean = text.trim()
  if (!clean && !files.length)
    return
  const mine = { kind: 'you' as const, text: clean, time: now(), files, pending: !ui.online }
  const list = thread ? threads[thread].items as (Item | Post)[] : feeds[project]!
  list.push(mine)
  if (ui.online)
    answer(clean, list, thread)
}
function answer(text: string, list: (Item | Post)[], thread?: ThreadId) {
  const named = Object.keys(agents).find(a => a !== 'coordinator' && text.includes(`@${agents[a as AgentId].name}`)) as AgentId | undefined
  const t = thread && threads[thread]
  const reply = !t
    ? `Sent to the ${agents[named ?? 'pm'].name}.`
    : {
        working: 'Got it. I will work that in now.',
        waiting: 'Got it. I will read this first when I start.',
        needs: 'Got it. I still need your pick before I go on.',
        stopped: 'Got it. I can use that if you give me more time.',
        halted: 'Got it. I will use that when you continue.',
        done: 'Got it. I saved this next to the result.',
      }[t.status]
  setTimeout(() => list.push({ kind: 'say', by: t ? t.agent : 'coordinator', text: reply, time: now(), stream: true }), 900)
}

export function setOnline(on: boolean) {
  ui.online = on
  if (!on)
    return
  for (const list of [...Object.values(feeds), ...threadList.value.map(t => t.items)] as (Item | Post)[][]) {
    for (const m of [...list]) {
      if (m.kind === 'you' && m.pending) {
        m.pending = false
        answer(m.text, list, threadList.value.find(t => t.items === list)?.id)
      }
    }
  }
}
export function setDark(on: boolean) {
  ui.dark = on
  document.documentElement.classList.toggle('dark', on)
}

// --- The sample clock ---

function second() {
  if (!ui.online || frozen.on)
    return
  seconds.value++
  for (const t of working.value) {
    t.clock++
    const s = stepsOf(t)
    const over = t.id === 'form' && advance()
    if (t.id !== 'form')
      clocks[t.id]!.seconds++
    const spent = elapsedOf(t.id)
    t.used = Math.floor(spent / 60)
    if (over) {
      finish(t)
      continue
    }
    if (spent >= t.limit * 60) {
      if (t.id === 'form')
        haltRun()
      t.status = 'stopped'
      t.time = now()
      if (!t.items.some(i => i.kind === 'limit'))
        t.items.push({ kind: 'limit' })
      notify(t.id, `Stopped at its ${t.limit} min limit`)
      log(t.agent, 'stop', `Stopped at its ${t.limit} min limit`, { thread: t.id })
      continue
    }
    if (s && t.clock % t.pace === 0 && ++s.at >= s.lines.length)
      finish(t)
  }
}
export function startClock() {
  setInterval(second, 1000)
  setInterval(() => {
    if (ui.online && !frozen.on)
      working.value.forEach(t => t.typed += 1)
  }, 110)
}

// --- Files ---

/** Versions, comments and the owner's answer for each result. */
export const files = reactive<Record<string, FileInfo>>({
  'direction-a': { state: 'waiting', versions: [{ n: 1, time: '09:25', note: 'Product first' }, { n: 2, time: '09:26', note: 'Headline fits a phone' }], comments: [] },
  'direction-b': { state: 'waiting', versions: [{ n: 1, time: '09:29', note: 'Story first' }], comments: [] },
  'comparison': {
    state: 'waiting',
    versions: [{ n: 1, time: '07:51', note: 'First draft' }, { n: 2, time: '07:53', note: 'Added who asks first' }],
    comments: [{ by: 'pm', text: 'This is what I needed for the brief.', time: '08:09' }],
  },
  faq: { state: 'waiting', versions: [{ n: 1, time: 'Tue 21:03', note: 'Six questions' }], comments: [] },
  speed: { state: 'approved', versions: [{ n: 1, time: 'Tue 19:28', note: 'Phone, 4G' }], comments: [] },
  headlines: { state: 'approved', versions: [{ n: 1, time: 'Tue 15:18', note: 'Ten headlines' }, { n: 2, time: 'Tue 15:20', note: 'Two of them cut to one line' }], comments: [{ by: 'you', text: 'Number 3. It says what we do.', time: 'Tue 15:40' }] },
  sections: { state: 'approved', versions: [{ n: 1, time: 'Tue 10:11', note: 'Seven sections' }, { n: 2, time: 'Tue 10:32', note: 'Pricing dropped' }], comments: [{ by: 'you', text: 'Drop the pricing block. It is free.', time: 'Tue 10:31' }] },
  logo: { state: 'approved', versions: [{ n: 1, time: 'Mon 10:58', note: 'Same shape at every size' }, { n: 2, time: 'Mon 14:35', note: 'Heavier under 24 px' }], comments: [{ by: 'you', text: 'Much better.', time: 'Mon 14:50' }] },
  audience: { state: 'approved', versions: [{ n: 1, time: 'Mon 11:27', note: 'Three groups' }], comments: [] },
})
/** The day and time a thread started or ended, short. Threads with no day of their own ran today. */
const dayOf = (id: ThreadId) => ['Mon ', 'Tue ', ''][doneOn[id] ?? today]!
export const startedAt = (id: ThreadId) => clocks[id]!.start ? `${dayOf(id)}${clocks[id]!.start.slice(0, 5)}` : ''
export const endedAt = (id: ThreadId) => clocks[id]!.start ? `${dayOf(id)}${timeIn(id, elapsedOf(id)).slice(0, 5)}` : ''
const blankFile: FileInfo = { state: 'waiting', versions: [{ n: 1, time: 'Today', note: 'First version' }], comments: [] }
export const fileOf = (doc: DocId): FileInfo => files[doc] ?? blankFile
function editFile(doc: DocId) {
  return files[doc] ??= JSON.parse(JSON.stringify(blankFile))
}
/** Finished results of a project, newest first. A picked direction is approved by the pick. */
export const resultsOf = (project: string) => computed(() => {
  const order = [...finished, 'headlines', 'sections', 'logo', 'audience'] as ThreadId[]
  const list = threadsOf(project).filter(t => t.status === 'done' && t.result)
  return list.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).map(t => ({ thread: t, doc: t.result!, state: t.id === 'design' ? 'approved' as const : fileOf(t.result!).state }))
})
export function approveFile(doc: DocId, thread: ThreadId) {
  editFile(doc).state = 'approved'
  log('you', 'you', `Approved: ${docs[doc].title}`, { thread, doc })
}
export function undoApprove(doc: DocId, thread: ThreadId) {
  editFile(doc).state = 'waiting'
  log('you', 'you', `Took back the approval: ${docs[doc].title}`, { thread, doc })
}
export function commentFile(doc: DocId, thread: ThreadId, text: string, change = false) {
  const f = editFile(doc)
  f.comments.push({ by: 'you', text, time: now() })
  if (change) {
    f.state = 'changes'
    threads[thread].items.push({ kind: 'you', text, time: now() })
    log('you', 'you', `Asked for changes: ${docs[doc].title}`, { thread, doc })
  }
}

// --- Projects ---

export function createProject(name: string, goal: string, who: AgentId[], limit: number) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project'
  let id = base
  for (let n = 2; ['new', ...projects.map(p => p.id)].includes(id); n++)
    id = `${base}-${n}`
  projects.push({ id, name, goal, agents: [...who], limit })
  feeds[id] = []
  log('you', 'you', `Started the project ${name}`, { to: `/projects/${id}` })
  return id
}

// --- Agents and plugins ---

export function hire(a: Omit<Agent, 'perDay'> & { perDay: number }, may: string[]) {
  let id = a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent'
  while (id in agents)
    id += '-2'
  agents[id] = { ...a }
  team.push(id)
  may.forEach(p => plugin(p)?.allowed.push(id))
  log('you', 'hire', `Hired a ${a.name}`, { to: `/company/${id}` })
  return id
}
export function editAgent(id: AgentId, change: Partial<Agent>, what: string) {
  Object.assign(agents[id]!, change)
  log('you', 'you', `Changed ${what}: ${agents[id]!.name}`, { to: `/company/${id}` })
}
export function install(id: string) {
  const p = plugin(id)!
  Object.assign(p, { installed: true, allowed: [] })
  log('you', 'plugin', `Installed ${p.name}`, { to: `/plugins/${id}`, more: 'No agent could use it yet.' })
}
export function removePlugin(id: string) {
  const p = plugin(id)!
  Object.assign(p, { installed: false, allowed: [] })
  log('you', 'plugin', `Removed ${p.name}`, { to: `/plugins/${id}` })
}
export function allow(id: string, agent: AgentId, on: boolean) {
  const p = plugin(id)!
  p.allowed = on ? [...p.allowed, agent] : p.allowed.filter(a => a !== agent)
  log('you', 'plugin', on ? `Let the ${agents[agent]!.name} use ${p.name}` : `Stopped the ${agents[agent]!.name} using ${p.name}`, { to: `/plugins/${id}` })
}
export function answerAccess(id: string, yes: boolean) {
  const p = plugin(id)!
  if (!p.wants)
    return
  if (yes)
    Object.assign(p, { version: p.wants.version, access: [...p.access, ...p.wants.access] })
  delete p.wants
  notices.forEach(n => n.plugin === id && (n.unread = false))
  log('you', 'plugin', yes ? `Allowed the new access of ${p.name}` : `Kept ${p.name} as it was`, { to: `/plugins/${id}` })
}

// --- Usage ---

/** Agent minutes for each day this week and for the weeks before. The same threads as on Home. */
export const usage = computed(() => {
  const days = [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const mine = threadList.value.filter(t => (doneOn[t.id] ?? today) === day)
    return Object.fromEntries(team.map(a => [a, mine.filter(t => t.agent === a).reduce((sum, t) => sum + elapsedOf(t.id) / 60, 0)])) as Record<AgentId, number>
  })
  const week = Object.fromEntries(stats.value.byAgent.map(a => [a.id, a.seconds / 60])) as Record<AgentId, number>
  return { days, weeks: [...pastWeeks, { label: 'This week', plan: planUsed, minutes: week }], week }
})
export { events, log, now, oldProject, pastWeeks }
