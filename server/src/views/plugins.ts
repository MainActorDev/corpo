// The plugins as the owner sees them: those in the code, those that he installed, and the folders that he can install.
import type { CatalogueAnswer, CataloguePlugin, PluginExtras, PluginInfo, PluginsAnswer } from '../api-types.ts'
import type { Store } from '../db/store.ts'
import type { Engine } from '../engine/engine.ts'
import type { Catalogue, Folder } from '../plugins/catalogue.ts'
import { checkSkills, installedPlugin, installedPlugins, newAsks, skillsOfPlugin, type Installed } from '../plugins/installed.ts'
import { asksOf, type PluginFacts } from '../plugins/manifest.ts'
import { PERMISSIONS } from '../plugins/permissions.ts'

/** What a plugin in the code says for the fields that only a folder can fill. */
const NOTHING: PluginExtras = { publisher: null, page: null, data: [], asks: [], needs: [], services: [], programs: [], schedule: null, notRun: [], notes: [] }

export function pluginPages(engine: Engine, catalogue: Catalogue, ofCorpo: () => Omit<PluginInfo, keyof PluginExtras | 'kind' | 'skills' | 'update' | 'installedAt'>[]) {
  const { store } = engine

  /** The name of a plugin that agents or the owner can use now. */
  const nameOf = (id: string): string | undefined => engine.plugins.find(p => p.id === id)?.manifest(store).name ?? installedPlugin(store, id)?.facts.name
  const extras = (f: PluginFacts): PluginExtras => ({
    publisher: f.publisher, page: f.page && { title: f.page.title }, data: f.data.map(id => ({ id, text: PERMISSIONS[id].text })), asks: asksOf(f),
    needs: f.needs.map(n => { const name = nameOf(n.id); return { ...n, name: name ?? n.id, isThere: name !== undefined } }),
    services: f.services, programs: f.programs, schedule: f.schedule, notRun: f.notRun, notes: f.notes,
  })

  function updateOf(p: Installed, folder: Folder | undefined): PluginInfo['update'] {
    return !folder || folder.problem !== null || folder.checksum === p.checksum ? null : { version: folder.facts.version, newAsks: newAsks(p, folder.facts) }
  }
  function entry(store: Store, folder: Folder): CataloguePlugin {
    const p = installedPlugin(store, folder.id)
    const installed = p ? { version: p.version, at: p.installed_at } : null
    if (folder.problem !== null) return { ...NOTHING, id: folder.id.slice(0, 64), name: folder.id.slice(0, 64), version: '', about: '', state: 'damaged', problem: folder.problem, checksum: null, installed, newAsks: [], skills: [] }
    const { id, facts, checksum, skills } = folder
    return {
      ...extras(facts), id, name: facts.name, version: facts.version, about: facts.about, state: !p ? 'ready' : p.checksum === checksum ? 'installed' : 'update', problem: null, checksum, installed,
      newAsks: p ? newAsks(p, facts) : asksOf(facts), skills: checkSkills(store, id, skills),
    }
  }

  return {
    plugins: (): PluginsAnswer => store.read(() => {
      const installed = installedPlugins(store)
      return {
        plugins: [
          ...ofCorpo().map((p): PluginInfo => ({ ...p, ...NOTHING, kind: 'corpo', publisher: 'Corpo', skills: [], update: null, installedAt: null })),
          ...installed.map((p): PluginInfo => ({
            id: p.id, name: p.facts.name, version: p.version, about: p.facts.about, tools: [], access: [], secret: null, service: null, agents: [],
            ...extras(p.facts), kind: 'installed', skills: skillsOfPlugin(store, p.id), update: updateOf(p, catalogue.one(p.id)), installedAt: p.installed_at,
          })),
        ],
      }
    }),
    catalogue: (): CatalogueAnswer => store.read(() => ({ plugins: catalogue.all().map(f => entry(store, f)) })),
  }
}
