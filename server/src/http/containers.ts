// Docker, which the tools of plugins need: whether it is ready, and the download of the image after a click of the owner.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { ContainersAnswer, DownloadImageAnswer } from '../api-types.ts'
import type { Engine } from '../engine/engine.ts'
import { once, seenRequest } from '../engine/owner.ts'
import { requestId } from './input.ts'
import { Problem } from './problem.ts'

const Download = z.object({ requestId })

export function containerRoutes(app: FastifyInstance, { store, programs: { containers } }: Engine): void {
  app.get('/api/containers', async (): Promise<ContainersAnswer> => {
    const answer = await containers.answer()
    return store.read(() => answer)
  })
  app.post('/api/containers/image', async (req): Promise<DownloadImageAnswer> => {
    const { requestId } = Download.parse(req.body)
    const what = ['download-image']
    const seen = seenRequest<{ started: boolean }>(store, requestId, what)
    if (seen) return seen
    const { runs, why } = await containers.answer()
    if (!runs) throw new Problem(409, 'not_allowed', why!)
    return once(store, requestId, req.person, what, () => ({ started: containers.download() }))
  })
}
