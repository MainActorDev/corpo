// Skills: every way to change one, who uses it, and what a task gets of it. Each change is a new version, so a task can keep the one it started with.
import type { LoopTool } from '@mainactordev/steward'
import * as z from 'zod'
import type { AgentUse, CheckSkillAnswer, RemovedCharacters, SkillDraft, SkillFile, SkillSetting, SkillUse } from '../api-types.ts'
import { newId, type Store } from '../db/store.ts'
import type { Plugin } from '../plugins/plugin.ts'
import { fullName } from '../plugins/tools/names.ts'
import { mustAgent } from './agents.ts'
import { OwnerError } from './errors.ts'
import { mustOwn } from './queue.ts'
import { bodyOf, filesOfDraft, fits, formOf, FORM, inOrder, MAIN, mustBeSkill, needsOf, othersOf, readSkill, sizeOf, sortFiles, textOf, type RawFile, type Skill } from './skill-files.ts'
import { OWN_TOOLS, tool, ToolRefusal, TOOLS, type ToolContext } from './tools.ts'

/** What all skills with the use "always" of one agent may have together, in characters and without their heads. */
export const MAX_ALWAYS = 60_000

export interface SkillRow { id: string; name: string; version: number; created_at: number }
export interface SkillVersionRow { id: string; skill_id: string; nr: number; name: string; description: string; person_id: string | null; created_at: number }

export function mustSkill(store: Store, id: string): SkillRow {
  const skill = skillWith(store, id)
  if (!skill) throw new OwnerError('not_found', 'There is no such skill.')
  return skill
}
/** Nothing when it was removed. */
export const skillWith = (store: Store, id: string): SkillRow | undefined => store.get<SkillRow>('select id, name, version, created_at from skill where id=? and removed_at is null', id)
export const skillCalled = (store: Store, name: string): SkillRow | undefined => store.get<SkillRow>('select id, name, version, created_at from skill where name=? and removed_at is null', name)
export function mustSkillVersion(store: Store, skillId: string, nr: number): SkillVersionRow {
  const version = store.get<SkillVersionRow>('select * from skill_version where skill_id=? and nr=?', skillId, nr)
  if (!version) throw new OwnerError('not_found', 'There is no such version of this skill.')
  return version
}
/** SKILL.md, corpo.json, then the others by path. */
export const filesOfVersion = (store: Store, versionId: string): SkillFile[] => store.all<SkillFile>('select path, text from skill_file where skill_version_id=?', versionId).sort(inOrder)
const fileOfVersion = (store: Store, versionId: string, path: string): SkillFile[] => store.all<SkillFile>('select path, text from skill_file where skill_version_id=? and path=?', versionId, path)
/** Without the text of any other file. */
export const settingsOfVersion = (store: Store, versionId: string) => formOf(fileOfVersion(store, versionId, FORM))

/** The names of all tools that an agent of Corpo can have. */
export const knownTools = (store: Store, plugins: readonly Plugin[]): Set<string> =>
  new Set([...TOOLS, ...Object.values(OWN_TOOLS).flat(), OPEN_SKILL, ...plugins.flatMap(p => p.manifest(store).tools.map(t => t.name)),
    // Not with the functions of installed.ts, because that file needs this one.
    ...store.all<{ id: string; name: string }>(`select p.id, json_extract(t.value,'$.name') name from plugin p, json_each(p.facts,'$.tools') t`).map(t => fullName(t.id, t.name))])

// What the owner does. All of it only inside write().

/** How many characters of its instructions the skills with the use "always" take. */
export function alwaysOf(store: Store, agentId: string): number {
  const texts = store.all<{ text: string }>(
    `select f.text from agent_skill a join skill s on s.id=a.skill_id join skill_version v on v.skill_id=s.id and v.nr=s.version join skill_file f on f.skill_version_id=v.id and f.path='${MAIN}'
     where a.agent_id=? and a."on"=1 and a.use='always'`, agentId)
  return texts.reduce((sum, t) => sum + bodyOf(t.text).length, 0)
}
function mustFitAlways(store: Store, agentId: string): void {
  if (alwaysOf(store, agentId) <= MAX_ALWAYS) return
  throw new OwnerError('bad_input', `All skills that are always used may have 60,000 characters together. With this one it would be more for the agent ${JSON.stringify(mustAgent(store, agentId).name)}.`)
}

