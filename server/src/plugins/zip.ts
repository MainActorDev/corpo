// Reads a plugin from a .zip file, in memory. Anybody can have made the file, and two programs can see different things in one that
// is not clean. So the list at its end decides, everything else must agree with it, and what is not plain is refused.
import { crc32, inflateRawSync, type Inflate } from 'node:zlib'
import { nameList, PluginProblem, sizeCounter, type PluginFile } from './folder.ts'

/** Entries in the file, with those that are skipped. */
export const MAX_ENTRIES = 2000

const ZIP = 'The .zip file'
const ZIP64 = 'It is in the large format ZIP64, which a plugin does not need.'
const DISKS = 'It is one part of several.'
const BROKEN = 'Its list of files is damaged.'
const SIZE = 'Its real size is not the one that the .zip file says.'
const refuse = (where: string, why: string): never => { throw new PluginProblem(where, why) }

const [END, END64, ENTRY, LOCAL] = [0x06054b50, 0x07064b50, 0x02014b50, 0x04034b50]
const [END_SIZE, END64_SIZE, ENTRY_SIZE, LOCAL_SIZE] = [22, 20, 46, 30]
/** The bits for a password, for strong encryption, and for a hidden list. */
const ENCRYPTED = 0x2041

/** `data` is as it is stored. `size` is what must come out of it. */
interface Entry { path: string; isFolder: boolean; method: number; crc: number; size: number; data: Buffer; start: number; end: number }

/** Where the end record is. Only one place may fit, or another program could find another list. */
function findEnd(zip: Buffer): number {
  const found: number[] = []
  let isLonger = false
  for (let at = zip.length - END_SIZE; at >= 0 && at >= zip.length - END_SIZE - 0xffff; at--) {
    if (zip.readUInt32LE(at) !== END) continue
    const end = at + END_SIZE + zip.readUInt16LE(at + 20)
    if (end === zip.length) found.push(at)
    else if (end < zip.length) isLonger = true
  }
  if (found.length > 1) refuse(ZIP, 'It has more than one end, so programs can see different files in it.')
  return found[0] ?? refuse(ZIP, isLonger ? 'There is something after its end.' : 'This is not a .zip file, or a part of it is missing.')
}

function hasZip64(extra: Buffer): boolean {
  for (let at = 0; at + 4 <= extra.length; at += 4 + extra.readUInt16LE(at + 2)) if (extra.readUInt16LE(at) === 1) return true
  return false
}

/** Why this path cannot even be looked at. What a name may have comes later, for folders and .zip files alike. */
function wrongPlace(path: string): string | undefined {
  if (path.includes('\\')) return 'Use / between the parts of a path.'
  if (path.startsWith('/') || /^[a-z]:/i.test(path) || path.split('/').includes('..')) return 'The file must stay in the folder of the plugin.'
  if (path.replace(/\/$/, '').split('/').some(part => part === '' || part === '.')) return 'A part of the path is empty.'
  return undefined
}

/** All entries, each one checked against its own header. Nothing is unpacked here. */
function entriesOf(zip: Buffer): Entry[] {
  const end = findEnd(zip)
  if (end >= END64_SIZE && zip.readUInt32LE(end - END64_SIZE) === END64) refuse(ZIP, ZIP64)
  const [disk, listDisk, here, count] = [4, 6, 8, 10].map(at => zip.readUInt16LE(end + at)) as [number, number, number, number]
  const [listSize, listAt] = [zip.readUInt32LE(end + 12), zip.readUInt32LE(end + 16)]
  if (count === 0xffff || listSize === 0xffffffff || listAt === 0xffffffff) refuse(ZIP, ZIP64)
  if (disk !== 0 || listDisk !== 0 || here !== count) refuse(ZIP, DISKS)
  if (count > MAX_ENTRIES) refuse(ZIP, `It has ${count} entries and may have ${MAX_ENTRIES}.`)
  if (listAt + listSize !== end) refuse(ZIP, 'Its list of files is not where it says.')

  const entries: Entry[] = []
  const names = new Set<string>()
  let at = listAt
  for (let i = 0; i < count; i++) {
    if (at + ENTRY_SIZE > end || zip.readUInt32LE(at) !== ENTRY) refuse(ZIP, BROKEN)
    const [nameSize, extraSize, noteSize] = [28, 30, 32].map(x => zip.readUInt16LE(at + x)) as [number, number, number]
    const next = at + ENTRY_SIZE + nameSize + extraSize + noteSize
    if (next > end) refuse(ZIP, BROKEN)
    const name = zip.subarray(at + ENTRY_SIZE, at + ENTRY_SIZE + nameSize)
    const path = name.toString('utf8')
    const [flags, method] = [zip.readUInt16LE(at + 8), zip.readUInt16LE(at + 10)]
    const [crc, packed, size, outer, start] = [16, 20, 24, 38, 42].map(x => zip.readUInt32LE(at + x)) as [number, number, number, number, number]

    // As bytes, because two wrong names can look the same as text.
    if (names.size === names.add(name.toString('latin1')).size) refuse(path, 'It is in the .zip file twice.')
    const wrong = wrongPlace(path)
    if (wrong) refuse(path, wrong)
    if (packed === 0xffffffff || size === 0xffffffff || start === 0xffffffff || hasZip64(zip.subarray(at + ENTRY_SIZE + nameSize, next - noteSize))) refuse(path, ZIP64)
    if (zip.readUInt16LE(at + 34) !== 0) refuse(path, DISKS)
    // The kind of file in the mode of Unix: 0 when nothing is said, 4 a folder, 8 a file, 10 a link.
    const kind = outer >>> 28
    if (kind === 10) refuse(path, 'This is a link. A plugin holds only real files and folders.')
    const isFolder = path.endsWith('/')
    if (kind !== 0 && kind !== (isFolder ? 4 : 8)) refuse(path, 'This is not a normal file.')
    if (flags & ENCRYPTED) refuse(path, 'It is locked with a password.')
    if (method !== 0 && method !== 8) refuse(path, 'It is packed in a way that Corpo does not read. Use the normal way of .zip files.')

    if (start + LOCAL_SIZE > listAt || zip.readUInt32LE(start) !== LOCAL) refuse(path, 'It is not where the list of files says.')
    const localName = zip.readUInt16LE(start + 26)
    const from = start + LOCAL_SIZE + localName + zip.readUInt16LE(start + 28)
    if (from + packed > listAt) refuse(path, 'It is not where the list of files says.')
    if (!zip.subarray(start + LOCAL_SIZE, start + LOCAL_SIZE + localName).equals(name)) refuse(path, 'It has another name in the list of files than at its own place.')
    if (zip.readUInt16LE(start + 8) !== method || (zip.readUInt16LE(start + 6) & ENCRYPTED) !== 0) refuse(path, 'It is packed in another way than the list of files says.')
    entries.push({ path, isFolder, method, crc, size, data: zip.subarray(from, from + packed), start, end: from + packed })
    at = next
  }
  if (at !== end) refuse(ZIP, BROKEN)

  let free = 0
  for (const e of [...entries].sort((a, b) => a.start - b.start)) {
    if (e.start < free) refuse(e.path, 'It shares a part of the .zip file with another file.')
    free = e.end
  }
  return entries
}

