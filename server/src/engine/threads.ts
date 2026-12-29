import { newId, type Store } from '../db/store.ts'
import { arrive, queueIfReady } from './handoff.ts'
import { getLimits } from './limits.ts'
import { getTask } from './state.ts'

export interface NewTask {
  /** A name for this task inside the list, used by `needs`. */
  key: string
  agentId: string
  title: string
  instructions: string
  /** Keys from this list, or ids of tasks that exist, whose files this task waits for. */
  needs?: string[]
}

export type MadeTasks = Record<string, { taskId: string; threadId: string }>

/** Makes the tasks, each with its own thread; only inside write(). A task without needs starts at once. */
export function openThreads(store: Store, projectId: string, tasks: readonly NewTask[], openedBy?: string): MadeTasks {
  const made: MadeTasks = {}
  const limits = getLimits(store)
  const now = store.now()
  // Instructions that were written after reading outside text can carry what it said.
  const untrusted = openedBy ? store.get<{ untrusted: number }>('select untrusted from task where id=?', openedBy)!.untrusted : 0
  for (const t of tasks) {
    if (Object.hasOwn(made, t.key)) throw new Error('Two tasks have the same key.')
    const taskId = newId()
    const threadId = newId()
    const needs = [...new Set(t.needs ?? [])].map(need => {
      const from = getTask(store, Object.hasOwn(made, need) ? made[need]!.taskId : need)
      if (from.project_id !== projectId) throw new Error('A task can only wait for a task in its own project.')
      if (from.state === 'stopped') throw new Error('A task cannot wait for a stopped task.')
      return from
    })
    store.run('insert into thread(id,project_id,title,created_at) values(?,?,?,?)', threadId, projectId, t.title, now)
    store.run(
      `insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at,opened_by,untrusted)
       values(?,?,?,?,?,?,'waiting',?,?,?,?,?,?,?)`,
      taskId, projectId, threadId, t.agentId, t.title, t.instructions, limits.runMs, limits.runTokens, limits.runMicros, now, now, openedBy ?? null, untrusted)
    store.event('task.created', { taskId })
    for (const from of needs) store.run('insert into task_input(task_id,from_task_id) values(?,?)', taskId, from.id)
    for (const from of needs) if (from.state === 'done') arrive(store, taskId, from.id)
    queueIfReady(store, taskId)
    made[t.key] = { taskId, threadId }
  }
  return made
}