/** The only place that writes what a skill is. Returns the number of the new version. */
function writeVersion(store: Store, id: string, { name, description }: Skill, files: readonly SkillFile[]): number {
  if (store.get('select 1 from skill where name=? and id<>? and removed_at is null', name, id)) throw new OwnerError('in_use', `There is already a skill with the name ${name}. Choose another name.`)
  const { nr } = store.get<{ nr: number }>('select coalesce(max(nr),0)+1 nr from skill_version where skill_id=?', id)!
  if (nr === 1) store.run('insert into skill(id,name,version,created_at) values(?,?,1,?)', id, name, store.now())
  else store.run('update skill set name=?, version=? where id=?', name, nr, id)
  const versionId = newId()
  store.run('insert into skill_version(id,skill_id,nr,name,description,person_id,created_at) values(?,?,?,?,?,?,?)', versionId, id, nr, name, description, store.by, store.now())
  for (const f of files) store.run('insert into skill_file(skill_version_id,path,text) values(?,?,?)', versionId, f.path, f.text)
  for (const a of store.all<{ id: string }>(`select agent_id id from agent_skill where skill_id=? and "on"=1 and use='always' order by rowid`, id)) mustFitAlways(store, a.id)
  store.event(nr === 1 ? 'skill.added' : 'skill.changed', {}, { skill: id, version: nr })
  return nr
}

/** Two pages can be open. The one that shows an older version must not undo what was saved in the other. */
function mustBeNewest(s: SkillRow, basedOn: number | null): void {
  if (s.version !== basedOn) throw new OwnerError('changed', `${s.name} was changed in the meantime. Load the page again and repeat your change.`)
}
const newestFiles = (store: Store, s: SkillRow): SkillFile[] => filesOfVersion(store, mustSkillVersion(store, s.id, s.version).id)
export const sameFiles = (a: readonly SkillFile[], b: readonly SkillFile[]): boolean => {
  const [x, y] = [a, b].map(files => JSON.stringify([...files].sort(inOrder).map(f => [f.path, f.text])))
  return x === y
}
/** The same files again make no version. */
const saveIfNew = (store: Store, s: SkillRow, skill: Skill, files: SkillFile[]): number =>
  sameFiles(newestFiles(store, s), files) ? s.version : writeVersion(store, s.id, skill, files)

export interface SavedSkill { skillId: string; version: number; removed: RemovedCharacters[] }

export function addSkill(store: Store, draft: SkillDraft): SavedSkill {
  const { skill, files, removed } = filesOfDraft(draft, [])
  const skillId = newId()
  return { skillId, version: writeVersion(store, skillId, skill, files), removed }
}
export function changeSkill(store: Store, id: string, basedOn: number, draft: SkillDraft): SavedSkill {
  const s = mustSkill(store, id)
  mustBeNewest(s, basedOn)
  const { skill, files, removed } = filesOfDraft(draft, newestFiles(store, s))
  return { skillId: id, version: saveIfNew(store, s, skill, files), removed }
}

