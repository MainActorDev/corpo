// Writes plugins/catalogue.json: the version and the checksum of every folder in plugins/. Run it after a change of a plugin.
// What stands in this list can be installed, so look at the change before you commit it.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { approve, CATALOGUE_DIR, foldersIn, LIST } from '../server/src/plugins/catalogue.ts'
import { PluginProblem } from '../server/src/plugins/folder.ts'

const plugins = foldersIn(CATALOGUE_DIR).map(id => {
  try { return approve(CATALOGUE_DIR, id) } catch (e) {
    if (!(e instanceof PluginProblem)) throw e
    console.error(`${id}: ${e.message}`)
    return process.exit(1)
  }
})
writeFileSync(join(CATALOGUE_DIR, LIST), `${JSON.stringify({ plugins }, null, 2)}\n`)
console.log(`${plugins.length} ${plugins.length === 1 ? 'plugin' : 'plugins'} in the catalogue`)
