// Installed plugins. Everything of them is in the database, so the folder or the file that they came from is never read again.
import { newId, type Store } from '../db/store.ts'
import type { PluginAsk, PluginOrigin, PluginPermission, PluginSkillCheck } from '../api-types.ts'
import { OwnerError } from '../engine/errors.ts'
import { filesOfVersion, importSkill, mustSkillVersion, removeSkill, sameFiles, skillCalled, skillWith, type SkillRow } from '../engine/skills.ts'
import type { Folder, GoodFolder } from './catalogue.ts'
import { PAGE } from './folder.ts'
import { asksOf, type PluginFacts, type PluginSkill } from './manifest.ts'

interface Row { id: string; version: string; checksum: string; installation: string; facts: string; allowed: string; installed_at: number; origin: PluginOrigin }
/** `installation` is new after each install and update. `allowed`: the ids of what the owner allowed. */
export interface Installed extends Omit<Row, 'facts' | 'allowed'> { facts: PluginFacts; allowed: string[] }

/** Older rows have no tools: Corpo did not start any then, and the owner allowed none. */
const infoOf = (r: Row): Installed => ({ ...r, facts: { tools: [], program: null, ...JSON.parse(r.facts) as Omit<PluginFacts, 'tools' | 'program'> }, allowed: JSON.parse(r.allowed) as string[] })
export const installedPlugin = (store: Store, id: string): Installed | undefined => {
  const row = store.get<Row>('select * from plugin where id=?', id)
  return row && infoOf(row)
}
export const installedPlugins = (store: Store): Installed[] => store.all<Row>('select * from plugin order by installed_at, rowid').map(infoOf)
/** Those whose tools an agent can get. */
export const pluginsWithTools = (store: Store): Installed[] => installedPlugins(store).filter(p => p.facts.program !== null)
export function mustInstalled(store: Store, id: string): Installed {
  const p = installedPlugin(store, id)
  if (!p) throw new OwnerError('not_found', 'This plugin is not installed.')
  return p
}
export const mayAsk = (p: Installed, permission: PluginPermission): boolean => p.allowed.includes(permission)
/** A file in the folder "page" of an installed plugin. */
export const pageFile = (store: Store, id: string, name: string): Buffer | undefined =>
  store.get<{ content: Buffer }>('select content from plugin_file where plugin_id=? and path=?', id, PAGE + name)?.content

// Its skills. They are normal skills, and a row in plugin_skill says which plugin brought them.

/** version: the one that holds the text of the plugin. was_there: the skill is older than the plugin. */
interface Link { plugin_id: string; name: string; skill_id: string; version: number; was_there: number }
const linkOf = (store: Store, id: string, name: string) => store.get<Link>('select * from plugin_skill where plugin_id=? and name=?', id, name)
const filesAt = (store: Store, skillId: string, nr: number) => filesOfVersion(store, mustSkillVersion(store, skillId, nr).id)
const isChanged = (store: Store, l: Link, s: SkillRow): boolean => s.version !== l.version && !sameFiles(filesAt(store, s.id, s.version), filesAt(store, s.id, l.version))

/** The linked one also when the owner gave it another name. */
function findSkill(store: Store, id: string, { name, files }: PluginSkill) {
  const link = linkOf(store, id, name)
  const linked = link && skillWith(store, link.skill_id)
  const skill = linked ?? skillCalled(store, name)
  const changedByYou = linked !== undefined && isChanged(store, link!, linked)
  const will: PluginSkillCheck['will'] = !skill ? 'add' : sameFiles(filesAt(store, skill.id, skill.version), files) ? 'same'
    // The plugin has nothing new here, so what the owner wrote stays.
    : changedByYou && sameFiles(filesAt(store, skill.id, link!.version), files) ? 'keep' : 'change'
  // The install would replace a text that is not from this plugin: of a skill that is older than it, or one that the owner wrote into it.
  const isYours = will === 'change' && (!linked || link!.was_there === 1 || changedByYou)
  return { link, linked, skill, changedByYou, will, isYours }
}
/** What an install would do with each skill. */
export const checkSkills = (store: Store, id: string, skills: readonly PluginSkill[], origin: PluginOrigin = 'catalogue'): PluginSkillCheck[] => skills.map(s => {
  const { skill, changedByYou, will, isYours } = findSkill(store, id, s)
  return { name: s.name, description: s.description, existing: skill ? { id: skill.id, name: skill.name, version: skill.version } : null, changedByYou, will, needsYes: origin === 'file' && isYours }
})
const otherUses = (store: Store, l: Link): boolean => store.get('select 1 from plugin_skill where skill_id=? and plugin_id<>?', l.skill_id, l.plugin_id) !== undefined
/** Those that are still there. */
export const skillsOfPlugin = (store: Store, id: string) => store.all<Link>('select * from plugin_skill where plugin_id=? order by rowid', id).flatMap(l => {
  const s = skillWith(store, l.skill_id)
  return s ? [{ id: s.id, name: s.name, version: s.version, changedByYou: isChanged(store, l, s), canRemove: l.was_there === 0 && !otherUses(store, l) }] : []
})

