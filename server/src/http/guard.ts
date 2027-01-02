// The checks that every request passes before any route sees it.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { OWNER } from '../accounts/account.ts'
import { findSession, touchSession, type Session } from '../accounts/sessions.ts'
import type { Config } from '../config.ts'
import type { Store } from '../db/store.ts'
import { Problem } from './problem.ts'

declare module 'fastify' {
  interface FastifyRequest {
    session: Session | null
    /** Who is signed in, for the record of each change. */
    person: string | null
  }
  interface FastifyContextConfig {
    /** Answers without a session. Leave it out and the route needs one. */
    public?: true
    /** Answers under any host name, for a health check inside a container. */
    anyHost?: true
    /** The only kind of content that the route takes, instead of JSON. Like JSON, no form of another website can send it. */
    takes?: 'application/zip'
  }
}

const READS = new Set(['GET', 'HEAD', 'OPTIONS'])

const isApi = (req: FastifyRequest): boolean => /^\/api(\/|$)/.test(req.routeOptions.url ?? '')

/** A page of another website can make the browser send a request here, but not one that passes this. */
export function checkOrigin(req: FastifyRequest, origin: string): void {
  if (READS.has(req.method)) return
  const type = (req.headers['content-type'] ?? '').split(';')[0]!.trim().toLowerCase()
  const { takes } = req.routeOptions.config
  if (type !== (takes ?? 'application/json')) throw takes ? new Problem(415, 'not_zip', `Send ${takes}.`) : new Problem(415, 'not_json', 'Send application/json.')
  const site = req.headers['sec-fetch-site']
  const same = site === undefined ? req.headers.origin === origin : site === 'same-origin'
  if (!same) throw new Problem(403, 'cross_origin', 'This request came from another website, so it was refused.')
}

export function cookieOptions(config: Config, session: Session, now: number) {
  return { path: '/', httpOnly: true, secure: config.cookie.secure, sameSite: 'strict' as const, maxAge: Math.max(1, Math.ceil((session.expires_at - now) / 1000)) }
}

export function guard(app: FastifyInstance, config: Config, store: Store): void {
  const host = new URL(config.origin).host
  app.decorateRequest('session', null)
  app.decorateRequest('person', null)
  app.addHook('onRequest', async (req, reply) => {
    const { config: route } = req.routeOptions
    // The header itself, not what a proxy says it was.
    if (!route.anyHost && req.headers.host?.toLowerCase() !== host) throw new Problem(421, 'wrong_host', `Open Corpo at ${config.origin}`)
    if (!isApi(req)) return
    reply.header('cache-control', 'no-store')
    checkOrigin(req, config.origin)

    const token = req.cookies[config.cookie.name]
    const session = token ? findSession(store, token) : undefined
    if (!session) {
      if (route.public) return
      throw new Problem(401, 'not_signed_in', 'Sign in first.')
    }
    req.session = session
    // There is one account, so every session is the owner's.
    req.person = OWNER
    if (token && touchSession(store, session)) reply.setCookie(config.cookie.name, token, cookieOptions(config, session, store.now()))
  })
}