/** What the systems put into a .zip file by themselves. A Mac writes "._name" beside a file that was downloaded. */
function isAdded(path: string): boolean {
  const name = path.split('/').at(-1)!
  return path.startsWith('__MACOSX/') || name.startsWith('._') || ['.DS_Store', 'Thumbs.db', 'desktop.ini'].includes(name)
}

/** Without the one folder that everything is in, when plugin.json is not at the top. */
function atTheTop(entries: readonly Entry[]): Entry[] {
  const has = (list: readonly Entry[]) => list.some(e => e.path === 'plugin.json')
  if (has(entries)) return [...entries]
  const folder = entries[0] ? /^[^/]+\//.exec(entries[0].path)?.[0] : undefined
  const inside = folder !== undefined && entries.every(e => e.path.startsWith(folder)) ? entries.filter(e => e.path !== folder).map(e => ({ ...e, path: e.path.slice(folder.length) })) : []
  return has(inside) ? inside : refuse('plugin.json', 'It must be at the top of the .zip file, or of the only folder in it.')
}

function unpack({ path, method, data, size, crc }: Entry): Buffer {
  let content = data
  if (method === 8) {
    try {
      // It stops at the size that the list says, and that one was checked. So a small file never becomes a huge one. Zero is no limit here.
      const { buffer, engine } = inflateRawSync(data, { maxOutputLength: Math.max(1, size), info: true }) as unknown as { buffer: Buffer; engine: Inflate }
      if (engine.bytesWritten !== data.length) refuse(path, SIZE)
      content = buffer
    } catch (e) {
      if (e instanceof PluginProblem) throw e
      refuse(path, (e as { code?: unknown }).code === 'ERR_BUFFER_TOO_LARGE' ? SIZE : 'It is damaged and cannot be unpacked.')
    }
  }
  if (content.length !== size) refuse(path, SIZE)
  if (crc32(content) !== crc) refuse(path, 'It is damaged: its check number is wrong.')
  return content
}

/** The same files as readFolder gives for the folder that was packed, sorted by path. Throws a PluginProblem. Writes nothing. */
export function readZip(zip: Buffer): PluginFile[] {
  const entries = atTheTop(entriesOf(zip).filter(e => !isAdded(e.path)))
  const names = nameList()
  const count = sizeCounter()
  const files = new Map<string, Entry>()
  const folders = new Set<string>()
  for (const e of entries) {
    const path = e.path.replace(/\/$/, '')
    const parts = path.split('/')
    // A folder does not have to be in the list.
    for (let i = 1; i <= parts.length - (e.isFolder ? 0 : 1); i++) {
      const folder = parts.slice(0, i).join('/')
      if (folders.has(folder)) continue
      names.check(folder)
      names.addFolder(folder)
      folders.add(folder)
    }
    // A folder has no content, and this finds one that says it has.
    if (e.isFolder) { if (e.size !== 0 || unpack(e).length) refuse(e.path, 'This is a folder with a content.'); continue }
    names.check(path)
    names.addFile(path)
    count(path, e.size)
    files.set(path, e)
  }
  for (const path of files.keys()) if (folders.has(path)) refuse(path, 'It is a file and a folder at the same time.')
  return names.done().map(path => ({ path, content: unpack(files.get(path)!) }))
}
