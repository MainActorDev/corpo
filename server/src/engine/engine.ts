import { join } from 'node:path'
import type { Provider } from '@mainactordev/steward'
import { lockDatabase, openDatabase } from '../db/open.ts'
import { newId, Store, type EngineEvent } from '../db/store.ts'
import { openFileStore, type FileStore } from '../files.ts'
import { queueIfReady, arrive } from './handoff.ts'
import { getLimits, setLimits, type Limits, type Price } from './limits.ts'
import { ownerActions, savePost } from './owner.ts'
import { closeQuestion, openQuestions, stopTask, type Question } from './questions.ts'
import { recoverRuns } from './queue.ts'
import { MAX_OUTPUT_TOKENS, Runner } from './runner.ts'
import { getTask } from './state.ts'
import { sweep } from './sweep.ts'

export interface EngineOptions {
  /** Holds the database, its lock and the files folder. */
  dataDir: string
  /** Undefined when no model is set up; the run then ends with a question that says so. */
  providerFor(model: string): Provider | undefined
  priceOf(model: string): Price | undefined
  now?: () => number
  maxRuns?: number
  retryDelaysMs?: readonly number[]
  /** Called once when the database or the disk fails. The process should end, so that a restart can continue. */
  onHalt?: (error: unknown) => void
  /** For tests that need a failing disk. */
  files?: FileStore
}

export interface NewTask {
  /** A name for this task inside the list, used by `needs`. */
  key: string
  agentId: string
  title: string
  instructions: string
  /** Keys from this list, or ids of tasks that exist, whose files this task waits for. */
  needs?: string[]
}

const SWEEP_MS = 60_000
const CLEAN_UP_MS = 60 * 60_000

