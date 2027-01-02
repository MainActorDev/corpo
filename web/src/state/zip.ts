// Files as one .zip file, without compression.

export interface ZipEntry { path: string, content: Uint8Array }

const encoder = new TextEncoder()
const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0 })
const crc = (b: Uint8Array): number => (b.reduce((c, x) => table[(c ^ x) & 255]! ^ c >>> 8, 0xFFFFFFFF) ^ 0xFFFFFFFF) >>> 0
const numbers = (...list: [n: number, size: 2 | 4][]) => new Uint8Array(list.flatMap(([n, size]) => Array.from({ length: size }, (_, i) => n >>> 8 * i & 255)))

/** How large the .zip file will be, before anything is read. */
export const zipSize = (files: readonly { path: string, size: number }[]): number => files.reduce((n, f) => n + 76 + 2 * encoder.encode(f.path).length + f.size, 22)

/** The same files at the same time always give the same bytes. */
export function zipOf(files: readonly ZipEntry[], at: Date): Uint8Array<ArrayBuffer> {
  const [day, time] = [(at.getFullYear() - 1980) << 9 | (at.getMonth() + 1) << 5 | at.getDate(), at.getHours() << 11 | at.getMinutes() << 5 | at.getSeconds() >> 1]
  const [parts, ends]: [Uint8Array[], Uint8Array[]] = [[], []]
  let offset = 0
  for (const { path, content } of files) {
    const name = encoder.encode(path)
    // 0x800: the names are UTF-8.
    const about: [number, 2 | 4][] = [[20, 2], [0x800, 2], [0, 2], [time, 2], [day, 2], [crc(content), 4], [content.length, 4], [content.length, 4], [name.length, 2], [0, 2]]
    ends.push(numbers([0x02014B50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), name)
    parts.push(numbers([0x04034B50, 4], ...about), name, content)
    offset += 30 + name.length + content.length
  }
  const size = ends.reduce((n, e) => n + e.length, 0)
  const all = [...parts, ...ends, numbers([0x06054B50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2])]
  const zip = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
  let to = 0
  for (const p of all) { zip.set(p, to); to += p.length }
  return zip
}
