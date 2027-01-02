// Plugins: the list, the catalogue, installing and removing, the link to a page, and what a page asks for.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { InstallPluginAnswer, PluginCallAnswer, PluginPageAnswer, RemovePluginAnswer, TryPluginAnswer } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import { OwnerError } from '../engine/errors.ts'
import { once, seenRequest } from '../engine/owner.ts'
import type { Engine } from '../engine/engine.ts'
import type { PageLinks } from '../pages/address.ts'
import type { Catalogue } from '../plugins/catalogue.ts'
import { callTool } from '../plugins/data.ts'
import { installPlugin, mustInstalled, removePlugin } from '../plugins/installed.ts'
import type { Packages } from '../plugins/packages.ts'
import { pluginPages } from '../views/plugins.ts'
import { id, requestId } from './input.ts'
import { Problem } from './problem.ts'

const Id = z.object({ id })
const Install = z.object({
  requestId, version: z.string().max(100), checksum: z.string().max(100), access: z.array(z.string().max(500)).max(200),
  skills: z.array(z.strictObject({ name: z.string().max(100), basedOn: z.int().positive().nullable() })).max(200),
  replace: z.array(z.string().max(100)).max(200).optional(),
})
const Remove = z.object({ requestId, withSkills: z.boolean() })
const Try = z.object({ requestId })
const Call = z.object({ tool: z.string().max(100), args: z.record(z.string(), z.unknown()).default({}) })

export const CALLS = { most: 30, windowMs: 10_000 } as const

/** Counts the calls of each plugin in each session. In memory: after a restart everybody starts anew. */
function callCounter(store: Store) {
  const calls = new Map<string, number[]>()
  return (key: string): void => {
    const now = store.now()
    for (const [k, times] of calls) {
      const young = times.filter(at => at > now - CALLS.windowMs)
      if (young.length) calls.set(k, young)
      else calls.delete(k)
    }
    const mine = calls.get(key) ?? []
    if (mine.length >= CALLS.most) throw new Problem(429, 'too_many_calls', 'The page of this plugin asks too often. It can go on in a few seconds.', Math.max(1, Math.ceil((mine[0]! + CALLS.windowMs - now) / 1000)))
    calls.set(key, [...mine, now])
  }
}

export function pluginRoutes(app: FastifyInstance, engine: Engine, catalogue: Catalogue, packages: Packages, links: PageLinks, ofCorpo: Parameters<typeof pluginPages>[3]): void {
  const { store } = engine
  const show = pluginPages(engine, catalogue, packages, ofCorpo)
  const count = callCounter(store)

  app.get('/api/plugins', async () => show.plugins())
  app.get('/api/catalogue', async () => show.catalogue())

  // An update is the same request for a plugin that is installed. The package or the folder is read inside, so that a request that is sent again gets its first answer.
  app.post('/api/plugins/:id/install', async (req): Promise<InstallPluginAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, ...seen } = Install.parse(req.body)
    return once(store, requestId, req.person, ['install-plugin', id, JSON.stringify(seen)], () => {
      const waiting = packages.one(id)
      if (!waiting) return installPlugin(store, catalogue.one(id), seen)
      const done = installPlugin(store, waiting.folder, seen, 'file')
      packages.take(id)
      return done
    })
  })
  app.post('/api/plugins/:id/remove', async (req): Promise<RemovePluginAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, withSkills } = Remove.parse(req.body)
    return once(store, requestId, req.person, ['remove-plugin', id, String(withSkills)], () => ({ removed: true as const, skills: removePlugin(store, id, withSkills) }))
  })

  app.post('/api/plugins/:id/try', async (req): Promise<TryPluginAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Try.parse(req.body)
    const what = ['try-plugin', id]
    const seen = seenRequest<Omit<TryPluginAnswer, 'asOf'>>(store, requestId, what)
    if (seen) return seen
    const p = mustInstalled(store, id)
    if (!p.facts.program) throw new OwnerError('bad_input', 'This plugin has no tools that Corpo can run.')
    const result = await engine.programs.tryOut(p)
    return once(store, requestId, req.person, what, () => {
      store.event('plugin.tried', {}, { plugin: id, works: result.works })
      return result
    })
  })

  app.get('/api/plugins/:id/page', async (req): Promise<PluginPageAnswer> => store.read(() => {
    const p = mustInstalled(store, Id.parse(req.params).id)
    if (!p.facts.page) throw new Problem(404, 'not_found', 'This plugin has no page.')
    return { title: p.facts.page.title, version: p.version, ...links.forPlugin(p) }
  }))
  // Only the app calls this, for the page. The page itself has no session and may connect to nothing.
  app.post('/api/plugins/:id/call', async (req): Promise<PluginCallAnswer> => {
    const plugin = mustInstalled(store, Id.parse(req.params).id)
    count(`${req.session!.id} ${plugin.id}`)
    const { tool, args } = Call.parse(req.body)
    return callTool({ engine, plugin, person: req.person }, tool, args)
  })
}