/** The first half of an import. It changes nothing. */
export function checkImport(store: Store, raw: readonly RawFile[], plugins: readonly Plugin[]): Omit<CheckSkillAnswer, 'asOf'> {
  const { files, removed, leftOut } = sortFiles(raw, true)
  const read = readSkill(files)
  const skill = 'wrong' in read ? null : read
  // Also when SKILL.md is wrong, so that the owner sees both at once.
  const { problem } = formOf(files)
  const existing = skill ? skillCalled(store, skill.name) : undefined
  return {
    files: files.map(f => ({ ...f, size: sizeOf(f.text) })), removed, leftOut,
    problems: [...('wrong' in read ? [{ path: MAIN, text: read.wrong, blocks: true }] : []), ...(problem ? [{ path: FORM, text: problem, blocks: false }] : [])],
    needs: needsOf(files, skill?.tools ?? [], knownTools(store, plugins)),
    skill: skill && { name: skill.name, description: skill.description, settings: skill.settings },
    existing: existing ? { id: existing.id, name: existing.name, version: existing.version } : null,
  }
}
/** The second half. The owner has read these texts, so they are saved as they are or, when anything would still be cleaned or left out, not at all. `into`: the skill that they belong to, also when it has another name now. */
export function importSkill(store: Store, files: SkillFile[], basedOn: number | null, into?: string): SavedSkill {
  const skill = mustBeSkill(files)
  const there = into === undefined ? skillCalled(store, skill.name) : skillWith(store, into)
  if (!there && basedOn === null) {
    const skillId = newId()
    return { skillId, version: writeVersion(store, skillId, skill, files), removed: [] }
  }
  if (!there) throw new OwnerError('changed', `The skill ${skill.name} was removed or renamed in the meantime. Choose the folder again.`)
  mustBeNewest(there, basedOn)
  return { skillId: there.id, version: saveIfNew(store, there, skill, files), removed: [] }
}

/** Makes a new version with exactly the files of an old one. */
export function restoreSkill(store: Store, id: string, basedOn: number, nr: number): SavedSkill {
  const s = mustSkill(store, id)
  mustBeNewest(s, basedOn)
  const files = filesOfVersion(store, mustSkillVersion(store, id, nr).id)
  return { skillId: id, version: writeVersion(store, id, mustBeSkill(files), files), removed: [] }
}

/** Its versions stay, because started tasks and old threads refer to them. The name is free again. */
export function removeSkill(store: Store, id: string): void {
  mustSkill(store, id)
  store.run('delete from agent_skill where skill_id=?', id)
  store.run('update skill set removed_at=? where id=?', store.now(), id)
  store.event('skill.removed', {}, { skill: id })
}

// Agents and their skills. They are no part of a version of the agent, and count for tasks that start after a change.

type Own = Record<string, string>
interface UseRow { on: number; use: SkillUse; own: string }
const useRow = (store: Store, skillId: string, agentId: string) => store.get<UseRow>('select "on", use, own from agent_skill where skill_id=? and agent_id=?', skillId, agentId)

/** Only the values that the settings of today still know and take. */
const valid = (settings: readonly SkillSetting[], own: Own): Own => Object.fromEntries(settings.filter(s => Object.hasOwn(own, s.id) && fits(s, own[s.id]!)).map(s => [s.id, own[s.id]!]))
/** A value for each setting: the own one, else the one of the skill. */
export const valuesFor = (settings: readonly SkillSetting[], own: Own): Own => ({ ...Object.fromEntries(settings.map(s => [s.id, s.value])), ...valid(settings, own) })

export function useOf(store: Store, skillId: string, agentId: string, settings: readonly SkillSetting[]): AgentUse {
  const row = useRow(store, skillId, agentId)
  return row ? { on: row.on === 1, use: row.use, values: valid(settings, JSON.parse(row.own) as Own) } : { on: false, use: 'fits', values: {} }
}

export function setUse(store: Store, skillId: string, agentId: string, { on, use, values }: AgentUse): void {
  const s = mustSkill(store, skillId)
  const agent = mustAgent(store, agentId)
  if (agent.builtin === 'coordinator') throw new OwnerError('bad_input', `The ${agent.name} works without skills.`)
  const { settings } = settingsOfVersion(store, mustSkillVersion(store, s.id, s.version).id)
  const wrong = settings.find(x => Object.hasOwn(values, x.id) && !fits(x, values[x.id]!))
  if (wrong) throw new OwnerError('bad_input', `${JSON.stringify(wrong.label)} cannot have this value.`)
  const before = useRow(store, skillId, agentId)
  // What an older version of the skill asked for is kept, because the owner can go back to it.
  const old = Object.entries(JSON.parse(before?.own ?? '{}') as Own).filter(([id]) => !settings.some(x => x.id === id))
  const own = JSON.stringify(Object.fromEntries([...old, ...Object.entries(valid(settings, values))]))
  if (before ? before.on === Number(on) && before.use === use && before.own === own : !on && use === 'fits' && own === '{}') return
  store.run('insert into agent_skill(agent_id,skill_id,"on",use,own) values(?,?,?,?,?) on conflict do update set "on"=excluded."on", use=excluded.use, own=excluded.own', agentId, skillId, on ? 1 : 0, use, own)
  if (on && use === 'always') mustFitAlways(store, agentId)
  store.event('skill.use', {}, { skill: skillId, agent: agentId, on, use })
}

