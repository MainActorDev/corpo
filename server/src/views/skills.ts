// The skills as the owner sees them: the list, one of them with its texts, and those of one agent.
import type { AgentDetail, SizedFile, SkillAnswer, SkillDetail, SkillFile, SkillLine, SkillPart, SkillsAnswer, SkillVersionAnswer } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import { mayGetSkills } from '../engine/coordinator.ts'
import type { Engine } from '../engine/engine.ts'
import { bodyOf, FORM, MAIN, needsOf, readSkill, sizeOf } from '../engine/skill-files.ts'
import { filesOfVersion, knownTools, mustSkill, mustSkillVersion, settingsOfVersion, useOf, valuesFor, type SkillRow, type SkillVersionRow } from '../engine/skills.ts'
import { startOfWeek } from './settings.ts'

const all = (store: Store): SkillRow[] => store.all<SkillRow>('select id, name, version, created_at from skill where removed_at is null order by created_at, rowid')
const sized = (files: readonly SkillFile[]): SizedFile[] => files.map(f => ({ ...f, size: sizeOf(f.text) }))

/** Whether the agent gets the tool that opens skills. */
export const hasSkills = (store: Store, agentId: string): boolean => store.get('select 1 from agent_skill where agent_id=? and "on"=1', agentId) !== undefined

export const skillsFor = (store: Store, agentId: string): AgentDetail['skills'] => all(store).map(s => {
  const v = mustSkillVersion(store, s.id, s.version)
  const { settings } = settingsOfVersion(store, v.id)
  return { id: s.id, name: s.name, description: v.description, settings, ...useOf(store, s.id, agentId, settings) }
})

function lineOf(store: Store, s: SkillRow, v: SkillVersionRow): Omit<SkillLine, 'agents'> {
  const { files, bytes } = store.get<{ files: number; bytes: number }>('select count(*) files, sum(length(cast(text as blob))) bytes from skill_file where skill_version_id=?', v.id)!
  const { n } = store.get<{ n: number }>('select count(*) n from task_skill t join skill_version v on v.id=t.skill_version_id where v.skill_id=? and t.opened_at>=?', s.id, startOfWeek(store))!
  return { id: s.id, name: s.name, description: v.description, version: s.version, files, bytes, changedAt: v.created_at, openedThisWeek: n, problem: settingsOfVersion(store, v.id).problem }
}

/** What each version changed, compared inside the database, because all files of all versions can be a lot of text. */
function versionsOf(store: Store, skillId: string): SkillDetail['versions'] {
  const rows = store.all<SkillVersionRow & { by: string | null; main: string }>(
    `select v.*, p.name by, f.text main from skill_version v left join person p on p.id=v.person_id join skill_file f on f.skill_version_id=v.id and f.path='${MAIN}' where v.skill_id=? order by v.nr desc`, skillId)
  const differs = (a: string, b: string, which: string) => {
    const files = `select path, text from skill_file where path<>'${MAIN}' and path${which}'${FORM}' and skill_version_id=?`
    return store.get(`select 1 where exists(${files} except ${files}) or exists(${files} except ${files})`, a, b, b, a) !== undefined
  }
  return rows.map((v, i) => {
    const old = rows[i + 1]
    const changed: SkillPart[] = []
    if (old) {
      if (old.name !== v.name) changed.push('name')
      if (old.description !== v.description) changed.push('description')
      // A change of another key in the head counts as text too.
      if (bodyOf(old.main) !== bodyOf(v.main) || (!changed.length && old.main !== v.main)) changed.push('text')
      if (differs(old.id, v.id, '<>')) changed.push('files')
      if (differs(old.id, v.id, '=')) changed.push('settings')
    }
    return { nr: v.nr, createdAt: v.created_at, by: v.by, changed }
  })
}

export function skillPages(engine: Engine) {
  const { store } = engine
  return {
    skills: (): SkillsAnswer => store.read(() => ({
      skills: all(store).map(s => ({
        ...lineOf(store, s, mustSkillVersion(store, s.id, s.version)),
        agents: store.all<{ id: string; name: string }>('select a.id, a.name from agent_skill u join agent a on a.id=u.agent_id where u.skill_id=? and u."on"=1 order by a.created_at, a.rowid', s.id),
      })),
    })),

    skill: (id: string): SkillAnswer => store.read(() => {
      const s = mustSkill(store, id)
      const v = mustSkillVersion(store, id, s.version)
      const files = filesOfVersion(store, v.id)
      const read = readSkill(files)
      // Only good ones are saved, so this is a mistake of our own.
      if ('wrong' in read) throw new Error('A saved skill cannot be read.')
      const { body, settings, broken, tools } = read
      return {
        skill: {
          ...lineOf(store, s, v), body, settings, broken, allFiles: sized(files), needs: needsOf(files, tools, knownTools(store, engine.plugins)),
          agents: mayGetSkills(store).map(a => {
            const use = useOf(store, id, a.id, settings)
            return { id: a.id, name: a.name, ...use, effective: valuesFor(settings, use.values) }
          }),
          versions: versionsOf(store, id),
        },
      }
    }),

    version: (id: string, nr: number): SkillVersionAnswer => store.read(() => {
      mustSkill(store, id)
      const v = mustSkillVersion(store, id, nr)
      return { version: { nr: v.nr, createdAt: v.created_at, name: v.name, description: v.description, files: sized(filesOfVersion(store, v.id)), settings: settingsOfVersion(store, v.id).settings } }
    }),
  }
}
