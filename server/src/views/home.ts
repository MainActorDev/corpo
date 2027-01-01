// The dashboard on Home: every number of it, counted in one read.
import type { HomeAgent, HomeAnswer, HomeCost, HomeProblem, HomeProject, HomeTask, HomeWeek, QuestionInfo, TaskState, ThreadLine } from '../api-types.ts'
import { restOf } from '../engine/backup.ts'
import type { Engine } from '../engine/engine.ts'
import { dayBefore, dayLimit, dayOf, getLimits, isTimeZone, measuredOf, sameTimeOn, startOfDay } from '../engine/limits.ts'
import { resultFiles } from '../engine/results.ts'
import { nextPlanned, type ScheduleRow } from '../engine/schedules.ts'
import { THREAD } from './agents.ts'
import type { ThreadRow } from './pages.ts'
import { pausedSchedules } from './schedules.ts'
import { noPrices, unpricedAgent } from './settings.ts'
import { agentOf } from './tasks.ts'

/** So many rows a list has at most. */
const MOST = { live: 5, projects: 6, agents: 6, coming: 6, recent: 6, problems: 4 }
const WEEK = 7
const CHART_DAYS = 14
const TOTAL_DAYS = 30

/** Open tasks in the order in which they matter. */
const RANK: Partial<Record<TaskState, number>> = { working: 0, queued: 1, waiting: 2, needs_you: 3 }
const FREE = 4
const rankOf = (state: TaskState | undefined): number => state ? RANK[state]! : FREE

interface Sum { micros: number; held: number; priced: number; unpriced: number }
const SUMS = `coalesce(sum(micros),0) micros, coalesce(sum(case when state='open' then micros else 0 end),0) held, coalesce(sum(priced=1),0) priced, coalesce(sum(priced=0),0) unpriced`
const NOTHING: Sum = { micros: 0, held: 0, priced: 0, unpriced: 0 }
const costOf = (s: Sum, noPriceAhead: boolean): HomeCost => ({ micros: s.micros, heldMicros: s.held, measured: measuredOf(s, noPriceAhead) })

interface OpenTask { id: string; project_id: string; agent_id: string; title: string; state: TaskState; routing: number; thread_id: string; created_at: number; nr: number }
interface Ended { done: number; stopped: number; lastAt: number }

/** Adds up rows that have the same key. */
function groupBy<T extends object>(rows: readonly T[], keyOf: (row: T) => string, add: (a: T, b: T) => T): Map<string, T> {
  const groups = new Map<string, T>()
  for (const row of rows) {
    const old = groups.get(keyOf(row))
    groups.set(keyOf(row), old ? add(old, row) : row)
  }
  return groups
}
const short = <T>(all: readonly T[], most: number) => ({ total: all.length, list: all.slice(0, most) })

export interface HomeParts { questions(): QuestionInfo[]; threadLine(row: ThreadRow): ThreadLine }

