// The second address of Corpo. It shows the pages of the Designer and those of plugins, and nothing else. It is an address of its
// own, so that a page has no part in the app: no cookie is read or set here, and nothing leads to another address. On a page of
// the Designer no script runs and nothing is loaded. What a page of a plugin can do stands in plugin.ts.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import Fastify, { LogController, type FastifyInstance } from 'fastify'
import type { Config } from '../config.ts'
import type { Engine } from '../engine/engine.ts'
import { installedPlugin, type Installed } from '../plugins/installed.ts'
import { pluginAnswer, pluginHeaders } from './plugin.ts'

/** How long a link works. The page stays on the screen after that; only loading it again needs a new link. */
export const LINK_MS = 10 * 60_000
/** The same for the page of a plugin, which loads its files with the same link. */
export const PLUGIN_LINK_MS = 12 * 60 * 60_000

type SignedPlugin = Pick<Installed, 'id' | 'version' | 'installation'>
export type PageLinks = ReturnType<typeof pageLinks>

/** The key lives as long as this process. After a restart the app simply asks for a new link. */
export function pageLinks(origin: string, now: () => number = Date.now) {
  const key = randomBytes(32)
  const sign = (versionId: string, until: string) => createHmac('sha256', key).update(JSON.stringify([versionId, until])).digest()
  const signPlugin = (p: SignedPlugin, until: string) => createHmac('sha256', key).update(JSON.stringify(['plugin', p.id, p.version, p.installation, until])).digest()
  const isSame = (good: Buffer, given: Buffer) => given.length === good.length && timingSafeEqual(given, good)
  return {
    /** The signed part has only letters and digits, because a browser reads the address in a header as a pattern. */
    forPlugin(p: SignedPlugin): { url: string; until: number } {
      const until = now() + PLUGIN_LINK_MS
      return { until, url: `${origin}/plugin/${p.id}/${signPlugin(p, String(until)).toString('hex')}${until}/` }
    },
    /** Only a link that was made here for the plugin as it is installed now. */
    isGoodPlugin(p: SignedPlugin, signed: string): boolean {
      const [, sent, until] = /^([0-9a-f]{64})(\d{1,15})$/.exec(signed) ?? []
      return sent !== undefined && until !== undefined && isSame(signPlugin(p, until), Buffer.from(sent, 'hex')) && Number(until) > now()
    },
    make(versionId: string): { url: string; until: number } {
      const until = now() + LINK_MS
      return { until, url: `${origin}/page/${encodeURIComponent(versionId)}?until=${until}&sign=${sign(versionId, String(until)).toString('base64url')}` }
    },
    /** Only a link that was made here, for this version, and that is not too old. */
    isGood(versionId: string, until: unknown, sent: unknown): boolean {
      if (typeof until !== 'string' || typeof sent !== 'string') return false
      return isSame(sign(versionId, until), Buffer.from(sent, 'base64url')) && Number(until) > now()
    },
  }
}

/** What a page may do: show itself, inside Corpo, with its own styles and the pictures that it holds. */
export const pageHeaders = (appOrigin: string): Record<string, string> => ({
  'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'; frame-ancestors ${appOrigin}; sandbox`,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
  'x-dns-prefetch-control': 'off',
})

/**
 * Stands at the end of every page that is sent. A browser does not tell the app whether a frame of another address really
 * shows its page, but it does tell how many frames are inside it. This empty one, which nobody sees, is the sign that the
 * page came: a refusal, an error and a server that is away have none. See web/src/parts/PageFrame.vue.
 */
export const SHOWN_MARK = Buffer.from('<iframe hidden></iframe>')

export function buildPages({ config, engine, links, logger = false }: { config: Pick<Config, 'origin' | 'pages'>; engine: Engine; links: PageLinks; logger?: boolean }): FastifyInstance {
  const app = Fastify({ logger, logController: new LogController({ disableRequestLogging: true }), bodyLimit: 1024, requestTimeout: 30_000, exposeHeadRoutes: false })
  const headers = pageHeaders(config.origin)
  const host = new URL(config.pages.origin).host
  app.addHook('onRequest', async (req, reply) => {
    reply.headers(headers).type('text/plain; charset=utf-8')
    if (req.headers.host?.toLowerCase() !== host) return reply.code(421).send('This is not the address of the pages.')
  })
  app.setErrorHandler((_e, _req, reply) => reply.code(500).send('Something went wrong inside the server.'))
  app.setNotFoundHandler((_req, reply) => reply.code(404).send('There is nothing at this address.'))

  app.get('/page/:versionId', async (req, reply) => {
    const { versionId } = req.params as { versionId: string }
    const { until, sign } = req.query as Record<string, unknown>
    if (!links.isGood(versionId, until, sign)) return reply.code(403).send('This link is too old or not right. Open the page in Corpo again.')
    const page = engine.readPage(versionId)
    if (!page) return reply.code(404).send('There is no such page.')
    return reply.type('text/html; charset=utf-8').send(Buffer.concat([page, SHOWN_MARK]))
  })

  // A refusal has the headers of above, which allow nothing.
  app.get('/plugin/:id/:signed/*', async (req, reply) => {
    const { id, signed, '*': name } = req.params as { id: string; signed: string; '*': string }
    const plugin = installedPlugin(engine.store, id)
    if (!plugin || !links.isGoodPlugin(plugin, signed)) return reply.code(403).send('This link is too old or not right. Open the page in Corpo again.')
    const answer = pluginAnswer(engine.store, plugin, name, config.origin)
    if (!answer) return reply.code(404).send('There is no such file.')
    return reply.headers({ ...pluginHeaders(`${config.pages.origin}/plugin/${plugin.id}/${signed}/`, config.origin), ...answer.headers }).send(answer.body)
  })
  return app
}