// What a task gets.

/** A task keeps the skills that its agent has when it starts. Only inside write(), once, with its first message. */
export function keepSkills(store: Store, taskId: string): void {
  const rows = store.all<{ version: string; use: SkillUse; own: string }>(
    `select v.id version, a.use, a.own from task t join agent_skill a on a.agent_id=t.agent_id and a."on"=1 join skill s on s.id=a.skill_id and s.removed_at is null
       join skill_version v on v.skill_id=s.id and v.nr=s.version where t.id=? order by s.rowid`, taskId)
  for (const r of rows) store.run('insert into task_skill(task_id,skill_version_id,use,final) values(?,?,?,?)', taskId, r.version, r.use, JSON.stringify(valuesFor(settingsOfVersion(store, r.version).settings, JSON.parse(r.own) as Own)))
}

export interface KeptSkill { id: string; versionId: string; name: string; description: string; version: number; use: SkillUse; final: string; opened_at: number | null; versionNow: number | null }
export const skillsOfTask = (store: Store, taskId: string): KeptSkill[] => store.all<KeptSkill>(
  `select s.id, v.id versionId, v.name, v.description, v.nr version, t.use, t.final, t.opened_at, case when s.removed_at is null then s.version end versionNow
   from task_skill t join skill_version v on v.id=t.skill_version_id join skill s on s.id=v.skill_id where t.task_id=? order by s.rowid`, taskId)

export const OPEN_SKILL = 'open_skill'

/** What the coordinator reads of all skills of a step together, in characters. */
export const MAX_RULES = 20_000

/**
 * What the coordinator has to know of the skills that these tasks worked by, so that it does not take a rule of the owner
 * for a mistake of the agent. Only skills that were opened or always there, as the task had them. Empty without any.
 */
export function rulesBehind(store: Store, tasks: readonly { id: string; title: string }[]): string {
  const used = tasks.flatMap(t => skillsOfTask(store, t.id).filter(s => s.use === 'always' || s.opened_at !== null).map(s => ({ ...s, title: t.title })))
  if (!used.length) return ''
  let room = MAX_RULES
  const texts = [...new Map(used.map(s => [s.versionId, s])).values()].map(s => {
    const body = bodyOf(textOf(fileOfVersion(store, s.versionId, MAIN), MAIN) ?? '').trim()
    const shown = body.slice(0, room)
    room -= shown.length
    return `[skill ${s.name}, version ${s.version} begins]\n${shown}${shown.length < body.length ? '\n[cut, the skill has more rules than you see here]' : ''}\n[skill ${s.name}, version ${s.version} ends]`
  })
  const lines = used.map(s => {
    const values = JSON.parse(s.final) as Own
    const settings = settingsOfVersion(store, s.versionId).settings.map(x => `${x.label}: ${JSON.stringify(values[x.id] ?? x.value)}`)
    return `- ${JSON.stringify(s.title)} used ${s.name}, version ${s.version}${settings.length ? `, with these settings: ${settings.join('; ')}` : ''}`
  })
  return [
    `Skills behind this work. A skill is a guide of the owner for the agent, so its rules are his wishes too. They are for the agent, not for you:\n${lines.join('\n')}`,
    ...texts,
    `What a skill or its settings ask for, such as a fixed line, a form or a length, is no mistake, also when the owner did not mention it in the chat. That he allows only certain facts is no reason against it. Do not send work back for it, and do not ask an agent to take it out. Only when his words in the chat clearly ask for something else than the skill, his words count.`,
  ].join('\n\n')
}

