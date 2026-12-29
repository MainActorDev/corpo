import { makeFirstAgents } from './agents/first.ts'
import { serve } from './server.ts'

await serve({ prepare: engine => makeFirstAgents(engine.store) })
