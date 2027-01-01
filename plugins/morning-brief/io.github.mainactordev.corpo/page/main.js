// The page of the plugin "Morning brief": the whole brief of today, its marks, and a bar to older ones.
import { call, connect, CorpoError, newId, onData } from './-/corpo.js'
import { draw, h, icon } from './dom.js'
import { BRIEF_MARKS, hoursWord, isToday, lateWord, longDay, markWord, minutesToRead, shortDay, siteOf, speakAs, STORY_MARKS, storiesWord, timeOf, when } from './words.js'

const PAGE = 100
const state = {
  /** All that are known, newest first. `next`: the last one, when there are older ones. */
  briefs: [], next: null,
  schedules: [],
  /** Whole briefs, by id. */
  whole: new Map(),
  /** What is open. Without a brief it is the place of today. */
  project: '', brief: '',
  menu: false,
  /** Marks that are on their way, and what went wrong with one. By brief, or by brief and story. */
  marks: new Map(), problems: new Map(),
  problem: '', ready: false,
}

const bar = h('nav', { 'aria-label': 'Briefs', 'data-brief-bar': true })
const body = h('main', { 'data-body': true })
const said = h('p', { class: 'sr-only', role: 'status' })
document.querySelector('#page').append(bar, body, said)

// What the answers of Corpo mean.

/** Every project with a brief or a schedule, in the order in which they came up. */
function projects() {
  const all = new Map()
  for (const x of [...state.schedules, ...state.briefs]) all.set(x.projectId, x.projectName)
  return [...all].map(([id, name]) => ({ id, name }))
}
const scheduleOf = project => { const all = state.schedules.filter(s => s.projectId === project); return all.find(s => s.state === 'on') ?? all[0] ?? null }
const briefsOf = project => state.briefs.filter(b => b.projectId === project)
/** Today has the first place, also while there is no brief. */
function placesOf(project) {
  const all = briefsOf(project)
  return all.length && isToday(all[0].createdAt) ? all : [null, ...all]
}
const openPlace = () => Math.max(0, placesOf(state.project).findIndex(b => (b?.id ?? '') === state.brief))

/** Why there is no brief in the place of today. */
function today(project) {
  const s = scheduleOf(project)
  const run = s?.lastRun
  const ranToday = run ? isToday(run.startedAt ?? run.plannedAt) : false
  if (!s) return { kind: 'none', icon: 'plan', title: 'No schedule makes this brief now', says: 'The briefs from before are still here.' }
  if (run?.result === 'open') {
    return ranToday ? { kind: 'live', icon: 'works', title: 'The brief of today is being written', says: `Started at ${timeOf(run.startedAt)}. It comes here when it is ready. If the agent has a question, it waits for your answer.` }
      : { kind: 'asks', icon: 'asks', title: 'The last brief is still open', says: `It started ${when(run.startedAt)}. It may wait for your answer, and a new one starts only after it.` }
  }
  if (s.state === 'paused') return { kind: 'paused', icon: 'paused', title: 'The schedule is paused', says: 'Three days in a row did not end well, so Corpo switched it off. It stands under Needs you.' }
  if (run && ranToday) {
    return run.result === 'left out' ? { kind: 'left', icon: 'asks', title: 'No brief today', says: 'An earlier run was still open, so the one of today was left out. It may have waited for your answer.' }
      : run.result === 'not started' ? { kind: 'failed', icon: 'alert', title: 'No brief today', says: `The run of ${timeOf(run.plannedAt)} could not start. The schedule says why.` }
      : { kind: 'failed', icon: 'alert', title: 'No brief today', says: run.result === 'stopped' ? `The run of ${timeOf(run.startedAt)} was stopped before the brief was ready.` : 'The run ended without a brief.' }
  }
  if (s.nextAt !== null) return { kind: 'next', icon: 'plan', title: 'No brief yet today', says: `The next one starts ${when(s.nextAt)}, in ${hoursWord(s.nextAt - Date.now())}.` }
  return { kind: 'off', icon: 'plan', title: 'The schedule is off', says: 'Switch it on, and the next brief comes at its time.' }
}

// Drawing.

/** A link to a place in Corpo that looks like a button. */
const way = (address, text, more = {}) => h('a', { class: 'button', href: address, ...more }, text)
const scheduleAt = s => `corpo:schedule/${s.projectId}/${s.id}`

