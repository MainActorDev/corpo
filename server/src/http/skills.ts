// Skills: writing, importing, changing and removing them, and who uses which one.
import type { FastifyInstance } from 'fastify'
import * as z from 'zod'
import type { CheckSkillAnswer, RemovedAnswer, SavedAnswer, SkillSavedAnswer } from '../api-types.ts'
import type { Engine } from '../engine/engine.ts'
import { once } from '../engine/owner.ts'
import { MAX } from '../engine/skill-files.ts'
import { addSkill, changeSkill, checkImport, importSkill, removeSkill, restoreSkill, setUse } from '../engine/skills.ts'
import { skillPages } from '../views/skills.ts'
import { id, requestId } from './input.ts'

/** The texts of a whole skill, also when JSON writes each character as six. The guard refuses a stranger before any of it is read. */
const LARGE = { bodyLimit: 8 * 1024 * 1024 }

const Id = z.object({ id })
const nr = z.int().positive()
// Only shapes. What a skill may hold is checked in one place, for the editor and the import alike.
const text = z.string()
const File = z.strictObject({ path: text, text })
const Draft = z.strictObject({
  name: text, description: text, body: text, files: z.array(File),
  settings: z.array(z.strictObject({ id: text, label: text, kind: z.enum(['text', 'number', 'choice', 'yes or no']), value: text, choices: z.array(text) })), broken: text.nullable(),
})
export const useFields = { use: z.enum(['fits', 'always']), values: z.record(z.string().max(100), z.string().max(MAX.value)) }
const New = z.object({ requestId, draft: Draft })
const Change = z.object({ requestId, basedOn: nr, draft: Draft })
const Check = z.object({ files: z.array(z.strictObject({ path: text, size: z.int().min(0), text: text.nullable() })).min(1, 'must not be empty') })
const Import = z.object({ requestId, basedOn: nr.nullable(), files: z.array(File) })
const Restore = z.object({ requestId, basedOn: nr, version: nr })
const Use = z.object({ requestId, on: z.boolean(), ...useFields })
const Only = z.object({ requestId })

export function skillRoutes(app: FastifyInstance, engine: Engine): void {
  const { store } = engine
  const show = skillPages(engine)

  app.get('/api/skills', async () => show.skills())
  app.get('/api/skills/:id', async req => show.skill(Id.parse(req.params).id))
  app.get('/api/skills/:id/versions/:nr', async req => {
    const { id: skillId, nr } = z.object({ id, nr: z.coerce.number().int().positive() }).parse(req.params)
    return show.version(skillId, nr)
  })

  app.post('/api/skills', LARGE, async (req): Promise<SkillSavedAnswer> => {
    const { requestId, draft } = New.parse(req.body)
    return once(store, requestId, req.person, ['new-skill', JSON.stringify(draft)], () => addSkill(store, draft))
  })
  app.post('/api/skills/check', LARGE, async (req): Promise<CheckSkillAnswer> => {
    const { files } = Check.parse(req.body)
    return store.read(() => checkImport(store, files, engine.plugins))
  })
  app.post('/api/skills/import', LARGE, async (req): Promise<SkillSavedAnswer> => {
    const { requestId, basedOn, files } = Import.parse(req.body)
    return once(store, requestId, req.person, ['import-skill', JSON.stringify([basedOn, files])], () => importSkill(store, files, basedOn))
  })
  app.post('/api/skills/:id', LARGE, async (req): Promise<SkillSavedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, basedOn, draft } = Change.parse(req.body)
    return once(store, requestId, req.person, ['skill', id, JSON.stringify([basedOn, draft])], () => changeSkill(store, id, basedOn, draft))
  })
  app.post('/api/skills/:id/restore', async (req): Promise<SkillSavedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId, basedOn, version } = Restore.parse(req.body)
    return once(store, requestId, req.person, ['restore-skill', id, String(basedOn), String(version)], () => restoreSkill(store, id, basedOn, version))
  })
  app.post('/api/skills/:id/remove', async (req): Promise<RemovedAnswer> => {
    const { id } = Id.parse(req.params)
    const { requestId } = Only.parse(req.body)
    return once(store, requestId, req.person, ['remove-skill', id], () => {
      removeSkill(store, id)
      return { removed: true as const }
    })
  })
  app.post('/api/skills/:id/agents/:agentId', async (req): Promise<SavedAnswer> => {
    const { id: skillId, agentId } = z.object({ id, agentId: id }).parse(req.params)
    const { requestId, ...use } = Use.parse(req.body)
    return once(store, requestId, req.person, ['use-skill', skillId, agentId, JSON.stringify(use)], () => {
      setUse(store, skillId, agentId, use)
      return { saved: true as const }
    })
  })
}
