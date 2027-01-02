// Packages: bringing a plugin as a .zip file, reading its skills before the install, and throwing it away. The install itself is
// the one of every plugin.
import { createHash } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { DiscardPackageAnswer, PackageSkillsAnswer, UploadPackageAnswer } from '../api-types.ts'
import type { Engine } from '../engine/engine.ts'
import { once } from '../engine/owner.ts'
import { WAITING, type Packages } from '../plugins/packages.ts'
import { packageSkills } from '../views/plugins.ts'
import { id, requestId } from './input.ts'

const ZIP = 'application/zip'
const Id = z.object({ id })
const Upload = z.object({ requestId, fileName: z.string().max(1000) })
const Discard = z.object({ requestId, checksum: z.string().max(100).nullish() })

/** `app` is a part of its own, so that only the routes in here can read a .zip file. */
export function packageRoutes(app: FastifyInstance, { store }: Engine, packages: Packages): void {
  app.addContentTypeParser(ZIP, { parseAs: 'buffer' }, (_req, body, done) => done(null, body))

  app.post('/api/packages', { bodyLimit: WAITING.bytes, config: { takes: ZIP } }, async (req): Promise<UploadPackageAnswer> => {
    const { requestId, fileName } = Upload.parse(req.query)
    const zip = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    return once(store, requestId, req.person, ['upload-package', fileName, createHash('sha256').update(zip).digest('hex')], () => packages.keep(zip, fileName))
  })
  app.post('/api/packages/:id/discard', async (req): Promise<DiscardPackageAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, checksum } = Discard.parse(req.body)
    return once(store, requestId, req.person, ['discard-package', id, checksum ?? ''], () => {
      packages.discard(id, checksum ?? undefined)
      return { discarded: true as const }
    })
  })
  app.get('/api/packages/:id/skills', async (req): Promise<PackageSkillsAnswer> => store.read(() => packageSkills(store, packages, Id.parse(req.params).id)))
}
