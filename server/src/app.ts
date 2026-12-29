import { existsSync } from 'node:fs'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance } from 'fastify'

export interface AppOptions {
  /** The built web app. Without it only the API answers. */
  webDir?: string
  logger?: boolean
}

const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

export async function buildApp({ webDir, logger = false }: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger })

  app.addHook('onSend', async (_req, reply) => {
    reply.headers({
      'content-security-policy': CSP,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    })
  })

  app.get('/api/health', async () => ({ ok: true }))

  const hasWeb = webDir !== undefined && existsSync(webDir)
  if (hasWeb) await app.register(fastifyStatic, { root: webDir })

  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0] ?? ''
    const isPage = req.method === 'GET' && !path.startsWith('/api/') && path !== '/api' && !/\.[a-z0-9]+$/i.test(path)
    if (hasWeb && isPage) return reply.sendFile('index.html')
    return reply.code(404).send({ error: 'not_found' })
  })

  return app
}