/** Opens the database for this process alone. Throws AlreadyRunningError while another server uses it. */
export function openEngine(options: EngineOptions) {
  const now = options.now ?? Date.now
  const bootId = newId()
  const dbPath = join(options.dataDir, 'corpo.db')
  const unlock = lockDatabase(dbPath)
  let store: Store
  let files: FileStore
  try {
    store = new Store(openDatabase(dbPath), now)
    files = options.files ?? openFileStore(join(options.dataDir, 'files'), now)
  } catch (e) {
    unlock()
    throw e
  }
  const runner = new Runner({
    store, files, bootId,
    providerFor: options.providerFor,
    priceOf: options.priceOf,
    maxRuns: options.maxRuns ?? 4,
    retryDelaysMs: options.retryDelaysMs ?? [1000, 4000],
    onHalt: e => (options.onHalt ?? (() => console.error('The engine stopped: the database or the disk failed.')))(e),
  })
  let timer: NodeJS.Timeout | undefined
  let cleanedAt = 0

  const check = () => {
    if (!runner.running) return
    try {
      sweep(store, runner, bootId)
      if (now() - cleanedAt < CLEAN_UP_MS) return
      cleanedAt = now()
      files.cleanUp(sha => store.get('select 1 from file_version where sha256=?', sha) !== undefined)
    } catch (e) { runner.halt(e) }
  }

  return {
    store,

    /** Puts the runs of a process that is gone back in the queue and starts working. */
    start(): void {
      recoverRuns(store, bootId)
      runner.start()
      timer = setInterval(check, SWEEP_MS)
    },

    /** The check that normally runs every minute. */
    check,

    /** Puts running work back in the queue, then closes the database. */
    async close(): Promise<void> {
      clearInterval(timer)
      await runner.close()
      store.db.close()
      unlock()
    },

    createProject(name: string): string {
      return store.write(() => {
        const id = newId()
        const chat = newId()
        store.run('insert into project(id,name,created_at) values(?,?,?)', id, name, now())
        store.run('insert into thread(id,project_id,title,created_at) values(?,?,?,?)', chat, id, 'Project chat', now())
        store.run('update project set chat_thread_id=? where id=?', chat, id)
        store.event('project.created', { projectId: id })
        return id
      })
    },

    createAgent(agent: { name: string; prompt: string; model: string; maxOutputTokens: number }): string {
      if (!Number.isSafeInteger(agent.maxOutputTokens) || agent.maxOutputTokens < 1 || agent.maxOutputTokens > MAX_OUTPUT_TOKENS) {
        throw new Error(`An agent needs a maximum answer length from 1 to ${MAX_OUTPUT_TOKENS} tokens.`)
      }
      return store.write(() => {
        const id = newId()
        store.run('insert into agent(id,name,prompt,model,max_output_tokens,created_at) values(?,?,?,?,?,?)', id, agent.name, agent.prompt, agent.model, agent.maxOutputTokens, now())
        return id
      })
    },

    /** A thread without a task. Each project already has one, its chat. createTasks makes the threads that agents work in. */
    createThread(projectId: string, title: string): string {
      return store.write(() => {
        const id = newId()
        store.run('insert into thread(id,project_id,title,created_at) values(?,?,?,?)', id, projectId, title, now())
        store.event('thread.created', { projectId }, { thread: id })
        return id
      })
    },

    /** Makes the tasks, each with its own thread, in one step. Returns their ids by key. A task without needs starts at once. */
    createTasks(projectId: string, tasks: NewTask[]): Record<string, { taskId: string; threadId: string }> {
      return store.write(() => {
        const made: Record<string, { taskId: string; threadId: string }> = {}
        const limits = getLimits(store)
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
          store.run('insert into thread(id,project_id,title,created_at) values(?,?,?,?)', threadId, projectId, t.title, now())
          store.run(
            `insert into task(id,project_id,thread_id,agent_id,title,instructions,state,limit_ms,limit_tokens,limit_micros,created_at,updated_at)
             values(?,?,?,?,?,?,'waiting',?,?,?,?,?)`,
            taskId, projectId, threadId, t.agentId, t.title, t.instructions, limits.runMs, limits.runTokens, limits.runMicros, now(), now())
          store.event('task.created', { taskId })
          for (const from of needs) store.run('insert into task_input(task_id,from_task_id) values(?,?)', taskId, from.id)
          for (const from of needs) if (from.state === 'done') arrive(store, taskId, from.id)
          queueIfReady(store, taskId)
          made[t.key] = { taskId, threadId }
        }
        return made
      })
    },

    /** Returns false when the question was already answered or its task stopped. */
    answerQuestion: (questionId: string, answer: string): boolean => store.write(() => closeQuestion(store, questionId, answer)),
    openQuestions: (): Question[] => openQuestions(store),

    /**
     * Saves the owner's message. In the thread of an open task it reaches the agent after its current step, or when it
     * works next; the result is then "agent". A finished or stopped task gets no message: the result is "thread".
     */
    sendOwnerMessage: (threadId: string, text: string): 'agent' | 'thread' =>
      store.write(() => savePost(store, threadId, text)).delivery === 'waiting' ? 'agent' : 'thread',

    /** The same actions for a browser: each has a request id and is done at most once. */
    owner: ownerActions(store),

    /** True only while this process really works on the run. */
    isLive: (runId: string): boolean =>
      runner.isActive(runId) && store.get(`select 1 from run where id=? and state='working' and boot_id=?`, runId, bootId) !== undefined,

    /** The text of one saved file version, or undefined when there is no such version. */
    readFile(versionId: string): { path: string; version: number; content: Buffer } | undefined {
      const v = store.get<{ path: string; version: number; sha256: string }>(
        'select f.path, v.version, v.sha256 from file_version v join file f on f.id=v.file_id where v.id=?', versionId)
      return v && { path: v.path, version: v.version, content: files.get(v.sha256) }
    },

    /** Stops the task at once. Returns false when it was already finished or stopped. */
    stopTask: (taskId: string): boolean => store.write(() => stopTask(store, taskId)),

    /** Calls the listener for each event, after its change is saved. Returns the function that ends it. */
    subscribe: (listener: (e: EngineEvent) => void): (() => void) => store.subscribe(listener),
    eventsSince: (id: number, limit?: number): EngineEvent[] => store.eventsSince(id, limit),

    limits: (): Limits => getLimits(store),
    setLimits: (change: Partial<Limits>): void => setLimits(store, change),
  }
}

export type Engine = ReturnType<typeof openEngine>
