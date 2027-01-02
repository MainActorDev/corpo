// .zip files for tests, written byte by byte, so that each field can be wrong by itself.
import { crc32, deflateRawSync } from 'node:zlib'
import type { Files } from './plugins.ts'

/** One file. Everything that is left out is right. `mode`: of Unix. `at`: where the list says that it starts. `local`: what stands at its own place instead. */
export interface Entry {
  path: string; content?: string | Buffer; method?: number; flags?: number; crc?: number; size?: number; packed?: number; mode?: number; disk?: number; extra?: Buffer; at?: number
  /** The stored bytes. Left out, they are made from the content. */
  data?: Buffer
  local?: { path?: string; method?: number; flags?: number; mark?: number }
}
export interface End { disk?: number; listDisk?: number; here?: number; count?: number; listSize?: number; listAt?: number; comment?: Buffer; commentSize?: number; before?: Buffer; beforeEnd?: Buffer; after?: Buffer }

const numbers = (...list: [n: number, size: 2 | 4][]): Buffer => {
  const out = Buffer.alloc(list.reduce((sum, [, size]) => sum + size, 0))
  let at = 0
  for (const [n, size] of list) { if (size === 2) out.writeUInt16LE(n, at); else out.writeUInt32LE(n >>> 0, at); at += size }
  return out
}

export const endRecord = ({ disk = 0, listDisk = 0, count = 0, here = count, listSize = 0, listAt = 0, comment = Buffer.alloc(0), commentSize = comment.length }: End = {}): Buffer =>
  Buffer.concat([numbers([0x06054b50, 4], [disk, 2], [listDisk, 2], [here, 2], [count, 2], [listSize, 4], [listAt, 4], [commentSize, 2]), comment])

export function zipFile(entries: readonly Entry[], end: End = {}): Buffer {
  const parts: Buffer[] = [end.before ?? Buffer.alloc(0)]
  const list: Buffer[] = []
  let at = parts[0]!.length
  for (const e of entries) {
    const content = Buffer.from(e.content ?? '')
    const method = e.method ?? 8
    const data = e.data ?? (method === 8 ? deflateRawSync(content) : content)
    const [name, localName, extra] = [Buffer.from(e.path), Buffer.from(e.local?.path ?? e.path), e.extra ?? Buffer.alloc(0)]
    const about = (flags: number, how: number, nameSize: number, extraSize: number): [number, 2 | 4][] =>
      [[20, 2], [flags, 2], [how, 2], [0, 2], [0x21, 2], [e.crc ?? crc32(content), 4], [e.packed ?? data.length, 4], [e.size ?? content.length, 4], [nameSize, 2], [extraSize, 2]]
    const flags = e.flags ?? 0
    const part = Buffer.concat([numbers([e.local?.mark ?? 0x04034b50, 4], ...about(e.local?.flags ?? flags, e.local?.method ?? method, localName.length, 0)), localName, data])
    list.push(numbers([0x02014b50, 4], [0x0314, 2], ...about(flags, method, name.length, extra.length), [0, 2], [e.disk ?? 0, 2], [0, 2], [(e.mode ?? 0) * 0x10000, 4], [e.at ?? at, 4]), name, extra)
    parts.push(part)
    at += part.length
  }
  const all = Buffer.concat(list)
  return Buffer.concat([...parts, all, end.beforeEnd ?? Buffer.alloc(0), endRecord({ count: entries.length, listSize: all.length, listAt: at, ...end }), end.after ?? Buffer.alloc(0)])
}

/** As the browser packs a folder: everything in the folder, and nothing made smaller. */
export const packed = (files: Files, folder = ''): Buffer => zipFile(Object.entries(files).map(([path, content]) => ({ path: folder + path, content, method: 0, flags: 0x800 })))
