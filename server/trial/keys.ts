// Reads the saved keys from the owner's data folder without changing anything in it: it works on a copy of the database.
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import type { KeyName } from '../src/api-types.ts'
import { KEY_NAMES, purposeOf } from '../src/keys.ts'
import { openVault } from '../src/secrets.ts'

export function savedKeys({ dataDir, keyFile }: { dataDir: string; keyFile: string }): Partial<Record<KeyName, string>> {
  const source = join(dataDir, 'corpo.db')
  if (!existsSync(source) || !existsSync(keyFile)) return {}
  const copy = mkdtempSync(join(tmpdir(), 'corpo-keys-'))
  try {
    // The newest changes can still be in the second file.
    for (const end of ['', '-wal']) if (existsSync(source + end)) copyFileSync(source + end, join(copy, `corpo.db${end}`))
    const db = new Database(join(copy, 'corpo.db'))
    try {
      if (!db.prepare(`select 1 from sqlite_master where type='table' and name='secret'`).get()) return {}
      const vault = openVault(keyFile, false)
      const found: Partial<Record<KeyName, string>> = {}
      for (const name of KEY_NAMES) {
        const sealed = db.prepare('select sealed from secret where name=?').pluck().get(name) as string | undefined
        if (sealed) found[name] = vault.open(purposeOf(name), sealed).toString('utf8')
      }
      return found
    } finally { db.close() }
  } finally { rmSync(copy, { recursive: true, force: true }) }
}
