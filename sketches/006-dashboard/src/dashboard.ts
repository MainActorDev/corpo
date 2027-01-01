// The one new answer, counted from the list of tasks. Each count says from which table the real server would take it.
import type { AgentInfo, HomeTask, Measured, PausedSchedule, QuestionInfo } from '../../../server/src/api-types.ts'
import { DAY, MIN, ZONE, endOf, stepsOf, touched, type Schedule, type Task, type World } from './data.ts'
import type { Cost, DashboardAnswer, Lane, Problem, Week } from './missing.ts'

/** Each list on Home is at most this long. The rest is one click away. */
export const MOST = { live: 5, projects: 6, agents: 6, coming: 6, recent: 6, problems: 4, lanes: 7 }

const dayIn = (at: number) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
const midnight = (at: number) => Date.parse(`${dayIn(at)}T00:00:00+07:00`)

interface Spend { task: Task, at: number, micros: number, held: boolean, priced: boolean }
/** Table "spend": one row for each call of a model, on the day on which it began. */
export function spendOf(w: World, now: number): Spend[] {
  return w.tasks.flatMap(task => {
    const model = w.models.find(m => m.id === w.agents.find(a => a.id === task.agent)?.model)
    return model ? stepsOf(task, now, model).flatMap(s => s.usage ? [{ task, at: s.startedAt, micros: s.usage.costMicros, held: s.usage.reserved, priced: s.usage.measured === 'all' }] : []) : []
  })
}
export function costOf(rows: readonly Spend[], none: Measured): Cost {
  const priced = rows.filter(r => r.priced)
  return { micros: priced.reduce((n, r) => n + r.micros, 0), heldMicros: priced.reduce((n, r) => n + (r.held ? r.micros : 0), 0), measured: !rows.length ? none : priced.length === rows.length ? 'all' : priced.length ? 'some' : 'none' }
}
/** Every start of a schedule from now on, one for each of its days. */
export function startsOf(w: World, s: Schedule, now: number, until: number): number[] {
  if (!s.on || w.agents.find(a => a.id === s.agentId)?.pausedAt) return []
  const used = new Set(w.tasks.flatMap(t => t.by?.schedule === s.id && t.by.day ? [t.by.day] : []))
  const starts: number[] = []
  for (let start = midnight(now); start < until; start += DAY) {
    const day = dayIn(start)
    const at = Date.parse(`${day}T${s.time}:00+07:00`)
    if (s.days.includes(new Date(`${day}T00:00:00Z`).getUTCDay() || 7) && at > Math.max(now, s.changedAt) && at < until && !used.has(day)) starts.push(at)
  }
  return starts
}

