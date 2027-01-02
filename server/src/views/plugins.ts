// The plugins as the owner sees them: those in the code, those that he installed, and the folders and packages that he can install.
import type { CatalogueAnswer, CataloguePlugin, PackageSkillsAnswer, PluginExtras, PluginInfo, PluginPackage, PluginsAnswer } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import type { Engine } from '../engine/engine.ts'
import { OwnerError } from '../engine/errors.ts'
import { clean, inOrder } from '../engine/skill-files.ts'
import { mayGetPlugins } from '../engine/coordinator.ts'
import { filesOfVersion, mustSkillVersion } from '../engine/skills.ts'
import { mayUse } from '../plugins/access.ts'
import type { Catalogue, Folder } from '../plugins/catalogue.ts'
import { checkSkills, installedPlugin, installedPlugins, newAsks, OTHER_MAKER, skillsOfPlugin, type Installed } from '../plugins/installed.ts'
import { asksOf, textOf, type PluginFacts } from '../plugins/manifest.ts'
import { isOlder, type Packages, type Waiting } from '../plugins/packages.ts'
import { PERMISSIONS } from '../plugins/permissions.ts'
import { fullName } from '../plugins/tools/names.ts'

/** What a plugin in the code says for the fields that only a folder can fill. */
const NOTHING: PluginExtras = { publisher: null, page: null, data: [], ownTools: [], asks: [], needs: [], services: [], programs: [], schedule: null, notRun: [], notes: [] }
const NO_PACKAGE: PluginPackage = { fileName: null, waitingSince: null, isOlder: null }
const packageOf = (w: Waiting, p: Installed | undefined): PluginPackage =>
  ({ fileName: w.fileName, waitingSince: w.waitingSince, isOlder: p && w.folder.problem === null ? isOlder(w.folder.facts.version, p.version) : null })

export function pluginPages(engine: Engine, catalogue: Catalogue, packages: Packages, ofCorpo: () => Omit<PluginInfo, keyof PluginExtras | keyof PluginPackage | 'origin' | 'kind' | 'skills' | 'update' | 'installedAt' | 'run'>[]) {
  const { store } = engine

  /** The name of a plugin that agents or the owner can use now. */
  const nameOf = (id: string): string | undefined => engine.plugins.find(p => p.id === id)?.manifest(store).name ?? installedPlugin(store, id)?.facts.name
  const extras = (f: PluginFacts): PluginExtras => ({
    publisher: f.publisher, page: f.page && { title: f.page.title }, data: f.data.map(id => ({ id, text: PERMISSIONS[id].text })), asks: asksOf(f),
    ownTools: f.tools.map(t => ({ ...t, calledAs: fullName(f.id, t.name) })),
    needs: f.needs.map(n => { const name = nameOf(n.id); return { ...n, name: name ?? n.id, isThere: name !== undefined } }),
    services: f.services, programs: f.programs, schedule: f.schedule, notRun: f.notRun, notes: f.notes,
  })

  function updateOf(p: Installed, folder: Folder | undefined): PluginInfo['update'] {
    return !folder || folder.problem !== null || folder.checksum === p.checksum ? null : { version: folder.facts.version, newAsks: newAsks(p, folder.facts) }
  }
  /** What is installed, with what waits for it. A plugin from a file gets nothing from the catalogue, also when that has its name now. */
  function installedInfo(p: Installed): PluginInfo {
    const waiting = p.origin === 'file' ? packages.one(p.id) : undefined
    return {
      id: p.id, name: p.facts.name, version: p.version, about: p.facts.about, tools: [], access: [], secret: null, service: null,
      agents: p.facts.program ? mayGetPlugins(store).map(a => ({ ...a, allowed: mayUse(store, p.id, a.id) })) : [], run: engine.programs.stateOf(p),
      ...extras(p.facts), kind: 'installed', origin: p.origin, skills: skillsOfPlugin(store, p.id), update: updateOf(p, p.origin === 'file' ? waiting?.folder : catalogue.one(p.id)), installedAt: p.installed_at,
      ...(waiting ? packageOf(waiting, p) : NO_PACKAGE),
    }
  }
  /** `waiting`: the package that the folder is from. */
  function entry(folder: Folder, waiting?: Waiting): CataloguePlugin {
    const p = installedPlugin(store, folder.id)
    const from = { origin: waiting ? 'file' as const : 'catalogue' as const, ...(waiting ? packageOf(waiting, p) : NO_PACKAGE) }
    const installed = p ? { version: p.version, at: p.installed_at } : null
    const empty = { ...NOTHING, ...from, id: folder.id.slice(0, 64), name: folder.id.slice(0, 64), version: '', about: '', checksum: null, installed, newAsks: [], skills: [] }
    if (!waiting && p?.origin === 'file') return { ...empty, name: p.facts.name, state: 'installed', problem: OTHER_MAKER }
    if (folder.problem !== null) return { ...empty, state: 'damaged', problem: folder.problem }
    const { id, facts, checksum, skills } = folder
    return {
      ...extras(facts), ...from, id, name: facts.name, version: facts.version, about: facts.about, state: !p ? 'ready' : p.checksum === checksum ? 'installed' : 'update', problem: null, checksum, installed,
      newAsks: p ? newAsks(p, facts) : asksOf(facts), skills: checkSkills(store, id, skills, from.origin),
    }
  }

  return {
    plugins: (): PluginsAnswer => store.read(() => ({
      plugins: [
        ...ofCorpo().map((p): PluginInfo => ({ ...p, ...NOTHING, ...NO_PACKAGE, kind: 'corpo', origin: null, publisher: 'Corpo', skills: [], update: null, installedAt: null, run: null })),
        ...installedPlugins(store).map(installedInfo),
      ],
    })),
    catalogue: (): CatalogueAnswer => store.read(() => ({
      // No id is in both, because a package cannot have a name of Corpo.
      plugins: [...catalogue.all().map(f => entry(f)), ...packages.all().map(w => entry(w.folder, w))].sort((a, b) => a.id < b.id ? -1 : 1),
    })),
  }
}

/** All texts of the skills in a package that waits, next to what the owner has now. */
export function packageSkills(store: Store, packages: Packages, id: string): Omit<PackageSkillsAnswer, 'asOf'> {
  const waiting = packages.one(id)
  if (!waiting || waiting.folder.problem !== null) throw new OwnerError('not_found', 'This package does not wait any more.')
  const { files, skills } = waiting.folder
  const checks = checkSkills(store, id, skills, 'file')
  return {
    checksum: waiting.checksum,
    skills: skills.map((s, i) => {
      const start = `skills/${s.name}/`
      const there = checks[i]!.existing
      const all = files.filter(f => f.path.startsWith(start)).map(f => {
        const path = f.path.slice(start.length)
        const taken = s.files.find(x => x.path === path)
        const text = taken ? taken.text : textOf(f)
        return { path, size: f.content.length, text: text === null || taken ? text : clean(text).text, leftOut: !taken }
      })
      return { ...checks[i]!, files: all.sort(inOrder), existing: there && { ...there, files: filesOfVersion(store, mustSkillVersion(store, there.id, there.version).id) } }
    }),
  }
}
