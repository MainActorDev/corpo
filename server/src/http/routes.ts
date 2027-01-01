import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import * as z from 'zod'
import { backupCodesLeft, getAccount } from '../accounts/account.ts'
import { PASSWORD_MAX } from '../accounts/passwords.ts'
import { endOtherSessions, endSession, listSessions, type Session } from '../accounts/sessions.ts'
import { signIn } from '../accounts/sign-in.ts'
import type { AnswerAnswer, EndedAnswer, Me, PostAnswer, SessionsAnswer, SignInAnswer, StopAnswer, StopRequestAnswer } from '../api-types.ts'
import type { Config } from '../config.ts'
import type { Engine } from '../engine/engine.ts'
import type { PageLinks } from '../pages/address.ts'
import type { Vault } from '../secrets.ts'
import { pages } from '../views/pages.ts'
import { requestsOf } from '../views/requests.ts'
import { cookieOptions } from './guard.ts'
import { id, requestId } from './input.ts'
import type { LiveStreams } from './live.ts'
import { Problem } from './problem.ts'

const Id = z.object({ id })
/** Older pages sent a name too. It is ignored. */
const SignIn = z.object({ password: z.string().min(1).max(PASSWORD_MAX), code: z.string().min(1).max(50) })
const Post = z.object({ requestId, text: z.string().trim().min(1).max(20_000) })
const Answer = z.object({ requestId, answer: z.string().trim().min(1).max(20_000) })
const Stop = z.object({ requestId })
const eventId = z.string().regex(/^\d{1,15}$/, 'must be the number of an event').transform(Number)

export interface RouteParts { config: Config; engine: Engine; vault: Vault; live: LiveStreams; headers: Record<string, string>; links: PageLinks }

/** Signed in for certain: the guard lets nobody else through to a route that is not public. */
const sessionOf = (req: FastifyRequest): Session => {
  if (!req.session) throw new Problem(401, 'not_signed_in', 'Sign in first.')
  return req.session
}

export function accountRoutes(app: FastifyInstance, { config, engine: { store }, vault, live }: RouteParts): void {
  const clearCookie = (reply: FastifyReply) => reply.clearCookie(config.cookie.name, { path: '/', httpOnly: true, secure: config.cookie.secure, sameSite: 'strict' })

  app.get('/api/me', { config: { public: true } }, async (req): Promise<Me> => {
    const { session } = req
    if (!session) return { signedIn: false, hasAccount: getAccount(store) !== undefined }
    return store.read(() => ({ signedIn: true as const, name: getAccount(store)!.name, sessionId: session.id, backupCodesLeft: backupCodesLeft(store) }))
  })

  app.post('/api/sign-in', { config: { public: true } }, async (req, reply): Promise<SignInAnswer> => {
    const typed = SignIn.parse(req.body)
    const result = await signIn(store, vault, { address: req.ip.replace(/^::ffff:/, ''), userAgent: req.headers['user-agent'] }, typed)
    if (!result.ok) {
      if (result.why === 'no_account') throw new Problem(409, 'no_account', 'There is no account yet. Create it on the server with: pnpm account:create')
      if (result.why === 'too_many') throw new Problem(429, 'too_many_tries', `Too many wrong tries. Try again in ${Math.ceil(result.waitSeconds / 60)} minutes.`, result.waitSeconds)
      throw new Problem(401, 'wrong_sign_in', 'The password or code is wrong, or the code was already used.')
    }
    // The session this browser had before is replaced, not kept beside the new one.
    const old = req.session
    if (old) {
      store.write(() => endSession(store, old.id), req.person)
      live.end([old.id])
    }
    reply.setCookie(config.cookie.name, result.token, cookieOptions(config, result.session, store.now()))
    return { name: result.name }
  })

  app.post('/api/sign-out', async (req, reply): Promise<EndedAnswer> => {
    const { id } = sessionOf(req)
    const ended = store.write(() => endSession(store, id), req.person)
    live.end([id])
    clearCookie(reply)
    return { ended: ended ? 1 : 0 }
  })

  app.get('/api/sessions', async (req): Promise<SessionsAnswer> => store.read(() => ({
    sessions: listSessions(store).map(s => ({ id: s.id, device: s.device, createdAt: s.created_at, lastSeenAt: s.last_seen_at, expiresAt: s.expires_at, current: s.id === sessionOf(req).id })),
  })))

  app.post('/api/sessions/:id/end', async (req, reply): Promise<EndedAnswer> => {
    const { id } = Id.parse(req.params)
    if (!store.write(() => endSession(store, id), req.person)) throw new Problem(404, 'not_found', 'There is no such session.')
    live.end([id])
    if (id === sessionOf(req).id) clearCookie(reply)
    return { ended: 1 }
  })

  app.post('/api/sessions/end-others', async (req): Promise<EndedAnswer> => {
    const ids = endOtherSessions(store, sessionOf(req).id, req.person)
    live.end(ids)
    return { ended: ids.length }
  })
}

