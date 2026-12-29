// The same server as src/main.ts, with its own data folder, a scripted model and one project to watch.
import { join } from 'node:path'
import { readConfig } from '../src/config.ts'
import type { Engine } from '../src/engine/engine.ts'
import { serve } from '../src/server.ts'
import { demoPaths } from './paths.ts'
import { DEMO_MODEL, DEMO_PRICE, demoProvider } from './provider.ts'
import { BRIEF_TASK, COMPARISON_TASK, PROJECT } from './texts.ts'

/** Does nothing when the project is there, so a restart goes on with it. */
function seed(engine: Engine): void {
  if (engine.store.get('select 1 from project')) return
  const projectId = engine.createProject(PROJECT)
  const agent = (name: string, prompt: string) => engine.createAgent({ name, prompt, model: DEMO_MODEL, maxOutputTokens: 4000 })
  const researcher = agent('Researcher', 'You compare options and write down what you find in plain English.')
  const manager = agent('Product Manager', 'You turn findings into a short brief that a designer can work from.')
  engine.createTasks(projectId, [
    { key: 'comparison', agentId: researcher, ...COMPARISON_TASK },
    { key: 'brief', agentId: manager, ...BRIEF_TASK, needs: ['comparison'] },
  ])
}

const pace = Number(process.env.CORPO_DEMO_PACE || 1)
const model = demoProvider(pace)
const { dataDir } = demoPaths()
await serve({
  config: { ...readConfig(process.env), dataDir, keyFile: join(dataDir, 'master.key') },
  providerFor: name => name === DEMO_MODEL ? model : undefined,
  priceOf: name => name === DEMO_MODEL ? DEMO_PRICE : undefined,
  prepare: seed,
})
