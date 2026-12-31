import type { Store } from '../db/store.ts'

export type TaskState = 'waiting' | 'queued' | 'working' | 'needs_you' | 'stopped' | 'done'
/** Who makes the change. Only the runner may set "working". */
export type Actor = 'runner' | 'owner' | 'engine'

export interface Task {
  id: string; project_id: string; thread_id: string; agent_id: string; title: string; instructions: string
  state: TaskState; limit_ms: number; limit_tokens: number; limit_micros: number
  /** The request and the step of the coordinator that it belongs to. Empty for work that was given without it. */
  request_id: string | null; step_id: string | null
}

const ALLOWED: Record<TaskState, readonly TaskState[]> = {
  waiting: ['queued', 'needs_you', 'stopped'],
  // Needs you: a turn of the coordinator that starts at the limit of decisions.
  queued: ['working', 'needs_you', 'stopped'],
  // Waiting: for the page camera.
  working: ['queued', 'waiting', 'needs_you', 'stopped', 'done'],
  needs_you: ['queued', 'waiting', 'stopped', 'done'],
  stopped: [],
  // Only when the owner takes back his pick.
  done: ['needs_you'],
}

export function getTask(store: Store, id: string): Task {
  const task = store.get<Task>('select * from task where id=?', id)
  if (!task) throw new Error('There is no such task.')
  return task
}

/** The only place that changes a task's state. The event is saved in the same transaction. */
export function setTaskState(store: Store, taskId: string, to: TaskState, by: Actor): void {
  const { state: from } = getTask(store, taskId)
  if (!ALLOWED[from].includes(to)) throw new Error(`A task cannot go from ${from} to ${to}.`)
  if (to === 'working' && by !== 'runner') throw new Error('Only the runner sets a task to working.')
  store.run('update task set state=?, updated_at=? where id=?', to, store.now(), taskId)
  // A task stays with its backup model until it ends.
  if (to === 'done' || to === 'stopped') store.run(`update model_switch set ended_at=?, ended_by='end' where task_id=? and ended_at is null`, store.now(), taskId)
  store.event('task.state', { taskId }, { from, to, by })
}
