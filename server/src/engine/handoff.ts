import { newId, type Store } from '../db/store.ts'
import { queueRun } from './queue.ts'
import { resultFiles } from './results.ts'
import { taskEnded } from './requests.ts'
import { getTask, setTaskState, type Actor } from './state.ts'

/**
 * Finishes a task. The last one of a step brings the coordinator's turn. A chain from before the coordinator decided every
 * handoff goes on by itself: its waiting tasks get the files here. Must run in one transaction, with whatever led to it.
 */
export function finishTask(store: Store, taskId: string, by: Actor): void {
  if (resultFiles(store, taskId).length === 0) throw new Error('A task without a file cannot be finished.')
  setTaskState(store, taskId, 'done', by)
  tellProject(store, taskId)
  passOn(store, taskId)
  taskEnded(store, taskId)
}

/** One line in the project chat, made without a model. */
function tellProject(store: Store, taskId: string): void {
  const { title } = getTask(store, taskId)
  const files = resultFiles(store, taskId).map(f => `${f.path} version ${f.version}`).join(', ')
  const picked = store.get<{ letter: string; name: string }>('select d.letter, d.name from task t join direction d on d.file_version_id=t.picked_version_id where t.id=?', taskId)
  tellChat(store, taskId, picked ? `You picked direction ${picked.letter}, "${picked.name}", for "${title}": ${files}.` : `Finished "${title}": ${files}.`)
}

/** Only inside write(). The line stands under the name of the agent of this task. */
export function tellChat(store: Store, taskId: string, text: string): void {
  const task = getTask(store, taskId)
  const chat = store.get<{ id: string }>('select chat_thread_id id from project where id=?', task.project_id)!.id
  const id = newId()
  store.run(`insert into post(id,thread_id,author,agent_id,text,created_at,about_task_id) values(?,?,'agent',?,?,?,?)`, id, chat, task.agent_id, text, store.now(), taskId)
  store.event('post.created', { projectId: task.project_id, taskId }, { post: id, thread: chat })
}

function passOn(store: Store, fromTaskId: string): void {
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
  const files = resultFiles(store, fromTaskId)
  for (const f of files) store.run('insert into task_input(task_id,from_task_id,file_version_id,arrived_at) values(?,?,?,?)', taskId, fromTaskId, f.id, now)
  store.event('task.input_arrived', { taskId }, { from: fromTaskId, files: files.length })
}

/** Gives a new task exactly these file versions. */
export function giveFiles(store: Store, taskId: string, versionIds: readonly string[]): void {
  const now = store.now()
  const from = new Map<string, number>()
  for (const id of new Set(versionIds)) {
    const { task_id: fromTaskId } = store.get<{ task_id: string }>('select task_id from file_version where id=?', id)!
    if (!from.has(fromTaskId)) store.run('insert into task_input(task_id,from_task_id,arrived_at) values(?,?,?)', taskId, fromTaskId, now)
    store.run('insert into task_input(task_id,from_task_id,file_version_id,arrived_at) values(?,?,?,?)', taskId, fromTaskId, id, now)
    from.set(fromTaskId, (from.get(fromTaskId) ?? 0) + 1)
  }
  for (const [id, files] of from) store.event('task.input_arrived', { taskId }, { from: id, files })
}

/** Queues a waiting task once its last input is there. */
export function queueIfReady(store: Store, taskId: string): boolean {
  if (getTask(store, taskId).state !== 'waiting') return false
  if (store.get('select 1 from task_input where task_id=? and file_version_id is null and arrived_at is null', taskId)) return false
  queueRun(store, taskId, 'engine')
  return true
}
