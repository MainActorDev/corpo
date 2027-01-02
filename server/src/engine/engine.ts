import { join } from 'node:path'
import { lockDatabase, openDatabase } from '../db/open.ts'
import { newId, Store, type EngineEvent } from '../db/store.ts'
import { folderCamera, type PageCamera } from '../camera.ts'
import { openFileStore, type FileStore } from '../files.ts'
import type { ModelAnswer } from '../models/connect.ts'
import { dropOldPackages } from '../plugins/packages.ts'
import type { Plugin } from '../plugins/plugin.ts'
import type { Docker } from '../plugins/tools/docker.ts'
import { openPrograms, type ProgramsOptions } from '../plugins/tools/sessions.ts'
import { makeAgent, type NewAgent } from './agents.ts'
import { getLimits, saveLimits, type Limits } from './limits.ts'
import { CameraDesk } from './looks.ts'
import { makeProject } from './make.ts'
import { ownerActions, savePost } from './owner.ts'
import { closeQuestion, openQuestions, stopTask, type Question } from './questions.ts'
import { recoverRuns } from './queue.ts'
import { MAX_OUTPUT_TOKENS, Runner } from './runner.ts'
import { runSchedules } from './schedules.ts'
import { sweep } from './sweep.ts'
import { openThreads, type MadeTasks, type NewTask } from './threads.ts'

export type { NewTask } from './threads.ts'

export interface EngineOptions {
  /** Holds the database, its lock and the files folder. */
  dataDir: string
  /** `modelId` is given for the backup. Without a model the run ends with a question that says why. */
  modelFor(agentId: string, routing: boolean, modelId?: string): ModelAnswer
  now?: () => number
  plugins?: readonly Plugin[]
  retryDelaysMs?: readonly number[]
  /** Called once when the database or the disk fails. The process should end, so that a restart can continue. */
  onHalt?: (error: unknown) => void
  /** For tests that need a failing disk. */
  files?: FileStore
  /** Left out, the page camera that uses the folder "camera" in the data folder. */
  camera?: PageCamera
  /** Left out, the tools of installed plugins do not run. */
  docker?: Docker
  /** For tests of these tools. */
  programs?: Pick<ProgramsOptions, 'guard' | 'times'>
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
  const programs = openPrograms({ store, dataDir: options.dataDir, docker: options.docker, ...options.programs })
  const runner = new Runner({
    store, files, bootId,
    modelFor: options.modelFor,
    plugins: options.plugins ?? [], programs,
    retryDelaysMs: options.retryDelaysMs ?? [1000, 4000],
    onHalt: e => (options.onHalt ?? (() => console.error('The engine stopped: the database or the disk failed.')))(e),
  })
  const desk = new CameraDesk({ store, files, camera: options.camera ?? folderCamera(join(options.dataDir, 'camera')), onError: e => runner.halt(e) })
  let timer: NodeJS.Timeout | undefined
  let cleanedAt = 0

  const check = () => {
    if (!runner.running) return
    try {
      sweep(store, runner, bootId)
      runSchedules(store)
      dropOldPackages(store)
      if (now() - cleanedAt < CLEAN_UP_MS) return
      cleanedAt = now()
      files.cleanUp(sha => store.get('select 1 from file_version where sha256=? union all select 1 from picture where sha256=?', sha, sha) !== undefined)
    } catch (e) { runner.halt(e) }
  }

  return {
    store,
    plugins: options.plugins ?? [],
    /** The tools of installed plugins. */
    programs,

    /** Puts the runs of a process that is gone back in the queue and starts working. */
    start(): void {
      recoverRuns(store, bootId)
      programs.begin()
      runner.start()
      desk.start()
      try { runSchedules(store) } catch (e) { runner.halt(e) }
      timer = setInterval(check, SWEEP_MS)
    },

    /** The check that normally runs every minute. */
    check,

    /** Puts running work back in the queue, then closes the database. */
    async close(): Promise<void> {
      clearInterval(timer)
      desk.close()
      await runner.close()
      await programs.close()
      store.db.close()
      unlock()
    },

    createProject: (name: string, goal = ''): string => store.write(() => makeProject(store, name, goal)),

    createAgent(agent: NewAgent): string {
      if (!Number.isSafeInteger(agent.maxOutputTokens) || agent.maxOutputTokens < 1 || agent.maxOutputTokens > MAX_OUTPUT_TOKENS) {
        throw new Error(`An agent needs a maximum answer length from 1 to ${MAX_OUTPUT_TOKENS} tokens.`)
      }
      return store.write(() => makeAgent(store, agent))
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
    createTasks: (projectId: string, tasks: NewTask[]): MadeTasks => store.write(() => openThreads(store, projectId, tasks)),

    /** Returns false when the question was already answered or its task stopped. */
    answerQuestion: (questionId: string, answer: string): boolean => store.write(() => closeQuestion(store, questionId, answer)),
    openQuestions: (): Question[] => openQuestions(store),

    /**
     * Saves the owner's message. In the thread of an open task it reaches the agent after its current step, or when it
     * works next; the result is then "agent". A finished or stopped task gets no message: the result is "thread".
     */
    sendOwnerMessage: (threadId: string, text: string): 'agent' | 'thread' =>
      store.write(() => savePost(store, threadId, text)).delivery === 'waiting' ? 'agent' : 'thread',

    /** The same actions for a browser: each has a request id and is done at most once. `by` is the person who is signed in. */
    owner: (by: string | null) => ownerActions(store, by),

    /** True only while this process really works on the run. */
    isLive: (runId: string): boolean =>
      runner.isActive(runId) && store.get(`select 1 from run where id=? and state='working' and boot_id=?`, runId, bootId) !== undefined,

    /** The text of one saved file version, or undefined when there is no such version. */
    readFile(versionId: string): { path: string; version: number; content: Buffer } | undefined {
      const v = store.get<{ path: string; version: number; sha256: string }>(
        'select f.path, v.version, v.sha256 from file_version v join file f on f.id=v.file_id where v.id=?', versionId)
      return v && { path: v.path, version: v.version, content: files.get(v.sha256) }
    },

    /** The HTML of a version that the Designer saved as a direction. Nothing else is ever shown as a page. */
    readPage(versionId: string): Buffer | undefined {
      const v = store.get<{ sha256: string }>('select v.sha256 from direction d join file_version v on v.id=d.file_version_id where v.id=?', versionId)
      return v && files.get(v.sha256)
    },

    readPicture(id: string): Buffer | undefined {
      const p = store.get<{ sha256: string }>('select sha256 from picture where id=?', id)
      return p && files.get(p.sha256)
    },

    /** True while this server waits for the page camera. */
    isLooking: (): boolean => desk.running,

    /** Stops the task at once. Returns false when it was already finished or stopped. */
    stopTask: (taskId: string): boolean => store.write(() => stopTask(store, taskId)),

    /** Calls the listener for each event, after its change is saved. Returns the function that ends it. */
    subscribe: (listener: (e: EngineEvent) => void): (() => void) => store.subscribe(listener),
    eventsSince: (id: number, limit?: number): EngineEvent[] => store.eventsSince(id, limit),

    limits: (): Limits => getLimits(store),
    setLimits: (change: Partial<Limits>): void => store.write(() => saveLimits(store, change)),
  }
}

export type Engine = ReturnType<typeof openEngine>
