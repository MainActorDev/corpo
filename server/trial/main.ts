// pnpm trial: ten small tasks against the owner's chosen model. It costs money, at most $2, or tokens when the model has no price.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataPaths, readSearxng } from '../src/config.ts'
import { savedSettings } from './keys.ts'
import { atMost, MAX_MICROS, MAX_TOKENS, runTrial } from './run.ts'

const { model, tavily, search } = savedSettings(dataPaths(process.env))
if (!model) {
  console.error('There is no AI model yet, so nothing was called. Start Corpo with "pnpm start" and add an AI provider under Settings, AI models.')
  process.exit(1)
}
if (search.service === 'tavily' && !tavily) console.log('There is no Tavily key, so the tasks that need the web cannot succeed.')
const start = readSearxng(process.env)
const root = resolve(fileURLToPath(new URL('../../', import.meta.url)), 'data-trial')
const dir = join(root, new Date().toISOString().replace(/[:.]/g, '-'))
mkdirSync(dir, { recursive: true })
console.log(`Ten tasks with ${model.m.name} at ${model.p.name}, for ${atMost(model.m, MAX_MICROS, MAX_TOKENS)}. The search service is ${search.service === 'tavily' ? 'Tavily' : 'your SearXNG'}. The results stay in data-trial.\n`)
const results = await runTrial({ dir, model, tavily, search: { service: search.service, address: search.address ?? start.address, engines: start.engines }, print: line => console.log(line) })
process.exit(results.every(r => r.done) ? 0 : 2)
