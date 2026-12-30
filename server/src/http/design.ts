// What the owner sees and does with the pages of the Designer, and the list of all files of a project.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { AnswerAnswer, PageLinkAnswer, UndoPickAnswer } from '../api-types.ts'
import { designPages } from '../views/design.ts'
import { id, requestId } from './input.ts'
import { Problem } from './problem.ts'
import type { RouteParts } from './routes.ts'

const Id = z.object({ id })
const Pick = z.object({ requestId, pick: z.enum(['A', 'B', 'neither']), feedback: z.string().trim().max(8000).default('') })
const Only = z.object({ requestId })

export function designRoutes(app: FastifyInstance, { engine, links }: Pick<RouteParts, 'engine' | 'links'>): void {
  const show = designPages(engine)

  app.get('/api/projects/:id/files', async req => show.files(Id.parse(req.params).id))
  app.get('/api/decisions/:id', async req => show.decision(Id.parse(req.params).id))

  app.post('/api/decisions/:id/answer', async (req): Promise<AnswerAnswer> => {
    const { requestId, pick, feedback } = Pick.parse(req.body)
    return engine.owner(req.person).decide(requestId, Id.parse(req.params).id, pick, feedback)
  })
  app.post('/api/decisions/:id/undo', async (req): Promise<UndoPickAnswer> => {
    const { requestId } = Only.parse(req.body)
    return engine.owner(req.person).undoPick(requestId, Id.parse(req.params).id)
  })

  // A link for a frame. It works for ten minutes and for this version only.
  app.get('/api/pages/:id', async (req): Promise<PageLinkAnswer> => {
    const { id } = Id.parse(req.params)
    if (!engine.readPage(id)) throw new Problem(404, 'not_found', 'There is no such page.')
    return links.make(id)
  })

  // Only pictures that Corpo checked when they came from the page camera.
  app.get('/api/pictures/:id', async (req, reply) => {
    const picture = engine.readPicture(Id.parse(req.params).id)
    if (!picture) throw new Problem(404, 'not_found', 'There is no such picture.')
    return reply.headers({ 'content-type': 'image/png', 'content-security-policy': "default-src 'none'; sandbox" }).send(picture)
  })
}
