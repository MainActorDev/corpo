// Reads the saved keys and the chosen search service from the owner's data folder without changing anything in it: it works on a copy of the database.
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import type { KeyName, SearchServiceName } from '../src/api-types.ts'
import { KEY_NAMES, purposeOf } from '../src/keys.ts'
import { openVault } from '../src/secrets.ts'

export interface Saved {
  keys: Partial<Record<KeyName, string>>
  /** The address is null while the owner has not saved one. */
  search: { service: SearchServiceName; address: string | null }
}

export function savedSettings({ dataDir, keyFile }: { dataDir: string; keyFile: string }): Saved {
  const nothing: Saved = { keys: {}, search: { service: 'searxng', address: null } }
  const source = join(dataDir, 'corpo.db')
  if (!existsSync(source) || !existsSync(keyFile)) return nothing
  const copy = mkdtempSync(join(tmpdir(), 'corpo-keys-'))
  try {
    // The newest changes can still be in the second file.
    for (const end of ['', '-wal']) if (existsSync(source + end)) copyFileSync(source + end, join(copy, `corpo.db${end}`))
    const db = new Database(join(copy, 'corpo.db'))
    try {
      const has = (table: string) => db.prepare(`select 1 from sqlite_master where type='table' and name=?`).get(table) !== undefined
      if (!has('secret')) return nothing
      const vault = openVault(keyFile, false)
      const keys: Saved['keys'] = {}
      for (const name of KEY_NAMES) {
        const sealed = db.prepare('select sealed from secret where name=?').pluck().get(name) as string | undefined
        if (sealed) keys[name] = vault.open(purposeOf(name), sealed).toString('utf8')
      }
      // The folder may be from before the choice, when the server was not started since the update. It then starts with this one.
      const search = has('search_service') ? db.prepare('select service, address from search_service').get() as Saved['search']
        : { service: keys.tavily ? 'tavily' as const : 'searxng' as const, address: null }
      return { keys, search }
    } finally { db.close() }
  } finally { rmSync(copy, { recursive: true, force: true }) }
}