export function homePage(engine: Engine, { questions, threadLine }: HomeParts): () => HomeAnswer {
  const { store } = engine

  /** A turn of the Coordinator stands for the project chat, because no page shows its own thread. */
  function homeTask(taskId: string): HomeTask {
    const row = store.get<ThreadRow & { project_name: string; shown: string }>(
      `select h.*, p.name project_name, ${THREAD} shown from task t join thread h on h.id=t.thread_id join project p on p.id=t.project_id where t.id=?`, taskId)!
    const line = threadLine(row)
    return { ...line, id: row.shown, task: { ...line.task!, threadId: row.shown }, project: { id: row.project_id, name: row.project_name } }
  }

  /** All open tasks, also turns of the Coordinator: what works, then what is queued, each from the oldest start. */
  const openTasks = (): OpenTask[] => store.all<OpenTask>(
    `select t.id, t.project_id, t.agent_id, t.title, t.state, t.routing, ${THREAD} thread_id, t.created_at, t.rowid nr from task t join thread h on h.id=t.thread_id join project p on p.id=t.project_id
       left join run r on r.task_id=t.id and r.state in ('queued','working')
     where t.state not in ('done','stopped')
     order by t.state='working' desc, t.state='queued' desc, case when t.state='working' then r.started_at else r.queued_at end, t.rowid`)

  /** Done and stopped tasks of seven days, and of the week before. A task changes its state last when it ends, so `updated_at` is its end. */
  function weeks(today: string, now: number, timeZone: string, since: number | null): Record<'done' | 'stopped', HomeWeek> {
    const days = Array.from({ length: WEEK }, (_, i) => dayBefore(today, WEEK - 1 - i))
    const starts = [...days, dayBefore(today, -1)].map(day => startOfDay(day, timeZone))
    const from = startOfDay(dayBefore(today, 2 * WEEK - 1), timeZone)
    const rows = store.all<{ state: string; before: number; [day: `d${number}`]: number }>(
      `select state, ${days.map((_, i) => `sum(updated_at>=? and updated_at<?) d${i}`).join(', ')}, sum(updated_at<=?) before
       from task where routing=0 and state in ('done','stopped') and updated_at>=? group by state`,
      ...days.flatMap((_, i) => [starts[i]!, starts[i + 1]!]), sameTimeOn(dayBefore(today, WEEK), now, timeZone), from)
    const weekOf = (state: string): HomeWeek => {
      const row = rows.find(r => r.state === state)
      const counts = days.map((day, i) => ({ day, count: row?.[`d${i}`] ?? 0 }))
      return { count: counts.reduce((n, d) => n + d.count, 0), days: counts, before: since === null || since > from ? null : row?.before ?? 0 }
    }
    return { done: weekOf('done'), stopped: weekOf('stopped') }
  }

  function coming(): HomeAnswer['coming'] {
    const planned = store.all<ScheduleRow & { agent_name: string; project_name: string }>(
      `select s.*, a.name agent_name, p.name project_name from schedule s join agent a on a.id=s.agent_id join project p on p.id=s.project_id
       where s.on_since is not null and s.paused_at is null and s.removed_at is null and a.paused_at is null order by s.rowid`)
      .flatMap(s => {
        const at = isTimeZone(s.time_zone) ? nextPlanned(store, s) : null
        return at === null ? [] : [{ id: s.id, title: s.title, at, agent: { id: s.agent_id, name: s.agent_name }, project: { id: s.project_id, name: s.project_name } }]
      })
    return short(planned.sort((a, b) => a.at - b.at), MOST.coming)
  }

  /** The newest tasks that were stopped since then. */
  const stoppedTasks = (from: number): HomeProblem[] => store.all<{ id: string; thread_id: string; title: string; agent_id: string; project_id: string; project_name: string; updated_at: number }>(
    `select t.id, t.thread_id, t.title, t.agent_id, t.project_id, p.name project_name, t.updated_at from task t join project p on p.id=t.project_id
     where t.routing=0 and t.state='stopped' and t.updated_at>=? order by t.updated_at desc, t.rowid desc limit ?`, from, MOST.problems).map(t => ({
    kind: 'stopped', id: t.thread_id, title: t.title, project: { id: t.project_id, name: t.project_name }, agent: agentOf(store, t.agent_id),
    reason: store.get<{ reason: string }>('select reason from question where task_id=? order by rowid desc limit 1', t.id)?.reason ?? null, at: t.updated_at,
  }))

  return () => store.read(() => {
    const { timeZone, atOnce } = getLimits(store)
    const now = store.now()
    const today = dayOf(now, timeZone)
    const day = { start: startOfDay(today, timeZone), end: startOfDay(dayBefore(today, -1), timeZone), now, timeZone }
    const projects = store.all<{ id: string; name: string; created_at: number }>('select id, name, created_at from project order by created_at desc, rowid desc')
    const since = projects.at(-1)?.created_at ?? null
    const asked = questions()
    const open = openTasks()
    const nothingHasAPrice = noPrices(store)

    const { done: finished, stopped } = weeks(today, now, timeZone, since)
    const monthFrom = dayBefore(today, TOTAL_DAYS - 1)
    const monthStart = startOfDay(monthFrom, timeZone)
    const addEnded = <T extends Ended>(a: T, b: T): T => ({ ...a, done: a.done + b.done, stopped: a.stopped + b.stopped, lastAt: Math.max(a.lastAt, b.lastAt) })
    const ended = store.all<Ended & { project: string; agent: string; all_done: number }>(
      `select project_id project, agent_id agent, max(updated_at) lastAt, sum(routing=0 and state='done') all_done,
         sum(routing=0 and state='done' and updated_at>=?) done, sum(routing=0 and state='stopped' and updated_at>=?) stopped from task group by project_id, agent_id`, monthStart, monthStart)
    const addSums = <T extends Sum>(a: T, b: T): T => ({ ...a, micros: a.micros + b.micros, held: a.held + b.held, priced: a.priced + b.priced, unpriced: a.unpriced + b.unpriced })
    const month = store.all<Sum & { project: string; agent: string }>(
      `select t.project_id project, t.agent_id agent, sum(s.micros) micros, sum(s.held) held, sum(s.priced) priced, sum(s.unpriced) unpriced
       from (select task_id, ${SUMS} from spend where refused is null and day between ? and ? group by task_id) s join task t on t.id=s.task_id group by 1, 2`, monthFrom, today)

    const byDay = new Map(store.all<Sum & { day: string }>(
      `select day, ${SUMS} from spend where refused is null and day between ? and ? group by day`, dayBefore(today, CHART_DAYS - 1), today).map(d => [d.day, d]))
    const costOn = (d: string) => costOf(byDay.get(d) ?? NOTHING, nothingHasAPrice)
    const limitMicros = dayLimit(store, today)
    const reached = costOn(today).micros >= limitMicros
      || store.all<{ detail: string }>(`select detail from question where closed_at is null and reason='day'`).some(q => {
        // Once the owner allowed more for today, a second task that still asks no longer means that the limit is reached.
        const asked = JSON.parse(q.detail) as { day?: string; dayLimit?: number }
        return asked.day === today && (asked.dayLimit ?? limitMicros) >= limitMicros
      })
    const yesterday = dayBefore(today, 1)

    const [endedIn, spentIn] = [groupBy(ended, e => e.project, addEnded), groupBy(month, m => m.project, addSums)]
    const shownProjects = projects.map(p => ({ ...p, lastAt: endedIn.get(p.id)?.lastAt ?? null })).sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0)).slice(0, MOST.projects).map((p): HomeProject => ({
      id: p.id, name: p.name, working: open.filter(t => t.project_id === p.id && t.state === 'working').length, waitsForYou: asked.filter(q => q.projectId === p.id).length,
      finished: endedIn.get(p.id)?.done ?? 0, cost: costOf(spentIn.get(p.id) ?? NOTHING, nothingHasAPrice), lastAt: p.lastAt,
    }))

    const [endedBy, spentBy] = [groupBy(ended, e => e.agent, addEnded), groupBy(month, m => m.agent, addSums)]
    const agents = store.all<{ id: string; name: string; about: string; builtin: string | null; pausedAt: number | null }>(
      `select id, name, about, builtin, paused_at pausedAt from agent order by builtin is 'coordinator' desc, created_at, rowid`)
      .map(a => {
        const mine = open.filter(t => t.agent_id === a.id)
        const [first] = [...mine].sort((x, y) => rankOf(x.state) - rankOf(y.state) || y.created_at - x.created_at || y.nr - x.nr)
        return { ...a, mine, first, sum: spentBy.get(a.id) ?? NOTHING }
      })
      .sort((a, b) => rankOf(a.first?.state) - rankOf(b.first?.state) || b.sum.micros - a.sum.micros)
    const shownAgents = agents.slice(0, MOST.agents).map(({ mine, first, sum, ...a }): HomeAgent => ({
      ...a, now: first ? { title: first.title, threadId: first.thread_id, projectId: first.project_id, state: first.state } : null, open: mine.length,
      finished: endedBy.get(a.id)?.done ?? 0, stopped: endedBy.get(a.id)?.stopped ?? 0, cost: costOf(sum, unpricedAgent(store, a.id)),
    }))

    const live = open.filter(t => t.state === 'working' || t.state === 'queued')
    const recent = store.all<{ id: string }>(`select id from task where routing=0 and state='done' order by updated_at desc, rowid desc limit ?`, MOST.recent)

    // The text of a rest comes from a service, so only its reason goes out.
    const models = store.all<{ id: string; name: string }>('select id, name from model where rest is not null order by created_at, rowid').flatMap((m): HomeProblem[] => {
      const rest = restOf(store, m.id)
      return rest ? [{ kind: 'model', ...m, reason: rest.reason, until: rest.until }] : []
    })
    const paused = agents.filter(a => a.pausedAt !== null).sort((a, b) => b.pausedAt! - a.pausedAt!).map((a): HomeProblem => ({ kind: 'agent', id: a.id, name: a.name, at: a.pausedAt! }))
    const standing = [...(reached ? [{ kind: 'limit', limitMicros } as const] : []), ...models, ...paused]

    return {
      hasModel: store.get('select 1 from model') !== undefined, hasProject: projects.length > 0, since, day,
      questions: asked, paused: pausedSchedules(store),
      working: { now: live.filter(t => t.state === 'working').length, waiting: live.filter(t => t.state === 'queued').length, atOnce },
      finished, stopped,
      spent: {
        today: costOn(today), limitMicros, reached,
        yesterdayByNow: since === null || since >= day.start ? null
          : costOf(store.get<Sum>(`select ${SUMS} from spend where refused is null and day=? and created_at<=?`, yesterday, sameTimeOn(yesterday, now, timeZone))!, nothingHasAPrice),
        days: Array.from({ length: CHART_DAYS }, (_, i) => dayBefore(today, CHART_DAYS - 1 - i)).map(d => ({ day: d, ...costOn(d) })),
      },
      live: { total: live.length, list: live.slice(0, MOST.live).map(t => ({ ...homeTask(t.id), routing: t.routing === 1 })) },
      projects: { total: projects.length, list: shownProjects },
      agents: { total: agents.length, list: shownAgents },
      coming: coming(),
      recent: {
        total: ended.reduce((n, e) => n + e.all_done, 0),
        list: recent.map(({ id }) => { const [file] = resultFiles(store, id); return { ...homeTask(id), file: file ? { versionId: file.id, path: file.path } : null } }),
      },
      problems: { total: standing.length + stopped.count, list: [...standing, ...stoppedTasks(startOfDay(dayBefore(today, WEEK - 1), timeZone))].slice(0, MOST.problems) },
    }
  })
}
