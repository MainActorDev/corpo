// The same server as src/main.ts, with its own data folder, a scripted model and one project to watch.
import { join } from 'node:path'
import { makeFirstAgents } from '../src/agents/first.ts'
import { readConfig } from '../src/config.ts'
import type { Engine } from '../src/engine/engine.ts'
import { webPlugin } from '../src/plugins/web/plugin.ts'
import { serve } from '../src/server.ts'
import { saveDemoKey, stayHere } from './key.ts'
import { demoPaths } from './paths.ts'
import { DEMO_MODEL, DEMO_PRICE, demoProvider } from './provider.ts'
import { BRIEF_TASK, COMPARISON_TASK, PROJECT } from './texts.ts'
import { demoWeb } from './web.ts'

/** Does nothing when the project is there, so a restart goes on with it. */
function seed(engine: Engine): void {
  if (engine.store.get('select 1 from project')) return makeFirstAgents(engine.store, DEMO_MODEL)
  const projectId = engine.createProject(PROJECT)
  const agent = (name: string, prompt: string) => engine.createAgent({ name, prompt, model: DEMO_MODEL, maxOutputTokens: 4000 })
  const researcher = agent('Researcher', 'You compare options and write down what you find in plain English.')
  const manager = agent('Product Manager', 'You turn findings into a short brief that a designer can work from.')
  makeFirstAgents(engine.store, DEMO_MODEL)
  engine.createTasks(projectId, [
    { key: 'comparison', agentId: researcher, ...COMPARISON_TASK },
    { key: 'brief', agentId: manager, ...BRIEF_TASK, needs: ['comparison'] },
  ])
}

const pace = Number(process.env.CORPO_DEMO_PACE || 1)
const model = demoProvider(pace)
const { dataDir } = demoPaths()
const keyFile = join(dataDir, 'master.key')
stayHere()
await serve({
  config: { ...readConfig(process.env), dataDir, keyFile },
  providerFor: name => name === DEMO_MODEL ? model : undefined,
  priceOf: name => name === DEMO_MODEL ? DEMO_PRICE : undefined,
  plugins: [webPlugin(demoWeb)],
  prepare: engine => {
    seed(engine)
    saveDemoKey(engine, keyFile)
  },
})
