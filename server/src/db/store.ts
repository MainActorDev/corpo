import { randomUUID } from 'node:crypto'
import Database from 'better-sqlite3'
import type { Db } from '../db/open.ts'

/** Holds ids, numbers and fixed code words. Never the text of a file or a message: events are kept and shown widely. */
export interface EngineEvent {
  id: number
  at: number
  type: string
  projectId: string | null
  taskId: string | null
  runId: string | null
  data: Record<string, string | number | boolean | null>
}

export interface EventRef { projectId?: string; taskId?: string; runId?: string }

interface EventRow { id: number; at: number; type: string; project_id: string | null; task_id: string | null; run_id: string | null; data: string }

type Value = string | number | null | Buffer

export const newId = (): string => randomUUID()

/** The database, with one way to write: a transaction whose events go out only after it is committed. */
export class Store {
  readonly db: Db
  readonly now: () => number
  #listeners = new Set<(e: EngineEvent) => void>()
  #pending: EngineEvent[] = []
  #outbox: EngineEvent[] = []
  #sending = false
  #by: string | null = null
  #statements = new Map<string, Database.Statement>()

  constructor(db: Db, now: () => number) {
    this.db = db
    this.now = now
  }

  #prepare(sql: string): Database.Statement {
    let s = this.#statements.get(sql)
    if (!s) this.#statements.set(sql, s = this.db.prepare(sql))
    return s
  }

  get<T>(sql: string, ...args: Value[]): T | undefined { return this.#prepare(sql).get(...args) as T | undefined }
  all<T>(sql: string, ...args: Value[]): T[] { return this.#prepare(sql).all(...args) as T[] }

  /** Changes rows; only inside write(). Returns how many. */
  run(sql: string, ...args: Value[]): number {
    this.#mustWrite()
    return this.#prepare(sql).run(...args).changes
  }

  #mustWrite(): void {
    if (!this.db.inTransaction) throw new Error('This change needs a transaction: call it inside write().')
  }

  /** The person whose change is being saved now. Empty for what Corpo does itself. */
  get by(): string | null { return this.#by }

  /**
   * Everything in fn is saved, or nothing. Listeners run right after the commit, before this returns. `by` is the person who
   * asked for the change: every event of this transaction carries it, and nothing that a listener does after it.
   */
  write<T>(fn: () => T, by: string | null = null): T {
    if (this.db.inTransaction) throw new Error('write() must not be nested.')
    let out: T
    this.#by = by
    try {
      out = this.db.transaction(fn).immediate()
    } catch (e) {
      this.#pending = []
      throw e
    } finally { this.#by = null }
    this.#outbox.push(...this.#pending)
    this.#pending = []
    this.#send()
    return out
  }

  /**
   * Reads everything in fn as it was at one moment, together with the number of the last event that is part of it.
   * Following the live events after "asOf" therefore misses nothing.
   */
  read<T extends object>(fn: () => T): T & { asOf: string } {
    return this.db.transaction(() => ({ ...fn(), asOf: String(this.lastEventId()) })).deferred()
  }

  lastEventId(): number { return this.get<{ n: number }>('select coalesce(max(id),0) n from event')!.n }

  #send(): void {
    if (this.#sending) return
    this.#sending = true
    try {
      for (let e = this.#outbox.shift(); e; e = this.#outbox.shift()) {
        for (const listener of [...this.#listeners]) {
          // The change is already saved, so a broken listener must not make it look failed.
          try { listener(e) } catch (err) { console.error(`event ${e.id}: a listener failed`, err instanceof Error ? err.name : '') }
        }
      }
    } finally { this.#sending = false }
  }

  event(type: string, ref: EventRef, data: EngineEvent['data'] = {}): void {
    this.#mustWrite()
    const at = this.now()
    const projectId = ref.projectId ?? (ref.taskId ? this.get<{ p: string }>('select project_id p from task where id=?', ref.taskId)?.p : undefined) ?? null
    const row = { at, type, projectId, taskId: ref.taskId ?? null, runId: ref.runId ?? null, data }
    const { lastInsertRowid } = this.#prepare('insert into event(at,type,project_id,task_id,run_id,data,person_id) values(?,?,?,?,?,?,?)')
      .run(at, type, projectId, row.taskId, row.runId, JSON.stringify(data), this.#by)
    this.#pending.push({ id: Number(lastInsertRowid), ...row })
  }

  subscribe(listener: (e: EngineEvent) => void): () => void {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  eventsSince(id: number, limit = 500): EngineEvent[] {
    return this.all<EventRow>('select * from event where id>? order by id limit ?', id, limit)
      .map(r => ({ id: r.id, at: r.at, type: r.type, projectId: r.project_id, taskId: r.task_id, runId: r.run_id, data: JSON.parse(r.data) as EngineEvent['data'] }))
  }
}

/** The database or the disk failed. Nothing more can be promised, so the runner stops. */
export function isStorageError(e: unknown): boolean {
  return e instanceof Database.SqliteError || (e instanceof Error && 'errno' in e && 'syscall' in e)
}