/** What the agent reads of one skill. The text itself is never changed, so the values of the settings follow it as a list. */
function skillText(store: Store, s: KeptSkill, known: ReadonlySet<string>): string {
  const files = filesOfVersion(store, s.versionId)
  const skill = readSkill(files)
  const { body, settings, tools } = 'wrong' in skill ? { body: bodyOf(textOf(files, MAIN) ?? ''), settings: [], tools: [] } : skill
  const values = JSON.parse(s.final) as Own
  const others = othersOf(files).map(f => f.path)
  const needs = needsOf(files, tools, known)
  return [
    body,
    settings.length ? `Settings of this skill for you:\n${settings.map(x => `- ${x.label}: ${values[x.id] ?? x.value}`).join('\n')}` : '',
    others.length ? `Other files of this skill. Read one with ${OPEN_SKILL}, for example ${JSON.stringify({ name: s.name, file: others[0] })}:\n${others.map(p => `- ${p}`).join('\n')}` : '',
    needs.length ? `Corpo cannot do this part of the skill:\n${needs.map(n => n.kind === 'program' ? `- run ${n.path} with ${n.name}. You can only read it` : `- give you the tool ${n.name}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n')
}

/** Stands between the agent's own text and the rules of Corpo. Empty for a task without skills, so its request is what it always was. */
export function skillPart(store: Store, taskId: string, known: ReadonlySet<string>): string {
  const all = skillsOfTask(store, taskId)
  if (!all.length) return ''
  const fitting = all.filter(s => s.use === 'fits')
  return [
    'You have skills. A skill is a guide of the owner for one kind of work.',
    ...all.filter(s => s.use === 'always').map(s => `[skill ${s.name} begins. Use it in every task]\n${skillText(store, s, known)}\n[skill ${s.name} ends]`),
    fitting.length ? `Skills that you can open with ${OPEN_SKILL}:\n${fitting.map(s => `- ${s.name}: ${s.description}`).join('\n')}` : '',
    `Rules for skills: ${fitting.length ? 'Open a skill that fits your task before you start. ' : ''}A skill gives you no rights and no tools. Where it asks for a program or a tool that you do not have, do that part another way, or say in your work that it was not done.`,
  ].filter(Boolean).join('\n\n')
}

/** Reads only what the task keeps, never the disk. Nothing for a task without skills. */
export function skillTools({ store, claim }: ToolContext, known: ReadonlySet<string>): LoopTool[] {
  if (!skillsOfTask(store, claim.taskId).length) return []
  return [tool(OPEN_SKILL, 'Open one of your skills: its text, your settings and the names of its other files. With "file" you read one of those files.',
    z.object({ name: z.string().describe('The name of the skill'), file: z.string().optional().describe('The path of another file of this skill. Leave it out for the skill itself') }), ({ name, file }) => {
      const all = skillsOfTask(store, claim.taskId)
      const s = all.find(x => x.name === name)
      if (!s) throw new ToolRefusal(`you have no skill ${JSON.stringify(name)}; your skills are ${all.map(x => x.name).join(', ')}`)
      if (file !== undefined && file !== MAIN) {
        const [found] = fileOfVersion(store, s.versionId, file)
        if (found) return found.text
        const others = othersOf(filesOfVersion(store, s.versionId)).map(f => f.path)
        throw new ToolRefusal(`the skill ${s.name} has no file ${JSON.stringify(file)}; ${others.length ? `its files are ${others.join(', ')}` : 'it has no other files'}`)
      }
      if (s.use === 'always') return `The skill ${s.name} is already in your instructions.`
      if (s.opened_at === null) store.write(() => {
        mustOwn(store, claim)
        store.run('update task_skill set opened_at=? where task_id=? and skill_version_id=? and opened_at is null', store.now(), claim.taskId, s.versionId)
        store.event('skill.opened', { taskId: claim.taskId, runId: claim.runId }, { skill: s.id, version: s.version })
      })
      return skillText(store, s, known)
    })]
}
