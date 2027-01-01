// The clock. A schedule starts one task for one agent at its time, without the coordinator and without a person.
// All of it follows from the database, so a restart or a Mac that slept changes nothing.
import { isStorageError, newId, type Store } from '../db/store.ts'
import { mustAgent, type AgentRow } from './agents.ts'
import { mayGetPlugins } from './coordinator.ts'
import { OwnerError } from './errors.ts'
import { dayBefore, dayOf, momentOf } from './limits.ts'
import { openThreads } from './threads.ts'

/** Days in a row that did not end well before a schedule pauses. */
const MAX_BAD_DAYS = 3
/** Enough for a schedule of one day a week whose next day is already used up. */
const LOOK_AHEAD_DAYS = 15

export interface ScheduleFields {
  agentId: string
  title: string
  instructions: string
  /** HH:MM */
  time: string
  /** 1 to 7, Monday is 1, sorted. */
  days: number[]
  timeZone: string
  limits: { ms: number; micros: number }
}
export interface ScheduleRow {
  id: string; project_id: string; agent_id: string; title: string; instructions: string; time: string; days: string; time_zone: string
  limit_ms: number; limit_micros: number; version: number; on_since: number | null; changed_at: number; paused_at: number | null; paused_why: string | null
  person_id: string | null; created_at: number
}

export const fieldsOfSchedule = (s: ScheduleRow): ScheduleFields => ({
  agentId: s.agent_id, title: s.title, instructions: s.instructions, time: s.time, days: [...s.days].map(Number), timeZone: s.time_zone, limits: { ms: s.limit_ms, micros: s.limit_micros },
})

export function mustSchedule(store: Store, id: string): ScheduleRow {
  const s = store.get<ScheduleRow>('select * from schedule where id=? and removed_at is null', id)
  if (!s) throw new OwnerError('not_found', 'There is no such schedule.')
  return s
}

// When it starts.

/** Monday is 1. */
const weekdayOf = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay() || 7

interface Planned { day: string; at: number }
/**
 * The days that are not used up, oldest first, from today on. Yesterday counts only when its time did not exist and the
 * first moment after the gap is today, as in Greenland, where the clock goes from 23:00 to midnight.
 */
function openDays(store: Store, s: ScheduleRow, ahead: number): Planned[] {
  const { on_since: since } = s
  if (since === null) return []
  const today = dayOf(store.now(), s.time_zone)
  return Array.from({ length: ahead + 2 }, (_, i) => dayBefore(today, 1 - i)).filter(day => s.days.includes(String(weekdayOf(day))))
    .map(day => ({ day, at: momentOf(day, s.time, s.time_zone) }))
    .filter(({ day, at }) => dayOf(at, s.time_zone) >= today && at > Math.max(since, s.changed_at) && !store.get('select 1 from schedule_run where schedule_id=? and day=?', s.id, day))
}
/** Null while it is off or paused. */
export const nextPlanned = (store: Store, s: ScheduleRow): number | null => openDays(store, s, LOOK_AHEAD_DAYS)[0]?.at ?? null

const agentOfSchedule = (store: Store, s: ScheduleRow): AgentRow | undefined => store.get<AgentRow>('select * from agent where id=?', s.agent_id)
/** Why no task can be given to its agent now. */
function noAgent(store: Store, s: ScheduleRow): string | undefined {
  const agent = agentOfSchedule(store, s)
  return !agent ? 'Its agent was removed.' : agent.paused_at !== null ? `${agent.name} is paused.` : undefined
}
const hasOpenTask = (store: Store, s: ScheduleRow): boolean =>
  store.get(`select 1 from schedule_run r join task t on t.id=r.task_id where r.schedule_id=? and t.state not in ('done','stopped')`, s.id) !== undefined

/** Makes the task of this row of schedule_run; only inside write(). */
function startTask(store: Store, s: ScheduleRow, runId: string): { taskId: string; threadId: string } {
  const made = openThreads(store, s.project_id, [{ key: 'a', agentId: s.agent_id, title: s.title, instructions: s.instructions, limits: { runMs: s.limit_ms, runMicros: s.limit_micros } }]).a!
  store.run('update schedule_run set task_id=? where id=?', made.taskId, runId)
  return made
}

/** The day is used up in the same transaction that makes the task, so a crash gives one task or none, and never two. */
function startDay(store: Store, s: ScheduleRow, { day, at }: Planned): void {
  store.write(() => {
    const isOpen = hasOpenTask(store, s)
    const reason = isOpen ? 'The task of an earlier run was still open.' : noAgent(store, s)
    const id = newId()
    const skipped = isOpen ? 'left out' : reason ? 'not started' : null
    // The unique key decides, whatever another check has read before.
    if (!store.run('insert into schedule_run(id,schedule_id,day,planned_at,at,skipped,reason) values(?,?,?,?,?,?,?) on conflict do nothing', id, s.id, day, at, store.now(), skipped, reason ?? null)) return
    const made = skipped ? undefined : startTask(store, s, id)
    store.event('schedule.run', { projectId: s.project_id, ...(made ? { taskId: made.taskId } : {}) }, { schedule: s.id, day, result: skipped ?? 'started' })
  })
}