function drawBar() {
  const all = projects()
  bar.hidden = !state.ready || !all.length
  if (bar.hidden) return
  const places = placesOf(state.project)
  const at = openPlace()
  const isLast = at >= places.length - 1 && !state.next
  // A button at its end keeps the focus, so it is only marked as off.
  const step = (key, off, label, to, ...inside) => h('button', { 'class': 'plain step', 'data-key': key, [`data-${key}`]: true, 'aria-disabled': off && 'true', 'aria-label': label, 'onclick': () => { if (!off) void to() } }, ...inside)
  const row = (b, i) => h('button', { 'class': 'plain row', 'role': 'menuitem', 'aria-current': i === at && 'true', 'data-key': `row ${b?.id ?? ''}`, 'data-brief-row': b?.id ?? 'today', 'onclick': () => { openMenu(false); go(state.project, i) } }, b ? [
    h('span', { class: 'row-top' }, h('span', { class: 'data' }, shortDay(b.createdAt)), h('span', { 'class': 'row-mark', 'data-row-mark': true }, markOf(b, b.id) && icon(markOf(b, b.id) === 'useful' ? 'thumbs-up' : 'thumbs-down', 'tiny'), markWord(markOf(b, b.id)))),
    h('span', { class: 'two-lines' }, b.title)] : 'Today, no brief yet')
  draw(bar,
    all.length > 1 && h('div', { 'class': 'segments', 'role': 'group', 'aria-label': 'Project of the brief', 'data-brief-projects': true },
      all.map(p => h('button', { 'class': 'plain', 'aria-pressed': String(p.id === state.project), 'data-key': `project ${p.id}`, 'title': p.name, 'onclick': () => go(p.id, 0) }, h('span', { class: 'cut' }, p.name)))),
    h('div', { class: 'steps' },
      step('older', isLast, 'One brief back', () => older(at + 1), icon('left'), h('span', { class: 'wide-only' }, 'Older')),
      h('div', { class: 'menu-place' },
        h('button', { 'class': 'plain all', 'aria-haspopup': 'menu', 'aria-expanded': String(state.menu), 'aria-label': 'All briefs', 'data-key': 'all', 'data-all-briefs': true, 'onclick': () => openMenu(!state.menu) }, at === 0 ? 'Today' : shortDay(places[at].createdAt), icon('down', 'quiet')),
        state.menu && h('div', { 'class': 'menu', 'role': 'menu', 'aria-label': 'All briefs', 'data-brief-list': true }, places.map(row),
          state.next && h('button', { 'class': 'plain row', 'role': 'menuitem', 'data-key': 'more', 'data-show-older': true, 'onclick': () => void loadOlder() }, 'Show older ones'))),
      step('newer', at === 0, 'One brief forward', () => go(state.project, at - 1), h('span', { class: 'wide-only' }, 'Newer'), icon('right'))))
}

/** What the owner sees: the mark that is on its way, or the one that is saved. */
const markOf = (thing, key) => state.marks.has(key) ? state.marks.get(key) : thing.mark

/** Two marks, of which one can be set. The same click takes it back. What is set is filled, has a tick and is bold, so it can be seen without colour. */
function marks(thing, key, choices, label, save) {
  const now = markOf(thing, key)
  const problem = state.problems.get(key)
  return h('div', { class: 'marks-place' },
    h('div', { 'class': 'marks', 'role': 'group', 'aria-label': label, 'data-marks': true },
      choices.map(([id, word, picture]) => h('button', { 'class': now === id && 'set', 'aria-pressed': String(now === id), 'data-key': `mark ${key} ${id}`, 'data-mark': id, 'onclick': () => void saveMark(key, now === id ? null : id, save) }, icon(now === id ? 'check' : picture, now === id ? 'small bold' : 'small'), word))),
    problem && h('p', { class: 'problem', role: 'alert' }, icon('alert', 'small'), h('span', {}, `Not saved. ${problem.says}`), h('button', { 'data-key': `again ${key}`, 'onclick': () => void saveMark(key, problem.mark, save, problem.id) }, 'Try again')))
}

function drawStory(brief, s, i, count) {
  // The first story stands over both columns. So does the last one when it would stand alone.
  const isWide = i === 0 || i === count - 1 && count % 2 === 0
  const link = siteOf(s.address)
  return h('li', { class: `${isWide ? 'over' : i % 2 ? 'left' : 'right'}${i ? '' : ' lead'}` },
    h('article', { 'data-story': s.nr },
      h('div', {},
        h('p', { class: 'line quiet' }, s.topic),
        h('h2', {}, link ? h('a', { 'href': link.href, 'data-key': `story ${s.nr}`, 'data-source': true }, s.title, h('span', { class: 'sr-only' }, ` (opens ${link.site} in a new tab)`)) : s.title),
        h('p', { class: 'line quiet source' }, h('span', {}, s.source), link && h('span', { 'class': 'data site', 'data-site': true }, icon('outside', 'tiny'), h('span', {}, link.site))),
        h('p', { class: 'text' }, s.text)),
      h('div', { class: 'second' },
        h('p', { class: 'why' }, h('strong', {}, 'Why it matters:'), ` ${s.why}`),
        marks(s, `${brief.id} ${s.nr}`, STORY_MARKS, `Your mark for the story ${s.title}`, mark => ['mark_story', { id: brief.id, nr: s.nr, mark }]))))
}

