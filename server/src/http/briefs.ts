// The briefs of a project, and what the owner says about them.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { BriefAnswer, BriefsAnswer, SavedAnswer } from '../api-types.ts'
import type { Engine } from '../engine/engine.ts'
import { briefsOf, mustBrief, saveBriefMark, saveStoryMark } from '../plugins/feeds/briefs.ts'
import { id, requestId } from './input.ts'

const Id = z.object({ id })
const StoryId = z.object({ id, nr: z.coerce.number().int().positive() })
// The mark must be there: null takes it back, and a missing one is a mistake.
const MarkBrief = z.object({ requestId, mark: z.enum(['useful', 'not useful']).nullable() })
const MarkStory = z.object({ requestId, mark: z.enum(['more', 'less']).nullable() })

export function briefRoutes(app: FastifyInstance, { store }: Engine): void {
  app.get('/api/projects/:id/briefs', async (req): Promise<BriefsAnswer> => {
    const { id } = Id.parse(req.params)
    return store.read(() => ({ briefs: briefsOf(store, id) }))
  })
  app.get('/api/briefs/:id', async (req): Promise<BriefAnswer> => {
    const { id } = Id.parse(req.params)
    return store.read(() => ({ brief: mustBrief(store, id) }))
  })

  app.post('/api/briefs/:id/mark', async (req): Promise<SavedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, mark } = MarkBrief.parse(req.body)
    return saveBriefMark(store, requestId, req.person, id, mark)
  })
  app.post('/api/briefs/:id/stories/:nr/mark', async (req): Promise<SavedAnswer> => {
    const { id, nr } = StoryId.parse(req.params)
    const { requestId, mark } = MarkStory.parse(req.body)
    return saveStoryMark(store, requestId, req.person, id, nr, mark)
  })
}
