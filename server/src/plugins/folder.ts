// Reads the folder of a plugin from the disk, once and completely. Everything after it works with these bytes, so a folder that
// changes later changes nothing. A stranger can have written it, so every name and every link is checked.
import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, opendirSync, openSync, readFileSync, type Stats } from 'node:fs'
import { extname, join } from 'node:path'

/** The key of Corpo in "extensions", and the name of the folder for its files, as the open format asks for both. */
export const KEY = 'io.github.mainactordev.corpo'
export const PAGE = `${KEY}/page/`
/** The program with the tools of a plugin. */
export const PROGRAM = 'server/'
export const LIMITS = { files: 200, folders: 200, total: 5_000_000, file: 1_000_000, path: 200 } as const
/** What a page may be made of. There is no HTML, because Corpo writes that itself. */
export const PAGE_TYPES: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
}

/** What the program of a plugin may be made of. It runs in a container, and compiled code has no place in it. */
const PROGRAM_TYPES: readonly string[] = ['.js', '.mjs', '.cjs', '.json']

/** Why a plugin cannot be used. The message is plain English, names the file and may be shown. */
export class PluginProblem extends Error {
  constructor(where: string, why: string) {
    super(`${where.replace(/[^\x20-\x7e]/g, '?').slice(0, LIMITS.path)}: ${why}`)
    this.name = 'PluginProblem'
  }
}
const refuse = (where: string, why: string): never => { throw new PluginProblem(where, why) }

export interface PluginFile { path: string; content: Buffer }

/** The name rule of the open format. */
export const isPluginName = (name: string): boolean => name.length <= 64 && /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(name) && !/--|\.\./.test(name)

/** Why this name cannot be in a plugin. It must be the same file on every system, and stand in an address as it is. */
function wrongPath(path: string): string | undefined {
  const name = path.split('/').at(-1)!
  if (name.startsWith('.')) return 'Hidden files cannot be in a plugin.'
  if (path.length > LIMITS.path) return `A path may have ${LIMITS.path} characters.`
  if (!/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(name) || name.endsWith('.')) return 'A name may have only the letters a to z, digits, dots, dashes and underscores, and no dot at the end.'
  if (/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(name)) return 'Windows keeps this name for itself.'
  return undefined
}
/** Two names that are one file on a Mac and on Windows. */
export function checkTwins(paths: readonly string[]): void {
  const seen = new Map<string, string>()
  for (const path of paths) {
    const other = seen.get(path.toLowerCase())
    if (other !== undefined) refuse(path, `Its name differs from ${other} only in capitals.`)
    seen.set(path.toLowerCase(), path)
  }
}

const isSame = (a: Stats, b: Stats): boolean => a.ino === b.ino && a.dev === b.dev
function look(root: string, path: string): Stats {
  const s = lstatSync(join(root, path))
  if (s.isSymbolicLink()) refuse(path || 'The folder', 'This is a link. A plugin holds only real files and folders.')
  return s
}

/** Takes the names of a plugin one by one, from a folder or from a .zip file, and refuses the first one that cannot be in it. */
export function nameList() {
  const files: string[] = []
  const folders = ['']
  return {
    /** With the plugin itself, which is ''. It grows while it is read. */
    folders: folders as readonly string[],
    /** For each folder and each file, before it is added. */
    check(path: string): void {
      const wrong = wrongPath(path)
      if (wrong) refuse(path, wrong)
    },
    addFolder(path: string): void {
      if (folders.push(path) > LIMITS.folders) refuse(path, `A plugin may have ${LIMITS.folders} folders.`)
    },
    addFile(path: string): void {
      if (path.startsWith(PAGE) && !Object.hasOwn(PAGE_TYPES, extname(path))) refuse(path, 'A page may have only files of the kinds js, css, png, jpg, webp, svg and woff2.')
      if (path.startsWith(PROGRAM) && !PROGRAM_TYPES.includes(extname(path))) refuse(path, 'The folder server may have only files of the kinds js, mjs, cjs and json.')
      if (files.push(path) > LIMITS.files) refuse(path, `This is one file too many. A plugin may have ${LIMITS.files}.`)
    },
    /** All files, sorted by path. */
    done(): string[] {
      checkTwins([...files, ...folders])
      return files.sort()
    },
  }
}
/** Counts the bytes of all files together. `size` is of the next one. */
export function sizeCounter() {
  let total = 0
  return (path: string, size: number): void => {
    if (size > LIMITS.file) refuse(path, 'A file may have 1 MB.')
    total += size
    if (total > LIMITS.total) refuse(path, 'With this file the plugin is larger than 5 MB.')
  }
}

/** The paths of all files. It stops at the limits, so that a huge folder costs nothing. */
function namesIn(root: string): string[] {
  const names = nameList()
  for (const folder of names.folders) {
    if (!look(root, folder).isDirectory()) refuse(folder || 'The folder', 'This is not a folder.')
    const dir = opendirSync(join(root, folder))
    try {
      for (let entry = dir.readSync(); entry; entry = dir.readSync()) {
        const path = folder ? `${folder}/${entry.name}` : entry.name
        names.check(path)
        const s = look(root, path)
        if (s.isDirectory()) names.addFolder(path)
        else if (!s.isFile()) refuse(path, 'This is not a normal file.')
        else names.addFile(path)
      }
    } finally { dir.closeSync() }
  }
  return names.done()
}

function readOne(root: string, path: string): Buffer {
  const fd = openSync(join(root, path), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const opened = fstatSync(fd)
    if (!opened.isFile()) refuse(path, 'This is not a normal file.')
    if (opened.size > LIMITS.file) refuse(path, 'A file may have 1 MB.')
    const content = readFileSync(fd)
    if (content.length > LIMITS.file) refuse(path, 'A file may have 1 MB.')
    // A folder can become a link after it was listed. So every part is looked at again, now that the file is open.
    const parts = path.split('/')
    for (let i = 0; i < parts.length; i++) look(root, parts.slice(0, i).join('/'))
    if (!isSame(look(root, path), opened)) refuse(path, 'This file was changed while it was read.')
    return content
  } finally { closeSync(fd) }
}

/** All files, sorted by path. Throws a PluginProblem. `before` is for tests that change the folder in the middle. */
export function readFolder(root: string, before?: (path: string) => void): PluginFile[] {
  let at = 'The folder'
  try {
    const count = sizeCounter()
    return namesIn(root).map(path => {
      at = path
      before?.(path)
      const content = readOne(root, path)
      count(path, content.length)
      return { path, content }
    })
  } catch (e) {
    if (e instanceof PluginProblem) throw e
    // Without the message of the system, because it holds the whole path on this computer.
    const code = (e as { code?: unknown }).code
    return refuse(at, code === 'ELOOP' ? 'This is a link. A plugin holds only real files and folders.' : code === 'ENOENT' ? 'It is not there.' : 'It cannot be read.')
  }
}

/** SHA-256 over path, length and content of each file, sorted by path. The zero bytes keep the parts apart. */
export function checksumOf(files: readonly PluginFile[]): string {
  const hash = createHash('sha256')
  for (const f of [...files].sort((a, b) => a.path < b.path ? -1 : 1)) hash.update(`${f.path}\0${f.content.length}\0`).update(f.content)
  return hash.digest('hex')
}
