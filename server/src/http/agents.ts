// The company: making, changing, pausing and removing agents.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { AgentSavedAnswer, NewAgentAnswer, PauseAgentAnswer, RemovedAnswer } from '../api-types.ts'
import { addAgent, changeAgent, pauseAgent, removeAgent, restoreAgent } from '../engine/agents.ts'
import type { Engine } from '../engine/engine.ts'
import { once } from '../engine/owner.ts'
import { MAX_OUTPUT_TOKENS } from '../engine/runner.ts'
import { setUse } from '../engine/skills.ts'
import type { Models } from '../models/store.ts'
import { changeAccess } from '../plugins/access.ts'
import { pluginsWithTools } from '../plugins/installed.ts'
import { agentPages } from '../views/agents.ts'
import { BOUNDS } from '../views/settings.ts'
import { id, line, requestId, whole } from './input.ts'
import { useFields } from './skills.ts'

const Id = z.object({ id })
const nr = z.int().positive()
/** One way to write each letter, so that two names that look the same are the same. */
const words = (max: number, min?: number) => z.string().normalize('NFC').pipe(line(max, min))
const own = ({ min, max }: { min: number; max: number }) => whole(min, max).nullable()

const fields = {
  name: words(60),
  about: words(200),
  prompt: z.string().trim().min(1, 'must not be empty').max(40_000, 'must have at most 40000 characters'),
  department: words(40, 0),
  maxOutputTokens: whole(1000, MAX_OUTPUT_TOKENS),
  limits: z.strictObject({ ms: own(BOUNDS.taskMs), tokens: own(BOUNDS.taskTokens), micros: own(BOUNDS.taskMicros) }),
}
const NewAgent = z.object({ requestId, ...fields, maxOutputTokens: fields.maxOutputTokens.default(32_000), modelId: id.nullable(), backup: id.default('same'), plugins: z.array(id).max(100), skills: z.array(z.strictObject({ skillId: id, ...useFields })).max(1000).default([]) })
/** An agent from before may have no line about it, and must not need one for another change. */
const ChangeAgent = z.object({ requestId, basedOn: nr, ...fields, about: words(200, 0) })
const Pause = z.object({ requestId, paused: z.boolean() })
const Restore = z.object({ requestId, basedOn: nr, version: z.union([nr, z.literal('original')], 'must be the number of a version, or "original"') })
const Only = z.object({ requestId })

export function agentRoutes(app: FastifyInstance, engine: Engine, models: Models): void {
  const { store } = engine
  const show = agentPages(engine, models)

  app.get('/api/agents', async () => show.agents())
  app.get('/api/agents/:id', async req => show.agent(Id.parse(req.params).id))
  app.get('/api/agents/:id/versions/:nr', async req => {
    const { id: agentId, nr } = z.object({ id, nr: z.coerce.number().int().positive() }).parse(req.params)
    return show.version(agentId, nr)
  })

  app.post('/api/agents', async (req): Promise<NewAgentAnswer> => {
    const { requestId, modelId, backup, plugins, skills, ...f } = NewAgent.parse(req.body)
    return once(store, requestId, req.person, ['new-agent', JSON.stringify([f, modelId, backup, plugins, skills])], () => {
      const agentId = addAgent(store, f)
      if (modelId !== null) models.choose(agentId, modelId)
      if (backup !== 'same') models.chooseBackup(agentId, backup)
      for (const plugin of plugins) changeAccess(store, [...engine.plugins, ...pluginsWithTools(store)], plugin, agentId, true)
      for (const { skillId, ...use } of skills) setUse(store, skillId, agentId, { on: true, ...use })
      return { agentId }
    })
  })
  app.post('/api/agents/:id', async (req): Promise<AgentSavedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, basedOn, ...f } = ChangeAgent.parse(req.body)
    return once(store, requestId, req.person, ['agent', id, JSON.stringify([basedOn, f])], () => ({ version: changeAgent(store, id, basedOn, f) }))
  })
  app.post('/api/agents/:id/pause', async (req): Promise<PauseAgentAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, paused } = Pause.parse(req.body)
    return once(store, requestId, req.person, ['pause-agent', id, String(paused)], () => {
      pauseAgent(store, id, paused)
      return { paused }
    })
  })
  app.post('/api/agents/:id/restore', async (req): Promise<AgentSavedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, basedOn, version } = Restore.parse(req.body)
    return once(store, requestId, req.person, ['restore-agent', id, String(basedOn), String(version)], () => ({ version: restoreAgent(store, id, basedOn, version) }))
  })
  app.post('/api/agents/:id/remove', async (req): Promise<RemovedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Only.parse(req.body)
    return once(store, requestId, req.person, ['remove-agent', id], () => {
      removeAgent(store, id)
      return { removed: true as const }
    })
  })
}
