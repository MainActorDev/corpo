// The same server as src/main.ts, with its own data folder, a scripted model and one project to watch.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { copywriter, makeFirstAgents } from '../src/agents/first.ts'
import { readConfig } from '../src/config.ts'
import { fieldsOf, makeAgent, mustAgent, pauseAgent, saveAgent } from '../src/engine/agents.ts'
import type { Engine } from '../src/engine/engine.ts'
import { connect } from '../src/models/connect.ts'
import { webPlugin } from '../src/plugins/web/plugin.ts'
import { serve } from '../src/server.ts'
import { demoCamera } from './camera.ts'
import { saveDemoBackup, stayHere } from './model.ts'
import { demoPaths } from './paths.ts'
import { DEMO_MODEL, demoProvider, failsFor } from './provider.ts'
import { seedSkills } from './skills.ts'
import { BRIEF_TASK, COMPARISON_TASK, DESIGN_TASK, PROJECT } from './texts.ts'
import { demoWeb } from './web.ts'

/** Does nothing when the project is there, so a restart goes on with it. */
function seed(engine: Engine): void {
  if (engine.store.get('select 1 from project')) return makeFirstAgents(engine.store, DEMO_MODEL)
  const projectId = engine.createProject(PROJECT)
  const agent = (name: string, prompt: string, about = '') => engine.createAgent({ name, prompt, about, department: 'Product', model: DEMO_MODEL, maxOutputTokens: 4000 })
  const researcher = agent('Researcher', 'You compare options and write down what you find in plain English.')
  const manager = agent('Product Manager', 'You turn findings into a short brief that a designer can work from.', 'Turns findings into a short brief.')
  makeFirstAgents(engine.store, DEMO_MODEL)
  // Something to look at on the pages of the company: an agent that was changed twice, and one that is paused.
  const { store } = engine
  store.write(() => {
    saveAgent(store, researcher, { ...fieldsOf(mustAgent(store, researcher)), prompt: 'You compare options and write down what you find in plain English. Start with the answer.', maxOutputTokens: 8000 })
    pauseAgent(store, makeAgent(store, { ...copywriter(), department: 'Marketing', model: DEMO_MODEL, maxOutputTokens: 4000 }), true)
  })
  const designer = engine.store.get<{ id: string }>(`select id from agent where builtin='designer'`)!.id
  store.write(() => seedSkills(store, { researcher, manager, designer }))
  engine.createTasks(projectId, [
    { key: 'comparison', agentId: researcher, ...COMPARISON_TASK },
    { key: 'brief', agentId: manager, ...BRIEF_TASK, needs: ['comparison'] },
    { key: 'design', agentId: designer, ...DESIGN_TASK, needs: ['brief'] },
  ])
}

const pace = Number(process.env.CORPO_DEMO_PACE || 1)
/** Only for tests: while this file is there, no agent goes past the number of steps in it. */
const holdFile = process.env.CORPO_DEMO_HOLD
const model = demoProvider(pace, done => !!holdFile && existsSync(holdFile) && done >= Number(readFileSync(holdFile, 'utf8')))
/** Only for tests: while this file is there, every call of the first model fails with the reason in it, such as "credit". */
const failFile = process.env.CORPO_DEMO_FAIL
const first = failsFor(model, () => failFile && existsSync(failFile) ? readFileSync(failFile, 'utf8').trim() : undefined)
const { dataDir } = demoPaths()
const keyFile = join(dataDir, 'master.key')
stayHere()
await serve({
  config: { ...readConfig(process.env), dataDir, keyFile },
  // Whatever is chosen on the page, the script plays it.
  connect: (p, m, key, effort) => ({ ...connect(p, m, key, effort), provider: m.model === DEMO_MODEL ? first : model }),
  plugins: [webPlugin(demoWeb)],
  camera: demoCamera(pace),
  prepare: (engine, models) => {
    seed(engine)
    saveDemoBackup(engine, models)
  },
})
