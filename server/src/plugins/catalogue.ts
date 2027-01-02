// The plugins that can be installed: folders next to each other, and a list with the checksum of each one that was approved.
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as z from 'zod'
import { checksumOf, isPluginName, PluginProblem, readFolder, type PluginFile } from './folder.ts'
import { readPlugin, type PluginParts } from './manifest.ts'

export const CATALOGUE_DIR = fileURLToPath(new URL('../../../plugins/', import.meta.url))
export const LIST = 'catalogue.json'

const List = z.strictObject({ plugins: z.array(z.strictObject({ id: z.string(), version: z.string(), checksum: z.string().regex(/^[0-9a-f]{64}$/) })) })
export type Approved = z.infer<typeof List>['plugins'][number]

export interface GoodFolder extends PluginParts { id: string; problem: null; checksum: string; files: PluginFile[] }
/** `problem` is plain English and may be shown. */
export type Folder = GoodFolder | { id: string; problem: string }

/** Every folder in here, and nothing else. A link is named too, so that it is shown as damaged and not forgotten. */
export function foldersIn(dir: string): string[] {
  try {
    return readdirSync(dir).filter(name => !name.startsWith('.') && name !== LIST && !lstatSync(join(dir, name)).isFile()).sort()
  } catch { return [] }
}
/** What the list says about a folder as it is now. Throws a PluginProblem. */
export function approve(dir: string, id: string): Approved {
  const files = readFolder(join(dir, id))
  const { facts } = readPlugin(files, [])
  if (facts.id !== id) throw new PluginProblem('plugin.json', `The folder must have the name of the plugin, ${facts.id}.`)
  return { id, version: facts.version, checksum: checksumOf(files) }
}

export type Catalogue = ReturnType<typeof openCatalogue>

/** Reads the disk each time. `taken`: the ids of the plugins in the code. */
export function openCatalogue(dir: string, taken: readonly string[]) {
  function approved(): Approved[] | undefined {
    try { return List.parse(JSON.parse(readFileSync(join(dir, LIST), 'utf8'))).plugins } catch { return undefined }
  }
  function read(id: string, list: Approved[] | undefined): Folder {
    try {
      const files = readFolder(join(dir, id))
      const parts = readPlugin(files, taken)
      const checksum = checksumOf(files)
      const entry = list?.find(a => a.id === id)
      const problem = !list ? 'The list of approved plugins cannot be read.' : parts.facts.id !== id ? `The folder must have the name of the plugin, ${parts.facts.id}.`
        : !entry ? 'It is not in the list of approved plugins.'
        : entry.checksum !== checksum || entry.version !== parts.facts.version ? 'Its files are not the ones that were approved.' : null
      return problem === null ? { ...parts, id, problem, checksum, files } : { id, problem }
    } catch (e) {
      // One bad folder never hides the others.
      return { id, problem: e instanceof PluginProblem ? e.message : 'It cannot be read.' }
    }
  }
  return {
    /** Whether this name belongs to Corpo: to a plugin in the code, or to one in here, also when that one is damaged. */
    has: (id: string): boolean => taken.includes(id) || foldersIn(dir).includes(id) || (approved() ?? []).some(a => a.id === id),
    all(): Folder[] {
      const list = approved()
      return [...new Set([...foldersIn(dir), ...(list ?? []).map(a => a.id).filter(isPluginName)])].sort().map(id => read(id, list))
    },
    /** The id can come from an address, so only a name that is allowed ever reaches the disk. */
    one(id: string): Folder | undefined {
      const list = approved()
      return isPluginName(id) && (foldersIn(dir).includes(id) || list?.some(a => a.id === id)) ? read(id, list) : undefined
    },
  }
}
