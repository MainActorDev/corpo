import { existsSync, mkdirSync, realpathSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import Database from 'better-sqlite3'
import { MIGRATIONS } from './migrations.ts'

export type Db = Database.Database

export class AlreadyRunningError extends Error {
  constructor() {
    super('Another Corpo server is already using this database.')
    this.name = 'AlreadyRunningError'
  }
}

/** Follows links, so that one database reached by two names still has one lock. */
function realPath(path: string): string {
  mkdirSync(dirname(path), { recursive: true })
  return existsSync(path) ? realpathSync(path) : join(realpathSync(dirname(path)), basename(path))
}

/**
 * Makes this process the only server on the database, until the returned function is called or the process ends.
 *
 * How it works: SQLite's own exclusive lock on a small file next to the database, held in a transaction that never
 * commits. The operating system owns that lock and drops it when the process dies, also after SIGKILL. So there is
 * no process number to compare and no old lock to clean up. The lock file itself stays; only the lock on it counts.
 * It works between processes on one machine, not on a network drive. Nothing else in this process may open the lock
 * file: closing any handle to it would drop the lock.
 */
export function lockDatabase(path: string): () => void {
  // The wait matters when two servers start at the same moment: SQLite takes the lock in steps, and without a wait each
  // can block the other's next step, so that both give up. With it one of them always gets through.
  const lock = new Database(`${realPath(path)}.lock`, { timeout: 1000 })
  try {
    lock.exec('begin exclusive')
  } catch (e) {
    lock.close()
    if (e instanceof Database.SqliteError && e.code.startsWith('SQLITE_BUSY')) throw new AlreadyRunningError()
    throw e
  }
  return () => { lock.close() }
}

export function openDatabase(path: string, migrations: readonly string[] = MIGRATIONS): Db {
  const db = new Database(realPath(path), { timeout: 5000 })
  try {
    db.pragma('busy_timeout = 5000')
    db.pragma('journal_mode = WAL')
    db.pragma('synchronous = FULL')
    db.pragma('foreign_keys = ON')
    migrate(db, migrations)
    return db
  } catch (e) {
    db.close()
    throw e
  }
}

function migrate(db: Db, migrations: readonly string[]): void {
  db.transaction(() => {
    const version = db.pragma('user_version', { simple: true }) as number
    if (version > migrations.length) {
      throw new Error(`The database has layout ${version}, but this version of Corpo knows only ${migrations.length}. Start the newer version.`)
    }
    for (const sql of migrations.slice(version)) db.exec(sql)
    db.pragma(`user_version = ${migrations.length}`)
  }).immediate()
}
