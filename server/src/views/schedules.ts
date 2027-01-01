// The schedules of a project, with what they did and what they may cost.
import type { PausedSchedule, ScheduleInfo, ScheduleRunInfo, SchedulesAnswer } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import { OwnerError } from '../engine/errors.ts'
import type { Engine } from '../engine/engine.ts'
import { getLimits, isTimeZone } from '../engine/limits.ts'
import { fieldsOfSchedule, nextPlanned, type ScheduleRow } from '../engine/schedules.ts'
import { unpricedAgent } from './settings.ts'
import { agentOf, taskInfo, taskOf } from './tasks.ts'

const LAST_RUNS = 14
const LAST_COSTS = 10

/** The most that 30 days in a row can have: four whole weeks and two days next to each other. */
const runsInMonth = (days: number[]): number =>
  4 * days.length + Math.max(...days.map(d => 1 + Number(days.includes(d % 7 + 1))))

function forecastOf(store: Store, s: ScheduleRow): ScheduleInfo['forecast'] {
  const runs = runsInMonth(fieldsOfSchedule(s).days)
  const isPriced = !unpricedAgent(store, s.agent_id)
  // A task with a call without a price says nothing about the cost.
  const { average } = store.get<{ average: number | null }>(
    `select avg(micros) average from (select (select coalesce(sum(micros),0) from spend where task_id=t.id) micros from schedule_run r join task t on t.id=r.task_id
     where r.schedule_id=? and t.state='done' and not exists(select 1 from spend where task_id=t.id and priced=0) order by r.at desc, r.rowid desc limit ?)`, s.id, LAST_COSTS)!
  return {
    runs, highestMicros: isPriced ? runs * s.limit_micros : null, expectedMicros: isPriced && average !== null ? Math.round(runs * average) : null,
    dayLimitMicros: getLimits(store).dayMicros,
  }
}

interface RunRow { day: string | null; planned_at: number | null; at: number; skipped: 'left out' | 'not started' | null; reason: string | null; task_id: string | null }
function runInfo(engine: Engine, r: RunRow): ScheduleRunInfo {
  const task = r.task_id === null ? null : taskInfo(engine, taskOf(engine.store, r.task_id))
  return {
    day: r.day, plannedAt: r.planned_at, startedAt: task ? r.at : null, reason: r.reason,
    result: r.skipped ?? (task!.state === 'done' || task!.state === 'stopped' ? task!.state : 'open'),
    task: task && { taskId: task.id, threadId: task.threadId, state: task.state, used: task.used, runningSince: task.runningSince },
  }
}

/** Newest first. */
export const runsOf = (engine: Engine, scheduleId: string, limit: number): ScheduleRunInfo[] =>
  engine.store.all<RunRow>('select day, planned_at, at, skipped, reason, task_id from schedule_run where schedule_id=? order by at desc, rowid desc limit ?', scheduleId, limit).map(r => runInfo(engine, r))

/** Of all projects. */
export const pausedSchedules = (store: Store): PausedSchedule[] => store.all<PausedSchedule>(
  `select s.id, s.title, p.id projectId, p.name projectName, s.paused_why why, s.paused_at since from schedule s join project p on p.id=s.project_id
   where s.paused_at is not null and s.removed_at is null order by s.paused_at, s.rowid`)

export function schedulesOf(engine: Engine, projectId: string): SchedulesAnswer {
  const { store } = engine
  return store.read(() => {
    if (!store.get('select 1 from project where id=?', projectId)) throw new OwnerError('not_found', 'There is no such project.')
    return {
      schedules: store.all<ScheduleRow>('select * from schedule where project_id=? and removed_at is null order by rowid', projectId).map((s): ScheduleInfo => {
        const { agentId, ...fields } = fieldsOfSchedule(s)
        return {
          id: s.id, version: s.version, ...fields, agentId, agent: store.get('select 1 from agent where id=?', agentId) ? agentOf(store, agentId) : null,
          agentPaused: store.get('select 1 from agent where id=? and paused_at is not null', agentId) !== undefined,
          on: s.on_since !== null, paused: s.paused_at === null ? null : { at: s.paused_at, why: s.paused_why! },
          createdAt: s.created_at, by: store.get<{ name: string }>('select name from person where id=?', s.person_id)?.name ?? null,
          // One with a broken zone must not hide the others.
          nextAt: isTimeZone(s.time_zone) ? nextPlanned(store, s) : null,
          forecast: forecastOf(store, s),
          runs: runsOf(engine, s.id, LAST_RUNS),
        }
      }),
    }
  })
}
