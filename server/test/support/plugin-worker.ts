// Installs, updates or removes one plugin and dies at the nth change of a row, while the transaction is still open.
import { openEngine } from '../../src/engine/engine.ts'
import { openCatalogue } from '../../src/plugins/catalogue.ts'
import { installedPlugin, installPlugin, removePlugin, checkSkills } from '../../src/plugins/installed.ts'
import { asksOf } from '../../src/plugins/manifest.ts'
import { NO_MODEL } from './models.ts'

const [dataDir = '', shelf = '', what = 'install', nth = '0'] = process.argv.slice(2)
const { store, close } = openEngine({ dataDir, modelFor: () => NO_MODEL })
const folder = openCatalogue(shelf, []).one('sample')
let left = Number(nth)
const { run } = store
store.run = (...args) => {
  if (--left === 0) process.kill(process.pid, 'SIGKILL')
  return run.apply(store, args)
}
store.write(() => {
  if (what === 'remove') return void removePlugin(store, 'sample', true)
  if (!folder || folder.problem !== null) throw new Error('The folder is not good.')
  installPlugin(store, folder, { version: folder.facts.version, checksum: folder.checksum, access: asksOf(folder.facts).map(a => a.id), skills: checkSkills(store, 'sample', folder.skills).map(s => ({ name: s.name, basedOn: s.existing?.version ?? null })) })
})
console.log(`done ${installedPlugin(store, 'sample')?.version ?? 'nothing'}`)
await close()
process.exit(0)
