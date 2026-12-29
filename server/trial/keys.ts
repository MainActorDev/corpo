// Reads the chosen model, the saved keys and the chosen search service from the owner's data folder without changing anything in it: it works on a copy of the database.
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SearchServiceName } from '../src/api-types.ts'
import { openDatabase } from '../src/db/open.ts'
import { Store } from '../src/db/store.ts'
import { openKeys } from '../src/keys.ts'
import { chosenModel, openModels } from '../src/models/store.ts'
import { openVault } from '../src/secrets.ts'

export type ChosenModel = NonNullable<ReturnType<typeof chosenModel>>
export interface Saved {
  model?: ChosenModel
  tavily?: string
  /** The address is null while the owner has not saved one. */
  search: { service: SearchServiceName; address: string | null }
}

export function savedSettings({ dataDir, keyFile }: { dataDir: string; keyFile: string }): Saved {
  const source = join(dataDir, 'corpo.db')
  if (!existsSync(source) || !existsSync(keyFile)) return { search: { service: 'searxng', address: null } }
  const copy = mkdtempSync(join(tmpdir(), 'corpo-keys-'))
  try {
    // The newest changes can still be in the second file.
    for (const end of ['', '-wal']) if (existsSync(source + end)) copyFileSync(source + end, join(copy, `corpo.db${end}`))
    // The folder may be from an older version, when the server was not started since the update. The copy gets the update here.
    const db = openDatabase(join(copy, 'corpo.db'))
    try {
      const store = new Store(db, Date.now)
      const vault = openVault(keyFile, false)
      openModels(store, vault)
      const model = chosenModel(store, vault)
      const tavily = openKeys(store, vault).use('tavily')
      return { ...(model ? { model } : {}), ...(tavily ? { tavily } : {}), search: store.get<Saved['search']>('select service, address from search_service')! }
    } finally { db.close() }
  } finally { rmSync(copy, { recursive: true, force: true }) }
}
