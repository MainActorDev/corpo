// pnpm trial: ten small tasks against the real model. It costs money, at most $2.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataPaths } from '../src/config.ts'
import { savedKeys } from './keys.ts'
import { MAX_MICROS, runTrial } from './run.ts'

const keys = savedKeys(dataPaths(process.env))
if (!keys.zai) {
  console.error('There is no z.ai key yet, so nothing was called. Start Corpo with "pnpm start" and save the key under Settings, Secrets.')
  process.exit(1)
}
if (!keys.tavily) console.log('There is no Tavily key, so the tasks that need the web cannot succeed.')
const root = resolve(fileURLToPath(new URL('../../', import.meta.url)), 'data-trial')
const dir = join(root, new Date().toISOString().replace(/[:.]/g, '-'))
mkdirSync(dir, { recursive: true })
console.log(`Ten tasks with the real model, for at most $${MAX_MICROS / 1_000_000}. The results stay in data-trial.\n`)
const results = await runTrial({ dir, keys: { zai: keys.zai, tavily: keys.tavily }, print: line => console.log(line) })
process.exit(results.every(r => r.done) ? 0 : 2)
