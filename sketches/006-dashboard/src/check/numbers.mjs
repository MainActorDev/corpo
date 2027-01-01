// Counts every number of the dashboard again, straight from the list of tasks, and compares. Nothing of src/ is used. node numbers.mjs
import { all, browser, newPage, open, states } from './open.mjs'

const DAY = 86_400_000
const H7 = 7 * 3_600_000
const two = n => String(n).padStart(2, '0')
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
// Jakarta is always 7 hours ahead, so its days can be counted without any calendar of the browser.
const local = at => new Date(at + H7)
const dayNr = at => Math.floor((at + H7) / DAY)
const startOfDay = nr => nr * DAY - H7
const hm = at => `${two(local(at).getUTCHours())}:${two(local(at).getUTCMinutes())}`
const dm = at => `${local(at).getUTCDate()} ${MON[local(at).getUTCMonth()]}`
const wdm = at => `${WEEK[local(at).getUTCDay()]} ${dm(at)}`
const mmss = ms => { const s = Math.floor(ms / 1000); return s < 3600 ? `${Math.floor(s / 60)}:${two(s % 60)}` : `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` }
const usd = micros => micros > 0 && micros < 5000 ? 'under $0.01' : `$${(micros / 1e6).toFixed(2)}`
const plural = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

/** Every key of data-n with what it must say. A list means that one of them is right, for clocks that go on. */
function expected(l, phone) {
  const e = {}
  const today = dayNr(l.now)
  const from = startOfDay(today)
  const past = at => `${dayNr(at) === today ? 'today' : dayNr(at) === today - 1 ? 'yesterday' : dm(at)} ${hm(at)}`
  const ahead = at => `${dayNr(at) === today ? 'today' : dayNr(at) === today + 1 ? 'tomorrow' : wdm(at)} ${hm(at)}`
  const last = t => t.runs.length ? t.runs.at(-1).end ?? l.now : t.createdAt
  const tasks = l.tasks.filter(t => !t.turn)
  const is = s => tasks.filter(t => t.state === s)
  const anyPrice = l.models.some(m => m.price)
  const money = calls => {
    const known = calls.filter(c => c.priced)
    if (calls.length ? !known.length : !anyPrice) return 'not measured'
    const sum = known.reduce((n, c) => n + c.micros, 0)
    return known.length < calls.length ? sum ? `${usd(sum)} and more` : 'not measured' : usd(sum)
  }
  const calls = (some = l.tasks) => some.flatMap(t => t.calls)
  const since = l.projects.length ? Math.min(...l.projects.map(p => p.createdAt)) : null
  const limit = l.limits.dayMicros + l.limits.extraMicros

  e.today = `${WEEKDAY[local(l.now).getUTCDay()]} ${local(l.now).getUTCDate()} ${MONTH[local(l.now).getUTCMonth()]}`
  e.clock = [hm(l.now), hm(l.now - 2000)]
  e['day.now'] = [hm(l.now), hm(l.now - 16_000)]
  // The key numbers
  const waiting = is('queued').length
  e['working.value'] = String(is('working').length)
  e['working.of'] = `of ${l.limits.atOnce} at once`
  e['working.line'] = waiting ? `${plural(waiting, 'task waits', 'tasks wait')} for a place` : 'No task waits for a place'
  const inWeek = s => is(s).filter(t => dayNr(last(t)) > today - 7).length
  // The 7 days before, and the newest of them only up to this time of the day.
  const before = s => since > startOfDay(today - 13) ? null : is(s).filter(t => dayNr(last(t)) > today - 14 && last(t) < l.now - 7 * DAY).length
  e['finished.value'] = String(inWeek('done'))
  e['finished.of'] = inWeek('done') === 1 ? 'task' : 'tasks'
  e['finished.line'] = before('done') === null ? 'No week before it yet' : `${before('done')} in the week before`
  const spentToday = calls().filter(c => c.at >= from)
  const micros = spentToday.reduce((n, c) => n + (c.priced ? c.micros : 0), 0)
  const reached = micros >= limit || !l.limits.extraMicros && is('needs_you').some(t => t.question.reason === 'day')
  const byNow = calls().filter(c => c.at >= from - DAY && c.at <= l.now - DAY)
  e['spent.value'] = money(spentToday)
  e['spent.of'] = money(spentToday) === 'not measured' ? '' : `of ${usd(limit)}`
  e['spent.line'] = reached ? 'The limit is reached' : since >= from ? 'Your first day' : money(byNow) === 'not measured' ? 'Your model has no price' : `${money(byNow)} yesterday at this time`
  const resting = l.models.filter(m => m.rest && m.rest.until > l.now)
  const pausedAgents = l.agents.filter(a => a.pausedAt)
  const problems = inWeek('stopped') + resting.length + pausedAgents.length + Number(reached)
  e['problems.value'] = String(problems)
  e['problems.of'] = 'in 7 days'
  e['problems.line'] = `${plural(inWeek('stopped'), 'task')} stopped${before('stopped') === null ? '' : `, ${before('stopped')} the week before`}`
  e['problems.total'] = problems > 4 ? `4 of ${problems}` : String(problems)
  for (const m of resting) e[`problem.${m.id}.until`] = { includes: `until ${hm(m.rest.until)}` }
  for (const a of pausedAgents) e[`problem.${a.id}.at`] = past(a.pausedAt)
  for (const t of is('stopped')) e[`problem.${t.id}.at`] = past(last(t))
  // Needs you
  const needs = is('needs_you').length + l.schedules.filter(s => s.paused).length
  e['needs.total'] = String(needs)
  e['needs.more'] = most => String(needs - most)
  for (const s of l.schedules.filter(x => x.paused)) e[`paused.${s.id}.at`] = past(s.paused.at)
  // Spending
  const lastDays = n => calls().filter(c => dayNr(c.at) > today - n)
  e.spent14 = money(lastDays(14))
  e.young = plural(is('done').length, 'finished task')
  e.held = usd(spentToday.reduce((n, c) => n + (c.held ? c.micros : 0), 0))
  e.days = Array.from({ length: 14 }, (_, i) => { const nr = today - 13 + i; return `${wdm(startOfDay(nr))}: ${money(calls().filter(c => dayNr(c.at) === nr))}` })
  const bars = s => Array.from({ length: 7 }, (_, i) => { const nr = today - 6 + i; return `${wdm(startOfDay(nr))} ${is(s).filter(t => dayNr(last(t)) === nr).length}` }).join(', ')
  e.bars = { finished: bars('done'), problems: bars('stopped') }
  // Live runs
  const live = is('working').length + waiting
  e['live.total'] = live > 5 ? `5 of ${live}` : String(live)
  // The page knows the clock of the server to about one second.
  for (const t of [...is('working'), ...is('queued')]) {
    const own = l.schedules.find(s => s.id === t.by?.schedule)
    const worked = t.runs.reduce((n, r) => n + (r.end ?? l.now) - r.start, 0)
    e[`live.${t.id}.time`] = [-1000, 0, 1000, 2000].map(x => mmss(Math.max(0, worked - (t.state === 'working' ? x : 0))))
    e[`live.${t.id}.limit`] = `of ${mmss(own ? own.limits.ms : 20 * 60_000)}`
    e[`live.${t.id}.cost`] = money(t.calls)
  }
  // Projects and agents
  const in30 = list => list.filter(c => dayNr(c.at) > today - 30)
  e['projects.total'] = String(l.projects.length)
  for (const p of l.projects) {
    const own = tasks.filter(t => t.project === p.id)
    const everything = l.tasks.filter(t => t.project === p.id)
    e[`project.${p.id}.working`] = String(own.filter(t => t.state === 'working').length)
    e[`project.${p.id}.waits`] = String(own.filter(t => t.state === 'needs_you').length)
    e[`project.${p.id}.finished`] = String(own.filter(t => t.state === 'done' && dayNr(last(t)) > today - 30).length)
    e[`project.${p.id}.spent`] = money(in30(calls(everything)))
    e[`project.${p.id}.last`] = everything.length ? [0, 60_000].map(x => past(Math.max(...everything.map(t => last(t))) - (own.some(t => t.state === 'working') ? x : 0))) : 'no work yet'
  }
  e['agents.total'] = e['lanes.agents'] = String(l.agents.length)
  for (const a of l.agents) {
    const own = tasks.filter(t => t.agent === a.id)
    const lead = a.builtin === 'coordinator'
    e[`agent.${a.id}.finished`] = lead ? '' : String(own.filter(t => t.state === 'done' && dayNr(last(t)) > today - 30).length)
    e[`agent.${a.id}.stopped`] = lead ? '' : String(own.filter(t => t.state === 'stopped' && dayNr(last(t)) > today - 30).length)
    e[`agent.${a.id}.spent`] = money(in30(calls(l.tasks.filter(t => t.agent === a.id))))
    e[`agent.${a.id}.more`] = String(own.filter(t => !['done', 'stopped'].includes(t.state)).length - 1)
  }
  // Coming up: the first start of each schedule after now
  const starts = l.schedules.filter(s => s.on && !l.agents.find(a => a.id === s.agentId)?.pausedAt).map(s => {
    for (let nr = today; ; nr++) {
      const at = startOfDay(nr) + Number(s.time.slice(0, 2)) * 3_600_000 + Number(s.time.slice(3)) * 60_000
      if (at > l.now && s.days.includes(local(at).getUTCDay() || 7)) return { s, at }
    }
  }).sort((a, b) => a.at - b.at)
  e['coming.total'] = String(starts.length)
  e['coming.shown'] = '6'
  for (const { s, at } of starts) e[`coming.${s.id}.at`] = ahead(at)
  e.order = starts.slice(0, 6).map(x => x.s.id).join()
  // Recently finished
  const done = is('done').sort((a, b) => last(b) - last(a))
  e['recent.total'] = String(done.length)
  e['recent.shown'] = '6'
  for (const t of done) e[`recent.${t.id}.at`] = past(last(t))
  e.recent = done.slice(0, 6).map(t => t.id).join()
  // The day
  const kind = (t, r) => t.turn && r.state === 'done' ? 'turn' : r.state
  const word = { done: 'Done', working: 'Working', asked: 'Asked you', stopped: 'Stopped', turn: 'Read the chat' }
  const ran = l.tasks.flatMap(t => t.runs.map((r, i) => ({ t, r, key: `${t.id}-${i}`, kind: kind(t, r), cost: money(t.calls.filter(c => c.at >= r.start && c.at <= (r.end ?? l.now))), end: r.end ?? l.now }))).filter(x => x.end >= from)
  const planned = starts.filter(x => dayNr(x.at) === today)
  const agentsToday = l.agents.filter(a => ran.some(x => x.t.agent === a.id) || planned.some(x => x.s.agentId === a.id))
  e['lanes.shown'] = String(Math.min(7, agentsToday.length))
  for (const a of agentsToday) {
    const own = ran.filter(x => x.t.agent === a.id)
    e[`lane.${a.id}`] = own.length ? `${plural(own.length, 'run')}, ${money(own.flatMap(x => x.t.calls.filter(c => c.at >= x.r.start && c.at <= x.end)))}` : 'not yet today'
  }
  e.runs = Object.fromEntries([...ran.map(x => [x.key, { agent: x.t.agent, kind: x.kind, says: `${word[x.kind]}, ${hm(x.r.start)} to ${x.r.end ? hm(x.end) : 'now'}, `, cost: x.cost }]), ...planned.map(x => [`${x.s.id}-plan`, { agent: x.s.agentId, kind: 'planned', says: `Starts later, starts at ${hm(x.at)}`, cost: '' }])])
  for (const [key, x] of Object.entries(e.runs)) { e[`item.${key}.start`] = /\d\d:\d\d/.exec(x.says)[0]; e[`item.${key}.cost`] = x.cost }
  e.own = [...l.tasks.flatMap(t => [t.title, t.question?.text, ...t.question?.choices.map(c => c.label) ?? [], t.file?.path.split('/').at(-1)]), ...l.agents.flatMap(a => [a.name, a.about]), ...l.projects.map(p => p.name), ...l.schedules.map(s => s.title)].filter(Boolean)
  e.phone = phone
  return e
}

