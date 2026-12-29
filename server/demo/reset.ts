// Removes the data of the demo, its account included, and nothing else.
import { existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { AlreadyRunningError, lockDatabase } from '../src/db/open.ts'
import { demoPaths } from './paths.ts'

const { dataDir } = demoPaths()
const dbPath = join(dataDir, 'corpo.db')
if (!existsSync(dataDir)) console.log('There is no demo data.')
else if (!existsSync(dbPath) && readdirSync(dataDir).length > 0) {
  console.error('This folder does not hold demo data, so nothing was removed.')
  process.exitCode = 1
} else {
  try {
    const unlock = lockDatabase(dbPath)
    rmSync(dataDir, { recursive: true })
    unlock()
    console.log('The demo data is gone. Create an account again with: pnpm demo:account')
  } catch (e) {
    if (!(e instanceof AlreadyRunningError)) throw e
    console.error('The demo is running. Stop it first.')
    process.exitCode = 1
  }
}
