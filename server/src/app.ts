import { existsSync } from 'node:fs'
import fastifyCookie from '@fastify/cookie'
import fastifyStatic from '@fastify/static'
import Fastify, { LogController, type FastifyInstance } from 'fastify'
import { isAlive } from './accounts/sessions.ts'
import type { Config } from './config.ts'
import type { Engine } from './engine/engine.ts'
import { guard } from './http/guard.ts'
import { LiveStreams, type LiveOptions } from './http/live.ts'
import { answerOf, Problem, toProblem } from './http/problem.ts'
import { accountRoutes, workRoutes } from './http/routes.ts'
import { agentRoutes } from './http/agents.ts'
import { briefRoutes } from './http/briefs.ts'
import { containerRoutes } from './http/containers.ts'
import { designRoutes } from './http/design.ts'
import { modelRoutes } from './http/models.ts'
import { packageRoutes } from './http/packages.ts'
import { pluginRoutes } from './http/plugins.ts'
import { scheduleRoutes } from './http/schedules.ts'
import { settingsRoutes } from './http/settings.ts'
import { skillRoutes } from './http/skills.ts'
import { openKeys, type Keys } from './keys.ts'
import { openModels, type Models } from './models/store.ts'
import { pageLinks, type PageLinks } from './pages/address.ts'
import { CATALOGUE_DIR, openCatalogue } from './plugins/catalogue.ts'
import { openPackages } from './plugins/packages.ts'
import { openSearchChoice, type SearchChoice } from './plugins/web/service.ts'
import type { Vault } from './secrets.ts'
import { pluginsOfCorpo } from './views/settings.ts'

export interface AppOptions {
  config: Config
  engine: Engine
  vault: Vault
  /** Left out, the saved keys are used with the real services. */
  keys?: Keys
  models?: Models
  search?: SearchChoice
  /** The folder with the plugins that can be installed. Left out, the one of Corpo. */
  catalogue?: string
  /** Makes the links to the pages of the Designer and of plugins. The second address must know the same ones. */
  links?: PageLinks
  /** The built web app. Without it only the API answers. */
  webDir?: string
  /** True writes to the standard output. */
  logger?: boolean | { stream: { write(line: string): void } }
  live?: Pick<LiveOptions, 'heartbeatMs' | 'maxWaitingBytes'>
}

declare module 'fastify' {
  interface FastifyInstance {
    live: LiveStreams
    /** Every route, as "GET /api/health". */
    routeList: string[]
  }
}

/** The app shows two things in a frame, both from the second address: the pages of the Designer and those of plugins. */
const headersFor = (pagesOrigin: string) => ({
  'content-security-policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src ${pagesOrigin}/page/ ${pagesOrigin}/plugin/; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
})

/** Where an unexpected error came from. Its message is left out, because it can hold project text. */
const whereFrom = (e: unknown) => e instanceof Error
  ? { name: e.name, code: (e as { code?: unknown }).code, at: (e.stack ?? '').split('\n').filter(l => /^\s+at /.test(l)).slice(0, 5).map(l => l.trim()) }
  : { name: typeof e }

export async function buildApp({ config, engine, vault, keys = openKeys(engine.store, vault), models = openModels(engine.store, vault), search = openSearchChoice(engine.store, config.searxng), links = pageLinks(config.pages.origin, engine.store.now), catalogue = CATALOGUE_DIR, webDir, logger = false, live: liveOptions }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger,
    // Fastify's own lines hold the whole address and error text. Ours, below, hold the pattern of the route.
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 256 * 1024,
    requestTimeout: 30_000,
    exposeHeadRoutes: false,
    // One proxy: the address it saw itself, not what the client claims before it.
    trustProxy: config.trustProxy ? (_address, hop) => hop === 0 : false,
  })
  const live = new LiveStreams({ store: engine.store, isAlive: id => isAlive(engine.store, id), ...liveOptions })
  const routeList: string[] = []
  const headers: Record<string, string> = headersFor(config.pages.origin)
  app.decorate('live', live)
  app.decorate('routeList', routeList)
  app.addHook('onRoute', r => { for (const method of [r.method].flat()) routeList.push(`${method} ${r.url}`) })
  // Before the server waits for its connections to end: a live stream never ends by itself.
  app.addHook('preClose', async () => live.close())

  await app.register(fastifyCookie)
  app.addHook('onSend', async (_req, reply) => {
    for (const [name, value] of Object.entries(headers)) if (!reply.hasHeader(name)) reply.header(name, value)
  })
  app.addHook('onResponse', async (req, reply) => {
    req.log.info({ method: req.method, route: req.routeOptions.url ?? 'unknown', status: reply.statusCode, ms: Math.round(reply.elapsedTime) }, 'request')
  })
  app.setErrorHandler((e, req, reply) => {
    const problem = toProblem(e, req.routeOptions.bodyLimit)
    if (problem.status >= 500) req.log.error({ route: req.routeOptions.url, ...whereFrom(e) }, 'request failed')
    if (problem.retryAfter !== undefined) reply.header('retry-after', problem.retryAfter)
    return reply.code(problem.status).send(answerOf(problem))
  })
  guard(app, config, engine.store)

  app.get('/api/health', { config: { public: true, anyHost: true } }, async () => ({ ok: true }))
  const parts = { config, engine, vault, live, headers, links }
  accountRoutes(app, parts)
  workRoutes(app, parts)
  designRoutes(app, parts)
  settingsRoutes(app, engine, keys, search, models)
  modelRoutes(app, engine, models)
  agentRoutes(app, engine, models)
  skillRoutes(app, engine)
  briefRoutes(app, engine)
  scheduleRoutes(app, engine)
  containerRoutes(app, engine)
  const shelf = openCatalogue(catalogue, engine.plugins.map(p => p.id))
  const packages = openPackages(engine.store, shelf)
  pluginRoutes(app, engine, shelf, packages, links, pluginsOfCorpo(engine, keys, search))
  // In a part of its own, because nothing else may read a .zip file.
  await app.register(async part => packageRoutes(part, engine, packages))

  const hasWeb = webDir !== undefined && existsSync(webDir)
  if (hasWeb) await app.register(fastifyStatic, { root: webDir })

  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0] ?? ''
    const isPage = req.method === 'GET' && !path.startsWith('/api/') && path !== '/api' && !/\.[a-z0-9]+$/i.test(path)
    if (hasWeb && isPage) return reply.sendFile('index.html')
    return reply.code(404).send(answerOf(new Problem(404, 'not_found', 'There is nothing at this address.')))
  })

  return app
}