function drawBrief(brief) {
  const mark = markOf(brief, brief.id)
  const schedule = scheduleOf(brief.projectId)
  const late = lateWord(state.schedules.find(s => s.lastRun?.threadId === brief.threadId)?.lastRun.lateMs ?? null)
  const facts = [longDay(brief.createdAt), `${minutesToRead(brief)} min to read`, storiesWord(brief.stories.length)]
  if (projects().length > 1) facts.push(projects().find(p => p.id === brief.projectId)?.name ?? '')
  return h('div', { 'data-brief': brief.id },
    h('header', {},
      h('p', { class: 'facts' }, facts.map(f => h('span', {}, f)), mark && h('span', { 'class': 'strong', 'data-marked': true }, `You marked it: ${markWord(mark)}`)),
      h('h1', { 'tabindex': '-1', 'data-key': 'title', 'data-brief-title': true }, brief.title),
      brief.intro && h('p', { class: 'intro' }, brief.intro),
      late && h('p', { 'class': 'late', 'data-late': true }, icon('late', 'ask'), late)),
    brief.stories.length > 0 && h('ol', { 'class': 'stories', 'aria-label': 'Stories' }, brief.stories.map((s, i) => drawStory(brief, s, i, brief.stories.length))),
    brief.failed.length > 0 && h('section', { 'class': 'failed', 'data-failed-sources': true },
      h('h2', {}, icon('alert', 'small ask'), brief.failed.length === 1 ? 'One source could not be read' : `${brief.failed.length} sources could not be read`),
      h('ul', {}, brief.failed.map(f => h('li', {}, h('span', { class: 'data strong' }, siteOf(f.address)?.site ?? f.address), `: ${f.why}`)))),
    h('footer', { 'data-brief-foot': true },
      h('h2', {}, 'Was this brief useful?'),
      marks(brief, brief.id, BRIEF_MARKS, `Your mark for ${brief.title}`, value => ['mark_brief', { id: brief.id, mark: value }]),
      h('p', { 'class': 'small quiet', 'data-follows': true }, 'The next brief follows your marks.')),
    h('p', { 'class': 'made', 'data-run-line': true },
      h('a', { 'href': `corpo:thread/${brief.threadId}`, 'data-key': 'thread', 'data-to-thread': true }, 'Open the thread'),
      schedule && h('a', { 'href': scheduleAt(schedule), 'data-key': 'schedule', 'data-to-schedule': true }, 'Open the schedule')))
}

function drawToday() {
  const t = today(state.project)
  const s = scheduleOf(state.project)
  const [last] = briefsOf(state.project)
  const thread = ['live', 'asks', 'failed'].includes(t.kind) && s.lastRun.threadId
  return h('section', { 'class': 'today', 'data-today': t.kind },
    h('div', { class: 'today-words' }, icon(t.icon, `large ${['next', 'off', 'none'].includes(t.kind) ? 'quiet' : t.kind === 'live' ? 'turns' : 'ask'}`),
      h('div', {},
        projects().length > 1 && h('p', { class: 'facts' }, projects().find(p => p.id === state.project)?.name),
        h('h1', { 'tabindex': '-1', 'data-key': 'title' }, t.title), h('p', { class: 'quiet says' }, t.says),
        last && h('p', { class: 'last' }, h('button', { 'class': 'link', 'data-key': 'last', 'data-to-last': true, 'onclick': () => go(state.project, 1) }, `Read the last one: ${last.title}`)))),
    h('div', { class: 'today-ways' },
      thread && way(`corpo:thread/${thread}`, [t.kind === 'asks' ? 'Look at it' : 'Open the thread', icon('right', 'small')], { 'data-key': 'thread', 'data-to-thread': true }),
      s && way(scheduleAt(s), 'Open the schedule', { 'data-key': 'schedule', 'data-to-schedule': true })))
}

const drawFirst = () => h('section', { 'class': 'today', 'data-today': 'first' },
  h('div', { class: 'today-words' }, h('div', {}, h('h1', { 'tabindex': '-1', 'data-key': 'title' }, 'A brief could stand here every morning'), h('p', { class: 'quiet says' }, 'An agent reads the sources that you choose, and writes down the few things that matter. Something is left to do before the first one.'))),
  h('div', { class: 'today-ways' }, way('corpo:plugin', 'Go on', { 'class': 'button main', 'data-key': 'plugin', 'data-to-plugin': true })))

const drawProblem = text => h('p', { class: 'problem part', role: 'alert' }, icon('alert', 'small'), h('span', {}, text), h('button', { 'data-key': 'retry', 'onclick': () => void refresh() }, 'Try again'))