export function workRoutes(app: FastifyInstance, { engine, live, headers }: RouteParts): void {
  const show = pages(engine)

  app.get('/api/projects', async () => show.projects())
  app.get('/api/projects/:id', async req => show.project(Id.parse(req.params).id))
  app.get('/api/projects/:id/posts', async req => show.projectPosts(Id.parse(req.params).id))
  app.get('/api/projects/:id/requests', async req => requestsOf(engine.store, Id.parse(req.params).id))
  app.get('/api/threads/:id', async req => show.thread(Id.parse(req.params).id))
  app.get('/api/questions', async () => show.questions())
  app.get('/api/home', async () => show.home())

  // A download, never a page: a file that an agent wrote must not run in the owner's browser.
  app.get('/api/files/:versionId', async (req, reply) => {
    const file = engine.readFile(id.parse((req.params as { versionId: string }).versionId))
    if (!file) throw new Problem(404, 'not_found', 'There is no such file version.')
    const name = file.path.split('/').at(-1)!
    return reply.headers({
      'content-type': 'text/plain; charset=utf-8',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      'content-security-policy': "default-src 'none'; sandbox",
    }).send(file.content)
  })

  const posted = (saved: { postId: string; delivery: 'waiting' | 'none'; asOf: string }, inChat: boolean): PostAnswer => ({ ...saved, delivered: inChat && saved.delivery === 'waiting' })

  app.post('/api/projects/:id/posts', async (req): Promise<PostAnswer> => {
    const { requestId, text } = Post.parse(req.body)
    return posted(engine.owner(req.person).postToProject(requestId, Id.parse(req.params).id, text), true)
  })
  app.post('/api/threads/:id/posts', async (req): Promise<PostAnswer> => {
    const { requestId, text } = Post.parse(req.body)
    return posted(engine.owner(req.person).post(requestId, Id.parse(req.params).id, text), false)
  })
  app.post('/api/questions/:id/answer', async (req): Promise<AnswerAnswer> => {
    const { requestId, answer } = Answer.parse(req.body)
    return engine.owner(req.person).answer(requestId, Id.parse(req.params).id, answer)
  })
  app.post('/api/tasks/:id/stop', async (req): Promise<StopAnswer> => {
    const { requestId } = Stop.parse(req.body)
    return engine.owner(req.person).stop(requestId, Id.parse(req.params).id)
  })
  app.post('/api/requests/:id/stop', async (req): Promise<StopRequestAnswer> => {
    const { requestId } = Stop.parse(req.body)
    return engine.owner(req.person).stopRequest(requestId, Id.parse(req.params).id)
  })

  app.get('/api/live', async (req, reply) => {
    const session = sessionOf(req)
    // After a lost connection the browser repeats the address with its old "after", so its own header wins.
    const after = eventId.optional().parse(req.headers['last-event-id'] || (req.query as { after?: string }).after)
    if (live.isFull(session.id)) throw new Problem(429, 'too_many_streams', 'Corpo is open in too many tabs. Close one and load this page again.')
    reply.hijack()
    live.open(session.id, reply.raw, headers, after)
  })
}
