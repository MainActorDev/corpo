// Folders of plugins for tests, made on the disk, and the list that approves them.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { CataloguePlugin, InstallPluginRequest } from '../../src/api-types.ts'
import { approve, foldersIn, LIST } from '../../src/plugins/catalogue.ts'
import { KEY } from '../../src/plugins/folder.ts'
import { tempDir } from './setup.ts'

export const SCHEMA = 'https://agent-plugins.org/schemas/1.1.0/plugin.schema.json'
export const skillText = (name: string, body = 'Do it.') => `---\nname: ${name}\ndescription: How to do it.\n---\n\n${body}\n`

export type Files = Record<string, string | Buffer>
export interface Maker { id?: string; version?: string; part?: object | null; more?: object; skills?: Record<string, string>; files?: Files }
/** The files of a plugin with a page and one skill. */
export const pluginFiles = ({ id = 'sample', version = '1.0.0', part = {}, more = {}, skills = { [`${id}-skill`]: 'Do it.' }, files = {} }: Maker = {}): Files => ({
  'plugin.json': JSON.stringify({ $schema: SCHEMA, name: id, version, ...more, ...(part ? { extensions: { [KEY]: { publisher: 'Somebody', page: { title: 'Sample', script: 'main.js', styles: ['main.css'] }, data: ['briefs.read'], ...part } } } : {}) }),
  ...(part ? { [`${KEY}/page/main.js`]: 'document.title\n', [`${KEY}/page/main.css`]: 'p{color:red}' } : {}),
  ...Object.fromEntries(Object.entries(skills).map(([name, body]) => [`skills/${name}/SKILL.md`, skillText(name, body)])),
  ...files,
})
export function writeFiles(root: string, files: Files): void {
  rmSync(root, { recursive: true, force: true })
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), content)
  }
}

export function shelf() {
  const dir = tempDir()
  return {
    dir,
    at: (path: string) => join(dir, path),
    /** Writes the folder, and the list for every folder as it is now. */
    put(made: Maker = {}): string {
      const id = made.id ?? 'sample'
      writeFiles(join(dir, id), pluginFiles(made))
      this.approve()
      return id
    },
    approve: () => writeFileSync(join(dir, LIST), JSON.stringify({ plugins: foldersIn(dir).map(id => approve(dir, id)) })),
  }
}
/** What the page sends when the owner says yes to what it shows. */
export const yesTo = (p: CataloguePlugin): Omit<InstallPluginRequest, 'requestId'> =>
  ({ version: p.version, checksum: p.checksum!, access: p.asks.map(a => a.id), skills: p.skills.map(s => ({ name: s.name, basedOn: s.existing?.version ?? null })) })
