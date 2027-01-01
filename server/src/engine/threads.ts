import { newId, type Store } from '../db/store.ts'
import { arrive, giveFiles, queueIfReady } from './handoff.ts'
import { taskLimits, type Limits } from './limits.ts'
import { getTask } from './state.ts'

export interface NewTask {
  /** A name for this task inside the list, used by `needs`. */
  key: string
  agentId: string
  title: string
  instructions: string
  /** Keys from this list, or ids of tasks that exist, whose files this task waits for. The coordinator never uses it: in its steps nothing waits. */
  needs?: string[]
  /** Ids of file versions. The task gets exactly these. */
  files?: readonly string[]
  /** Of a schedule, in place of those of the agent. */
  limits?: Pick<Limits, 'runMs' | 'runMicros'>
}

export type MadeTasks = Record<string, { taskId: string; threadId: string }>
/** The turn of the coordinator that starts them, and its decision. */
export interface Opener { turnId: string; stepId: string; requestId: string }

/** Makes the tasks, each with its own thread; only inside write(). A task without needs starts at once. */
export function openThreads(store: Store, projectId: string, tasks: readonly NewTask[], by?: Opener): MadeTasks {
  const made: MadeTasks = {}
  const now = store.now()
  // Instructions that were written after reading outside text can carry what it said.
  const untrusted = by ? store.get<{ untrusted: number }>('select untrusted from task where id=?', by.turnId)!.untrusted : 0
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
    const limits = { ...taskLimits(store, t.agentId), ...t.limits }
    store.run('insert into thread(id,project_id,title,created_at) values(?,?,?,?)', threadId, projectId, t.title, now)
    store.run(
      `insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at,opened_by,untrusted,request_id,step_id)
       values(?,?,?,?,?,?,'waiting',?,?,?,?,?,?,?,?,?)`,
      taskId, projectId, threadId, t.agentId, t.title, t.instructions, limits.runMs, limits.runTokens, limits.runMicros, now, now, by?.turnId ?? null, untrusted, by?.requestId ?? null, by?.stepId ?? null)
    store.event('task.created', { taskId })
    for (const from of needs) store.run('insert into task_input(task_id,from_task_id) values(?,?)', taskId, from.id)
    for (const from of needs) if (from.state === 'done') arrive(store, taskId, from.id)
    giveFiles(store, taskId, t.files ?? [])
    queueIfReady(store, taskId)
    made[t.key] = { taskId, threadId }
  }
  return made
}
