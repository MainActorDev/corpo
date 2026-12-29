import type { Store } from '../db/store.ts'
import { queueRun } from './queue.ts'
import { getTask, setTaskState, type Actor } from './state.ts'

export interface TaskFile { id: string; path: string; version: number }

/** The newest version of each file this task made. */
export function filesOf(store: Store, taskId: string): TaskFile[] {
  return store.all<TaskFile>(
    `select v.id, f.path, max(v.version) version from file_version v join file f on f.id=v.file_id
     where v.task_id=? group by f.id order by f.path`, taskId)
}

/** Finishes a task and hands its files to every task that waits for it. Must run in one transaction, with whatever led to it. */
export function finishTask(store: Store, taskId: string, by: Actor): void {
  if (filesOf(store, taskId).length === 0) throw new Error('A task without a file cannot be finished.')
  setTaskState(store, taskId, 'done', by)
  passOn(store, taskId)
}

export function passOn(store: Store, fromTaskId: string): void {
  for (const { id } of store.all<{ id: string }>(
    'select task_id id from task_input where from_task_id=? and file_version_id is null and arrived_at is null order by rowid', fromTaskId)) {
    arrive(store, id, fromTaskId)
    queueIfReady(store, id)
  }
}

/** Gives a waiting task the files of a finished one. A second call changes nothing. */
export function arrive(store: Store, taskId: string, fromTaskId: string): void {
  const now = store.now()
  const first = store.run('update task_input set arrived_at=? where task_id=? and from_task_id=? and file_version_id is null and arrived_at is null', now, taskId, fromTaskId)
  if (!first) return
  const files = filesOf(store, fromTaskId)
  for (const f of files) store.run('insert into task_input(task_id,from_task_id,file_version_id,arrived_at) values(?,?,?,?)', taskId, fromTaskId, f.id, now)
  store.event('task.input_arrived', { taskId }, { from: fromTaskId, files: files.length })
}

/** Queues a waiting task once its last input is there. */
export function queueIfReady(store: Store, taskId: string): boolean {
  if (getTask(store, taskId).state !== 'waiting') return false
  if (store.get('select 1 from task_input where task_id=? and file_version_id is null and arrived_at is null', taskId)) return false
  queueRun(store, taskId, 'engine')
  return true
}