interface Parts { info: (agent: string) => AgentInfo, home: (t: Task) => HomeTask, questions: QuestionInfo[], paused: PausedSchedule[] }
export function dashboardOf(w: World, now: number, { info, home, questions, paused }: Parts): Omit<DashboardAnswer, 'asOf'> {
  const start = midnight(now)
  const spend = spendOf(w, now)
  const none: Measured = w.models.some(m => m.price) ? 'all' : 'none'
  const cost = (is: (s: Spend) => boolean) => costOf(spend.filter(is), none)
  const named = (id: string) => ({ id, name: w.projects.find(p => p.id === id)!.name })
  /** Table "task", without the turns of the Coordinator. */
  const tasks = w.tasks.filter(t => !t.turn)
  const since = w.projects.length ? Math.min(...w.projects.map(p => p.createdAt)) : null
  const in30 = (at: number) => at >= start - 29 * DAY

  /** Table "task": the state, and the time of its last change. */
  const week = (state: 'done' | 'stopped'): Week => {
    const ends = tasks.filter(t => t.state === state).map(t => touched(t, now))
    const from = start - 6 * DAY
    const days = Array.from({ length: 7 }, (_, i) => ({ day: dayIn(from + i * DAY), count: ends.filter(e => e >= from + i * DAY && e < from + (i + 1) * DAY).length }))
    return { count: days.reduce((n, d) => n + d.count, 0), days, before: since === null || since > from - 7 * DAY ? null : ends.filter(e => e >= from - 7 * DAY && e < now - 7 * DAY).length }
  }
  const order = (t: Task) => ({ working: 0, queued: 1, waiting: 2, needs_you: 3, stopped: 4, done: 5 })[t.state]
  const live = tasks.filter(t => t.state === 'working' || t.state === 'queued').sort((a, b) => order(a) - order(b) || (a.runs.at(-1)?.start ?? a.createdAt) - (b.runs.at(-1)?.start ?? b.createdAt))
  const isOpen = (t: Task) => t.state !== 'done' && t.state !== 'stopped'

  const projects = w.projects.map(p => {
    const own = tasks.filter(t => t.project === p.id)
    const all = w.tasks.filter(t => t.project === p.id)
    return {
      id: p.id, name: p.name, working: own.filter(t => t.state === 'working').length, waitsForYou: own.filter(t => t.state === 'needs_you').length,
      finished: own.filter(t => t.state === 'done' && in30(touched(t, now))).length, cost: cost(s => s.task.project === p.id && in30(s.at)), lastAt: all.length ? Math.max(...all.map(t => touched(t, now))) : null,
    }
  }).sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0) || b.working - a.working)
  const agents = w.agents.map(a => {
    const own = tasks.filter(t => t.agent === a.id)
    const open = own.filter(isOpen).sort((x, y) => order(x) - order(y) || y.createdAt - x.createdAt)
    return {
      id: a.id, name: a.name, about: a.about, builtin: a.builtin, pausedAt: a.pausedAt, open: open.length, now: open[0] ? { title: open[0].title, threadId: open[0].id, projectId: open[0].project, state: open[0].state } : null,
      finished: own.filter(t => t.state === 'done' && in30(touched(t, now))).length, stopped: own.filter(t => t.state === 'stopped' && in30(touched(t, now))).length, cost: cost(s => s.task.agent === a.id && in30(s.at)),
    }
  })
  const rank = (a: typeof agents[number]) => a.now ? order({ state: a.now.state } as Task) : 9
  const shownAgents = [...agents].sort((a, b) => rank(a) - rank(b) || b.cost.micros - a.cost.micros)

  // Table "question": its detail holds the limit that was reached. After "More time" the day has another one.
  const reached = !w.limits.extraMicros && questions.some(q => q.reason === 'day') || w.limits.dayMicros + w.limits.extraMicros <= cost(s => s.at >= start).micros
  const problems: Problem[] = [
    ...reached ? [{ kind: 'limit' as const, limitMicros: w.limits.dayMicros + w.limits.extraMicros }] : [],
    ...w.models.flatMap(m => m.rest && m.rest.until > now ? [{ kind: 'model' as const, id: m.id, name: m.name, ...m.rest }] : []),
    ...w.agents.flatMap(a => a.pausedAt ? [{ kind: 'agent' as const, id: a.id, name: a.name, at: a.pausedAt }] : []),
    ...tasks.filter(t => t.state === 'stopped' && touched(t, now) >= start - 6 * DAY).sort((a, b) => touched(b, now) - touched(a, now)).map(t => ({ kind: 'stopped' as const, id: t.id, title: t.title, project: named(t.project), agent: info(t.agent), reason: t.stoppedAt, at: touched(t, now) })),
  ]
  const coming = w.schedules.flatMap(s => startsOf(w, s, now, now + 15 * DAY).slice(0, 1).map(at => ({ id: s.id, title: s.title, at, agent: w.agents.find(a => a.id === s.agentId) ? { id: s.agentId, name: info(s.agentId).name } : null, project: named(s.project) }))).sort((a, b) => a.at - b.at)
  const recent = tasks.filter(t => t.state === 'done').sort((a, b) => touched(b, now) - touched(a, now))

  /** Table "run": everything that touched today, also what began yesterday. */
  const lanes: Lane[] = w.agents.map(a => ({
    agent: { id: a.id, name: a.name, pausedAt: a.pausedAt },
    runs: w.tasks.filter(t => t.agent === a.id).flatMap(t => t.runs.flatMap((r, i) => {
      const end = endOf(r)
      return (end ?? now) < start ? [] : [{ id: `${t.id}-${i}`, title: t.title, threadId: t.turn ? null : t.id, project: named(t.project), startedAt: r.start, endedAt: end, state: r.state, cost: cost(s => s.task === t && s.at >= r.start && s.at <= (end ?? now)) }]
    })).sort((x, y) => x.startedAt - y.startedAt),
    plans: w.schedules.filter(s => s.agentId === a.id).flatMap(s => startsOf(w, s, now, start + DAY).map(at => ({ id: s.id, title: s.title, project: named(s.project), at }))).sort((x, y) => x.at - y.at),
  })).filter(l => l.runs.length + l.plans.length)
  const weight = (l: Lane) => Math.min(...l.runs.map(r => r.state === 'working' ? 0 : r.state === 'asked' ? 1 : 3), ...l.plans.length ? [2] : [4])
  const list = <T>(all: T[], most: number) => ({ total: all.length, list: all.slice(0, most) })
  // A page shows at most MOST.lanes of them, so the ones that matter now come first. In a small company the order never changes.
  const shownLanes = lanes.length > MOST.lanes ? [...lanes].sort((a, b) => weight(a) - weight(b)) : lanes
  const yesterday = now - DAY

  return {
    hasModel: w.models.length > 0, hasProject: w.projects.length > 0, since, day: { start, end: start + DAY, now, timeZone: ZONE }, questions, paused,
    working: { now: tasks.filter(t => t.state === 'working').length, waiting: tasks.filter(t => t.state === 'queued').length, atOnce: w.limits.atOnce },
    finished: week('done'), stopped: week('stopped'),
    spent: {
      today: cost(s => s.at >= start), limitMicros: w.limits.dayMicros + w.limits.extraMicros, reached,
      yesterdayByNow: since === null || since >= start ? null : cost(s => s.at >= start - DAY && s.at <= yesterday),
      days: Array.from({ length: 14 }, (_, i) => { const from = start - (13 - i) * DAY; return { day: dayIn(from + 12 * 60 * MIN), ...cost(s => s.at >= from && s.at < from + DAY) } }),
    },
    live: list(live.map(home), MOST.live), projects: list(projects, MOST.projects), agents: list(shownAgents, MOST.agents), coming: list(coming, MOST.coming),
    recent: list(recent.map(t => ({ ...home(t), file: t.file && { versionId: `file-${t.id}`, path: t.file.path } })), MOST.recent), problems: list(problems, MOST.problems),
    lanes: { agents: w.agents.length, list: shownLanes },
  }
}