let [counted, bad] = [0, 0]
async function check(page, name) {
  const { list, seen } = await page.evaluate(() => {
    const list = window.sampleList()
    const shown = e => e.getClientRects().length > 0
    const home = document.querySelector('[data-home]')
    const texts = []
    const walk = document.createTreeWalker(home, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/\d/.test(n.data) && shown(n.parentElement) && !n.parentElement.closest('[data-n], [data-date], [data-hour], [data-step-time], [data-step]')) texts.push(n.data.trim())
    const attr = (at, a) => [...document.querySelectorAll(at)].map(e => e.getAttribute(a))
    return { list, seen: {
      numbers: [...document.querySelectorAll('[data-n]')].filter(shown).map(e => [e.dataset.n, e.textContent.trim().replace(/\s+/g, ' ')]), texts,
      days: attr('[data-chart] [data-day]', 'aria-label'), finished: attr('[data-number=finished] [role=img]', 'aria-label')[0], problems: attr('[data-number=problems] [role=img]', 'aria-label')[0],
      needs: document.querySelectorAll('[data-card=needs] :is([data-need], [data-paused-card])').length, rows: Object.fromEntries(['coming', 'recent', 'live', 'projects', 'agents', 'problems'].map(id => [id, attr(`[data-card=${id}] [data-row]`, 'data-row').map(x => x.split('.').slice(1).join('.'))])),
      bars: [...document.querySelectorAll('[data-run]')].map(e => [e.dataset.run, e.dataset.kind, e.ariaLabel, e.closest('[data-lane]').dataset.lane]),
      lists: [...document.querySelectorAll('[data-item]')].map(e => e.dataset.item), asked: [...document.querySelectorAll('[data-need]')].map(e => /asked (.+)$/m.exec(e.innerText)?.[1]),
    } }
  })
  const e = expected(list, name.includes(' 390'))
  const fail = text => { bad++; console.log(`${name}: ${text}`) }
  const same = (what, is, must) => {
    counted++
    const ok = must === undefined ? false : typeof must === 'function' ? must(seen.needs) === is : Array.isArray(must) ? must.includes(is) : typeof must === 'object' ? is.includes(must.includes) : is === must
    if (!ok) fail(`${what} says "${is}", and the list says "${must?.includes?.call ? must : JSON.stringify(must)}"`)
  }
  if (!seen.numbers.length && !name.includes('new')) fail('no numbers on the page')
  for (const [key, text] of seen.numbers) {
    if (key.startsWith('scale.')) { same(key, text, Number(key.slice(6)) ? usd(Number(key.slice(6))).replace(/\.00$/, '') : '$0'); continue }
    if (key.startsWith('day.') && key !== 'day.now') { const k = key.slice(4); same(key, text, String(seen.bars.filter(b => b[1] === k).length)); continue }
    if (key.startsWith('list.')) { const n = Object.values(e.runs).filter(r => key === 'list.later' ? r.kind === 'planned' : !['planned', 'working', 'turn'].includes(r.kind)).length; same(key, text, n > 6 ? `6 of ${n}` : String(n)); continue }
    same(key, text, e[key])
  }
  // Every other digit on the page must stand in a text of the sample, or in one of these fixed words.
  for (const t of seen.texts) { counted++; if (!e.own.some(x => x.includes(t) || t.includes(x)) && !/^(Finished in 7 days|Spent in 14 days|in 14 days|All 30 days|Totals of 30 days|In the last 7 days|No problems in the last 7 days|asked .+)$/.test(t)) fail(`a number that nobody counted: "${t}"`) }
  if (seen.days.length) seen.days.forEach((d, i) => same(`day ${i}`, d, e.days[i]))
  if (seen.finished) same('bars of finished', seen.finished.replace(/^[^:]+: /, ''), e.bars.finished)
  if (seen.problems) same('bars of problems', seen.problems.replace(/^[^:]+: /, ''), e.bars.problems)
  if (seen.rows.coming.length) same('order of coming', seen.rows.coming.join(), e.order)
  if (seen.rows.recent.length) same('order of finished', seen.rows.recent.join(), e.recent)
  for (const [key, kind, says, agent] of seen.bars) {
    const r = e.runs[key]
    counted++
    if (!r || r.kind !== kind || r.agent !== agent || !says.includes(r.says) || r.cost && !says.includes(`, ${r.cost}. `)) fail(`bar ${key} says "${says}", and the list says ${JSON.stringify(r)}`)
  }
  // The sample itself must be possible: nothing that was done lies after now.
  for (const t of list.tasks) for (const r of t.runs) { counted++; if ((r.end ?? r.start) > list.now) fail(`${t.id} ran after now`) }
  // All lanes of a small company are there, so each run has its bar.
  if (seen.bars.length && list.agents.length <= 8) same('bars', String(seen.bars.length), String(Object.keys(e.runs).length))
}

const jobs = ['a', 'b'].flatMap(d => states.flatMap(s => [[1440, 'Asia/Jakarta'], [390, 'Asia/Jakarta'], [1440, 'America/New_York']].map(([width, zone]) => ({ d, s, width, zone }))))
await all(jobs, async ({ d, s, width, zone }) => {
  const name = `${d}/${s} ${width} ${zone}`
  const page = await newPage(width, text => { bad++; console.log(`${name}: ${text}`) }, zone)
  // The server of "away" is gone after a second, and then the clock of the page stands still. So it is read before that.
  await open(page, `${d}/${s}`.replace('away', 'busy'))
  if (s === 'away') { await page.locator('[data-screen]').selectOption('away'); await page.waitForTimeout(500) }
  await check(page, name)
  // One answer touches many numbers, and all of them must follow.
  if (['busy', 'large', 'over', 'longest'].includes(s)) {
    await page.locator('[data-card=needs] [role=group] button').first().click()
    await page.waitForTimeout(500)
    await check(page, `${name}, after an answer`)
  }
  await page.close()
})
await browser.close()
console.log(`${counted} numbers counted again, ${bad} wrong`)
process.exit(bad ? 1 : 0)
