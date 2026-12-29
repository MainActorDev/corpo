import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import type { Engine } from '../../src/engine/engine.ts'

export const tempDir = (): string => mkdtempSync(join(tmpdir(), 'corpo-engine-'))

/** Waits for a state, not for a time. The deadline only ends a test that would never pass. */
export async function until(what: string, isTrue: () => boolean): Promise<void> {
  const deadline = Date.now() + 60_000
  while (!isTrue()) {
    if (Date.now() > deadline) throw new Error(`Waited too long: ${what}`)
    await new Promise(r => setTimeout(r, 5))
  }
}

export const addAgent = (engine: Engine, maxOutputTokens = 1000): string =>
  engine.createAgent({ name: 'Writer', prompt: 'You write.', model: 'stand-in', maxOutputTokens })

/** The two linked tasks of the prototype: a comparison, then a brief that is built from it. */
export function seedChain(engine: Engine, first = 'write:docs/comparison.md hand_in', second = 'read:docs/comparison.md write:docs/brief.md hand_in') {
  const agentId = addAgent(engine)
  const made = engine.createTasks(engine.createProject('Landing page'), [
    { key: 'compare', agentId, title: 'compare', instructions: `SCRIPT ${first}` },
    { key: 'brief', agentId, title: 'brief', instructions: `SCRIPT ${second}`, needs: ['compare'] },
  ])
  return { compare: made.compare!, brief: made.brief! }
}

export interface Db { one<T = number>(sql: string, ...args: unknown[]): T; all<T>(sql: string, ...args: unknown[]): T[] }

/** Reads with its own connection, so it sees only what is really saved. */
export function peek(dataDir: string): Db & { close(): void } {
  const db = new Database(join(dataDir, 'corpo.db'), { readonly: true, timeout: 5000 })
  return {
    one: <T>(sql: string, ...args: unknown[]) => db.prepare(sql).pluck().get(...args) as T,
    all: <T>(sql: string, ...args: unknown[]) => db.prepare(sql).all(...args) as T[],
    close: () => db.close(),
  }
}

export const stateOf = (engine: Engine, taskId: string): string =>
  engine.store.get<{ state: string }>('select state from task where id=?', taskId)!.state