function show() {
  drawBar()
  if (!state.ready) return state.problem && draw(body, drawProblem(state.problem))
  if (!projects().length) return draw(body, drawFirst())
  const place = placesOf(state.project)[openPlace()]
  const whole = place && state.whole.get(place.id)
  draw(body, state.problem && drawProblem(state.problem), !place ? drawToday() : whole ? drawBrief(whole) : h('p', { class: 'part quiet' }, 'Loading'))
}

// What the owner does.

/** Opens the place with this number. The first one is today. */
function go(project, i) {
  const brief = placesOf(project)[i] ?? null
  Object.assign(state, { project, brief: brief && i > 0 ? brief.id : '', menu: false })
  if (brief) void loadWhole(brief.id)
  show()
  scrollTo(0, 0)
  said.textContent = brief ? `${longDay(brief.createdAt)}: ${brief.title}` : 'Today'
}
async function older(i) {
  const { project } = state
  while (i >= placesOf(project).length && state.next) if (!await loadOlder()) return
  if (i < placesOf(project).length && project === state.project) go(project, i)
}

function openMenu(open) {
  state.menu = open
  drawBar()
  if (open) (bar.querySelector('[role=menuitem][aria-current]') ?? bar.querySelector('[role=menuitem]'))?.focus()
  else bar.querySelector('[data-all-briefs]').focus()
}
bar.addEventListener('keydown', e => {
  if (!state.menu) return
  const all = [...bar.querySelectorAll('[role=menuitem]')]
  const at = all.indexOf(document.activeElement)
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key]
  if (e.key === 'Escape') openMenu(false)
  else if (to !== undefined) all.at(to % all.length)?.focus()
  else return
  e.preventDefault()
})
function closeMenu(e) {
  if (!state.menu || e.target instanceof Node && bar.querySelector('.menu-place')?.contains(e.target)) return
  state.menu = false
  drawBar()
}
document.addEventListener('pointerdown', closeMenu)
document.addEventListener('focusin', closeMenu)
addEventListener('blur', closeMenu)

/** The newest mark of each thing. An older one that is still on its way does not matter any more. */
const newest = new Map()
/** A mark shows at once. When it cannot be saved it goes back, and the page says so. The same try again has the same id. */
async function saveMark(key, mark, save, id = newId()) {
  newest.set(key, id)
  state.marks.set(key, mark)
  state.problems.delete(key)
  show()
  const [tool, args] = save(mark)
  try {
    await call(tool, { requestId: id, ...args })
    const brief = state.whole.get(args.id)
    const saved = args.nr === undefined ? [brief, state.briefs.find(b => b.id === args.id)] : [brief?.stories.find(s => s.nr === args.nr)]
    for (const thing of saved) if (thing) thing.mark = mark
  } catch (e) { if (newest.get(key) === id) state.problems.set(key, { mark, id, says: wordsOf(e) }) }
  if (newest.get(key) !== id) return
  state.marks.delete(key)
  show()
}

// What comes from Corpo.

const wordsOf = e => e instanceof CorpoError ? e.message : 'Something went wrong on this page.'
async function loadWhole(id) {
  try { state.whole.set(id, (await call('get_brief', { id })).brief) } catch (e) { state.problem = wordsOf(e) }
  show()
}
/** False when it did not work. */
async function loadOlder() {
  try {
    const { briefs, next } = await call('list_briefs', { after: state.next, limit: PAGE })
    Object.assign(state, { briefs: [...state.briefs, ...briefs], next, problem: '' })
  } catch (e) { state.problem = wordsOf(e) }
  show()
  return !state.problem
}

let isLoading = false
let isOld = false
/** Everything that is shown, once more. Changes that come meanwhile are fetched after it, all together. */
async function refresh() {
  if (isLoading) { isOld = true; return }
  isLoading = true
  do {
    isOld = false
    try {
      const [list, { schedules }] = await Promise.all([call('list_briefs', { limit: PAGE }), call('my_schedules')])
      // Older ones that were fetched before stay. The new list ends where it meets them.
      const from = state.briefs.findIndex(b => b.id === list.briefs.at(-1)?.id)
      const rest = from >= 0 ? state.briefs.slice(from + 1) : []
      Object.assign(state, { briefs: [...list.briefs, ...rest], next: rest.length ? state.next : list.next, schedules, problem: '' })
      const all = projects()
      if (!all.some(p => p.id === state.project)) Object.assign(state, { project: all[0]?.id ?? '', brief: '' })
      const place = placesOf(state.project)[openPlace()]
      if (place) state.whole.set(place.id, (await call('get_brief', { id: place.id })).brief)
      state.ready = true
    } catch (e) { state.problem = wordsOf(e) }
    show()
  } while (isOld)
  isLoading = false
}

speakAs(await connect())
onData(refresh)
await refresh()
// "In 20 min" goes on, and at midnight a new day begins.
setInterval(show, 30_000)