/** Only days count, and only those since it was switched on. */
function pauseAfterBadDays(store: Store, s: ScheduleRow): boolean {
  const last = store.all<{ day: string; skipped: string | null; state: string | null }>(
    'select r.day, r.skipped, t.state from schedule_run r left join task t on t.id=r.task_id where r.schedule_id=? and r.day is not null and r.at>? order by r.at desc, r.rowid desc limit ?', s.id, s.on_since, MAX_BAD_DAYS)
  if (last.length < MAX_BAD_DAYS || last.some(r => !r.skipped && r.state !== 'stopped')) return false
  const why = `${MAX_BAD_DAYS} days in a row did not end well: ${last.reverse().map(r => `${r.day} ${r.skipped ?? 'stopped'}`).join(', ')}.`
  store.write(() => {
    store.run('update schedule set on_since=null, paused_at=?, paused_why=? where id=?', store.now(), why, s.id)
    store.event('schedule.paused', { projectId: s.project_id }, { schedule: s.id })
  })
  return true
}

/** Starts what is due. Called every minute, and once when the engine starts. Only a failing database gets out of here. */
export function runSchedules(store: Store): void {
  for (const s of store.all<ScheduleRow>('select * from schedule where on_since is not null and removed_at is null order by rowid')) {
    try {
      if (pauseAfterBadDays(store, s)) continue
      for (const planned of openDays(store, s, 0)) if (planned.at <= store.now()) startDay(store, s, planned)
    } catch (e) {
      if (isStorageError(e)) throw e
      // Without the message, because it can hold project text.
      console.error(`schedule ${s.id} could not start: ${e instanceof Error ? e.name : typeof e}`)
    }
  }
}

// What the owner does. All of it only inside write().

function mustFit(store: Store, agentId: string): void {
  const agent = mustAgent(store, agentId)
  if (!mayGetPlugins(store).some(a => a.id === agentId)) throw new OwnerError('bad_input', `The ${agent.name} cannot have a schedule. Choose another agent.`)
}

const columns = (f: ScheduleFields) => [f.agentId, f.title, f.instructions, f.time, f.days.join(''), f.timeZone, f.limits.ms, f.limits.micros] as const

export function addSchedule(store: Store, projectId: string, f: ScheduleFields): string {
  if (!store.get('select 1 from project where id=?', projectId)) throw new OwnerError('not_found', 'There is no such project.')
  mustFit(store, f.agentId)
  const id = newId()
  store.run('insert into schedule(agent_id,title,instructions,time,days,time_zone,limit_ms,limit_micros,id,project_id,changed_at,person_id,created_at) values(?,?,?,?,?,?,?,?,?,?,?,?,?)',
    ...columns(f), id, projectId, store.now(), store.by, store.now())
  store.event('schedule.added', { projectId }, { schedule: id })
  return id
}

/** Returns the number of the newest version. A task that runs keeps what it has. */
export function changeSchedule(store: Store, id: string, basedOn: number, f: ScheduleFields): number {
  const s = mustSchedule(store, id)
  if (s.version !== basedOn) throw new OwnerError('changed', 'This schedule was changed in the meantime. Load the page again and repeat your change.')
  mustFit(store, f.agentId)
  const old = fieldsOfSchedule(s)
  if (JSON.stringify(columns(old)) === JSON.stringify(columns(f))) return s.version
  const isMoved = old.time !== f.time || s.days !== f.days.join('') || old.timeZone !== f.timeZone
  store.run('update schedule set agent_id=?, title=?, instructions=?, time=?, days=?, time_zone=?, limit_ms=?, limit_micros=?, version=version+1, changed_at=? where id=?', ...columns(f), isMoved ? store.now() : s.changed_at, id)
  store.event('schedule.changed', { projectId: s.project_id }, { schedule: id, version: s.version + 1 })
  return s.version + 1
}

/** Switching on starts the count of bad days anew. */
export function switchSchedule(store: Store, id: string, on: boolean): void {
  const s = mustSchedule(store, id)
  if ((s.on_since !== null) === on) return
  store.run('update schedule set on_since=?, paused_at=null, paused_why=null where id=?', on ? store.now() : null, id)
  store.event('schedule.switched', { projectId: s.project_id }, { schedule: id, on })
}

/** A try that does not use up the day. */
export function runNow(store: Store, id: string): { taskId: string; threadId: string } {
  const s = mustSchedule(store, id)
  if (hasOpenTask(store, s)) throw new OwnerError('in_use', 'The last run is still open. Finish or stop it first.')
  const why = noAgent(store, s)
  if (why) throw new OwnerError('bad_input', `${why} So nothing was started.`)
  const runId = newId()
  store.run('insert into schedule_run(id,schedule_id,at) values(?,?,?)', runId, id, store.now())
  const made = startTask(store, s, runId)
  store.event('schedule.run', { taskId: made.taskId }, { schedule: id, day: null, result: 'started' })
  return made
}

/** Its row stays, because its tasks and their limits refer to it. */
export function removeSchedule(store: Store, id: string): void {
  const s = mustSchedule(store, id)
  store.run('update schedule set removed_at=?, on_since=null where id=?', store.now(), id)
  store.event('schedule.removed', { projectId: s.project_id }, { schedule: id })
}
