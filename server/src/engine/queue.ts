import { newId, type Store } from '../db/store.ts'
import { keepOpenCalls } from './limits.ts'
import { askAboutProblem } from './questions.ts'
import { setTaskState } from './state.ts'

/** Starts in a row without a newly saved step before the owner is asked. */
const MAX_STALLED_STARTS = 3

/** One process's hold on one run. A later claim of the same run has a higher number. */
export interface Claim { runId: string; taskId: string; bootId: string; number: number }

export interface Run {
  id: string; task_id: string; state: 'queued' | 'working' | 'asked' | 'stopped' | 'done'
  boot_id: string | null; claims: number; stalled_starts: number; used_ms: number; marked_at: number | null; queued_at: number
}

/** Thrown when a run was ended or taken over while something still worked on it. What it tried changes nothing. */
export class RunEnded extends Error {
  constructor() {
    super('This run has ended.')
    this.name = 'RunEnded'
  }
}

/** Starts a new run on a task that waits for one. Returns the run's id. */
export function queueRun(store: Store, taskId: string, by: 'owner' | 'engine'): string {
  const id = newId()
  setTaskState(store, taskId, 'queued', by)
  store.run(`insert into run(id,task_id,state,queued_at) values(?,?,'queued',?)`, id, taskId, store.now())
  store.event('run.queued', { taskId, runId: id })
  return id
}

export const nextQueued = (store: Store): string | undefined =>
  store.get<{ id: string }>(`select id from run where state='queued' order by queued_at, rowid limit 1`)?.id

/** Takes a queued run for this process, or returns nothing when someone else has it already. */
export function claimRun(store: Store, runId: string, bootId: string): Claim | undefined {
  const now = store.now()
  const run = store.get<Run>(
    `update run set state='working', boot_id=?, claims=claims+1, stalled_starts=stalled_starts+1, marked_at=?, started_at=coalesce(started_at,?)
     where id=? and state='queued' returning *`, bootId, now, now, runId)
  if (!run) return undefined
  setTaskState(store, run.task_id, 'working', 'runner')
  store.event('run.claimed', { taskId: run.task_id, runId }, { claim: run.claims })
  return { runId, taskId: run.task_id, bootId, number: run.claims }
}

export const isOwn = (store: Store, c: Claim): boolean =>
  store.get(`select 1 from run where id=? and state='working' and boot_id=? and claims=?`, c.runId, c.bootId, c.number) !== undefined

export function mustOwn(store: Store, claim: Claim): void {
  if (!isOwn(store, claim)) throw new RunEnded()
}

/**
 * Adds the time since the last mark to the run. Called with every saved step and every model call.
 * After a crash the time since the last mark is not known and not counted; the open model call is, in money and tokens.
 */
export function markTime(store: Store, runId: string): void {
  const now = store.now()
  store.run('update run set used_ms=used_ms+max(0,?-marked_at), marked_at=? where id=? and marked_at is not null', now, now, runId)
}

/** Ends a run that works or waits in the queue. */
export function endRun(store: Store, runId: string, state: 'asked' | 'stopped' | 'done'): void {
  markTime(store, runId)
  keepOpenCalls(store, runId)
  store.run(`update run set state=?, marked_at=null, ended_at=? where id=? and state in ('queued','working')`, state, store.now(), runId)
}

/** Puts a working run back in the queue. A clean shutdown does not count as a start. */
export function putBack(store: Store, runId: string, how: 'clean' | 'lost'): void {
  const run = store.get<Run>('select * from run where id=?', runId)
  if (run?.state !== 'working') return
  keepOpenCalls(store, runId)
  if (how === 'clean') markTime(store, runId)
  else store.run('update run set marked_at=null where id=?', runId)
  if (how === 'lost' && run.stalled_starts >= MAX_STALLED_STARTS) {
    askAboutProblem(store, runId, 'no_progress', `The work was started ${run.stalled_starts} times in a row and was cut each time before a new step was saved.`)
    return
  }
  store.run(`update run set state='queued', boot_id=null, marked_at=null, queued_at=?, stalled_starts=max(0,stalled_starts-?) where id=?`,
    store.now(), how === 'clean' ? 1 : 0, runId)
  setTaskState(store, run.task_id, 'queued', 'engine')
  store.event('run.queued', { taskId: run.task_id, runId }, { again: true, clean: how === 'clean' })
}

/** Only one server owns the database at a time, so a working run with another boot id lost its process. */
export function recoverRuns(store: Store, bootId: string): void {
  store.write(() => {
    for (const { id } of store.all<{ id: string }>(`select id from run where state='working' and boot_id<>?`, bootId)) putBack(store, id, 'lost')
  })
}