// What the owner does. All of it only inside write(), so that a crash leaves all of it or nothing.

export interface InstallChoice { version: string; checksum: string; access: readonly string[]; skills: readonly { name: string; basedOn: number | null }[]; replace?: readonly string[] | undefined }

const isSameList = (a: readonly string[], b: readonly string[]): boolean => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
function mustBeGood(folder: Folder | undefined): GoodFolder {
  if (!folder) throw new OwnerError('not_found', 'There is no such plugin.')
  if (folder.problem !== null) throw new OwnerError('bad_input', `This plugin is damaged and cannot be installed. ${folder.problem}`)
  return folder
}

/** Nobody can say that both are from the same maker, so the one of Corpo never takes the place of one that came from a file. */
export const OTHER_MAKER = 'You installed a plugin with this name from a file, so Corpo does not update it. To get the one that Corpo brings, remove yours first.'

/**
 * Installs a plugin, or brings an installed one to the version that was found. Only exactly what the owner saw. Gives no agent
 * anything. `origin`: where it was found, in the catalogue or in a package that waits.
 */
export function installPlugin(store: Store, found: Folder | undefined, seen: InstallChoice, origin: PluginOrigin = 'catalogue'): { version: string } {
  if (found && origin === 'catalogue' && installedPlugin(store, found.id)?.origin === 'file') throw new OwnerError('in_use', OTHER_MAKER)
  const folder = mustBeGood(found)
  const { id, facts, checksum, files, skills } = folder
  const before = installedPlugin(store, id)
  if (before?.checksum === checksum) throw new OwnerError('changed', `${facts.name} is already installed in this version. Load the page again.`)
  const asks = asksOf(facts).map(a => a.id)
  if (seen.version !== facts.version || seen.checksum !== checksum || !isSameList(seen.access, asks) || !isSameList(seen.skills.map(s => s.name), skills.map(s => s.name))) {
    throw new OwnerError('changed', `${facts.name} is not the same any more as on your page, so nothing was installed. Load the page again and look at it once more.`)
  }
  if (origin === 'file') {
    // A skill that changed since he looked is not named here. The import below says so, and that comes first.
    const unasked = checkSkills(store, id, skills, origin).filter(s => s.needsYes && !seen.replace?.includes(s.name) && seen.skills.some(x => x.name === s.name && x.basedOn === s.existing!.version))
    if (unasked.length) throw new OwnerError('would_replace', `This would replace your own text of the ${unasked.length === 1 ? 'skill' : 'skills'} ${unasked.map(s => s.existing!.name).join(', ')}, so nothing was installed. Say first that it may be replaced.`)
  }

  store.run(`insert into plugin(id,version,checksum,installation,facts,allowed,installed_at,person_id,origin) values(?,?,?,?,?,?,?,?,?) on conflict(id) do update set
    version=excluded.version, checksum=excluded.checksum, installation=excluded.installation, facts=excluded.facts, allowed=excluded.allowed, person_id=excluded.person_id, origin=excluded.origin`,
    id, facts.version, checksum, newId(), JSON.stringify(facts), JSON.stringify(asks), store.now(), store.by, origin)
  store.run('delete from plugin_file where plugin_id=?', id)
  for (const f of files) store.run('insert into plugin_file(plugin_id,path,content) values(?,?,?)', id, f.path, f.content)

  for (const s of skills) {
    const { link, linked, skill, will } = findSkill(store, id, s)
    if (will === 'keep') continue
    // It refuses when the skill has another version than the one he saw.
    const { skillId, version } = importSkill(store, s.files, seen.skills.find(x => x.name === s.name)!.basedOn, linked?.id)
    store.run('insert into plugin_skill(plugin_id,name,skill_id,version,was_there) values(?,?,?,?,?) on conflict do update set skill_id=excluded.skill_id, version=excluded.version, was_there=excluded.was_there',
      id, s.name, skillId, version, linked ? link!.was_there : skill ? 1 : 0)
  }
  store.event(before ? 'plugin.updated' : 'plugin.installed', {}, { plugin: id })
  return { version: facts.version }
}

/** The page and its rights end at once. Briefs and everything else that is of Corpo stays. Returns the names of the skills that went too. */
export function removePlugin(store: Store, id: string, withSkills: boolean): string[] {
  mustInstalled(store, id)
  const gone = withSkills ? skillsOfPlugin(store, id).filter(s => s.canRemove) : []
  for (const table of ['plugin_skill', 'plugin_file']) store.run(`delete from ${table} where plugin_id=?`, id)
  // Another plugin can come with this name later, and nobody gave that one to an agent.
  store.run('delete from plugin_access where plugin=?', id)
  store.run('delete from plugin where id=?', id)
  for (const s of gone) removeSkill(store, s.id)
  store.event('plugin.removed', {}, { plugin: id })
  return gone.map(s => s.name)
}

/** What an update asks for and the owner has not allowed yet. */
export const newAsks = (p: Installed, facts: PluginFacts): PluginAsk[] => asksOf(facts).filter(a => !p.allowed.includes(a.id))
