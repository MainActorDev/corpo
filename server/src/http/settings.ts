// Projects, keys, models, limits, spend and plugins.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type {
  ChangeLimitsAnswer, ChangeServiceAnswer, NewProjectAnswer, PluginAccessAnswer, RemoveKeyAnswer, SaveKeyAnswer, TestKeyAnswer, TestServiceAnswer,
} from '../api-types.ts'
import { workers } from '../engine/coordinator.ts'
import type { Engine } from '../engine/engine.ts'
import { OwnerError } from '../engine/errors.ts'
import { getLimits, saveLimits, type Limits } from '../engine/limits.ts'
import { makeProject } from '../engine/make.ts'
import { once, seenRequest } from '../engine/owner.ts'
import { KEY_NAMES, type Keys } from '../keys.ts'
import { setAccess } from '../plugins/access.ts'
import { WEB_SEARCH } from '../plugins/web/plugin.ts'
import { SERVICES, type SearchChoice } from '../plugins/web/service.ts'
import { BOUNDS, limitValues, settingsPages } from '../views/settings.ts'
import { id, requestId } from './input.ts'

const Name = z.object({ name: z.enum(KEY_NAMES) })
const Only = z.object({ requestId })
const NewProject = z.object({ requestId, name: z.string().trim().min(1).max(100), goal: z.string().trim().max(4000) })
// It goes into a header, so it can hold only plain visible characters. The message never repeats what was typed.
const SaveKey = z.object({ requestId, key: z.string().trim().regex(/^[\x21-\x7e]{8,500}$/, 'must be 8 to 500 plain characters without spaces') })
const Access = z.object({ requestId, agentId: id, allowed: z.boolean() })

const Service = z.object({ requestId, service: z.enum(SERVICES), address: z.string().max(1000).optional() })

const between = ({ min, max }: { min: number; max: number }) => z.int(`must be a whole number from ${min} to ${max}`).min(min, `must be at least ${min}`).max(max, `must be at most ${max}`).optional()
const ChangeLimits = z.object({
  requestId,
  limits: z.strictObject({
    taskMs: between(BOUNDS.taskMs), taskTokens: between(BOUNDS.taskTokens), taskMicros: between(BOUNDS.taskMicros), dayMicros: between(BOUNDS.dayMicros), atOnce: between(BOUNDS.atOnce),
    timeZone: z.string().max(100).refine(tz => {
      try { return Boolean(new Intl.DateTimeFormat('en', { timeZone: tz })) } catch { return false }
    }, 'is not a known time zone, such as Asia/Jakarta').optional(),
  }).refine(l => Object.values(l).some(v => v !== undefined), 'must hold at least one value to change'),
})

export function settingsRoutes(app: FastifyInstance, engine: Engine, keys: Keys, search: SearchChoice): void {
  const { store } = engine
  const show = settingsPages(engine, keys, search)

  app.post('/api/projects', async (req): Promise<NewProjectAnswer> => {
    const { requestId, name, goal } = NewProject.parse(req.body)
    return once(store, requestId, ['new-project', name, goal], () => ({ projectId: makeProject(store, name, goal) }))
  })

  app.get('/api/keys', async () => show.keys())
  app.post('/api/keys/:name', async (req): Promise<SaveKeyAnswer> => {
    const { name } = Name.parse(req.params)
    const { requestId, key } = SaveKey.parse(req.body)
    return once(store, requestId, ['save-key', name, key], () => {
      keys.save(name, key)
      return { saved: true as const }
    })
  })
  app.post('/api/keys/:name/test', async (req): Promise<TestKeyAnswer> => {
    const { name } = Name.parse(req.params)
    const { requestId } = Only.parse(req.body)
    const what = ['test-key', name]
    return seenRequest<{ result: TestKeyAnswer['result'] }>(store, requestId, what) ?? once(store, requestId, what, await keys.test(name))
  })
  app.post('/api/keys/:name/remove', async (req): Promise<RemoveKeyAnswer> => {
    const { name } = Name.parse(req.params)
    const { requestId } = Only.parse(req.body)
    return once(store, requestId, ['remove-key', name], () => ({ removed: keys.remove(name) }))
  })

  app.get('/api/models', async () => show.models())
  app.get('/api/spend', async () => show.spend())
  app.get('/api/limits', async () => show.limits())
  app.post('/api/limits', async (req): Promise<ChangeLimitsAnswer> => {
    const { requestId, limits: l } = ChangeLimits.parse(req.body)
    return once(store, requestId, ['limits', JSON.stringify(l)], () => {
      const change = { runMs: l.taskMs, runTokens: l.taskTokens, runMicros: l.taskMicros, dayMicros: l.dayMicros, atOnce: l.atOnce, timeZone: l.timeZone }
      saveLimits(store, Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)) as Partial<Limits>)
      return { limits: limitValues(getLimits(store)) }
    })
  })

  app.get('/api/plugins', async () => show.plugins())
  /** Only this plugin has a search service. */
  const mustSearch = (params: unknown): void => {
    const { id: plugin } = z.object({ id }).parse(params)
    if (plugin !== WEB_SEARCH || !engine.plugins.some(p => p.id === plugin)) throw new OwnerError('not_found', 'There is no such plugin.')
  }
  app.post('/api/plugins/:id/service', async (req): Promise<ChangeServiceAnswer> => {
    mustSearch(req.params)
    const { requestId, service, address } = Service.parse(req.body)
    return once(store, requestId, ['search-service', service, address ?? ''], () => {
      search.save(service, address)
      return { service, address: search.address() }
    })
  })
  app.post('/api/plugins/:id/service/test', async (req): Promise<TestServiceAnswer> => {
    mustSearch(req.params)
    const { requestId } = Only.parse(req.body)
    const what = ['test-search-service']
    return seenRequest<Omit<TestServiceAnswer, 'asOf'>>(store, requestId, what) ?? once(store, requestId, what, await search.test())
  })
  app.post('/api/plugins/:id/access', async (req): Promise<PluginAccessAnswer> => {
    const { id: plugin } = z.object({ id }).parse(req.params)
    const { requestId, agentId, allowed } = Access.parse(req.body)
    return once(store, requestId, ['plugin-access', plugin, agentId, String(allowed)], () => {
      if (!engine.plugins.some(p => p.id === plugin)) throw new OwnerError('not_found', 'There is no such plugin.')
      if (!workers(store).some(a => a.id === agentId)) throw new OwnerError('not_found', 'There is no such agent.')
      setAccess(store, plugin, agentId, allowed)
      return { allowed }
    })
  })
}
